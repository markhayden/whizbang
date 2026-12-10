//! The gate: denied by default (ADR 0019; plan 1B, task E2). The policy a config's
//! `egress` table makes, and the check behind a send (its hops are in `hops.rs`), each through
//! an executor a test builds with them. Nothing is sent anywhere: the sender behind is
//! the test kit's fake.

use std::sync::{Arc, Mutex};

use whizbang_core::capability::{Fault, FaultKind, Stage, feature};
use whizbang_core::config::Config;
use whizbang_core::contract::record::{Handed, Status};
use whizbang_core::contract::{
    Call, Capabilities, Capability, Executor, MissingKind, Produced, RefusalKind, Requirement,
    Secrets,
};
use whizbang_core::egress::{
    APPROVED_LIMIT, Classes, Credential, DataClass, DispatchPolicy, NotAllowed, Outgoing, Piece,
    Recipient, SendCheck, Ways,
};
use whizbang_testkit::capabilities::{
    FakeFiller, FakeJudge, FakeSegmenter, Paint, roster, sends_nothing,
};
use whizbang_testkit::sending::FakeSender;

use super::support::{
    ACCOUNT, ACCOUNT_CUT, API, ELSEWHERE, UPSTREAM, World, a_prompt, account, action, address,
    approving, config, engine, entry, fill_request, holds, made_up_key, ok, origin, policy,
    policy_of, prompted_fill_request, prompts, recipient, refused_at_admission, run_asking,
    run_one, stored,
};

const NOT_APPROVED: &str =
    "the recipient is not approved for the classes of data the request holds";

fn source() -> Classes {
    Classes::of(&[DataClass::SourceImages])
}

fn a_source_image() -> Vec<Piece> {
    vec![Piece::of(DataClass::SourceImages, vec![7; 24])]
}

/// The ways out an executor is wired with: the fake sender, the strand's check, and
/// the policy this `egress` table makes.
fn ways(sender: &Arc<FakeSender>, table: &str) -> Ways {
    Ways::through(sender.clone())
        .checked_by(Arc::new(SendCheck::new()))
        .under(policy(table))
}

/// A filler that names this recipient and sends these pieces to this address for
/// every request, through what its bounds hand it. It states no class for what it
/// sends, so admission asks only whether the recipient may receive something (plan mU,
/// task B0g), and what its pieces hold is the gate's and the checked sender's to judge.
fn remote(to_whom: Recipient, to: &str, pieces: Vec<Piece>) -> Arc<FakeFiller> {
    let filler = FakeFiller::new(Paint::Inverse)
        .sending_to(to_whom)
        .stating(sends_nothing);
    Arc::new(filler.posting(address(to), pieces))
}

fn refused_as(fault: &Fault) -> (FaultKind, Stage, &str) {
    (fault.kind(), fault.stage(), fault.sentence())
}

fn approval<'a>(config: &'a Config, name: &str) -> &'a whizbang_core::config::Approval {
    let found = config.recipients().find(|(named, _)| *named == name);
    found.map(|(_, approval)| approval).unwrap()
}

// --- the policy a config's egress table makes -------------------------------------------------

#[test]
fn a_config_that_names_no_recipient_makes_the_policy_that_approves_nothing() {
    for text in ["", "[egress]\n", "[egress.recipients]\n"] {
        let made = policy(text);
        assert_eq!(made, DispatchPolicy::none(), "{text:?}");
        assert!(made.is_empty());
    }
    assert_eq!(policy_of(&Config::empty()), DispatchPolicy::none());
    // An iterator of nothing is the same.
    assert_eq!(
        DispatchPolicy::from_approvals(std::iter::empty()),
        Ok(DispatchPolicy::none())
    );
}

#[test]
fn the_policy_a_configs_egress_table_makes_approves_each_recipient_for_its_classes_and_no_other() {
    let read = config(
        "[egress.recipients.fills]\n\
         origin = \"https://api.example.com\"\n\
         account = \"acct_4f8a1c9e77\"\n\
         upstreams = [\"https://uploads.example.net\"]\n\
         classes = [\"prompts\", \"source_images\"]\n\
         probe = true\n\
         [egress.recipients.named-for-nothing]\n\
         origin = \"https://nothing.example.com\"\n\
         classes = []\n\
         [egress.recipients.probed-only]\n\
         origin = \"https://probed.example.com\"\n\
         classes = []\n\
         probe = true\n\
         [egress.recipients.judge]\n\
         origin = \"https://judge.example.com:8443\"\n\
         classes = [\"evidence\", \"derived_images\", \"prompts\", \"source_images\"]\n",
    );
    let made = policy_of(&read);
    let fills = approval(&read, "fills").recipient();
    assert_eq!(fills, &recipient());
    let both = prompts().with(DataClass::SourceImages);
    for approved in [Classes::none(), prompts(), source(), both] {
        assert!(made.may_receive(fills, approved), "{approved:?}");
    }
    for class in [DataClass::DerivedImages, DataClass::Evidence] {
        assert!(!made.may_receive(fills, Classes::of(&[class])));
        assert!(!made.may_receive(fills, both.with(class)));
    }
    assert!(!made.may_receive(fills, Classes::all()));
    assert!(made.may_probe(fills));

    // Named with no class and no probing: approved for nothing, not even a request
    // that holds no data.
    let nothing = approval(&read, "named-for-nothing").recipient();
    assert!(!made.may_receive(nothing, Classes::none()));
    assert!(!made.may_receive(nothing, prompts()));
    assert!(!made.may_probe(nothing));

    // Probing is approved apart from any class of data.
    let probed = approval(&read, "probed-only").recipient();
    assert!(made.may_probe(probed));
    assert!(!made.may_receive(probed, Classes::none()));
    assert!(!made.may_receive(probed, prompts()));

    let judge = approval(&read, "judge").recipient();
    assert!(made.may_receive(judge, Classes::all()));
    assert!(!made.may_probe(judge));

    // The policy is the one built by hand from the same approvals, and no more: a
    // recipient the file named for nothing has no entry in it.
    let by_hand = DispatchPolicy::none()
        .approving(fills.clone(), both)
        .and_then(|policy| policy.approving_probes_of(fills.clone()))
        .and_then(|policy| policy.approving(judge.clone(), Classes::all()))
        .and_then(|policy| policy.approving_probes_of(probed.clone()))
        .unwrap();
    assert_eq!(made, by_hand);
    // A recipient the file does not name is approved for nothing.
    let stranger = Recipient::new(origin(ELSEWHERE));
    assert!(!made.may_receive(&stranger, Classes::none()) && !made.may_probe(&stranger));
}

#[test]
fn two_approvals_of_one_origin_under_two_accounts_are_two_recipients_and_a_backend_with_no_account_gets_only_the_approval_with_none()
 {
    let two = "[egress.recipients.team]\n\
               origin = \"https://api.example.com\"\n\
               account = \"team-1234\"\n\
               classes = [\"prompts\"]\n\
               [egress.recipients.lab]\n\
               origin = \"https://api.example.com\"\n\
               account = \"lab-5678\"\n\
               classes = [\"source_images\"]\n\
               probe = true\n";
    let at = |name: Option<&str>| {
        let bare = Recipient::new(origin(API));
        name.map_or(bare.clone(), |name| bare.with_account(account(name)))
    };
    let made = policy(two);
    // Each account has its own approval, and not the other's.
    assert!(made.may_receive(&at(Some("team-1234")), prompts()));
    assert!(!made.may_receive(&at(Some("team-1234")), source()));
    assert!(!made.may_probe(&at(Some("team-1234"))));
    assert!(made.may_receive(&at(Some("lab-5678")), source()));
    assert!(!made.may_receive(&at(Some("lab-5678")), prompts()));
    assert!(made.may_probe(&at(Some("lab-5678"))));
    // A backend that declares no account, at the same origin, gets neither: only an
    // approval with no account is its own, and this file has none. An account is
    // compared whole, so one that shares what is shown of it gets nothing either.
    for other in [at(None), at(Some("team-9999")), at(Some("team"))] {
        assert!(!made.may_receive(&other, Classes::none()), "{other:?}");
        assert!(!made.may_receive(&other, prompts()), "{other:?}");
        assert!(!made.may_probe(&other), "{other:?}");
    }

    // With an approval that names no account beside them, that one is what a backend
    // with no account gets, and a backend with an account does not get it.
    let three = format!(
        "{two}[egress.recipients.open]\norigin = \"https://api.example.com\"\nclasses = \
         [\"evidence\"]\n"
    );
    let made = policy(&three);
    let evidence = Classes::of(&[DataClass::Evidence]);
    assert!(made.may_receive(&at(None), evidence));
    assert!(!made.may_receive(&at(None), prompts()));
    assert!(!made.may_receive(&at(None), source()));
    assert!(!made.may_probe(&at(None)));
    assert!(!made.may_receive(&at(Some("team-1234")), evidence));
    assert!(!made.may_receive(&at(Some("lab-5678")), evidence));
    assert!(made.may_receive(&at(Some("team-1234")), prompts()));
}

#[test]
fn a_backend_that_declares_other_upstreams_than_its_approval_is_approved_for_nothing() {
    let made = policy(&approving(&["prompts"]));
    assert!(made.may_receive(&recipient(), prompts()));
    let bare = Recipient::new(origin(API)).with_account(account(ACCOUNT));
    let one_more = bare
        .clone()
        .forwarding_to(vec![origin(UPSTREAM), origin(ELSEWHERE)])
        .unwrap();
    let another = bare.clone().forwarding_to(vec![origin(ELSEWHERE)]).unwrap();
    // One upstream more, another upstream, and none at all: each is another recipient
    // than the one the file approved.
    for other in [one_more, another, bare] {
        assert!(!made.may_receive(&other, prompts()), "{other:?}");
        assert!(!made.may_receive(&other, Classes::none()), "{other:?}");
    }
}

#[test]
fn approvals_that_name_one_recipient_twice_or_more_than_a_policy_holds_make_no_policy() {
    // A config names a recipient once, so the same approvals given twice name each
    // twice: no policy is made of them, and nothing is approved by half of them.
    let read = config(&approving(&["prompts"]));
    let once = || read.recipients().map(|(_, approval)| approval);
    assert!(DispatchPolicy::from_approvals(once()).is_ok());
    assert_eq!(
        DispatchPolicy::from_approvals(once().chain(once())),
        Err(NotAllowed::Twice)
    );
    // One origin and one account with other upstreams, which two files can say and
    // one cannot, is the same recipient named twice: which approval held would be a
    // guess.
    let other = config(
        "[egress.recipients.again]\norigin = \"https://api.example.com\"\naccount = \
         \"acct_4f8a1c9e77\"\nclasses = [\"evidence\"]\n",
    );
    let again = || other.recipients().map(|(_, approval)| approval);
    assert_eq!(
        DispatchPolicy::from_approvals(once().chain(again())),
        Err(NotAllowed::Twice)
    );
    // Named for nothing, a recipient is still named: a second naming is refused.
    let for_nothing = config(
        "[egress.recipients.nothing]\norigin = \"https://api.example.com\"\naccount = \
         \"acct_4f8a1c9e77\"\nclasses = []\n",
    );
    let nothing = || for_nothing.recipients().map(|(_, approval)| approval);
    assert_eq!(
        DispatchPolicy::from_approvals(nothing().chain(once())),
        Err(NotAllowed::Twice)
    );
    // The same origin under no account is another recipient.
    let open = config(
        "[egress.recipients.open]\norigin = \"https://api.example.com\"\nclasses = \
         [\"evidence\"]\n",
    );
    let unnamed = || open.recipients().map(|(_, approval)| approval);
    assert!(DispatchPolicy::from_approvals(once().chain(unnamed())).is_ok());

    // More approvals than a policy names recipients: three files of 32, 32 and 1.
    let numbered = |from: usize, to: usize| {
        let tables: Vec<String> = (from..to)
            .map(|at| {
                format!(
                    "[egress.recipients.r{at}]\norigin = \"https://r{at}.example.com\"\nclasses \
                     = [\"prompts\"]\n"
                )
            })
            .collect();
        config(&tables.concat())
    };
    let (first, second, third) = (numbered(0, 32), numbered(32, 64), numbered(64, 65));
    let of = |config: &'_ Config| -> Vec<whizbang_core::config::Approval> {
        let approvals = config.recipients().map(|(_, approval)| approval.clone());
        approvals.collect()
    };
    let mut all = of(&first);
    all.extend(of(&second));
    assert_eq!(all.len(), APPROVED_LIMIT);
    let full = DispatchPolicy::from_approvals(&all).unwrap();
    assert!(full.may_receive(
        &Recipient::new(origin("https://r63.example.com")),
        prompts()
    ));
    all.extend(of(&third));
    assert_eq!(
        DispatchPolicy::from_approvals(&all),
        Err(NotAllowed::TooMany)
    );
    // An approval for nothing is one of them: the list is bounded where it comes in,
    // by how many approvals there are and not by how many approve something.
    let idle =
        config("[egress.recipients.idle]\norigin = \"https://idle.example.com\"\nclasses = []\n");
    all.truncate(APPROVED_LIMIT);
    all.extend(of(&idle));
    assert_eq!(
        DispatchPolicy::from_approvals(&all),
        Err(NotAllowed::TooMany)
    );
    // And 64 of which one approves nothing are taken.
    all.remove(0);
    assert!(DispatchPolicy::from_approvals(&all).is_ok());
}

#[test]
fn a_recipient_written_another_way_is_the_same_recipient_named_twice_and_the_one_approved() {
    // One recipient written two ways: the host in capitals, the scheme's own port
    // written, and the upstreams in the other order.
    let plain = config(
        "[egress.recipients.plain]\n\
         origin = \"https://api.example.com\"\n\
         account = \"acct_4f8a1c9e77\"\n\
         upstreams = [\"https://uploads.example.net\", \"https://elsewhere.example.org\"]\n\
         classes = [\"prompts\"]\n",
    );
    let other = config(
        "[egress.recipients.other]\n\
         origin = \"HTTPS://API.Example.COM:443\"\n\
         account = \"acct_4f8a1c9e77\"\n\
         upstreams = [\"https://ELSEWHERE.example.org:443\", \"https://uploads.example.net\"]\n\
         classes = [\"evidence\"]\n",
    );
    let (first, second) = (approval(&plain, "plain"), approval(&other, "other"));
    assert_eq!(first.recipient(), second.recipient());
    // Across two files it is named twice, in either order.
    assert_eq!(
        DispatchPolicy::from_approvals([first, second]),
        Err(NotAllowed::Twice)
    );
    assert_eq!(
        DispatchPolicy::from_approvals([second, first]),
        Err(NotAllowed::Twice)
    );
    assert_eq!(
        NotAllowed::Twice.to_string(),
        "an origin is named twice, or is the recipient's own, or a recipient is approved twice"
    );
    // And a backend that declares it the other way is the recipient the file approved.
    let made = policy_of(&plain);
    let declared = Recipient::new(origin("HTTPS://API.EXAMPLE.COM:443/"))
        .with_account(account(ACCOUNT))
        .forwarding_to(vec![
            origin("https://Elsewhere.Example.org"),
            origin("https://uploads.example.net:443"),
        ])
        .unwrap();
    assert!(made.may_receive(&declared, prompts()));
    assert!(policy_of(&other).may_receive(&declared, Classes::of(&[DataClass::Evidence])));
    assert!(!made.may_receive(&declared, Classes::of(&[DataClass::Evidence])));
}

// --- the check behind a send -----------------------------------------------------------------

#[test]
fn with_the_empty_policy_every_request_to_a_backend_with_a_recipient_is_refused_and_the_sending_fake_is_handed_none()
 {
    // The policy of a config that names no recipient, behind the strand's check and a
    // sender that would take everything: whatever a request would hold and whichever
    // of the recipient's origins it is for, nothing is handed over. Admission asks the
    // policy as preparation does (plan mU, task B0g), so the call is refused before a
    // run is made, in preparation's words, even of a backend that states no class: a
    // recipient the policy names for nothing may receive nothing.
    let pieces: [Vec<Piece>; 5] = [
        Vec::new(),
        a_prompt(),
        a_source_image(),
        vec![Piece::unclassed(b"words".to_vec())],
        vec![
            Piece::of(DataClass::DerivedImages, vec![1; 8]),
            Piece::of(DataClass::Evidence, b"seen".to_vec()),
        ],
    ];
    for to in [format!("{API}/v1/fill"), format!("{UPSTREAM}/put")] {
        for pieces in &pieces {
            let sender = Arc::new(FakeSender::scripted(vec![ok()]));
            let filler = remote(recipient(), &to, pieces.clone());
            let missing = refused_at_admission(filler.clone(), ways(&sender, ""), Secrets::none());
            assert_eq!(missing.len(), 1, "{to} {pieces:?}");
            assert_eq!(
                (missing[0].capability(), missing[0].kind()),
                (Capability::Fill, MissingKind::NotApproved)
            );
            assert_eq!(
                missing[0].why(),
                format!("{API} (account {ACCOUNT_CUT}) isn't approved to receive anything")
            );
            assert_eq!(missing[0].recipient(), Some(&recipient()));
            assert_eq!(filler.requests(), 0, "{to} {pieces:?}");
            assert_eq!(sender.requests(), 0, "{to} {pieces:?}");
        }
    }
    // A backend that states what a filler sends is refused those classes by name.
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let stating = FakeFiller::new(Paint::Inverse).sending_to(recipient());
    let stating = Arc::new(stating.posting(address(&format!("{API}/v1/fill")), a_prompt()));
    let missing = refused_at_admission(stating.clone(), ways(&sender, ""), Secrets::none());
    assert_eq!(
        missing[0].why(),
        format!(
            "{API} (account {ACCOUNT_CUT}) isn't approved to receive your pictures and \
             pictures whizbang made"
        )
    );
    assert_eq!((stating.requests(), sender.requests()), (0, 0));
}

#[test]
fn a_backend_that_is_refused_at_the_gates_place_is_not_called() {
    // A request is refused at the gate's place, before its backend is called (ADR
    // 0015, "A wrapper around each request"). Until that place was built a test here
    // pinned that the backend was still called once, and could only not send. Since
    // admission asks the policy (plan mU, task B0g), the gate's place refuses what
    // admission could not know of: here a filler that states no class, whose recipient
    // is approved for source images alone, is asked a fill with a prompt. The
    // backend's own count of requests is none, and so is the sender's.
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let filler = FakeFiller::new(Paint::Inverse).declaring(&[feature::PROMPT]);
    let filler = filler.sending_to(recipient()).stating(sends_nothing);
    let filler = Arc::new(filler.posting(address(&format!("{API}/v1/fill")), a_prompt()));
    let ran = run_asking(
        &World::new(),
        filler.clone(),
        ways(&sender, &approving(&["source_images"])),
        Secrets::none(),
        prompted_fill_request(),
    );
    let fault = ran.fault.clone().unwrap();
    assert_eq!(
        refused_as(&fault),
        (FaultKind::Rejected, Stage::NotSent, NOT_APPROVED)
    );
    assert_eq!(fault.charge(), None);
    assert_eq!((filler.requests(), sender.requests()), (0, 0));
    // The refusal is in the run's record, with the recipient and the reason, and in
    // where its data did not go. What the request was known to hold is its prompt:
    // its picture has no class before a piece is made of it.
    let refused = ran.refused();
    assert_eq!(refused.len(), 1);
    assert_eq!(refused[0].0, RefusalKind::RequestNotApproved);
    assert!(refused[0].1.contains(API) && refused[0].1.contains(NOT_APPROVED));
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), prompts(), Handed::Refused)]
    );
    // No other backend is asked in its place: the run sent one request, to the
    // backend its call resolved, which ended in that fault.
    assert_eq!(ran.record.models().len(), 1);
}

#[test]
fn a_recipient_approved_for_prompts_only_that_is_sent_a_picture_and_no_prompt_is_refused_after_its_backend_was_called()
 {
    // The request holds no prompt, and a picture has no class at a handle: the gate
    // knows nothing to refuse, and lets the request by. The piece its backend then
    // makes states its class, and the checked sender holds it to the policy.
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let filler = remote(recipient(), &format!("{API}/v1/fill"), a_source_image());
    let ran = run_one(
        filler.clone(),
        ways(&sender, &approving(&["prompts"])),
        Secrets::none(),
    );
    assert_eq!(filler.requests(), 1, "the backend was called, once");
    assert_eq!(sender.requests(), 0, "nothing was handed to the sender");
    let fault = ran.fault.clone().unwrap();
    assert_eq!(
        refused_as(&fault),
        (FaultKind::Rejected, Stage::NotSent, NOT_APPROVED)
    );
    // One refusal, the sender's and not the gate's: it names the images.
    assert_eq!(
        ran.refused(),
        [(
            RefusalKind::RequestNotApproved,
            format!(
                "nothing was sent to {API}: {NOT_APPROVED} (the classes of data the request \
                 holds: source_images)"
            )
        )]
    );
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), source(), Handed::Refused)]
    );
}

#[test]
fn a_recipient_approved_for_prompts_and_not_for_source_images_is_refused_a_source_image_and_sent_a_prompt_alone()
 {
    let table = approving(&["prompts"]);
    let to = format!("{API}/v1/fill");

    // A source image, alone and beside a prompt: refused, and nothing is handed over.
    let mut with_a_prompt = a_source_image();
    with_a_prompt.extend(a_prompt());
    for pieces in [a_source_image(), with_a_prompt] {
        let needs = Outgoing::new(address(&to), pieces.clone()).unwrap().needs();
        let sender = Arc::new(FakeSender::scripted(vec![ok()]));
        let ran = run_one(
            remote(recipient(), &to, pieces),
            ways(&sender, &table),
            Secrets::none(),
        );
        let fault = ran.fault.clone().unwrap();
        assert_eq!(
            refused_as(&fault),
            (FaultKind::Rejected, Stage::NotSent, NOT_APPROVED)
        );
        assert_eq!(sender.requests(), 0);
        assert_eq!(
            ran.went(),
            [entry(API, Some(ACCOUNT_CUT), needs, Handed::Refused)]
        );
    }

    // A prompt alone: sent, with the credential the executor holds for that origin.
    let key = made_up_key("E2");
    let credential = Credential::new(origin(API), "authorization", &key, &Secrets::none()).unwrap();
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let ways = ways(&sender, &table)
        .with_credential(&recipient(), credential)
        .unwrap();
    let ran = run_one(
        remote(recipient(), &to, a_prompt()),
        ways,
        Secrets::new([key.clone()]).unwrap(),
    );
    assert_eq!(ran.fault, None);
    let hops = sender.hops();
    assert_eq!(hops.len(), 1);
    assert_eq!(hops[0].to(), &address(&to));
    assert_eq!(hops[0].outgoing().pieces(), a_prompt());
    assert_eq!(
        hops[0].headers(),
        [("authorization".to_owned(), key.clone())]
    );
    assert_eq!(ran.refused(), []);
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), prompts(), Handed::Sent)]
    );
    // The key is in no byte the store holds, and the account is nowhere whole.
    assert!(!holds(&ran.store, &key) && !holds(&ran.store, ACCOUNT));
}

#[test]
fn a_part_with_no_stated_class_is_refused_unless_every_class_is_approved() {
    let unclassed = || vec![Piece::unclassed(b"words".to_vec())];
    let to = format!("{API}/v1/fill");
    let names = ["source_images", "derived_images", "prompts", "evidence"];
    // Approved for any three of the four, the recipient is refused the part.
    for left_out in names {
        let three: Vec<&str> = names.into_iter().filter(|name| *name != left_out).collect();
        let sender = Arc::new(FakeSender::scripted(vec![ok()]));
        let ran = run_one(
            remote(recipient(), &to, unclassed()),
            ways(&sender, &approving(&three)),
            Secrets::none(),
        );
        let fault = ran.fault.clone().unwrap();
        assert_eq!(
            refused_as(&fault),
            (FaultKind::Rejected, Stage::NotSent, NOT_APPROVED),
            "without {left_out}"
        );
        assert_eq!(sender.requests(), 0, "without {left_out}");
        assert_eq!(
            ran.went(),
            [entry(
                API,
                Some(ACCOUNT_CUT),
                Classes::all(),
                Handed::Refused
            )]
        );
    }
    // Approved for all four, it is sent, beside a part that states its class.
    let mut pieces = unclassed();
    pieces.extend(a_prompt());
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let ran = run_one(
        remote(recipient(), &to, pieces.clone()),
        ways(&sender, &approving(&names)),
        Secrets::none(),
    );
    assert_eq!(ran.fault, None);
    assert_eq!(sender.hops()[0].outgoing().pieces(), pieces);
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), Classes::all(), Handed::Sent)]
    );
}

#[test]
fn under_the_strands_check_a_request_is_still_held_to_what_its_backend_declared_and_reaches() {
    // The check is asked last and widens nothing: a backend that declares no
    // recipient, one that declares another than the file approves, and an address
    // outside the recipient are each refused before it, under a policy that approves
    // the recipient for everything.
    let table = approving(&["source_images", "derived_images", "prompts", "evidence"]);
    let to = format!("{API}/v1/fill");
    let local = Arc::new(FakeFiller::new(Paint::Inverse).posting(address(&to), a_prompt()));
    let other_account = Recipient::new(origin(API))
        .with_account(account("acct_other"))
        .forwarding_to(vec![origin(UPSTREAM)])
        .unwrap();
    // A recipient other than the one the file approves is refused at admission, which
    // asks the policy as preparation does (plan mU, task B0g), saying which part of it
    // differs (task E4), and nothing is asked of its backend or its sender.
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let other = remote(other_account.clone(), &to, a_prompt());
    let missing = refused_at_admission(other.clone(), ways(&sender, &table), Secrets::none());
    assert_eq!(
        missing[0].why(),
        format!(
            "{API} (account acct...) isn't approved to receive anything: the recipient's \
             origin is named by an approval, but not with the account the backend declares"
        )
    );
    assert_eq!((other.requests(), sender.requests()), (0, 0));
    let cases: [(Arc<FakeFiller>, &str, Option<&str>); 2] = [
        (
            local,
            "the backend names no recipient, so nothing it is asked leaves the machine",
            None,
        ),
        (
            remote(recipient(), &format!("{ELSEWHERE}/v1/fill"), a_prompt()),
            "the origin is neither the recipient's own nor one of its upstreams",
            Some(ACCOUNT_CUT),
        ),
    ];
    for (filler, why, shown) in cases {
        let sender = Arc::new(FakeSender::scripted(vec![ok()]));
        let ran = run_one(filler, ways(&sender, &table), Secrets::none());
        let fault = ran.fault.clone().unwrap();
        assert_eq!(
            refused_as(&fault),
            (FaultKind::Rejected, Stage::NotSent, why)
        );
        assert_eq!(sender.requests(), 0, "{why}");
        let listed = ran.went();
        assert_eq!(listed.len(), 1, "{why}");
        assert_eq!(
            (listed[0].1.as_deref(), listed[0].3),
            (shown, Handed::Refused)
        );
    }
}

#[test]
fn a_refusal_answers_the_action_with_a_fault_and_no_other_backend_is_asked_in_its_place() {
    // The executor holds a remote filler whose recipient the file does not approve
    // for a source image, a local segmenter, and a remote judge whose recipient the
    // file approves for everything. The action is handed all three and asks the
    // filler: it is answered with the fault, and nothing asks the segmenter, the
    // judge or the sender in the filler's place.
    let judges = Recipient::new(origin("https://judge.example.com"));
    let table = format!(
        "{}[egress.recipients.judge]\norigin = \"https://judge.example.com\"\nclasses = \
         [\"source_images\", \"derived_images\", \"prompts\", \"evidence\"]\n",
        approving(&["prompts"])
    );
    let sender = Arc::new(FakeSender::scripted(vec![ok(), ok()]));
    let filler = remote(recipient(), &format!("{API}/v1/fill"), a_source_image());
    let segmenter = Arc::new(FakeSegmenter::new());
    let judge = Arc::new(FakeJudge::scripted(Vec::new()).sending_to(judges));
    let world = World::new();
    let answered = Arc::new(Mutex::new(None));
    let asks = {
        let answered = answered.clone();
        let needs = vec![
            Requirement::new(Capability::Fill),
            Requirement::new(Capability::Segment),
            Requirement::new(Capability::Judge),
        ];
        action("asks", needs, move |_, context| {
            let handles = context.capabilities();
            assert!(handles.segment().is_some() && handles.judge().is_some());
            let fault = handles.fill().unwrap().fill(&fill_request()).unwrap_err();
            *answered.lock().unwrap() = Some(fault);
            Ok(Produced::nothing())
        })
    };
    let held = Capabilities::none()
        .with_fill(filler.clone())
        .with_segment(segmenter.clone())
        .with_judge(judge.clone());
    let offered = roster(
        Some(segmenter.as_ref()),
        Some(filler.as_ref()),
        Some(judge.as_ref()),
    );
    let executor = engine(&world, offered, held, vec![asks]).with_ways(ways(&sender, &table));
    let finished = executor.submit(&Call::new("asks")).unwrap();
    let fault = answered.lock().unwrap().take().unwrap();
    assert_eq!(
        refused_as(&fault),
        (FaultKind::Rejected, Stage::NotSent, NOT_APPROVED)
    );
    assert_eq!(fault.charge(), None, "a refused request states no charge");
    assert_eq!((segmenter.requests(), judge.requests()), (0, 0));
    assert_eq!(sender.requests(), 0);
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.outcome().status, Status::Completed);
    // The record names one request, the filler's, and no model but its own.
    assert_eq!(record.egress().len(), 1);
    assert_eq!(record.outcome().refusals.len(), 1);
}

#[test]
fn a_run_whose_action_catches_the_refusal_and_completes_has_it_in_its_record_with_the_recipient_and_the_reason()
 {
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let mut pieces = a_source_image();
    pieces.extend(a_prompt());
    let filler = remote(recipient(), &format!("{API}/v1/fill?sig=abc123"), pieces);
    let ran = run_one(
        filler,
        ways(&sender, &approving(&["prompts"])),
        Secrets::none(),
    );
    assert_eq!(ran.record.outcome().status, Status::Completed);
    assert!(ran.fault.is_some());
    assert_eq!(
        ran.refused(),
        [(
            RefusalKind::RequestNotApproved,
            "nothing was sent to https://api.example.com: the recipient is not approved for \
             the classes of data the request holds (the classes of data the request holds: \
             source_images, prompts)"
                .to_owned()
        )]
    );
    // The recipient: its origin and its account, cut; the classes; and that nothing
    // was sent.
    assert_eq!(
        ran.went(),
        [entry(
            API,
            Some(ACCOUNT_CUT),
            source().with(DataClass::Prompts),
            Handed::Refused
        )]
    );
    // Nothing of the address but its origin, and nothing of the account past its
    // cut, is in the record or anywhere in the store.
    for bytes in [&ran.bytes, &ran.store] {
        assert!(!holds(bytes, "sig=abc123") && !holds(bytes, "/v1/fill"));
        assert!(!holds(bytes, ACCOUNT));
    }
}

#[test]
fn what_is_printed_of_the_check_is_its_name_and_how_many_folders_it_keeps_out() {
    assert_eq!(
        format!("{:?}", SendCheck::new()),
        "SendCheck(0 folders kept out)"
    );
}

#[test]
fn a_store_under_a_folder_in_another_normal_form_is_kept_out() {
    // APFS takes `é` written as one letter (U+00E9) and as `e` with its accent after it
    // (U+0065 U+0301) as one name (plan m3, task F1, item 7). A store under the folder
    // written one way is found in words that write it the other, in either case; on
    // macOS the words are refused, elsewhere they are sent.
    const KEPT_OUT: &str =
        "the request holds the path of a folder that is kept out of what leaves the machine";
    let (composed, decomposed) = ("/work/caf\u{e9}/store", "/work/cafe\u{301}/store");
    let pairs = [
        (composed, decomposed),
        (decomposed, composed),
        (composed, "/WORK/CAFE\u{301}/STORE"),
    ];
    for (folder, written) in pairs {
        let check = SendCheck::new()
            .keeping_out(std::path::Path::new(folder))
            .unwrap();
        let sender = Arc::new(FakeSender::scripted(vec![ok()]));
        let ways = Ways::through(sender.clone())
            .checked_by(Arc::new(check))
            .under(policy(&approving(&["prompts"])));
        let words = format!("see {written}/runs");
        let words = vec![Piece::of(DataClass::Prompts, words.into_bytes())];
        let filler = remote(recipient(), &format!("{API}/v1/fill"), words);
        let ran = run_one(filler, ways, Secrets::none());
        if cfg!(target_os = "macos") {
            let fault = ran.fault.clone().expect(written);
            assert_eq!((fault.sentence(), sender.requests()), (KEPT_OUT, 0));
        } else {
            assert_eq!((ran.fault.clone(), sender.requests()), (None, 1));
        }
    }
}

// --- admission asks the policy (plan mU, task B0g) ---------------------------------------------

/// An executor over this world that holds a local segmenter and this filler, with a
/// ledger that allows a dollar, and runs `both`: it asks the segmenter, then the
/// filler, and counts each step it reached.
fn local_then_remote(
    world: &World,
    filler: Arc<FakeFiller>,
    segmenter: Arc<FakeSegmenter>,
    ledger: Arc<whizbang_testkit::ledger::FakeLedger>,
    steps: Arc<Mutex<u32>>,
    table: &str,
) -> whizbang_core::contract::Engine {
    let needs = vec![
        Requirement::new(Capability::Segment),
        Requirement::new(Capability::Fill),
    ];
    let both = action("both", needs, move |_, context| {
        *steps.lock().unwrap() += 1;
        let handles = context.capabilities();
        let picture = fill_request().image().clone();
        let point = vec![whizbang_core::capability::Query::point(1.0, 1.0).unwrap()];
        let asked = whizbang_core::capability::SegmentRequest::new(picture, point, 1).unwrap();
        drop(handles.segment().unwrap().segment(&asked));
        *steps.lock().unwrap() += 1;
        drop(handles.fill().unwrap().fill(&fill_request()));
        Ok(Produced::nothing())
    });
    let held = Capabilities::none()
        .with_segment(segmenter.clone())
        .with_fill(filler.clone());
    let offered = roster(Some(segmenter.as_ref()), Some(filler.as_ref()), None);
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    engine(world, offered, held, vec![both])
        .with_ledger(ledger)
        .with_ways(ways(&sender, table))
}

#[test]
fn a_run_that_would_be_refused_at_a_send_is_refused_at_admission_in_preparations_words_before_a_step_runs_or_anything_is_reserved()
 {
    // A call whose first step is local and whose later step sends to a recipient the
    // config does not approve for what its backend states it sends: before task B0g
    // the run was admitted, its earlier steps ran and its reservation was made, and
    // only the send was refused. Now admission asks the policy as preparation does.
    use whizbang_core::capability::Price;
    use whizbang_testkit::ledger::FakeLedger;
    let world = World::new();
    let priced = Price::at_most(250_000.0).unwrap();
    let filler = FakeFiller::new(Paint::Inverse)
        .priced(priced)
        .sending_to(recipient());
    let filler = Arc::new(filler.posting(address(&format!("{API}/v1/fill")), a_source_image()));
    let segmenter = Arc::new(FakeSegmenter::new());
    let ledger = Arc::new(FakeLedger::with_allowance(1_000_000));
    let steps = Arc::new(Mutex::new(0));
    let table = approving(&["source_images"]);
    let executor = local_then_remote(
        &world,
        filler.clone(),
        segmenter.clone(),
        ledger.clone(),
        steps.clone(),
        &table,
    );
    let call = Call::new("both");
    let prepared = executor.prepare(&call).unwrap();
    let whizbang_core::contract::Readiness::NotReady(said) = prepared.readiness().clone() else {
        panic!("preparation said it was ready: {prepared:?}");
    };
    let refused = executor.submit(&call);
    let Err(whizbang_core::contract::CallError::Refused(
        whizbang_core::contract::Refusal::NotReady { action, missing },
    )) = refused
    else {
        panic!("admission did not refuse the call: {refused:?}");
    };
    // The same words, naming the recipient and the class it is not approved for.
    assert_eq!((action.as_str(), &missing), ("both", &said));
    assert_eq!(
        missing[0].why(),
        format!("{API} (account {ACCOUNT_CUT}) isn't approved to receive pictures whizbang made")
    );
    assert_eq!(
        missing[0].classes(),
        Classes::of(&[DataClass::DerivedImages])
    );
    // No step ran, nothing was asked of the ledger, and no run was made.
    assert_eq!(*steps.lock().unwrap(), 0);
    assert_eq!((segmenter.requests(), filler.requests()), (0, 0));
    assert_eq!(ledger.asked(), 0);
    let reader = whizbang_core::store::Reader::open(&world.root(), world.fs()).unwrap();
    assert!(reader.snapshot().unwrap().runs().is_empty());
    drop((reader, executor));

    // Approved for what the backend states it sends, the same call is admitted, both
    // steps run, and its reservation is asked for.
    let table = approving(&["source_images", "derived_images"]);
    let executor = local_then_remote(
        &world,
        filler.clone(),
        segmenter.clone(),
        ledger.clone(),
        steps.clone(),
        &table,
    );
    assert_eq!(
        executor.prepare(&call).unwrap().readiness(),
        &whizbang_core::contract::Readiness::Ready
    );
    let finished = executor.submit(&call).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!(*steps.lock().unwrap(), 2);
    assert_eq!((segmenter.requests(), filler.requests()), (1, 1));
    assert_eq!(ledger.asked(), 1);
}

#[test]
fn a_call_from_inside_a_run_is_refused_at_its_admission_and_the_run_that_made_it_goes_on() {
    // A run that sends nothing itself calls one that would send where the policy does
    // not approve: the call is refused at its admission, in preparation's words, the
    // filler is never asked, and the caller is answered with the refusal.
    let world = World::new();
    let filler = Arc::new(
        FakeFiller::new(Paint::Inverse)
            .sending_to(recipient())
            .posting(address(&format!("{API}/v1/fill")), a_prompt()),
    );
    let answered = Arc::new(Mutex::new(None));
    let calls = {
        let answered = answered.clone();
        action("calls", Vec::new(), move |_, context| {
            let refused = context.executor().submit(&Call::new("asks")).err();
            *answered.lock().unwrap() = refused;
            Ok(Produced::nothing())
        })
    };
    let asks = action(
        "asks",
        vec![Requirement::new(Capability::Fill)],
        |_, context| {
            drop(context.capabilities().fill().unwrap().fill(&fill_request()));
            Ok(Produced::nothing())
        },
    );
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![calls, asks],
    )
    .with_ways(ways(&sender, &approving(&["prompts"])));
    let finished = executor.submit(&Call::new("calls")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    let refused = answered.lock().unwrap().take().unwrap();
    assert_eq!(
        refused.to_string(),
        format!(
            "asks cannot run now: it needs fill, and {API} (account {ACCOUNT_CUT}) isn't \
             approved to receive your pictures and pictures whizbang made"
        )
    );
    assert_eq!((filler.requests(), sender.requests()), (0, 0));
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.egress().len(), 0);
}
