//! Tests of the commands every tool has since plan mE's walkthroughs (O1-04; the owner's
//! decision of 2026-11-30 that every tool has a command line): `whizbang squint align`,
//! `view`, `details`, `resize`, `change-map`, `edge-similarity` and `check run`, and
//! `whizbang rascal labels`.
//!
//! - Each command's flags are its action's arguments and inputs, and nothing else, beside
//!   the store, the files and the request's id; and its tool record names each of them.
//! - Each squint tool's command, on its record's example inputs, commits what the action
//!   run directly through the executor commits: the same output identities.
//! - `align` given the same picture twice is refused by the action, and commits nothing.
//!
//! The commands are parsed by the binary's own parser and run in this process
//! (`squint::run_with`): a test that starts the binary costs about a second. That the copied
//! command of a run of each makes the same call again is held in `command_of.rs`.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use clap::CommandFactory as _;
use clap::Parser as _;
use whizbang::door::{self, OperationAsked};
use whizbang::record_inputs::Input;
use whizbang::wiring::{self, Make, Uses};
use whizbang_core::artifact::{Artifact, Image, ImageRole, Origin, Step};
use whizbang_core::contract::Value;
use whizbang_core::identity::{DecodeLimits, Projection, Topology};
use whizbang_testkit::scratch::Scratch;

use crate::rascal::{Under, executor};
use crate::store::Where;

/// Every command this task added: its words, its action, and its tool record.
const COMMANDS: [(&[&str], &str, Option<&str>); 8] = [
    (&["squint", "align"], "align", Some("align")),
    (&["squint", "view"], "view", Some("view")),
    (&["squint", "details"], "details", Some("tiles")),
    (&["squint", "resize"], "resize", Some("resize")),
    (&["squint", "change-map"], "change_map", Some("change_map")),
    (
        &["squint", "edge-similarity"],
        "edge_similarity",
        Some("edge_similarity"),
    ),
    (&["squint", "check", "run"], "check", None),
    (&["rascal", "labels"], "labels", Some("labels")),
];

/// What a recipe's runner hands a step of `check`, which no command takes: the arguments
/// the playground's form leaves out too (`play_form.rs`), and the images an earlier step
/// measured.
const RUNNERS: [&str; 4] = ["measured", "recipe_digest", "cell", "measured_images"];

/// The flags every command that runs an action takes beside its own.
const COMMON: [&str; 5] = ["store", "config", "env-file", "models-dir", "request-id"];

fn flag(name: &str) -> String {
    name.replace('_', "-")
}

#[test]
fn each_commands_flags_are_its_actions_arguments_and_inputs_and_its_record_names_them() {
    let registry = wiring::registry().unwrap();
    let cli = super::Cli::command();
    for (words, action, record) in COMMANDS {
        let mut command = &cli;
        for word in words {
            command = command.find_subcommand(word).expect("the command is there");
        }
        let given: BTreeSet<String> = (command.get_arguments())
            .filter_map(|argument| argument.get_long().map(str::to_owned))
            .filter(|long| long != "help")
            .collect();
        let descriptor = (registry.descriptors())
            .find(|descriptor| descriptor.name() == action)
            .expect("the action is described");
        let names: Vec<&str> = (descriptor.arguments().iter().map(|a| a.name()))
            .chain(descriptor.inputs().iter().map(|port| port.name()))
            .filter(|name| !RUNNERS.contains(name))
            .collect();
        let mut wanted: BTreeSet<String> = names.iter().map(|name| flag(name)).collect();
        wanted.extend(COMMON.map(str::to_owned));
        assert_eq!(given, wanted, "{}", words.join(" "));
        // The help lists exactly those, each once, and no other.
        let help = command.clone().render_long_help().to_string();
        let listed: Vec<&str> = (help.lines().map(str::trim_start))
            .filter_map(|line| line.strip_prefix("--")?.split(' ').next())
            .filter(|long| *long != "help")
            .collect();
        assert_eq!(listed.len(), given.len(), "{}\n{help}", words.join(" "));
        for long in &given {
            assert_eq!(
                listed
                    .iter()
                    .filter(|listed| **listed == long.as_str())
                    .count(),
                1,
                "{}: --{long}\n{help}",
                words.join(" ")
            );
        }
        let Some(record) = record else { continue };
        let path = format!(
            "{}/../../docs/reference/tools/{record}.md",
            env!("CARGO_MANIFEST_DIR")
        );
        let text = std::fs::read_to_string(path).unwrap();
        for name in &names {
            assert!(
                text.contains(&format!("`{name}`")),
                "{record}.md does not name {name}"
            );
        }
        // And the record gives the command.
        let said = format!("whizbang {}", words.join(" "));
        assert!(text.contains(&said), "{record}.md does not give `{said}`");
    }
}

/// A store with pictures of a record's examples in it, each made from the record's own
/// file as the record's tests make it (`whizbang_squint::examples`) and written as `store
/// record-inputs` writes it, so it has the identity the record lists between its `inputs`
/// marks: only the pictures a test takes, since making every record's would cost the test
/// its time.
fn store_of(scratch: &Scratch, record: &'static str, pictures: &[&str]) -> (PathBuf, Vec<String>) {
    let root = scratch.path().join(format!("store-{record}"));
    // Made through the entry point, as every writer of the binary's is.
    drop(wiring::opening(&root, Make::TheRoot, wiring::recovery()).unwrap());
    let listed = std::fs::read_to_string(format!(
        "{}/../../docs/reference/tools/{record}.md",
        env!("CARGO_MANIFEST_DIR")
    ))
    .unwrap();
    let made: Vec<Input> = (pictures.iter())
        .map(|file| {
            let path = format!("{record}/{file}");
            let (_, bytes) = whizbang_serve::play::records::find(&path).expect("the record's file");
            let (projection, topology) = match file.starts_with("panorama") {
                true => (Projection::Equirectangular, Topology::Wrap),
                false => (Projection::Flat, Topology::Bounded),
            };
            let origin = Origin::new(Step::new("fixture", "1")).unwrap();
            let image = Image::new(
                bytes.to_vec(),
                projection,
                topology,
                ImageRole::Picture,
                origin,
                &DecodeLimits::default(),
            )
            .unwrap();
            let artifact = Artifact::Image(image);
            let id = artifact.id().to_string();
            assert!(
                listed.contains(&format!("`{id}`")),
                "{path} is no input {record}.md lists"
            );
            Input {
                record,
                example: "command",
                port: "image",
                artifact,
            }
        })
        .collect();
    let ids = made
        .iter()
        .map(|input| input.artifact.id().to_string())
        .collect();
    whizbang::record_inputs::write_these(&root, wiring::recovery(), || Ok(made)).unwrap();
    (root, ids)
}

/// The action run directly through the executor, as the door runs any call: what it
/// printed after its run's line.
fn directly(
    root: &Path,
    action: &str,
    arguments: Vec<(&str, Value)>,
    inputs: Vec<(&str, &str)>,
) -> Result<Vec<String>, String> {
    let executor = executor(
        &Where::at(root),
        &Under::default(),
        wiring::recovery(),
        None,
        Uses::Nothing,
    )?;
    let asked = OperationAsked {
        action,
        arguments,
        inputs: inputs
            .iter()
            .map(|(port, id)| (*port, "--x", *id))
            .collect(),
        request_id: None,
    };
    let printed = door::operation(&executor, &asked)?;
    Ok(printed.lines().skip(1).map(str::to_owned).collect())
}

/// The command's words parsed by the binary's own parser and run: what it printed after
/// its run's line, or its complaint.
fn commanded(root: &Path, words: &[&str]) -> Result<Vec<String>, String> {
    let mut line = vec!["whizbang".to_owned()];
    line.extend(words.iter().map(|word| (*word).to_owned()));
    line.extend(["--store".to_owned(), root.display().to_string()]);
    let parsed = super::Cli::try_parse_from(&line).map_err(|error| error.to_string())?;
    let printed = match &parsed.command {
        super::Command::Squint { command } => crate::squint::run_with(command, wiring::recovery())?,
        _ => panic!("a squint command"),
    };
    let mut lines = printed.lines();
    let run = lines.next().unwrap();
    assert!(
        run.starts_with("run ") && run.ends_with(" completed"),
        "{run}"
    );
    Ok(lines.map(str::to_owned).collect())
}

#[test]
fn align_on_its_records_turned_example_commits_what_the_action_does() {
    let scratch = Scratch::new("tool-commands-align");
    let (root, ids) = store_of(&scratch, "align", &["candidate.png", "source.png"]);
    let (image, against) = (&ids[0], &ids[1]);
    let direct = directly(
        &root,
        "align",
        Vec::new(),
        vec![("image", image), ("against", against)],
    )
    .unwrap();
    let words = ["squint", "align", "--image", image, "--against", against];
    let said = commanded(&root, &words).unwrap();
    assert_eq!(said, direct);
    // The turned example's aligned frame, as the walkthrough saw it.
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(said[0].starts_with("aligned sha256:9ed3ab95"), "{said:?}");
}

#[test]
fn align_given_one_picture_in_both_slots_is_refused_and_commits_nothing() {
    let scratch = Scratch::new("tool-commands-align-twice");
    let (root, ids) = store_of(&scratch, "align", &["source.png"]);
    let against = &ids[0];
    let words = ["squint", "align", "--image", against, "--against", against];
    let refused = commanded(&root, &words).unwrap_err();
    assert!(refused.contains("two different images"), "{refused}");
    assert!(refused.ends_with("nothing was committed"), "{refused}");
}

#[test]
fn resize_on_its_records_example_commits_what_the_action_does() {
    let scratch = Scratch::new("tool-commands-resize");
    let (root, ids) = store_of(&scratch, "resize", &["scene.png"]);
    let image = &ids[0];
    let direct = directly(
        &root,
        "resize",
        vec![("long_edge", Value::Integer(96))],
        vec![("image", image)],
    )
    .unwrap();
    let words = ["squint", "resize", "--image", image, "--long-edge", "96"];
    assert_eq!(commanded(&root, &words).unwrap(), direct);
    assert_eq!(direct.len(), 1);
    // A long edge outside its range is refused.
    let words = ["squint", "resize", "--image", image, "--long-edge", "32"];
    assert!(commanded(&root, &words).is_err());
}

/// A comparison's command on its record's first example against the action run directly:
/// what each printed after its run's line.
fn compared(record: &'static str, command: &str, files: [&str; 2]) -> (Vec<String>, Vec<String>) {
    let scratch = Scratch::new(&format!("tool-commands-{command}"));
    let (root, ids) = store_of(&scratch, record, &files);
    let (frame, against) = (&ids[0], &ids[1]);
    let direct = directly(
        &root,
        record,
        Vec::new(),
        vec![("frame", frame), ("against", against)],
    )
    .unwrap();
    let words = ["squint", command, "--frame", frame, "--against", against];
    (commanded(&root, &words).unwrap(), direct)
}

#[test]
fn change_map_on_its_records_example_commits_what_the_action_does_and_says_its_fraction() {
    let (said, direct) = compared("change_map", "change-map", ["before.png", "after.png"]);
    assert_eq!(direct.len(), 1, "{direct:?}");
    assert!(direct[0].starts_with("map sha256:"), "{direct:?}");
    // The map, then the fraction its run states.
    assert_eq!(said[..1], direct[..], "{said:?}");
    assert_eq!(said.len(), 2, "{said:?}");
    assert!(
        said[1].starts_with("changed_fraction ") && said[1].ends_with(" ratio"),
        "{said:?}"
    );
}

/// What `squint edge-similarity` printed of a pair after its run's line: edge_similarity and
/// edge_energy, each by its value.
fn edges(root: &Path, frame: &str, against: &str) -> (f64, f64) {
    let words = [
        "squint",
        "edge-similarity",
        "--frame",
        frame,
        "--against",
        against,
    ];
    let said = commanded(root, &words).unwrap();
    let value = |line: &str, name: &str, unit: &str| -> f64 {
        let rest = line.strip_prefix(&format!("{name} ")).expect(name);
        rest.strip_suffix(&format!(" {unit}"))
            .expect(unit)
            .parse()
            .unwrap()
    };
    assert_eq!(said.len(), 2, "{said:?}");
    (
        value(&said[0], "edge_similarity", "ratio"),
        value(&said[1], "edge_energy", "intensity per pixel"),
    )
}

#[test]
fn edge_similarity_on_its_records_three_examples_says_what_it_measured() {
    let scratch = Scratch::new("tool-commands-edge-similarity");
    let files = [
        "scene.png",
        "toned.png",
        "other.png",
        "before.png",
        "after.png",
    ];
    let (root, ids) = store_of(&scratch, "edge_similarity", &files);
    // The action run directly commits nothing, and neither does the command.
    let pair = vec![("frame", ids[0].as_str()), ("against", ids[1].as_str())];
    assert!(
        directly(&root, "edge_similarity", Vec::new(), pair)
            .unwrap()
            .is_empty()
    );
    // The record's three examples, as its sentences give them: no align step, so the
    // unrelated scene, which align refuses, is read too.
    for (frame, against, similarity, energy) in [
        (0, 1, 0.919, 0.0265),
        (0, 2, 0.004, 0.0320),
        (3, 4, 0.975, 0.0238),
    ] {
        let (said, weaker) = edges(&root, &ids[frame], &ids[against]);
        assert!(
            (said - similarity).abs() < 0.0005,
            "{frame} {against}: {said}"
        );
        assert!(
            (weaker - energy).abs() < 0.00005,
            "{frame} {against}: {weaker}"
        );
    }
}

#[test]
fn view_on_its_records_example_commits_what_the_action_does() {
    let scratch = Scratch::new("tool-commands-view");
    let (root, ids) = store_of(&scratch, "view", &["scene.png", "scene-edited.png"]);
    // A box of two images, as the record's first example asks.
    let (image, also) = (&ids[0], &ids[1]);
    let sides = [0.1002, 0.1203, 0.5997, 0.5996];
    let direct = directly(
        &root,
        "view",
        (["left", "top", "right", "bottom"].into_iter())
            .zip(sides)
            .map(|(name, side)| (name, Value::Number(side)))
            .collect(),
        vec![("image", image), ("also", also)],
    )
    .unwrap();
    let mut words = vec!["squint", "view", "--image", image, "--also", also];
    words.extend([
        "--left", "0.1002", "--top", "0.1203", "--right", "0.5997", "--bottom", "0.5996",
    ]);
    assert_eq!(commanded(&root, &words).unwrap(), direct);
    assert_eq!(direct.len(), 2);
    // A box and the angles together are refused by the parse.
    let words = [
        "squint", "view", "--image", image, "--yaw", "0", "--left", "0.1",
    ];
    assert!(commanded(&root, &words).is_err());
}

#[test]
fn view_into_a_panorama_by_its_angles_commits_what_the_action_does() {
    let scratch = Scratch::new("tool-commands-panorama");
    let (root, ids) = store_of(&scratch, "view", &["panorama.png"]);
    let panorama = &ids[0];
    // Across the seam, as the record's third example asks: a negative yaw is a value.
    let angles = [("yaw", -180.0), ("pitch", 0.0), ("fov", 90.0)];
    let direct = directly(
        &root,
        "view",
        (angles.iter())
            .map(|(name, angle)| (*name, Value::Number(*angle)))
            .collect(),
        vec![("image", panorama)],
    )
    .unwrap();
    let words = [
        "squint", "view", "--image", panorama, "--yaw", "-180", "--pitch", "0", "--fov", "90",
    ];
    assert_eq!(commanded(&root, &words).unwrap(), direct);
    assert_eq!(direct.len(), 1);
}

#[test]
fn details_on_its_records_example_commits_the_tiles_the_action_does() {
    let scratch = Scratch::new("tool-commands-details");
    let (root, ids) = store_of(&scratch, "tiles", &["scene.png"]);
    let scene = &ids[0];
    // The scene of tiles' record in four tiles, measured first.
    let job = whizbang_squint::job::Job::shorthand("reality-checks", false, 0, None).to_json();
    let arguments = vec![
        ("use_case", Value::text("reality-checks")),
        ("job", Value::text(&job)),
        ("details", Value::text("first")),
        ("detail", Value::text("tiles")),
    ];
    let direct = directly(&root, "details", arguments, vec![("images", scene)]).unwrap();
    let words = [
        "squint",
        "details",
        "--images",
        scene,
        "--use-case",
        "reality-checks",
        "--job",
        &job,
        "--details",
        "first",
        "--detail",
        "tiles",
    ];
    assert_eq!(commanded(&root, &words).unwrap(), direct);
    assert_eq!(direct.len(), 4, "{direct:?}");
}
