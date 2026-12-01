//! Tests of the commands every tool has since plan mE's walkthroughs (O1-04; the owner's
//! decision of 2026-11-30 that every tool has a command line): `whizbang squint align`,
//! `view`, `details`, `resize`, `change-map`, `edge-similarity` and `check run`, and
//! `whizbang rascal labels`.
//!
//! - Each command's flags are its action's arguments and inputs, and nothing else, beside
//!   the store, the files and the request's id; and its tool record names each of them.
//! - Each command's words, parsed by the binary's own parser, ask the call of its action
//!   that they say: its arguments and its inputs by port. What the call gives is held by
//!   each action's own record tests, `align`'s refusal of one picture twice among them.
//! - The comparisons' commands print what their runs measured (O1-20): run once each, in
//!   this process (`squint::run_with`), on two small pictures.
//!
//! That the copied command of a run of each makes the same call again is held in
//! `command_of.rs`. No test here runs an action twice to compare: the fast tier's time is
//! the plan's (docs/plans/mE-evidence-and-edit-quality.md).

#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;
use std::path::Path;

use clap::CommandFactory as _;
use clap::Parser as _;
use whizbang::wiring::{self, Make};
use whizbang_core::contract::Value;
use whizbang_core::identity::Projection;
use whizbang_testkit::scratch::Scratch;

use crate::command_of::asked_by;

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

/// A made-up identity, distinct for each `n`.
fn id(n: u8) -> String {
    format!("sha256:{}", format!("{n:02x}").repeat(32))
}

/// What the words ask, as the command's own parse reads them, each value as `Debug` says it:
/// none when they do not parse or are no such command.
fn asked(words: &[&str]) -> Option<(String, Vec<String>, Vec<String>)> {
    let mut line: Vec<String> = words.iter().map(|word| (*word).to_owned()).collect();
    line.extend(["--store".to_owned(), "s".to_owned()]);
    let (action, arguments, inputs) = asked_by(&line)?;
    let arguments = (arguments.iter())
        .map(|(name, value)| format!("{name}={value:?}"))
        .collect();
    let inputs = inputs
        .iter()
        .map(|(port, id)| format!("{port}={id}"))
        .collect();
    Some((action.to_owned(), arguments, inputs))
}

fn said(values: &[(&str, Value)]) -> Vec<String> {
    values
        .iter()
        .map(|(name, value)| format!("{name}={value:?}"))
        .collect()
}

fn ports(inputs: &[(&str, &str)]) -> Vec<String> {
    inputs
        .iter()
        .map(|(port, id)| format!("{port}={id}"))
        .collect()
}

#[test]
fn each_commands_words_ask_the_call_they_say() {
    let (a, b, c) = (id(1), id(2), id(3));
    let job = r#"{"contract":"job/1"}"#;
    let text = Value::text;
    #[allow(clippy::type_complexity)]
    let table: Vec<(Vec<&str>, &str, Vec<(&str, Value)>, Vec<(&str, &str)>)> = vec![
        (
            vec!["squint", "align", "--image", &a, "--against", &b],
            "align",
            vec![],
            vec![("image", &a), ("against", &b)],
        ),
        (
            vec![
                "squint", "view", "--image", &a, "--also", &b, "--left", "0.1", "--top", "0.2",
                "--right", "0.6", "--bottom", "0.9",
            ],
            "view",
            vec![
                ("left", Value::Number(0.1)),
                ("top", Value::Number(0.2)),
                ("right", Value::Number(0.6)),
                ("bottom", Value::Number(0.9)),
            ],
            vec![("image", &a), ("also", &b)],
        ),
        // A negative angle is a value, written with its flag as one word or not.
        (
            vec![
                "squint",
                "view",
                "--image",
                &a,
                "--yaw=-180",
                "--pitch",
                "-5",
                "--fov",
                "90",
            ],
            "view",
            vec![
                ("yaw", Value::Number(-180.0)),
                ("pitch", Value::Number(-5.0)),
                ("fov", Value::Number(90.0)),
            ],
            vec![("image", &a)],
        ),
        (
            vec![
                "squint",
                "details",
                "--images",
                &a,
                "--images",
                &b,
                "--use-case",
                "source-fidelity",
                "--job",
                job,
                "--details",
                "first",
                "--detail",
                "align",
            ],
            "details",
            vec![
                ("use_case", text("source-fidelity")),
                ("job", text(job)),
                ("details", text("first")),
                ("detail", text("align")),
            ],
            vec![("images", &a), ("images", &b)],
        ),
        (
            vec!["squint", "resize", "--image", &a, "--long-edge", "96"],
            "resize",
            vec![("long_edge", Value::Integer(96))],
            vec![("image", &a)],
        ),
        (
            vec!["squint", "change-map", "--frame", &a, "--against", &b],
            "change_map",
            vec![],
            vec![("frame", &a), ("against", &b)],
        ),
        (
            vec!["squint", "edge-similarity", "--frame", &a, "--against", &b],
            "edge_similarity",
            vec![],
            vec![("frame", &a), ("against", &b)],
        ),
        // Two classes are one text, a class a line, as the action takes them.
        (
            vec![
                "rascal",
                "labels",
                "--image",
                &a,
                "--classes",
                "a",
                "--classes",
                "b",
                "--backend",
                "fixed",
            ],
            "labels",
            vec![("classes", text("a\nb")), ("backend", text("fixed"))],
            vec![("image", &a)],
        ),
        // `check` itself: only what is given is asked, and the descriptor fills the rest.
        (
            vec![
                "squint",
                "check",
                "run",
                "--images",
                &a,
                "--images",
                &c,
                "--use-case",
                "reality-checks",
                "--job",
                job,
                "--tools",
                "view,resize",
                "--judge",
                "j",
                "--details",
                "first",
                "--detail",
                "tiles",
                "--projection",
                "full",
                "--second-look",
                "strict",
                "--submission",
                "v3",
                "--methods",
                "t:m",
                "--max-output-tokens",
                "2048",
            ],
            "check",
            vec![
                ("tools", text("view,resize")),
                ("judge", text("j")),
                ("use_case", text("reality-checks")),
                ("job", text(job)),
                ("details", text("first")),
                ("detail", text("tiles")),
                ("projection", text("full")),
                ("second_look", text("strict")),
                ("submission", text("v3")),
                ("methods", text("t:m")),
                ("max_output_tokens", Value::Integer(2048)),
            ],
            vec![("images", &a), ("images", &c)],
        ),
        (
            vec!["squint", "check", "run", "--images", &a],
            "check",
            vec![],
            vec![("images", &a)],
        ),
    ];
    for (words, action, arguments, inputs) in &table {
        let got = asked(words).unwrap_or_else(|| panic!("{words:?} do not parse"));
        assert_eq!(
            got,
            ((*action).to_owned(), said(arguments), ports(inputs)),
            "{words:?}"
        );
    }
    // Refused by the parse: a box and the angles together; a use case beside `run`; a
    // long edge that is no whole number; and `check run` with no image.
    for words in [
        vec![
            "squint", "view", "--image", &a, "--yaw", "0", "--left", "0.1",
        ],
        vec!["squint", "check", "source-fidelity", "run", "--images", &a],
        vec!["squint", "resize", "--image", &a, "--long-edge", "9.5"],
        vec!["squint", "check", "run"],
    ] {
        assert!(asked(&words).is_none(), "{words:?}");
    }
    // `squint check <use-case>` is still a use case's, which no operation says.
    let case = ["squint", "check", "reality-checks", "--candidate", &a];
    assert!(asked(&case).is_none());
}

/// A picture of `width` by `height` with a block of `shade` on a ground: edges to compare.
fn picture(width: u32, height: u32, block: [u32; 4], shade: u8) -> Vec<u8> {
    use image::ImageEncoder;
    let [left, top, right, bottom] = block;
    let rgb: Vec<u8> = (0..width * height)
        .flat_map(|at| {
            let (x, y) = (at % width, at / width);
            let inside = (left..right).contains(&x) && (top..bottom).contains(&y);
            let v = if inside {
                shade
            } else {
                40 + (x % 7) as u8 * 3
            };
            [v, v, v]
        })
        .collect();
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(&rgb, width, height, image::ExtendedColorType::Rgb8)
        .unwrap();
    png
}

/// The command's words parsed by the binary's own parser and run in this process: what it
/// printed after its run's line.
fn commanded(root: &Path, words: &[&str]) -> Vec<String> {
    let mut line = vec!["whizbang".to_owned()];
    line.extend(words.iter().map(|word| (*word).to_owned()));
    line.extend(["--store".to_owned(), root.display().to_string()]);
    let parsed = super::Cli::try_parse_from(&line).unwrap();
    let super::Command::Squint { command } = &parsed.command else {
        panic!("a squint command");
    };
    let (printed, complaint) = crate::squint::run_with(command, wiring::recovery()).unwrap();
    assert_eq!(complaint, None, "{printed}");
    let mut lines = printed.lines();
    let run = lines.next().unwrap();
    assert!(
        run.starts_with("run ") && run.ends_with(" completed"),
        "{run}"
    );
    lines.map(str::to_owned).collect()
}

/// A line `<name> <value> <unit>`: its value.
fn value_of(line: &str, name: &str, unit: &str) -> f64 {
    let rest = line.strip_prefix(&format!("{name} ")).expect(name);
    rest.strip_suffix(&format!(" {unit}"))
        .expect(unit)
        .parse()
        .unwrap()
}

#[test]
fn the_comparisons_commands_print_what_their_runs_measured() {
    let scratch = Scratch::new("tool-commands-measured");
    let root = scratch.path().join("store");
    // Made through the entry point, as every writer of the binary's is.
    drop(wiring::opening(&root, Make::TheRoot, wiring::recovery()).unwrap());
    let ids: Vec<String> = [[8, 8, 24, 20], [30, 10, 50, 26]]
        .iter()
        .map(|block| {
            let bytes = picture(64, 48, *block, 220);
            let recovery = wiring::recovery();
            let made = whizbang::import::picture_of_bytes_as(
                &bytes,
                "picture",
                None,
                &root,
                recovery,
                Projection::Flat,
            );
            made.unwrap().to_string()
        })
        .collect();
    let (frame, against) = (ids[0].as_str(), ids[1].as_str());
    // The map, then its fraction; no align step was run, so nothing else.
    let said = commanded(
        &root,
        &[
            "squint",
            "change-map",
            "--frame",
            frame,
            "--against",
            against,
        ],
    );
    assert_eq!(said.len(), 2, "{said:?}");
    assert!(said[0].starts_with("map sha256:"), "{said:?}");
    let changed = value_of(&said[1], "changed_fraction", "ratio");
    assert!(changed > 0.0 && changed < 1.0, "{said:?}");
    // No image: the score and the weaker frame's edge energy, as the run states them.
    let words = [
        "squint",
        "edge-similarity",
        "--frame",
        frame,
        "--against",
        against,
    ];
    let said = commanded(&root, &words);
    assert_eq!(said.len(), 2, "{said:?}");
    let similarity = value_of(&said[0], "edge_similarity", "ratio");
    assert!((-1.0..1.0).contains(&similarity), "{said:?}");
    assert!(
        value_of(&said[1], "edge_energy", "intensity per pixel") > 0.0,
        "{said:?}"
    );
}
