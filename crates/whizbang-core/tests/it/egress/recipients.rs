//! The run's recipients (ADR 0019; plan 1B, task E4): each send is noted where it is
//! made, at the checked sender, and a run's `egress` list is those notes: the origin
//! that was reached and the classes of data, once for each origin, and a send that was
//! refused as refused. Against the test kit's sending fake: nothing is sent anywhere.

use std::sync::Arc;

use whizbang_core::capability::{
    Bounds, Declaration, Fault, FaultKind, FillRequest, Filler, Painted, Stage,
};
use whizbang_core::contract::record::Handed;
use whizbang_core::contract::{ModelIdentity, RefusalKind, Secrets};
use whizbang_core::egress::{
    Classes, Credential, DataClass, DispatchPolicy, NotApproved, Outgoing, Piece, Recipient,
    SendCheck, Ways,
};
use whizbang_testkit::capabilities::{FakeFiller, Paint, sends_nothing};
use whizbang_testkit::sending::FakeSender;

use super::support::{
    ACCOUNT, ACCOUNT_CUT, API, ELSEWHERE, UPSTREAM, a_prompt, account, address, approving, entry,
    holds, made_up_key, moved, ok, origin, policy, prompts, recipient, refused_at_admission,
    run_one,
};

const CLASSES: &str = "the recipient is not approved for the classes of data the request holds";
const ACCOUNT_DIFFERS: &str = "the recipient's origin is named by an approval, but not with \
                               the account the backend declares";
const UPSTREAMS_DIFFER: &str = "the recipient's origin and account are named by an approval, \
                                but not with the upstreams the backend declares";

fn ways(sender: &Arc<FakeSender>, policy: DispatchPolicy) -> Ways {
    Ways::through(sender.clone())
        .checked_by(Arc::new(SendCheck::new()))
        .under(policy)
}

/// A filler that names this recipient and sends a prompt to this address for every
/// request, going on to each address an answer points to. It states no class, so
/// admission asks only whether the recipient may receive something (plan mU, task
/// B0g), and what its pieces hold is listed, or refused, at the send.
fn remote(to_whom: Recipient, to: &str) -> Arc<FakeFiller> {
    let filler = FakeFiller::new(Paint::Inverse).sending_to(to_whom);
    let filler = filler.stating(sends_nothing);
    Arc::new(filler.posting(address(to), a_prompt()))
}

fn a_derived_image() -> Vec<Piece> {
    vec![Piece::of(DataClass::DerivedImages, vec![9; 24])]
}

/// A filler that names the recipient, sends each of these in turn through what its
/// bounds hand it, and then paints. It states no class, as [`remote`].
struct Sends {
    declaration: Declaration,
    each: Vec<(String, Vec<Piece>)>,
}

impl Filler for Sends {
    fn declaration(&self) -> &Declaration {
        &self.declaration
    }

    fn fill(&self, request: &FillRequest, bounds: &Bounds) -> Result<Painted, Fault> {
        for (to, pieces) in &self.each {
            let outgoing = Outgoing::new(address(to), pieces.clone()).unwrap();
            bounds.sender().send(&outgoing, bounds)?;
        }
        let (width, height) = (request.image().width(), request.image().height());
        let rgb = vec![0; width as usize * height as usize * 3];
        Ok(Painted::from_rgb(width, height, rgb)?)
    }
}

fn sends(each: &[(&str, Vec<Piece>)]) -> Arc<Sends> {
    let model = ModelIdentity::new("fake", "fake-filler", "1");
    Arc::new(Sends {
        declaration: Declaration::new(model, &[])
            .unwrap()
            .sending_to(recipient())
            .declaring_sends(sends_nothing),
        each: each
            .iter()
            .map(|(to, pieces)| ((*to).to_owned(), pieces.clone()))
            .collect(),
    })
}

// --- what a run lists ---------------------------------------------------------------------------

#[test]
fn a_run_that_sent_a_prompt_and_a_derived_image_to_one_recipient_lists_it_once_with_both_classes() {
    let sender = Arc::new(FakeSender::scripted(vec![ok(), ok(), ok()]));
    let filler = sends(&[
        (&format!("{API}/v1/words"), a_prompt()),
        (&format!("{API}/v1/pictures?sig=abc123"), a_derived_image()),
        (&format!("{API}/v1/words"), a_prompt()),
    ]);
    let approved = policy(&approving(&["prompts", "derived_images"]));
    let ran = run_one(filler, ways(&sender, approved), Secrets::none());
    assert_eq!(ran.fault, None);
    assert_eq!(sender.requests(), 3);
    // Three sends to one origin: one entry, with the classes of all of them.
    let both = prompts().with(DataClass::DerivedImages);
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), both, Handed::Sent)]
    );
    assert_eq!(ran.refused(), []);
    // As the record writes it, which is what `runs show` reads: the classes in the
    // record's own order, and nothing of an address but its origin.
    let written = "\"egress\":[{\"origin\":\"https://api.example.com\",\"account\":\"acct...\",\
                   \"classes\":[\"derived_images\",\"prompts\"],\"outcome\":\"sent\"}]";
    assert!(holds(&ran.bytes, written));
    assert!(!holds(&ran.store, "sig=abc123") && !holds(&ran.store, "/v1/words"));
    assert!(ran.record.outcome().lost.is_empty());
}

#[test]
fn a_run_that_a_process_left_after_it_had_sent_data_is_recovered_as_interrupted_with_egress_named_as_lost_and_an_empty_list()
 {
    use whizbang_core::contract::record::{INTERRUPTED, Lost, RunRecord, Status};
    use whizbang_core::contract::{
        Call, CallError, Capabilities, Capability, Executor, Interrupted, Opening, Produced,
        Recovery, Requirement,
    };
    use whizbang_testkit::capabilities::roster;
    use whizbang_testkit::fs_shim::{Lost as Gone, ShimFs};

    use super::support::{World, action, engine, fill_request};

    // The run sends a prompt, which is handed over, and then its process loses
    // power: nothing of its end is written, and what it noted of the send was in
    // memory alone.
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let filler = sends(&[(&format!("{API}/v1/words"), a_prompt())]);
    let world = World::new();
    let asks = {
        let fs = world.fs();
        let needs = vec![Requirement::new(Capability::Fill)];
        action("asks", needs, move |_, context| {
            let fill = context.capabilities().fill().unwrap();
            fill.fill(&fill_request()).unwrap();
            fs.crash(Gone::Unsynced);
            Ok(Produced::nothing())
        })
    };
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![asks],
    )
    .with_ways(ways(&sender, policy(&approving(&["prompts"]))));
    let left = executor.submit(&Call::new("asks"));
    assert!(matches!(left, Err(CallError::Store(_))), "{left:?}");
    assert_eq!(sender.requests(), 1, "the data was handed over");
    drop(executor);

    // The next process opens the store to write, which recovers it.
    let fs = Arc::new(ShimFs::new());
    let part: Arc<dyn whizbang_core::contract::RecoveryPart> = Arc::new(Interrupted);
    let recovery = Recovery::none().with_part(part);
    let opening = Opening::open(&world.root(), fs, recovery).unwrap();
    let store = opening.writer().unwrap();
    let generation = store.snapshot().unwrap();
    let [(_, run)] = generation.runs().iter().collect::<Vec<_>>()[..] else {
        panic!("one run was left");
    };
    let record = RunRecord::from_bytes(&store.read(&run.entries()["record"]).unwrap()).unwrap();
    // Interrupted: where its data went is not known, which the record says by
    // naming `egress` as lost. Its list is empty, and does not mean "nowhere".
    let outcome = record.outcome();
    assert_eq!(outcome.status, Status::Error);
    assert_eq!(outcome.error.as_ref().unwrap().kind, INTERRUPTED);
    assert!(outcome.lost.contains(&Lost::Egress), "{:?}", outcome.lost);
    assert_eq!(record.egress(), []);
    assert!(!holds(&record.to_bytes(), API));
}

#[test]
fn a_run_whose_request_went_on_to_an_approved_upstream_lists_it_as_reached_and_one_that_was_not_reached_is_not_listed()
 {
    // A recipient that may forward to two origins, approved with both.
    let other = "https://cdn.example.net";
    let forwards = Recipient::new(origin(API))
        .with_account(account(ACCOUNT))
        .forwarding_to(vec![origin(UPSTREAM), origin(other)])
        .unwrap();
    let approved = DispatchPolicy::none()
        .approving(forwards.clone(), prompts())
        .unwrap();
    let sender = Arc::new(FakeSender::scripted(vec![
        moved(&format!("{UPSTREAM}/put")),
        ok(),
    ]));
    let ran = run_one(
        remote(forwards, &format!("{API}/v1/fill")),
        ways(&sender, approved),
        Secrets::none(),
    );
    assert_eq!(ran.fault, None);
    assert_eq!(
        ran.went(),
        [
            entry(API, Some(ACCOUNT_CUT), prompts(), Handed::Sent),
            entry(UPSTREAM, Some(ACCOUNT_CUT), prompts(), Handed::Sent),
        ]
    );
    // The upstream that was approved and not reached is nowhere in the record.
    assert!(!holds(&ran.bytes, "cdn.example.net"));
}

#[test]
fn a_request_that_failed_at_its_second_hop_lists_the_first_which_had_the_data() {
    let second = |fault: Fault| {
        let sender = Arc::new(FakeSender::scripted(vec![
            moved(&format!("{UPSTREAM}/put")),
            Err(fault),
        ]));
        let approved = policy(&approving(&["prompts"]));
        let ran = run_one(
            remote(recipient(), &format!("{API}/v1/fill")),
            ways(&sender, approved),
            Secrets::none(),
        );
        // Both were handed the prompt.
        assert_eq!(sender.requests(), 2);
        ran
    };
    let first = entry(API, Some(ACCOUNT_CUT), prompts(), Handed::Sent);
    // The second hop says nothing left for it: the first is listed, and it alone.
    let nothing_left = Fault::new(FaultKind::Unavailable, "no route").not_sent();
    let ran = second(nothing_left.clone());
    assert_eq!(ran.fault, Some(nothing_left));
    assert_eq!(ran.went(), std::slice::from_ref(&first));
    assert_eq!(ran.refused(), []);
    // The second hop failed with no answer that settles it: the data may have left
    // for it, so it is listed too, after the first.
    let ran = second(Fault::new(FaultKind::TimedOut, "no answer").unresolved());
    assert_eq!(
        ran.fault.as_ref().map(Fault::stage),
        Some(Stage::Unresolved)
    );
    assert_eq!(
        ran.went(),
        [
            first,
            entry(UPSTREAM, Some(ACCOUNT_CUT), prompts(), Handed::Sent)
        ]
    );
}

#[test]
fn a_run_whose_only_request_was_refused_lists_the_refusal_and_nothing_as_sent() {
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    // Approved for source images, and asked to take a prompt.
    let approved = policy(&approving(&["source_images"]));
    let ran = run_one(
        remote(recipient(), &format!("{API}/v1/fill")),
        ways(&sender, approved),
        Secrets::none(),
    );
    assert_eq!(sender.requests(), 0);
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), prompts(), Handed::Refused)]
    );
    assert_eq!(
        ran.refused(),
        [(
            RefusalKind::RequestNotApproved,
            format!(
                "nothing was sent to {API}: {CLASSES} (the classes of data the request holds: \
                 prompts)"
            )
        )]
    );
    assert!(holds(&ran.bytes, "\"outcome\":\"refused\""));
    assert!(!holds(&ran.bytes, "\"outcome\":\"sent\""));
}

#[test]
fn a_local_runs_list_is_empty() {
    // A backend that names no recipient and sends nothing.
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let approved = policy(&approving(&["prompts"]));
    let local = Arc::new(FakeFiller::new(Paint::Inverse));
    let ran = run_one(local, ways(&sender, approved), Secrets::none());
    assert_eq!(ran.fault, None);
    assert_eq!(ran.went(), []);
    assert_eq!(ran.refused(), []);
    assert!(holds(&ran.bytes, "\"egress\":[]"));
    assert!(ran.record.outcome().lost.is_empty());
    assert_eq!(sender.requests(), 0);
}

#[test]
fn an_account_in_the_list_is_shown_cut_and_a_marker_credential_is_nowhere_in_the_record() {
    let key = made_up_key("E4");
    let credential = Credential::new(origin(API), "authorization", &key, &Secrets::none()).unwrap();
    let sender = Arc::new(FakeSender::scripted(vec![ok()]));
    let approved = policy(&approving(&["prompts"]));
    let ways = ways(&sender, approved)
        .with_credential(&recipient(), credential)
        .unwrap();
    let ran = run_one(
        remote(recipient(), &format!("{API}/v1/fill")),
        ways,
        Secrets::new([key.clone()]).unwrap(),
    );
    assert_eq!(ran.fault, None);
    // The credential went with the request.
    assert_eq!(
        sender.hops()[0].headers(),
        [("authorization".to_owned(), key.clone())]
    );
    assert_eq!(
        ran.went(),
        [entry(API, Some(ACCOUNT_CUT), prompts(), Handed::Sent)]
    );
    // The account is cut wherever it is written, and the credential is in no file of
    // the store, whole or by its start.
    assert!(holds(&ran.bytes, "\"account\":\"acct...\""));
    assert!(!holds(&ran.store, ACCOUNT) && !holds(&ran.store, &ACCOUNT[..8]));
    assert!(!holds(&ran.store, &key) && !holds(&ran.store, &key[..14]));
    assert!(!holds(&ran.store, "authorization"));
}

// --- why a recipient is not approved ------------------------------------------------------------

#[test]
fn a_recipient_that_is_not_the_one_approved_is_refused_in_words_that_say_which_part_differs() {
    // The config approves the origin under one account, forwarding to one upstream.
    let approved = policy(&approving(&["prompts"]));
    let under = |text: &str| Recipient::new(origin(API)).with_account(account(text));
    let to_upstream = |recipient: Recipient| recipient.forwarding_to(vec![origin(UPSTREAM)]);
    let cases: [(Recipient, &str, Option<&str>); 4] = [
        // Another account, with the approved upstream.
        (
            to_upstream(under("acct_other_0001")).unwrap(),
            ACCOUNT_DIFFERS,
            Some("acct..."),
        ),
        // No account at all.
        (
            to_upstream(Recipient::new(origin(API))).unwrap(),
            ACCOUNT_DIFFERS,
            None,
        ),
        // The approved account, with no upstream, and with one more.
        (under(ACCOUNT), UPSTREAMS_DIFFER, Some(ACCOUNT_CUT)),
        (
            under(ACCOUNT)
                .forwarding_to(vec![origin(UPSTREAM), origin(ELSEWHERE)])
                .unwrap(),
            UPSTREAMS_DIFFER,
            Some(ACCOUNT_CUT),
        ),
    ];
    for (declared, why, cut) in cases {
        // Refused at admission, which asks the policy as preparation does (plan mU,
        // task B0g), before a run is made or its backend makes the prompt it would
        // send, in preparation's words: the recipient as the engine prints it, its
        // account cut, and which part of it differs.
        let sender = Arc::new(FakeSender::scripted(vec![ok()]));
        let filler = remote(declared.clone(), &format!("{API}/v1/fill"));
        let missing = refused_at_admission(
            filler.clone(),
            ways(&sender, approved.clone()),
            Secrets::none(),
        );
        assert_eq!(missing.len(), 1, "{declared:?}");
        assert_eq!(
            missing[0].why(),
            format!("{declared:?} is not approved to receive any data: {why}"),
            "{declared:?}"
        );
        assert_eq!(missing[0].recipient(), Some(&declared));
        assert_eq!((filler.requests(), sender.requests()), (0, 0));
        // What is shown of the account is its cut, or nothing.
        match cut {
            Some(cut) => assert!(missing[0].why().contains(&format!(" as {cut}"))),
            None => assert!(!missing[0].why().contains(" as ")),
        }
        // No value is in the reason: not an account, whole or cut, and not an
        // upstream; and the account is nowhere whole.
        for value in ["acct", "uploads.example.net", "elsewhere"] {
            assert!(!why.contains(value), "{why}");
        }
        assert!(!missing[0].why().contains("acct_other_0001"));
        assert!(!missing[0].why().contains(ACCOUNT));
    }
}

#[test]
fn the_policy_says_why_a_recipient_may_not_receive_and_nothing_when_it_may() {
    let approved = policy(&approving(&["prompts"]));
    let evidence = Classes::of(&[DataClass::Evidence]);
    // Whenever it says nothing, the recipient may receive, and the other way round.
    let asked = |policy: &DispatchPolicy, recipient: &Recipient, classes: Classes| {
        let why = policy.why_not(recipient, classes);
        assert_eq!(why.is_none(), policy.may_receive(recipient, classes));
        why
    };
    assert_eq!(asked(&approved, &recipient(), prompts()), None);
    assert_eq!(asked(&approved, &recipient(), Classes::none()), None);
    // The recipient as it was approved, and a class it was not approved for.
    assert_eq!(
        asked(&approved, &recipient(), evidence),
        Some(NotApproved::Classes)
    );
    // An origin no approval names is said as the classes are: it is approved for
    // none.
    let stranger = Recipient::new(origin(ELSEWHERE));
    assert_eq!(
        asked(&approved, &stranger, prompts()),
        Some(NotApproved::Classes)
    );
    assert_eq!(
        asked(&DispatchPolicy::none(), &recipient(), prompts()),
        Some(NotApproved::Classes)
    );
    // Another account: said as the account, whatever the upstreams and the classes.
    let other = Recipient::new(origin(API)).with_account(account("acct_other_0001"));
    assert_eq!(
        asked(&approved, &other, evidence),
        Some(NotApproved::Account)
    );
    // The same account and other upstreams: said as the upstreams.
    let bare = Recipient::new(origin(API)).with_account(account(ACCOUNT));
    assert_eq!(
        asked(&approved, &bare, prompts()),
        Some(NotApproved::Upstreams)
    );
    // An origin approved under two accounts: the one with the same account is the
    // one that is compared, in whichever order they were approved.
    let both = [bare.clone(), other.clone()];
    for order in [[0, 1], [1, 0]] {
        let two = order.iter().fold(DispatchPolicy::none(), |policy, at| {
            policy.approving(both[*at].clone(), prompts()).unwrap()
        });
        assert_eq!(
            asked(&two, &recipient(), prompts()),
            Some(NotApproved::Upstreams)
        );
        assert_eq!(asked(&two, &other, prompts()), None);
    }
    // A recipient that may only be probed is one the policy names: approved for no
    // class, and another account of its origin is said as the account. The sentence
    // says the origin is named by an approval, which is true of one that may only
    // be probed, and not that it is approved, which would be read as for data.
    let probed = DispatchPolicy::none()
        .approving_probes_of(recipient())
        .unwrap();
    assert_eq!(
        asked(&probed, &recipient(), prompts()),
        Some(NotApproved::Classes)
    );
    assert_eq!(
        asked(&probed, &other, prompts()),
        Some(NotApproved::Account)
    );
    // Each is said in fixed words.
    assert_eq!(NotApproved::Classes.why(), CLASSES);
    assert_eq!(NotApproved::Account.why(), ACCOUNT_DIFFERS);
    assert_eq!(NotApproved::Upstreams.why(), UPSTREAMS_DIFFER);
}

// --- the list and its keys (plan mU, task B0a) ---------------------------------------------

#[test]
fn the_key_names_one_recipient_in_full_for_one_config_revision() {
    use whizbang_core::egress::{RecipientKey, Recipients};
    use whizbang_core::identity::Digest;

    // Two accounts at one origin, and the second again with one more upstream: three
    // recipients, each named by the config or declared by a backend.
    let first = recipient();
    let other = Recipient::new(origin(API)).with_account(account("acct_other_5512"));
    let further = other
        .clone()
        .forwarding_to(vec![origin(UPSTREAM), origin(ELSEWHERE)])
        .unwrap();
    let config = Digest::of_bytes(b"one revision");
    let named = [first.clone(), other.clone()];
    let declared = [other.clone(), further.clone()];
    let list = Recipients::of(config, &named, &declared);
    // Named first, in the config's order, then declared; one listed once.
    let listed: Vec<&Recipient> = list.iter().collect();
    assert_eq!(listed, [&first, &other, &further]);
    // Each key names its recipient whole: origin, account and upstreams.
    for recipient in [&first, &other, &further] {
        let key = list.key_of(recipient).unwrap();
        assert_eq!(key.revision(), list.revision());
        let text = key.to_string();
        assert_eq!(RecipientKey::parse(&text), Some(key));
        let found = list.find(&text).unwrap();
        assert_eq!(found, recipient);
        assert_eq!(found.account(), recipient.account());
        assert_eq!(found.upstreams(), recipient.upstreams());
    }
    let keys: Vec<String> = [&first, &other, &further]
        .iter()
        .map(|recipient| list.key_of(recipient).unwrap().to_string())
        .collect();
    assert_eq!(keys[0], format!("0@{}", list.revision()));
    assert_ne!(keys[0], keys[1], "two accounts at one origin");
    assert_ne!(keys[1], keys[2], "one more upstream");
    // A recipient the list does not hold has no key.
    let elsewhere = Recipient::new(origin(ELSEWHERE));
    assert_eq!(list.key_of(&elsewhere), None);
    // The same recipients under another revision: no key of the first names anything.
    let changed = Recipients::of(Digest::of_bytes(b"another"), &named, &declared);
    for key in &keys {
        assert_eq!(changed.find(key), None, "{key}");
    }
    // Nor does a place past the list, or a text that is no key.
    let revision = list.revision();
    for text in [
        format!("3@{revision}"),
        format!("01@{revision}"),
        format!("1@{revision}x"),
        "1".to_owned(),
        format!("-1@{revision}"),
    ] {
        assert_eq!(list.find(&text), None, "{text}");
    }
}

/// A kind that makes what the test kit's fake makes, and cannot say whom it would send to
/// before it is ready.
struct Blind(whizbang_testkit::kinds::FakeKind);

impl whizbang_core::config::Kind for Blind {
    fn name(&self) -> &str {
        "blind"
    }

    fn make(
        &self,
        table: &whizbang_core::config::Table<'_>,
    ) -> Result<whizbang_core::contract::Made, whizbang_core::config::KindRefused> {
        whizbang_core::config::Kind::make(&self.0, table)
    }
}

#[test]
fn a_key_never_names_another_recipient_when_the_env_file_changes_what_is_ready() {
    use whizbang_core::config::{Config, EnvFile, Kinds, Offers};
    use whizbang_testkit::kinds::FakeKind;

    // Two fillers, each keyed: `a` of a kind that says its recipient only once it is
    // ready, `b` of one that says it from its table. The config is the same throughout;
    // only the env file changes.
    let text = "[backends.fill]\ndefault = \"b\"\n\n\
                [backends.fill.a]\nkind = \"blind\"\nurl = \"https://a.example.org/v1\"\n\
                key_env = \"A_KEY\"\n\n\
                [backends.fill.b]\nkind = \"fake\"\nurl = \"https://b.example.org/v1\"\n\
                key_env = \"B_KEY\"\n\n\
                [backends.fill.c]\nkind = \"fake\"\nurl = \"https://c.example.org/v1\"\n\
                key_env = \"C_KEY\"\n";
    let mut kinds = Kinds::new();
    kinds.register(Arc::new(FakeKind::new("fake"))).unwrap();
    kinds
        .register(Arc::new(Blind(FakeKind::new("blind"))))
        .unwrap();
    let listed = |env: &str| {
        let env = EnvFile::parse(env.as_bytes()).unwrap();
        let config = Config::parse(text.as_bytes(), &env.secrets()).unwrap();
        let credentials = env.credentials(&config).unwrap();
        let offers = Offers::of(&config, &credentials, &kinds).unwrap();
        (config.digest(), offers.listed(&config))
    };
    let made_up = made_up_key("-env");
    let b = Recipient::at("https://b.example.org", &Secrets::none()).unwrap();
    let c = Recipient::at("https://c.example.org", &Secrets::none()).unwrap();
    // Only `b` keyed: `c`, not ready for want of its key, is listed all the same, by
    // what its kind reads of its table; `a`'s kind cannot say, so it is not.
    let (digest, before) = listed(&format!("B_KEY={made_up}\n"));
    assert_eq!(before.iter().collect::<Vec<_>>(), [&b, &c]);
    // Every key: `a` keyed too adds its recipient first, under the same config digest.
    let (same, after) = listed(&format!(
        "A_KEY={made_up}\nB_KEY={made_up}\nC_KEY={made_up}\n"
    ));
    assert_eq!(digest, same, "the env file is not in the config's digest");
    let a = Recipient::at("https://a.example.org", &Secrets::none()).unwrap();
    assert_eq!(after.iter().collect::<Vec<_>>(), [&a, &b, &c]);
    assert_ne!(before.revision(), after.revision());
    // A key of the first list names nothing in the second, or the same recipient:
    // never another.
    for recipient in [&b, &c] {
        let key = before.key_of(recipient).unwrap().to_string();
        let found = after.find(&key);
        assert!(
            found.is_none() || found == Some(recipient),
            "{key}: {found:?}"
        );
        assert_eq!(found, None, "{key}");
    }
    // The same env file again makes the same list, and its keys still hold.
    let (_, again) = listed(&format!("B_KEY={made_up}\n"));
    let key = before.key_of(&c).unwrap().to_string();
    assert_eq!(again.find(&key), Some(&c));
}
