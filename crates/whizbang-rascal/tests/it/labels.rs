//! `labels` as an action (plan mE, task T2, item 2; ADR 0053), run through the executor
//! against a store, over the test kit's fake segmenter declaring the features of a
//! fixed-class segmenter: one mask for each class some pixel has, its confidence and its
//! pixels handed back; an answer that labels a pixel twice fails the run; and a segmenter
//! that declares no `labels` is refused before any run exists.

use std::sync::Arc;

use serde_json::json;
use whizbang_core::artifact::{self, ArtifactId, ArtifactType};
use whizbang_core::capability::{Segmenter as _, feature};
use whizbang_core::contract::{
    Call, CallError, Capabilities, Engine, Executor, MEASUREMENTS_MAX_BYTES, Outcome, Readiness,
    Refusal, Registry, Value,
};
use whizbang_core::identity::{DecodeLimits, Digest};
use whizbang_rascal::labels::{
    CLASSES_MOST, DIAGNOSTIC, Labels, NAME, REPORT, REQUESTS_MOST, classes_of, closest,
};
use whizbang_testkit::capabilities::{FakeSegmenter, roster};

use super::grow_action::{World, held};
use super::segment::{plane_of, with_picture};

/// A fixed-class segmenter of the fake's kind: `sky` on the top 10 rows of the 24 by 16
/// picture, `floor` on the 6 below.
fn fixed_class() -> FakeSegmenter {
    FakeSegmenter::new()
        .declaring(&[feature::PHRASE, feature::LABELS])
        .finding("sky", [0, 0, 24, 10])
        .finding("floor", [0, 10, 24, 16])
}

fn engine(world: &World, segmenter: &Arc<FakeSegmenter>) -> Engine {
    let mut registry = Registry::new();
    registry.register(Arc::new(Labels::new())).unwrap();
    let backends = roster(Some(segmenter.as_ref()), None, None);
    Engine::over(
        registry,
        Arc::new(backends),
        world.store(),
        Digest::of_bytes(b""),
    )
    .with_capabilities(Capabilities::none().with_segment(segmenter.clone()))
}

fn call(image: ArtifactId, classes: &str) -> Call {
    Call::new(NAME)
        .argument("classes", Value::text(classes))
        .input("image", image)
}

#[test]
fn every_class_some_pixel_has_is_one_mask_with_its_confidence_handed_back() {
    let world = World::new();
    let (_, id) = with_picture(&world);
    let segmenter = Arc::new(fixed_class());
    // 70 classes: two requests, of 64 phrases and of 6, at one instance each.
    let mut named: Vec<String> = (0..68).map(|n| format!("class {n}")).collect();
    named.insert(3, "floor".to_owned());
    named.push("sky".to_owned());
    let finished = engine(&world, &segmenter)
        .submit(&call(id, &named.join("\n")))
        .unwrap();
    let Outcome::Completed { outputs } = finished.outcome() else {
        panic!("{:?}", finished.outcome());
    };
    assert_eq!(segmenter.requests(), 2);
    // In the order the classes were named, each the pixels of its class.
    let limits = DecodeLimits::default();
    let cores: Vec<Vec<u8>> = (outputs.iter())
        .map(|output| {
            assert_eq!(output.port(), "mask");
            let store = world.store();
            let read = artifact::get(store.as_ref(), ArtifactType::Mask, output.id(), &limits);
            read.unwrap().into_mask().unwrap().core().to_vec()
        })
        .collect();
    let on = |core: &[u8]| {
        core.iter()
            .map(|v| if *v == 0 { 0 } else { 255 })
            .collect::<Vec<u8>>()
    };
    assert_eq!(
        cores.iter().map(|core| on(core)).collect::<Vec<_>>(),
        [plane_of([0, 10, 24, 16]), plane_of([0, 0, 24, 10])]
    );
    // The record's pictures are these masks, each three times its size
    // (`docs/reference/tools/labels.md`).
    for (core, file) in cores.iter().zip(["floor", "sky"]) {
        let path = format!(
            "{}/../../docs/reference/tools/labels/{file}.png",
            env!("CARGO_MANIFEST_DIR")
        );
        let drawn = image::open(path).unwrap().to_luma8();
        assert_eq!(drawn.dimensions(), (72, 48));
        let read: Vec<u8> = (0..16u32)
            .flat_map(|y| (0..24u32).map(move |x| (x, y)))
            .map(|(x, y)| drawn.get_pixel(3 * x + 1, 3 * y + 1)[0])
            .collect();
        assert_eq!(read, on(core), "{file}");
    }
    assert_eq!(
        finished.measurements(),
        Some(&json!({"classes": [
            {"name": "floor", "score": 0.9, "pixels": 144},
            {"name": "sky", "score": 0.9, "pixels": 240},
        ]}))
    );
    let stored = held(&world.root(), world.fs.clone());
    let run = (stored.runs.iter())
        .find(|run| run.id == finished.run().as_str())
        .unwrap();
    let said = String::from_utf8(run.diagnostic(DIAGNOSTIC).unwrap().to_vec()).unwrap();
    assert!(
        said.starts_with("classes 70 present 2\nclass \"floor\" mask sha256:"),
        "{said}"
    );
    // What a call may name.
    assert_eq!(classes_of("sky\nfloor").unwrap(), ["sky", "floor"]);
    for (text, said) in [
        ("", "1 to 255"),
        ("sky\n\nfloor", "1 to 512 bytes"),
        ("sky\nsky", "named twice"),
    ] {
        assert!(classes_of(text).unwrap_err().contains(said), "{text:?}");
    }
    let many: Vec<String> = (0..=CLASSES_MOST).map(|n| n.to_string()).collect();
    assert!(classes_of(&many.join("\n")).is_err());
    assert_eq!(REQUESTS_MOST, 4);
}

#[test]
fn a_pixel_labelled_twice_fails_and_a_segmenter_without_labels_is_refused() {
    let world = World::new();
    let (_, id) = with_picture(&world);
    // Two classes on one pixel is no fixed-class segmenter's answer: nothing is committed.
    let overlapping = Arc::new(fixed_class().finding("wall", [0, 8, 4, 12]));
    let finished = engine(&world, &overlapping)
        .submit(&call(id, "sky\nwall"))
        .unwrap();
    let Outcome::Error { message, .. } = finished.outcome() else {
        panic!("{:?}", finished.outcome());
    };
    assert!(message.contains("one class at most"), "{message}");
    // A segmenter that declares phrases and not labels is not ready for the call, which
    // is refused before any run exists; it is never asked.
    let plain = Arc::new(FakeSegmenter::new().finding("sky", [0, 0, 24, 10]));
    let executor = engine(&world, &plain);
    let prepared = executor.prepare(&call(id, "sky")).unwrap();
    let Readiness::NotReady(missing) = prepared.readiness() else {
        panic!("ready: {:?}", prepared.readiness());
    };
    assert_eq!(missing[0].features(), [feature::PHRASE, feature::LABELS]);
    let runs = held(&world.root(), world.fs.clone()).runs.len();
    let refused = executor.submit(&call(id, "sky"));
    assert!(
        matches!(refused, Err(CallError::Refused(Refusal::NotReady { .. }))),
        "{refused:?}"
    );
    assert_eq!(plain.requests(), 0);
    assert_eq!(held(&world.root(), world.fs.clone()).runs.len(), runs);
}

/// The classes a fixed-class segmenter of [`fixed_class`]'s kind lists (plan mU, task
/// B0f, item 1): its catalogue entry's, in its own order.
const LISTED: [&str; 6] = ["wall", "sky", "floor", "skyscraper", "ceiling", "flower"];

/// [`fixed_class`], its declaration listing [`LISTED`], and finding `skie`, which it
/// is never asked: it is not on its list.
fn listing() -> FakeSegmenter {
    let segmenter = fixed_class().finding("skie", [0, 0, 4, 4]);
    let listed: Vec<String> = LISTED.iter().map(|name| (*name).to_owned()).collect();
    let declared = segmenter.declaration().clone().listing_classes(&listed);
    segmenter.declared_as(declared.unwrap())
}

/// The report `labels.json` the run kept.
fn report_of(world: &World, run: &str) -> serde_json::Value {
    let stored = held(&world.root(), world.fs.clone());
    let run = stored.runs.iter().find(|one| one.id == run).unwrap();
    serde_json::from_slice(run.diagnostic(REPORT).unwrap()).unwrap()
}

#[test]
fn unknown_names_are_measured_with_their_closest_classes_and_known_ones_still_label() {
    let world = World::new();
    let (_, id) = with_picture(&world);
    let segmenter = Arc::new(listing());
    let finished = engine(&world, &segmenter)
        .submit(&call(id, "flor\nsky\nskie\nfloor"))
        .unwrap();
    let Outcome::Completed { outputs } = finished.outcome() else {
        panic!("{:?}", finished.outcome());
    };
    // The two names it labels are asked, in one request, and each is a mask; `skie`,
    // which the fake would have found, was never sent.
    assert_eq!(segmenter.requests(), 1);
    assert_eq!(outputs.len(), 2);
    let unknown = json!([
        {"name": "flor", "closest": ["floor", "flower", "wall"]},
        {"name": "skie", "closest": ["sky", "wall", "floor"]},
    ]);
    assert_eq!(
        finished.measurements(),
        Some(&json!({
            "classes": [
                {"name": "sky", "score": 0.9, "pixels": 240},
                {"name": "floor", "score": 0.9, "pixels": 144},
            ],
            "unknown": unknown,
        }))
    );
    // The typed report, kept beside `labels.txt`, says the same, with what it measured.
    let report = report_of(&world, finished.run().as_str());
    assert_eq!(report["version"], 1);
    assert_eq!(
        report["measurements"],
        json!([
            {"name": "classes_asked", "value": 2, "unit": "classes"},
            {"name": "classes_present", "value": 2, "unit": "classes"},
            {"name": "classes_unknown", "value": 2, "unit": "classes"},
        ])
    );
    assert_eq!(
        report["known"],
        json!([
            {"name": "sky", "pixels": 240, "score": 0.9},
            {"name": "floor", "pixels": 144, "score": 0.9},
        ])
    );
    assert_eq!(report["unknown"], unknown);
    // Ties are in the list's order; a long name is measured by its first characters.
    let listed: Vec<String> = LISTED.iter().map(|name| (*name).to_owned()).collect();
    assert_eq!(closest("zzzz", &listed), ["wall", "sky", "floor"]);
    assert_eq!(closest(&"sky".repeat(400), &listed).len(), 3);
    // A report of more names than fit its bound leaves out the last, and counts them.
    let long: Vec<serde_json::Value> = (0..255)
        .map(|n| json!({"name": format!("{n}{}", "x".repeat(500)), "closest": []}))
        .collect();
    let bounded: serde_json::Value =
        serde_json::from_slice(&whizbang_rascal::labels::report(&[], &long)).unwrap();
    let kept = bounded["unknown"].as_array().unwrap().len();
    assert!(kept < 255 && kept > 100, "{kept}");
    assert_eq!(bounded["unknown_left_out"], 255 - kept);
}

#[test]
fn long_unknown_names_past_the_measurements_bound_are_left_out_and_counted() {
    // A follow-up of plan mU, task B0f: the engine fails measurements over 32 KiB, so
    // `sky` beside 254 long names it does not label is answered, its measurements'
    // `unknown` holding the first names that fit and counting the rest; the report
    // keeps its own, larger bound.
    let world = World::new();
    let (_, id) = with_picture(&world);
    let segmenter = Arc::new(listing());
    let mut named = vec!["sky".to_owned()];
    named.extend((0..254).map(|n| format!("{n:03} {}", "long name ".repeat(15))));
    let finished = engine(&world, &segmenter)
        .submit(&call(id, &named.join("\n")))
        .unwrap();
    let Outcome::Completed { outputs } = finished.outcome() else {
        panic!("{:?}", finished.outcome());
    };
    assert_eq!(outputs.len(), 1);
    let measured = finished.measurements().unwrap();
    assert!(measured.to_string().len() <= MEASUREMENTS_MAX_BYTES);
    let kept = measured["unknown"].as_array().unwrap();
    assert!(kept.len() > 100 && kept.len() < 254, "{}", kept.len());
    assert_eq!(kept[0]["name"], named[1].as_str());
    assert_eq!(measured["unknown_left_out"], 254 - kept.len());
    let report = report_of(&world, finished.run().as_str());
    assert_eq!(report["unknown"].as_array().unwrap().len(), 254);
    assert!(report.get("unknown_left_out").is_none());
    // A list that fits is whole, with nothing counted as left out.
    let few = whizbang_rascal::labels::measurements(&[], &[json!({"name": "skie"})]);
    assert_eq!(few, json!({"classes": [], "unknown": [{"name": "skie"}]}));
}

#[test]
fn a_known_class_absent_is_zero_pixels_not_unknown() {
    let world = World::new();
    let (_, id) = with_picture(&world);
    let segmenter = Arc::new(listing());
    let finished = engine(&world, &segmenter)
        .submit(&call(id, "wall\nsky"))
        .unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    let report = report_of(&world, finished.run().as_str());
    assert_eq!(
        report["known"],
        json!([
            {"name": "wall", "pixels": 0, "score": null},
            {"name": "sky", "pixels": 240, "score": 0.9},
        ])
    );
    assert_eq!(report["unknown"], json!([]));
    assert_eq!(report["measurements"][1]["value"], 1);
}

#[test]
fn a_call_with_no_known_name_fails_and_keeps_the_unknown_list_as_a_diagnostic() {
    let world = World::new();
    let (_, id) = with_picture(&world);
    let segmenter = Arc::new(listing());
    let finished = engine(&world, &segmenter)
        .submit(&call(id, "skie\ncar"))
        .unwrap();
    let Outcome::Error { message, .. } = finished.outcome() else {
        panic!("{:?}", finished.outcome());
    };
    assert_eq!(
        message,
        "none of the names is a class this segmenter labels"
    );
    assert_eq!(segmenter.requests(), 0, "nothing was sent");
    let report = report_of(&world, finished.run().as_str());
    assert_eq!(report["known"], json!([]));
    let names: Vec<&str> = (report["unknown"].as_array().unwrap().iter())
        .map(|one| one["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["skie", "car"]);
    assert_eq!(report["unknown"][0]["closest"][0], "sky");
}

#[test]
fn a_segmenter_without_a_class_list_is_asked_as_before() {
    // A segmenter whose declaration lists no class (a tool file's) is asked every name:
    // `skie`, which it finds, is a mask, and nothing is unknown.
    let world = World::new();
    let (_, id) = with_picture(&world);
    let segmenter = Arc::new(fixed_class().finding("skie", [0, 0, 4, 4]));
    assert!(segmenter.declaration().classes().is_none());
    let finished = engine(&world, &segmenter)
        .submit(&call(id, "skie\nfloor"))
        .unwrap();
    let Outcome::Completed { outputs } = finished.outcome() else {
        panic!("{:?}", finished.outcome());
    };
    assert_eq!(outputs.len(), 2);
    let measured = finished.measurements().unwrap();
    assert!(measured.get("unknown").is_none(), "{measured}");
    assert_eq!(
        report_of(&world, finished.run().as_str())["unknown"],
        json!([])
    );
}
