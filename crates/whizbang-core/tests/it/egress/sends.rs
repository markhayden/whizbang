//! `sends::…`: what a call would send each recipient, as preparation asks the policy of
//! it (plan mU, task B0a). A recipe's or a loop's classes for a backend are the union
//! over the steps that will run, so a loop's nested judge needs its check's.

use std::sync::Arc;

use whizbang_core::contract::{
    ActionDescriptor, Call, Capabilities, Capability, Executor, Kind, MissingKind, Readiness,
    Requirement,
};
use whizbang_core::egress::{Classes, DataClass, SendCheck, Shape, Ways};
use whizbang_testkit::capabilities::{FakeJudge, roster};
use whizbang_testkit::sending::FakeSender;

use super::support::{World, approving, engine, policy, recipient, scripted};

/// A check: one judge, shown a picture, with tools whose results it reads.
fn check() -> ActionDescriptor {
    let needs = Requirement::new(Capability::Judge)
        .feature("image")
        .feature("tool");
    ActionDescriptor::draft("check", "1.0.0", Kind::Recipe, "A test check.")
        .needs(needs)
        .build()
        .unwrap()
}

/// A loop whose one attempt runs the check: its needs are the check's, as the loop of
/// `remove_checked` states the needs of the recipes it runs.
fn a_loop() -> ActionDescriptor {
    let mut draft = ActionDescriptor::draft("checked", "1.0.0", Kind::Recipe, "A test loop.");
    for need in check().needs() {
        let mut stated = Requirement::new(need.capability()).requests(need.sends());
        for feature in need.features() {
            stated = stated.feature(feature);
        }
        draft = draft.needs(stated);
    }
    draft.build().unwrap()
}

#[test]
fn a_loops_nested_judge_needs_its_checks_classes() {
    // The shape of the loop's judge is the check's: a picture, and tool turns.
    let descriptor = a_loop();
    let need = &descriptor.needs()[0];
    let shape = Shape::of(need.capability(), need.features());
    assert_eq!(
        shape,
        Shape::new().with_prompt().with_pictures(1).with_tools()
    );
    let world = World::new();
    let judge = Arc::new(FakeJudge::scripted(Vec::new()).sending_to(recipient()));
    let held = Capabilities::none().with_judge(judge.clone());
    let sender = Arc::new(FakeSender::scripted(Vec::new()));
    let under = |classes: &[&str]| {
        let ways = Ways::through(sender.clone())
            .checked_by(Arc::new(SendCheck::new()))
            .under(policy(&approving(classes)));
        engine(
            &world,
            roster(None, None, Some(judge.as_ref())),
            held.clone(),
            vec![scripted(a_loop(), |_, _| unreachable!())],
        )
        .with_ways(ways)
    };
    // Approved for the conversation and the picture alone, the loop is not ready: the
    // check's tool results are evidence.
    let prepared = under(&["prompts", "source_images"])
        .prepare(&Call::new("checked"))
        .unwrap();
    let Readiness::NotReady(missing) = prepared.readiness() else {
        panic!("ready without evidence approved: {prepared:?}");
    };
    assert_eq!(missing.len(), 1, "{missing:?}");
    assert_eq!(missing[0].capability(), Capability::Judge);
    assert_eq!(missing[0].kind(), MissingKind::NotApproved);
    assert_eq!(missing[0].classes(), Classes::of(&[DataClass::Evidence]));
    assert!(
        missing[0]
            .why()
            .ends_with("approved to receive the judge's evidence"),
        "{missing:?}"
    );
    // With evidence approved too, it is ready; nothing was sent either way.
    let every = ["prompts", "source_images", "evidence"];
    let prepared = under(&every).prepare(&Call::new("checked")).unwrap();
    assert_eq!(prepared.readiness(), &Readiness::Ready);
    assert_eq!(sender.requests(), 0);
}
