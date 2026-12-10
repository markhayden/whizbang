//! A run's place for facts (ADR 0013, "A run's place for facts"): a setting, a paid
//! request, a refusal of a request and where data went are noted from outside the
//! executor while a run executes, and written in its record when it ends.

use std::sync::{Arc, Mutex};

use whizbang_core::capability::Price;
use whizbang_core::contract::record::{
    EGRESS_LIMIT, Handed, PAID_LIMIT, Paid, REFUSALS_LIMIT, SETTINGS_LIMIT, Status,
};
use whizbang_core::contract::{
    Answer, Call, Cancellation, Capabilities, Capability, Context, Executor, Failure, Produced,
    RECORD_MAX_BYTES, RefusalKind, Request, Requirement, RunFacts, Secrets, Value,
};
use whizbang_core::egress::{Account, Classes, DataClass, Origin};
use whizbang_testkit::capabilities::{FakeFiller, Paint, roster};

use whizbang_core::artifact::ArtifactType;
use whizbang_core::contract::{Action, ActionDescriptor, Count, Kind, OutputPort, PreparedCall};
use whizbang_testkit::threads;

use super::asked::{Scripted, action, engine, fill_request, stored};
use super::commit::{World, held};
use super::redact::made_up_key;
use crate::artifact::support::{line_by, on};

fn origin(address: &str) -> Origin {
    Origin::of(address, &Secrets::none()).unwrap()
}

fn account(text: &str) -> Account {
    Account::new(text, &Secrets::none()).unwrap()
}

fn prompts() -> Classes {
    Classes::of(&[DataClass::Prompts])
}

/// A filler that states a bound of 500 and reports a charge of 120 with each answer.
fn filler() -> Arc<FakeFiller> {
    let price = Price::at_most(500.0).unwrap();
    Arc::new(FakeFiller::new(Paint::Inverse).priced(price).charging(120))
}

/// An action of this name that needs a filler and may hand back any number of
/// locations at `bulk`.
fn returning(
    name: &str,
    body: impl Fn(&PreparedCall, &Context) -> Result<Produced, Failure> + Send + Sync + 'static,
) -> Arc<dyn Action> {
    let draft = ActionDescriptor::draft(name, "1.0.0", Kind::Primitive, "A test action.")
        .needs(Requirement::new(Capability::Fill))
        .output(OutputPort::counted(
            "bulk",
            ArtifactType::Location,
            "Any number of locations.",
            Count::between(0, 1000),
        ));
    Arc::new(Scripted(draft.build().unwrap(), Box::new(body)))
}

/// One fact of each kind, noted as another module would note it. Each is taken.
fn note_one_of_each(context: &Context) {
    let facts = context.facts();
    assert!(facts.setting("backends.fill.model", &Value::text("bria-erase")));
    assert!(facts.paid(Paid::answered(0, 500, 120).unwrap()));
    let to = origin("https://api.example.com/v1");
    let who = account("acct_4f8a1c9e77");
    assert!(facts.went(&to, Some(&who), prompts(), Handed::Sent));
    assert!(facts.refused(
        RefusalKind::RequestNotApproved,
        "the recipient is not approved for source images"
    ));
}

#[test]
fn a_fact_of_each_kind_noted_inside_a_run_is_in_its_record_however_the_run_ended() {
    for how in ["completes", "fails", "is cancelled", "panics"] {
        let world = World::new();
        let filler = filler();
        let signal = Cancellation::new();
        let notes = {
            let signal = signal.clone();
            let needs = vec![Requirement::new(Capability::Fill)];
            action("notes", needs, move |_, context| {
                let fill = context.capabilities().fill().unwrap();
                fill.fill(&fill_request()).unwrap();
                note_one_of_each(context);
                match how {
                    "fails" => Err(Failure::error("made", "the test failed it")),
                    "is cancelled" => {
                        signal.cancel();
                        Ok(Produced::nothing())
                    }
                    "panics" => panic!("the test panicked it"),
                    _ => Ok(Produced::nothing()),
                }
            })
        };
        let executor = engine(
            &world,
            roster(None, Some(filler.as_ref()), None),
            Capabilities::none().with_fill(filler.clone()),
            vec![notes],
        );
        let request = Request::new(Call::new("notes")).cancelled_by(signal);
        let Ok(Answer::Ran(finished)) = executor.request(&request) else {
            panic!("{how}: the request did not run");
        };
        let (record, _) = stored(&world, finished.run());
        let status = match how {
            "completes" => Status::Completed,
            "is cancelled" => Status::Cancelled,
            _ => Status::Error,
        };
        assert_eq!(record.outcome().status, status, "{how}");
        let settings = &record.asked().settings;
        assert_eq!(settings.len(), 1, "{how}");
        assert_eq!(settings[0].name(), "backends.fill.model", "{how}");
        let paid = &record.spend().requests;
        assert_eq!(paid.len(), 1, "{how}");
        assert_eq!(
            (
                paid[0].request(),
                paid[0].reserved_micros(),
                paid[0].settled_micros()
            ),
            (0, 500, 120),
            "{how}"
        );
        let went = record.egress();
        assert_eq!(went.len(), 1, "{how}");
        assert_eq!(
            (
                went[0].origin(),
                went[0].account(),
                went[0].classes(),
                went[0].outcome()
            ),
            (
                "https://api.example.com",
                Some("acct..."),
                prompts(),
                Handed::Sent
            ),
            "{how}"
        );
        let refusals = &record.outcome().refusals;
        assert_eq!(refusals.len(), 1, "{how}");
        assert_eq!(
            (refusals[0].action(), refusals[0].kind()),
            (None, RefusalKind::RequestNotApproved),
            "{how}"
        );
        assert!(record.outcome().lost.is_empty(), "{how}");
    }
}

#[test]
fn a_refusal_of_a_request_is_in_the_runs_refusals_within_their_bound() {
    // The action catches each refusal and completes: 300 of them, of which a record
    // lists 256 and counts the rest, as it does for refused calls (ADR 0008).
    let world = World::new();
    let notes = action("notes", Vec::new(), |_, context| {
        for at in 0..300 {
            let why = format!("request {at} has no bound");
            assert!(context.facts().refused(RefusalKind::RequestNoBound, &why));
        }
        // A kind that is of a call is not one a request is refused with.
        assert!(!context.facts().refused(RefusalKind::NotReady, "not ready"));
        Ok(Produced::nothing())
    });
    let executor = engine(
        &world,
        roster(None, None, None),
        Capabilities::none(),
        vec![notes],
    );
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.outcome().status, Status::Completed);
    let refusals = &record.outcome().refusals;
    assert_eq!(refusals.len(), REFUSALS_LIMIT);
    assert_eq!(
        record.outcome().refusals_omitted,
        300 - REFUSALS_LIMIT as u64
    );
    assert_eq!(refusals[0].why(), "request 0 has no bound");
    assert_eq!(refusals[255].why(), "request 255 has no bound");
    assert!(
        refusals
            .iter()
            .all(|r| r.kind() == RefusalKind::RequestNoBound)
    );
}

#[test]
fn an_origin_that_holds_a_secret_is_not_listed_and_refused_sends_take_half_the_list() {
    let world = World::new();
    let host = "keyhost-0123456789abcdef.example.com";
    let seen: Arc<Mutex<Vec<bool>>> = Arc::default();
    let notes = {
        let seen = seen.clone();
        action("notes", Vec::new(), move |_, context| {
            let facts = context.facts();
            // An origin is written whole: one that holds a secret is not taken,
            // sent or refused.
            let secret = origin(&format!("https://{host}"));
            let mut taken = vec![
                facts.went(&secret, None, prompts(), Handed::Sent),
                facts.went(&secret, None, prompts(), Handed::Refused),
            ];
            // Of 65 refused sends, each to another origin, 64 are taken; one that is
            // listed already still gains classes; and a send is taken after them.
            for at in 0..65 {
                let to = origin(&format!("https://host-{at}.example.org"));
                taken.push(facts.went(&to, None, prompts(), Handed::Refused));
            }
            let first = origin("https://host-0.example.org");
            taken.push(facts.went(&first, None, Classes::all(), Handed::Refused));
            taken.push(facts.went(&first, None, prompts(), Handed::Sent));
            seen.lock().unwrap().extend(taken);
            Ok(Produced::nothing())
        })
    };
    let executor = engine(
        &world,
        roster(None, None, None),
        Capabilities::none(),
        vec![notes],
    )
    .with_secrets(Secrets::new([host.to_owned()]).unwrap());
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let mut expected = vec![false, false];
    expected.extend([true; 64]);
    expected.extend([false, true, true]);
    assert_eq!(*seen.lock().unwrap(), expected);
    let (record, names) = stored(&world, finished.run());
    assert_eq!(record.egress().len(), 65);
    assert_eq!(record.egress()[0].classes(), Classes::all());
    let written = String::from_utf8(names["record"].clone()).unwrap();
    assert!(!written.contains("keyhost"), "{written}");
}

#[test]
fn an_account_and_a_settings_value_are_redacted_when_they_are_noted() {
    let world = World::new();
    let key = made_up_key("Z");
    let seen: Arc<Mutex<Vec<bool>>> = Arc::default();
    let notes = {
        let (key, seen) = (key.clone(), seen.clone());
        action("notes", Vec::new(), move |_, context| {
            let facts = context.facts();
            let to = origin("https://api.example.com");
            let holding = account(&format!("acct_{key}"));
            let taken = [
                facts.setting("backends.fill.note", &Value::text(&format!("see {key}"))),
                // A name is written as it is: one that holds the key is not taken.
                facts.setting(&format!("backends.{key}"), &Value::Integer(1)),
                facts.went(&to, Some(&holding), prompts(), Handed::Sent),
                facts.refused(
                    RefusalKind::RequestNoBound,
                    &format!("the key {key} was used"),
                ),
            ];
            seen.lock().unwrap().extend(taken);
            Ok(Produced::nothing())
        })
    };
    let executor = engine(
        &world,
        roster(None, None, None),
        Capabilities::none(),
        vec![notes],
    )
    .with_secrets(Secrets::new([key.clone()]).unwrap());
    let finished = executor.submit(&Call::new("notes")).unwrap();
    assert_eq!(*seen.lock().unwrap(), [true, false, true, true]);
    let (record, names) = stored(&world, finished.run());
    let written = String::from_utf8(names["record"].clone()).unwrap();
    assert!(
        !written.contains(&key) && !written.contains(&key[..12]),
        "{written}"
    );
    assert!(written.contains(r#"{"name":"backends.fill.note","value":{"text":"see [redacted]"}}"#));
    assert_eq!(record.asked().settings.len(), 1);
    // The account held the key: the entry says where the data went and names none.
    assert_eq!(record.egress()[0].account(), None);
    assert_eq!(
        record.outcome().refusals[0].why(),
        "the key [redacted] was used"
    );
}

#[test]
fn a_note_made_after_the_runs_end_began_is_dropped_and_changes_no_record() {
    let world = World::new();
    let kept: Arc<Mutex<Option<RunFacts>>> = Arc::default();
    let notes = {
        let kept = kept.clone();
        action("notes", Vec::new(), move |_, context| {
            assert!(context.facts().setting("during", &Value::Integer(1)));
            *kept.lock().unwrap() = Some(context.facts().clone());
            Ok(Produced::nothing())
        })
    };
    let executor = engine(
        &world,
        roster(None, None, None),
        Capabilities::none(),
        vec![notes],
    );
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let (_, before) = stored(&world, finished.run());
    // The run is over, and something still holds its place for facts.
    let late = kept.lock().unwrap().clone().unwrap();
    let to = origin("https://api.example.com");
    assert!(!late.setting("after", &Value::Integer(2)));
    assert!(!late.paid(Paid::not_sent(0, 1).unwrap()));
    assert!(!late.went(&to, None, prompts(), Handed::Sent));
    assert!(!late.refused(RefusalKind::RequestNoBound, "too late"));
    let (record, after) = stored(&world, finished.run());
    assert_eq!(before, after);
    let names: Vec<&str> = record.asked().settings.iter().map(|s| s.name()).collect();
    assert_eq!(names, ["during"]);
    assert!(record.outcome().refusals.is_empty() && record.egress().is_empty());
}

/// An action that sends `requests` fills and notes as many facts as a record lists of
/// each kind, and one more of each, which is not taken.
fn fills_every_list(requests: usize) -> Arc<dyn whizbang_core::contract::Action> {
    action(
        "fills",
        vec![Requirement::new(Capability::Fill)],
        move |_, context| {
            let (facts, fill) = (context.facts(), context.capabilities().fill().unwrap());
            let text = Value::text(&"\u{1}".repeat(256));
            for at in 0..SETTINGS_LIMIT {
                let name = format!("{at:03}{}", "n".repeat(125));
                assert!(facts.setting(&name, &text), "{at}");
            }
            assert!(!facts.setting("one-more", &text));
            for at in 0..requests {
                fill.fill(&fill_request()).unwrap();
                assert!(
                    facts.paid(Paid::unresolved(at, u64::MAX - 1).unwrap()),
                    "{at}"
                );
            }
            let label = "a".repeat(63);
            let host = |at: usize| format!("{label}.{label}.{label}.{at:03}{}", "b".repeat(58));
            // Half the list is all that refused sends may take, and what was sent
            // may take all that is left.
            for at in 0..EGRESS_LIMIT {
                let to = origin(&format!("https://{}:65535", host(at)));
                let outcome = if at < EGRESS_LIMIT / 2 {
                    Handed::Refused
                } else {
                    Handed::Sent
                };
                assert!(facts.went(&to, None, Classes::all(), outcome), "{at}");
            }
            let more = origin(&format!("https://{}:65535", host(EGRESS_LIMIT)));
            assert!(!facts.went(&more, None, Classes::all(), Handed::Refused));
            assert!(!facts.went(&more, None, Classes::all(), Handed::Sent));
            Ok(Produced::nothing())
        },
    )
}

#[test]
fn a_run_that_fills_every_new_list_to_its_bound_has_a_record_under_the_limit() {
    let world = World::new();
    let filler = Arc::new(FakeFiller::new(Paint::Inverse));
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![fills_every_list(PAID_LIMIT)],
    );
    let finished = executor.submit(&Call::new("fills")).unwrap();
    // `stored` reads the record back, holds it to the schema and to the real limit.
    let (record, names) = stored(&world, finished.run());
    assert_eq!(record.outcome().status, Status::Completed);
    assert_eq!(record.asked().settings.len(), SETTINGS_LIMIT);
    assert_eq!(record.spend().requests.len(), PAID_LIMIT);
    assert_eq!(record.models().len(), PAID_LIMIT);
    assert_eq!(record.egress().len(), EGRESS_LIMIT);
    let bytes = names["record"].len() as u64;
    assert!((500_000..900_000).contains(&bytes), "{bytes}");
    assert!(bytes < RECORD_MAX_BYTES / 4);
}

#[test]
fn with_the_limit_set_low_a_run_whose_facts_take_its_record_over_ends_as_an_error_that_lists_none()
{
    // The limit is lowered through the executor's seam for tests. A record that would
    // be over it is not written as it is: the run ends as an error of the type
    // `record`, with a record that leaves out the requests and what was noted, says
    // how many there were of each, and is read back.
    let world = World::new();
    let filler = Arc::new(FakeFiller::new(Paint::Inverse));
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![fills_every_list(2)],
    )
    .with_record_limit(20_000);
    let finished = executor.submit(&Call::new("fills")).unwrap();
    let (record, names) = stored(&world, finished.run());
    assert!(names["record"].len() < 20_000, "{}", names["record"].len());
    assert_eq!(record.outcome().status, Status::Error);
    let error = record.outcome().error.as_ref().unwrap();
    assert_eq!(error.kind, "record");
    assert!(
        error.message.starts_with(
            "the run sent 2 capability requests, and what was noted of it is 96 settings, 2 \
             paid requests and 128 entries of where data went"
        ) && error
            .message
            .ends_with(", so none of them is listed in this record"),
        "{}",
        error.message
    );
    assert!(record.asked().settings.is_empty() && record.egress().is_empty());
    assert!(record.spend().requests.is_empty() && record.models().is_empty());
}

#[test]
fn paid_requests_settled_out_of_order_are_all_listed_in_the_order_they_were_sent() {
    // Requests are settled as their answers come, which need not be the order they
    // were sent in. Whatever order they are noted in, none is lost: the record lists
    // each, in the order of the requests. One noted twice is noted once.
    let world = World::new();
    let filler = filler();
    let notes = action(
        "notes",
        vec![Requirement::new(Capability::Fill)],
        |_, context| {
            let (facts, fill) = (context.facts(), context.capabilities().fill().unwrap());
            for _ in 0..3 {
                fill.fill(&fill_request()).unwrap();
            }
            assert!(facts.paid(Paid::answered(2, 500, 300).unwrap()));
            assert!(facts.paid(Paid::answered(0, 500, 100).unwrap()));
            assert!(facts.paid(Paid::unresolved(1, 500).unwrap()));
            assert!(!facts.paid(Paid::answered(1, 500, 1).unwrap()));
            Ok(Produced::nothing())
        },
    );
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![notes],
    );
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.outcome().status, Status::Completed);
    let listed: Vec<(u64, u64)> = record
        .spend()
        .requests
        .iter()
        .map(|paid| (paid.request(), paid.settled_micros()))
        .collect();
    assert_eq!(listed, [(0, 100), (1, 500), (2, 300)]);
}

#[test]
fn a_paid_request_noted_for_a_request_the_run_did_not_send_ends_the_run_as_an_error_that_says_so() {
    // A record lists a paid request only for a request it lists. One that was noted
    // for a request the run never sent cannot be written, and is not dropped in
    // silence, which would be a record that says less was spent: the run ends as an
    // error that says so, whatever its action handed back.
    let world = World::new();
    let filler = filler();
    let notes = returning("notes", |_, context| {
        let (facts, fill) = (context.facts(), context.capabilities().fill().unwrap());
        fill.fill(&fill_request()).unwrap();
        assert!(facts.paid(Paid::answered(0, 500, 120).unwrap()));
        // The run sent one request, which is request 0: there is no request 1,
        // the first place past those it sent.
        assert!(facts.paid(Paid::answered(1, 500, 400).unwrap()));
        Ok(Produced::nothing().with("bulk", line_by(on("photo"), "notes")))
    });
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![notes],
    );
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.outcome().status, Status::Error);
    let error = record.outcome().error.as_ref().unwrap();
    assert_eq!(error.kind, "record");
    assert_eq!(
        error.message,
        "what a request cost was noted for request 1, and the run sent 1 capability \
         requests: a record lists what a request cost only for a request it lists, so 1 \
         of the 2 that were noted is not in this record"
    );
    // What could be written is written: the request the run did send.
    let listed: Vec<u64> = record
        .spend()
        .requests
        .iter()
        .map(|p| p.request())
        .collect();
    assert_eq!(listed, [0]);
    assert_eq!(record.models().len(), 1);
    // And the run committed nothing: the location its action handed back is neither
    // in the record nor in the store.
    assert!(record.outputs().is_empty());
    let after = held(&world.root(), world.fs.clone());
    assert!(after.outputs.is_empty() && !after.place);
}

/// An action that sends one fill, notes one fact of each kind, and hands back 200
/// locations; with `heavy`, it also notes 95 more settings, each of the longest text.
fn pays_and_returns_many(heavy: bool) -> Arc<dyn Action> {
    returning("pays", move |_, context| {
        let fill = context.capabilities().fill().unwrap();
        fill.fill(&fill_request()).unwrap();
        note_one_of_each(context);
        let text = Value::text(&"\u{1}".repeat(256));
        for at in 0..if heavy { SETTINGS_LIMIT - 1 } else { 0 } {
            assert!(context.facts().setting(&format!("s{at:03}"), &text), "{at}");
        }
        let mut produced = Produced::nothing();
        for _ in 0..200 {
            produced = produced.with("bulk", line_by(on("photo"), "pays"));
        }
        Ok(produced)
    })
}

#[test]
fn a_run_whose_outputs_take_its_record_over_the_limit_still_lists_what_it_paid_and_sent() {
    // The outputs are what takes the record over the limit, which is lowered here
    // through the executor's seam for tests. They are not committed and not listed.
    // What the run sent, what it paid and where its data went are not the outputs:
    // without the outputs the record is under the limit, and it lists them all. A run
    // that paid never has a record that says nothing was spent because it handed
    // back too much.
    let world = World::new();
    let filler = filler();
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![pays_and_returns_many(false)],
    )
    .with_record_limit(10_000);
    let finished = executor.submit(&Call::new("pays")).unwrap();
    let (record, names) = stored(&world, finished.run());
    assert!(names["record"].len() < 10_000, "{}", names["record"].len());
    assert_eq!(record.outcome().status, Status::Error);
    let error = record.outcome().error.as_ref().unwrap();
    assert_eq!(error.kind, "output");
    assert!(
        error
            .message
            .starts_with("the action handed back 200 artifacts, and"),
        "{}",
        error.message
    );
    assert!(record.outputs().is_empty());
    let after = held(&world.root(), world.fs.clone());
    assert!(after.outputs.is_empty() && !after.place);
    // All of it is there.
    assert_eq!(record.models().len(), 1);
    assert_eq!(record.time().durations.len(), 1);
    assert_eq!(record.asked().settings.len(), 1);
    let paid = &record.spend().requests;
    assert_eq!(paid.len(), 1);
    assert_eq!((paid[0].request(), paid[0].settled_micros()), (0, 120));
    assert_eq!(record.egress().len(), 1);
    assert_eq!(record.egress()[0].outcome(), Handed::Sent);
    assert_eq!(record.outcome().refusals.len(), 1);
}

#[test]
fn a_record_still_over_the_limit_without_its_outputs_says_what_was_noted_and_that_none_is_listed() {
    // The second stage, which only the lowered limit reaches: with the outputs gone
    // the record is still over, so the requests and what was noted are left out too.
    // The record then says so, with the counts of each, and that none of them is
    // listed: this is the one case where an ordinary error's lists are empty though
    // things were noted (ADR 0013).
    let world = World::new();
    let filler = filler();
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![pays_and_returns_many(true)],
    )
    .with_record_limit(20_000);
    let finished = executor.submit(&Call::new("pays")).unwrap();
    let (record, names) = stored(&world, finished.run());
    assert!(names["record"].len() < 20_000, "{}", names["record"].len());
    assert_eq!(record.outcome().status, Status::Error);
    let error = record.outcome().error.as_ref().unwrap();
    assert_eq!(error.kind, "record");
    let (start, end) = (
        "the action handed back 200 artifacts, which are not committed; the run sent 1 \
         capability requests, and what was noted of it is 96 settings, 1 paid requests \
         and 1 entries of where data went: the record that lists them would be ",
        " bytes, and a record is at most 20000 bytes, so none of them is listed in this \
         record",
    );
    assert!(
        error.message.starts_with(start) && error.message.ends_with(end),
        "{}",
        error.message
    );
    assert!(record.outputs().is_empty() && record.models().is_empty());
    assert!(record.asked().settings.is_empty() && record.egress().is_empty());
    assert!(record.spend().requests.is_empty());
    let after = held(&world.root(), world.fs.clone());
    assert!(after.outputs.is_empty() && !after.place);
}

#[test]
fn a_record_over_the_limit_without_its_outputs_still_says_the_run_it_continues_and_its_job() {
    // The second stage leaves out what was noted of the run, and keeps what the door
    // checked of the request: the run it continues and where its check took its job
    // from (the review of plan mU, task B0c). Without them a continued run would read
    // as a fresh one.
    use whizbang_core::contract::record::{Continued, ContinuedCase, JobSource};
    let world = World::new();
    let filler = filler();
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![pays_and_returns_many(true)],
    )
    .with_record_limit(20_000);
    let continued = Continued {
        run: "1001-1".to_owned(),
        step: "fill".to_owned(),
        case: ContinuedCase::Failed,
    };
    let source = JobSource::Run {
        run: "1001-2".to_owned(),
    };
    let request = Request::new(Call::new("pays"))
        .continuing(continued.clone())
        .job_from(source.clone());
    let Answer::Ran(finished) = executor.request(&request).unwrap() else {
        panic!("the request did not run");
    };
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.outcome().error.as_ref().unwrap().kind, "record");
    assert!(record.asked().settings.is_empty() && record.egress().is_empty());
    assert_eq!(record.continued(), Some(&continued));
    assert_eq!(record.job_of(), Some(&source));
    // What a stopped run asks to be held outside runs, which no record lists, is kept too.
    let mut noted = whizbang_core::contract::record::Facts::none();
    assert!(noted.keep_outside("mask-0".to_owned()) && noted.continued(continued.clone()));
    let kept = noted.without_what_was_noted();
    assert_eq!(kept.kept_outside(), ["mask-0".to_owned()]);
    assert_eq!(kept.counts(), (0, 0, 0));
}

#[test]
fn a_clone_that_notes_from_another_thread_while_the_run_ends_is_in_the_record_or_was_answered_no() {
    // Another module holds a clone of the run's place and notes from its own thread
    // while the run ends. Each note answers yes or no. The record holds exactly the
    // notes that were answered yes, and once one was answered no, every one after
    // is. Nothing here sleeps: the action comes back once the thread has had its
    // first yes, and the thread goes on until its first no.
    let world = World::new();
    type Noting = std::thread::JoinHandle<(u64, u64)>;
    let noting: Arc<Mutex<Option<Noting>>> = Arc::default();
    let notes = {
        let noting = noting.clone();
        action("notes", Vec::new(), move |_, context| {
            let facts = context.facts().clone();
            let (first, had_first) = std::sync::mpsc::channel();
            // One thread, joined below once the run is over.
            let thread = threads::spawn(move || {
                let (mut yes, mut after) = (0_u64, 0_u64);
                // A bound far past what the end of a run takes: reaching it fails
                // the test, which then finds no answer of no.
                for at in 0..50_000_000_u64 {
                    if !facts.refused(RefusalKind::RequestNoBound, "no bound") {
                        // After the first no, sixteen more of two kinds: each is a no.
                        for _ in 0..16 {
                            let taken = facts.refused(RefusalKind::RequestNoBound, "late")
                                || facts.setting("late", &Value::Integer(1));
                            after += u64::from(taken);
                        }
                        break;
                    }
                    yes += 1;
                    if at == 0 {
                        first.send(()).unwrap();
                    }
                }
                (yes, after)
            });
            had_first.recv().unwrap();
            *noting.lock().unwrap() = Some(thread);
            Ok(Produced::nothing())
        })
    };
    let executor = engine(
        &world,
        roster(None, None, None),
        Capabilities::none(),
        vec![notes],
    );
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let thread = noting.lock().unwrap().take().unwrap();
    let (yes, after) = thread.join().unwrap();
    assert!((1..50_000_000).contains(&yes), "{yes}");
    assert_eq!(after, 0, "a note was taken after one was answered no");
    let (record, _) = stored(&world, finished.run());
    let outcome = record.outcome();
    assert_eq!(outcome.status, Status::Completed);
    assert_eq!(
        outcome.refusals.len() as u64 + outcome.refusals_omitted,
        yes
    );
    assert!(record.asked().settings.is_empty());
}

#[test]
fn a_note_of_a_send_that_is_taken_back_leaves_an_entry_noted_before_it_with_its_own_classes() {
    // The run notes `sent` for an origin and an account itself, for prompts. A send
    // to the same origin under the same account, of a source image, is then noted
    // before it is handed over, fails with nothing sent, and its note is taken
    // back. The entry is still listed, with the classes of the first note alone.
    use whizbang_core::capability::{Fault, FaultKind};
    use whizbang_core::egress::{Address, DispatchPolicy, Piece, Recipient, Ways};
    use whizbang_testkit::sending::{FakeCheck, FakeSender};
    let world = World::new();
    let at = origin("https://api.example.com");
    let who = account("acct_4f8a1c9e77");
    let recipient = Recipient::new(at.clone()).with_account(who.clone());
    // What a filler states it sends: its picture, and its mask. Admission asks the
    // policy for both (plan mU, task B0g); this one sends its picture alone.
    let images = Classes::of(&[DataClass::SourceImages, DataClass::DerivedImages]);
    let to = Address::of("https://api.example.com/v1", &Secrets::none()).unwrap();
    let piece = vec![Piece::of(DataClass::SourceImages, b"pixels".to_vec())];
    let filler = FakeFiller::new(Paint::Inverse).sending_to(recipient.clone());
    let filler = Arc::new(filler.posting(to, piece));
    let fault = Fault::new(FaultKind::Unavailable, "the test failed it").not_sent();
    let sender = Arc::new(FakeSender::scripted(vec![Err(fault)]));
    let policy = DispatchPolicy::none().approving(recipient, images).unwrap();
    let ways = Ways::through(sender.clone())
        .checked_by(Arc::new(FakeCheck::approving()))
        .under(policy);
    let asks = {
        let (at, who) = (at.clone(), who.clone());
        let needs = vec![Requirement::new(Capability::Fill)];
        action("asks", needs, move |_, context| {
            assert!(
                context
                    .facts()
                    .went(&at, Some(&who), prompts(), Handed::Sent)
            );
            let fill = context.capabilities().fill().unwrap();
            fill.fill(&fill_request()).unwrap_err();
            Ok(Produced::nothing())
        })
    };
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![asks],
    )
    .with_ways(ways);
    let finished = executor.submit(&Call::new("asks")).unwrap();
    assert_eq!(sender.requests(), 1);
    let (record, _) = stored(&world, finished.run());
    assert_eq!(record.egress().len(), 1);
    let went = &record.egress()[0];
    assert_eq!(went.origin(), "https://api.example.com");
    assert_eq!(went.outcome(), Handed::Sent);
    assert_eq!(went.classes(), prompts());
}

// --- a panic in the executor's own code keeps what was noted (plan m6, task S1, item 2) -------

/// A hook that panics the first time a run of this action is at this place of its end.
fn panics_once(
    action: &'static str,
    place: whizbang_core::contract::PanicAt,
) -> whizbang_core::contract::PanicHook {
    let panicked = std::sync::atomic::AtomicBool::new(false);
    Arc::new(move |of: &str, at| {
        let first = || !panicked.swap(true, std::sync::atomic::Ordering::SeqCst);
        if of == action && at == place && first() {
            panic!("an injected panic of the executor's code at {at:?}");
        }
    })
}

fn is_panicked(record: &whizbang_core::contract::record::RunRecord) -> bool {
    let error = record.outcome().error.as_ref();
    error.is_some_and(|error| error.kind == whizbang_core::contract::PANICKED_KIND)
}

#[test]
fn a_panic_while_a_child_runs_and_a_paid_request_is_out_ends_the_run_once_both_are_over_keeping_its_facts()
 {
    use whizbang_core::contract::{PanicAt, RunState};
    use whizbang_testkit::barrier::Barriers;
    // The action starts a child that runs until it is cancelled, sends a paid request
    // the filler holds, notes the request, and comes back; the executor's own code
    // panics there, with both still out. The run is not ended while they are: the child
    // is cancelled and ends, the request is let go, and only then does the run end, as
    // `panicked`, with the request it noted in its record.
    let world = World::new();
    let barriers = Barriers::new();
    let price = Price::at_most(500.0).unwrap();
    let filler = Arc::new(
        FakeFiller::new(Paint::Inverse)
            .priced(price)
            .stopping_at(&barriers, "fill"),
    );
    let child = action("child", vec![], |_, context| {
        while !context.cancellation().is_cancelled() {
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        Ok(Produced::nothing())
    });
    let sends = {
        let barriers = barriers.clone();
        action(
            "sends",
            vec![Requirement::new(Capability::Fill)],
            move |_, context| {
                let started = context.executor().start(&Request::new(Call::new("child")));
                assert!(matches!(started, Ok(Answer::Started(_))), "{started:?}");
                let fill = context.capabilities().fill().unwrap().clone();
                threads::spawn(move || drop(fill.fill(&fill_request())));
                barriers.arrived("fill", 1);
                assert!(context.facts().paid(Paid::unresolved(0, 500).unwrap()));
                context
                    .diagnostics()
                    .write("before-the-panic", b"kept")
                    .unwrap();
                Ok(Produced::nothing())
            },
        )
    };
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![sends, child],
    )
    .with_panic_at(panics_once("sends", PanicAt::ActionBack));
    let Ok(Answer::Started(run)) = executor.start(&Request::new(Call::new("sends"))) else {
        panic!("not started");
    };
    // Held open by the request; the child, cancelled by the panic, is over.
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(20);
    while executor
        .held_open(&run)
        .is_none_or(|held| held.children > 0)
    {
        assert!(
            std::time::Instant::now() < deadline,
            "never held by the request alone"
        );
        std::thread::sleep(std::time::Duration::from_millis(2));
    }
    assert_eq!(
        executor.status(&run).unwrap().state(),
        &RunState::NotEnded { here: true }
    );
    barriers.release("fill");
    let waited = executor.wait(&run).unwrap();
    let RunState::Ended(outcome) = waited.state() else {
        panic!("{:?}", waited.state());
    };
    assert!(
        matches!(outcome, whizbang_core::contract::Outcome::Error { .. }),
        "{outcome:?}"
    );
    let (record, diagnostics) = stored(&world, &run);
    assert!(is_panicked(&record), "{:?}", record.outcome());
    let listed: Vec<(u64, u64)> = (record.spend().requests.iter())
        .map(|paid| (paid.request(), paid.unresolved_micros()))
        .collect();
    assert_eq!(listed, [(0, 500)]);
    assert_eq!(diagnostics["diagnostics/before-the-panic"], b"kept");
    assert_eq!(filler.requests(), 1);
    assert_eq!(executor.on_threads(), 0);
}

#[test]
fn a_panic_once_its_end_is_being_made_ends_the_run_as_panicked_with_what_it_noted_and_kept() {
    use whizbang_core::contract::PanicAt;
    // What the run kept and what was noted of it were taken for its end when the panic
    // came: its end made again, as `panicked`, has them still.
    let world = World::new();
    let filler = filler();
    let notes = action(
        "notes",
        vec![Requirement::new(Capability::Fill)],
        |_, context| {
            let fill = context.capabilities().fill().unwrap();
            fill.fill(&fill_request()).unwrap();
            assert!(context.facts().paid(Paid::answered(0, 500, 120).unwrap()));
            context
                .diagnostics()
                .write("before-the-panic", b"kept")
                .unwrap();
            Ok(Produced::nothing())
        },
    );
    let executor = engine(
        &world,
        roster(None, Some(filler.as_ref()), None),
        Capabilities::none().with_fill(filler.clone()),
        vec![notes],
    )
    .with_panic_at(panics_once("notes", PanicAt::Ending));
    let finished = executor.submit(&Call::new("notes")).unwrap();
    let (record, diagnostics) = stored(&world, finished.run());
    assert!(is_panicked(&record), "{:?}", record.outcome());
    let listed: Vec<(u64, u64)> = (record.spend().requests.iter())
        .map(|paid| (paid.request(), paid.settled_micros()))
        .collect();
    assert_eq!(listed, [(0, 120)]);
    assert_eq!(diagnostics["diagnostics/before-the-panic"], b"kept");
}
