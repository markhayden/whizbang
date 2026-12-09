//! `echo` run through the executor the binary builds, and `whizbang runs list|show` on
//! what it left: the real binary, on a real store.

use std::path::Path;
use std::sync::Arc;

use whizbang_core::artifact::{ArtifactType, Location, Origin, Shape, Step};
use whizbang_core::contract::OutputPort;
use whizbang_core::contract::RunRecord;
use whizbang_core::contract::record::{Admitted, Left};
use whizbang_core::contract::{
    Action, ActionDescriptor, Admission, Answer, Call, CallError, Cancel, Context, Executor,
    Failure, Outcome, PreparedCall, Produced, RUN_RECORD_SCHEMA, Request, RequestId, RunId,
    RunState, Value,
};
use whizbang_core::identity::{Binding, Digest, PixelDigest, Space};
use whizbang_core::store::fs::RealFs;
use whizbang_core::store::{Kind, Store};
use whizbang_testkit::echo::Echo;
use whizbang_testkit::fs_shim::ShimFs;
use whizbang_testkit::schema::validate;
use whizbang_testkit::scratch::Scratch;

use crate::runner;

struct Ran {
    code: Option<i32>,
    out: Vec<u8>,
    err: String,
}

impl Ran {
    fn text(&self) -> &str {
        std::str::from_utf8(&self.out).expect("output is UTF-8")
    }
}

fn whizbang(args: &[&str], root: &Path) -> Ran {
    let out = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))
        .arg("runs")
        .args(args)
        .arg("--store")
        .arg(root)
        .output()
        .expect("the binary runs");
    Ran {
        code: out.status.code(),
        out: out.stdout,
        err: String::from_utf8(out.stderr).expect("output is UTF-8"),
    }
}

fn echo(text: &str) -> Call {
    Call::new("echo").argument("text", Value::text(text))
}

/// A store in which the binary's own executor, with `echo` registered by the test, ran
/// one `echo` that completed and one that failed. The ids of the two runs.
fn with_two_runs(root: &Path) -> (String, String) {
    let store = Arc::new(Store::open(root, Arc::new(RealFs)).unwrap());
    let mut registry = whizbang::wiring::registry().expect("the registry builds");
    registry.register(Arc::new(Echo::new())).unwrap();
    let executor = runner(registry, store);
    let completed = executor.submit(&echo("hello")).unwrap();
    assert_eq!(completed.outcome().name(), "completed");
    let failed = executor
        .submit(&echo("hello again").argument("fail", Value::text("it broke")))
        .unwrap();
    assert!(matches!(failed.outcome(), Outcome::Error { .. }));
    (
        completed.run().as_str().to_owned(),
        failed.run().as_str().to_owned(),
    )
}

#[test]
fn echo_runs_through_the_binarys_executor_and_runs_list_and_show_read_it() {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (completed, failed) = with_two_runs(&root);
    RunId::parse(&completed).unwrap();

    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let lines: Vec<&str> = listed.text().lines().collect();
    assert_eq!(lines[0], "runs: 2");
    assert_eq!(lines.len(), 3);
    let fields: Vec<&str> = lines[1].split('\t').collect();
    assert_eq!(
        &fields[..3],
        [completed.as_str(), "completed", "echo 1.0.0"]
    );
    assert!(
        fields[3].ends_with('Z') && fields[3].contains('T'),
        "{}",
        fields[3]
    );
    assert!(fields[4].ends_with(" ms"));
    let fields: Vec<&str> = lines[2].split('\t').collect();
    assert_eq!(&fields[..3], [failed.as_str(), "error", "echo 1.0.0"]);

    // The record as it is stored validates against the record's schema.
    let shown = whizbang(&["show", &completed, "--json"], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    assert!(shown.text().ends_with("}\n") && shown.text().lines().count() == 1);
    let document: serde_json::Value = serde_json::from_slice(&shown.out).unwrap();
    let schema: serde_json::Value = serde_json::from_str(RUN_RECORD_SCHEMA).unwrap();
    validate(&schema, &document).unwrap();
    assert_eq!(document["identity"]["run"], completed.as_str());
    assert_eq!(document["identity"]["whizbang"], env!("CARGO_PKG_VERSION"));
    assert_eq!(document["outcome"]["status"], "completed");

    // For a person: every group, the empty ones said to be empty.
    let shown = whizbang(&["show", &completed], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    for line in [
        format!("run: {completed}"),
        "request: none".to_owned(),
        "parent: none".to_owned(),
        "action: echo 1.0.0".to_owned(),
        "status: completed".to_owned(),
        "refusals: none".to_owned(),
        "settings: none".to_owned(),
        "arguments: 1".to_owned(),
        "  text = \"hello\"".to_owned(),
        "inputs: none".to_owned(),
        "outputs: none".to_owned(),
        "models: none".to_owned(),
        "spend: $0.00 reserved; paid requests: none; cost: $0.00".to_owned(),
        "egress: none".to_owned(),
        "steps: none".to_owned(),
        "judge: none".to_owned(),
        "diagnostics: 2".to_owned(),
    ] {
        assert!(
            text.lines().any(|l| l == line),
            "{line:?} is not in:\n{text}"
        );
    }
    // No config was named: the run is under the empty config (ADR 0011).
    assert!(text.contains("config: sha256:9d60a543"));
    assert!(text.contains("  journal\t"));
}

#[test]
fn a_cancelled_run_is_listed_and_shown_as_cancelled_with_its_diagnostics() {
    // `echo`, cancelled the moment its run is admitted, through the binary's executor:
    // the hook is the file system's, straight after the admission becomes visible.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let fs = Arc::new(ShimFs::new());
    let store = Arc::new(Store::open(&root, fs.clone()).unwrap());
    let mut registry = whizbang::wiring::registry().expect("the registry builds");
    registry.register(Arc::new(Echo::new())).unwrap();
    let executor = runner(registry, store.clone());
    fs.pause_after_rename_onto("CURRENT", {
        let (executor, store) = (executor.clone(), store.clone());
        move || {
            let generation = store.snapshot().unwrap();
            let run = RunId::parse(generation.runs().keys().next().unwrap()).unwrap();
            assert_eq!(executor.cancel(&run), Ok(Cancel::Accepted));
        }
    });
    let request = Request::new(echo("hello")).with_id(RequestId::parse("order-9").unwrap());
    let Ok(Answer::Ran(finished)) = executor.request(&request) else {
        panic!("the request did not run");
    };
    assert_eq!(finished.outcome(), &Outcome::Cancelled);
    let run = finished.run().as_str();
    drop(executor);
    drop(store);

    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let lines: Vec<&str> = listed.text().lines().collect();
    assert_eq!(lines[0], "runs: 1");
    let fields: Vec<&str> = lines[1].split('\t').collect();
    assert_eq!(&fields[..3], [run, "cancelled", "echo 1.0.0"]);

    let shown = whizbang(&["show", run], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    for line in [
        format!("run: {run}"),
        "request: order-9".to_owned(),
        "status: cancelled".to_owned(),
        "outputs: none".to_owned(),
        "diagnostics: 1".to_owned(),
    ] {
        assert!(
            text.lines().any(|l| l == line),
            "{line:?} is not in:\n{text}"
        );
    }
    let shown = whizbang(&["show", run, "--json"], &root);
    let document: serde_json::Value = serde_json::from_slice(&shown.out).unwrap();
    let schema: serde_json::Value = serde_json::from_str(RUN_RECORD_SCHEMA).unwrap();
    validate(&schema, &document).unwrap();
    assert_eq!(document["outcome"]["status"], "cancelled");
    assert_eq!(document["outcome"]["error"], serde_json::Value::Null);
}

#[test]
fn a_failed_runs_record_and_diagnostics_are_kept_and_readable() {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (_, failed) = with_two_runs(&root);
    let shown = whizbang(&["show", &failed], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    assert!(text.contains("status: error\n"), "{text}");
    assert!(text.contains("error: echo: it broke\n"), "{text}");
    assert!(text.contains("outputs: none\n"), "{text}");
    assert!(!text.contains("completed"), "{text}");
    // What it reported and wrote before it failed.
    let journal = whizbang(&["show", &failed, "--diagnostic", "journal"], &root);
    assert_eq!(journal.code, Some(0), "{}", journal.err);
    assert_eq!(journal.text().lines().count(), 1);
    assert!(journal.text().contains(r#""message":"echo: hello again""#));
    let written = whizbang(
        &["show", &failed, "--diagnostic", "diagnostics/echo.txt"],
        &root,
    );
    assert_eq!(written.out, b"hello again");
    // The record itself is one of the run's names.
    let record = whizbang(&["show", &failed, "--diagnostic", "record"], &root);
    let json = whizbang(&["show", &failed, "--json"], &root);
    assert_eq!(record.out, json.out);
    // `store list` counts what the run holds: no output, and four diagnostic
    // references: the admission, what the action wrote, the journal and the record.
    let out = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))
        .args(["store", "list", "--store"])
        .arg(&root)
        .output()
        .unwrap();
    let listed = String::from_utf8(out.stdout).unwrap();
    assert!(
        listed.contains(&format!("{failed}\toutputs 0\tdiagnostics 4\t")),
        "{listed}"
    );
}

/// An action that returns one location.
struct Find(ActionDescriptor);

fn the_place() -> Location {
    let photo = Binding::root(
        PixelDigest(Digest::of_bytes(b"a photo")),
        Space::flat(8, 6).unwrap(),
    );
    let origin = Origin::new(Step::new("find", "1.0.0")).unwrap();
    Location::new(photo, Shape::WholeImage, origin).unwrap()
}

impl Action for Find {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn run(&self, _: &PreparedCall, _: &Context) -> Result<Produced, Failure> {
        Ok(Produced::nothing().with("where", the_place()))
    }
}

#[test]
fn a_run_that_committed_an_output_is_shown_and_listed_with_it() {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let run = {
        let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
        let mut registry = whizbang::wiring::registry().expect("the registry builds");
        let find = whizbang_core::contract::Kind::Primitive;
        let find = ActionDescriptor::draft("find", "1.0.0", find, "A test action.").output(
            OutputPort::one("where", ArtifactType::Location, "Where it is."),
        );
        registry
            .register(Arc::new(Find(find.build().unwrap())))
            .unwrap();
        let executor = runner(registry, store);
        let finished = executor.submit(&Call::new("find")).unwrap();
        assert_eq!(finished.outcome().outputs().len(), 1);
        finished.run().as_str().to_owned()
    };
    let shown = whizbang(&["show", &run], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let id = the_place().id();
    assert!(
        shown
            .text()
            .contains(&format!("outputs: 1\n  where\tlocation {id}\n")),
        "{}",
        shown.text()
    );
    // `store list` counts what the run holds: one output, and its admission, its
    // journal and its record.
    let out = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))
        .args(["store", "list", "--store"])
        .arg(&root)
        .output()
        .unwrap();
    let listed = String::from_utf8(out.stdout).unwrap();
    assert!(
        listed.contains(&format!("{run}\toutputs 1\tdiagnostics 3\t")),
        "{listed}"
    );
}

#[test]
fn what_cannot_be_shown_is_a_complaint_and_not_a_crash() {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (completed, _) = with_two_runs(&root);
    let complaint = |args: &[&str], what: &str| {
        let ran = whizbang(args, &root);
        assert_eq!(ran.code, Some(1), "{args:?}: {}", ran.text());
        assert!(ran.out.is_empty());
        assert!(ran.err.contains(what), "{args:?}: {}", ran.err);
    };
    complaint(&["show", "absent"], "the store holds no run absent");
    complaint(
        &["show", &completed, "--diagnostic", "nothing"],
        "holds nothing named nothing",
    );
    // What is echoed of an argument is escaped and cut.
    let long = format!("a\u{1b}[31m{}", "z".repeat(500));
    let ran = whizbang(&["show", &long], &root);
    assert_eq!(ran.code, Some(1));
    assert!(!ran.err.contains('\u{1b}'), "{:?}", ran.err);
    assert!(ran.err.len() < 200, "{}", ran.err);
    // No store: neither command makes one.
    let nowhere = dir.path().join("nowhere");
    let ran = whizbang(&["list"], &nowhere);
    assert_eq!(ran.code, Some(1));
    assert!(ran.err.contains("there is no store"), "{}", ran.err);
    assert!(!nowhere.exists());
    // --json and --diagnostic are two questions.
    let ran = whizbang(
        &["show", &completed, "--json", "--diagnostic", "journal"],
        &root,
    );
    assert_eq!(ran.code, Some(2), "{}", ran.err);
}

#[test]
fn runs_that_other_hands_made_are_listed_and_shown_as_they_are() {
    // A store is not trusted to hold only what this build wrote. A run with an id the
    // executor would never make, with a control character in it; a run with no record;
    // a run whose record is not one; a run holding an output.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (completed, _) = with_two_runs(&root);
    let json = whizbang(&["show", &completed, "--json"], &root);
    let loose = "Loose \u{1b}[2J Run";
    assert!(RunId::parse(loose).is_err());
    let renamed = json.text().replace(
        &format!(r#""run":"{completed}""#),
        r#""run":"Loose \u001b[2J Run""#,
    );
    {
        let store = Store::open_existing(&root, Arc::new(RealFs)).unwrap();
        let mut publication = store.begin().unwrap();
        let mut put = |run: &str, name: &str, kind: Kind, bytes: &[u8]| {
            publication.put_in(run, name, kind, bytes).unwrap();
        };
        put("Loose Run", "record", Kind::Diagnostic, renamed.as_bytes());
        put("bare", "mask", Kind::Output, b"an output");
        put(
            "broken",
            "record",
            Kind::Diagnostic,
            b"\x1b[31mnot a record\n",
        );
        put("stolen", "record", Kind::Diagnostic, &json.out);
        publication.publish().unwrap();
        // The store refuses an id with a control character; a generation file that
        // other hands wrote can still hold one. This one is edited to, written again
        // as the whole store in one file first (ADR 0047).
        drop(store);
        let file = whizbang_testkit::stored::whole(&root);
        let text = std::fs::read_to_string(&file).unwrap();
        assert!(text.contains(r#""Loose Run""#));
        let text = text.replace(r#""Loose Run""#, r#""Loose \u001b[2J Run""#);
        std::fs::remove_file(&file).unwrap();
        std::fs::write(&file, text).unwrap();
    }

    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let text = listed.text();
    assert!(!text.contains('\u{1b}'), "{text:?}");
    assert!(text.starts_with("runs: 6\n"), "{text}");
    assert!(
        text.contains("Loose \\u{1b}[2J Run\tcompleted\techo 1.0.0\t"),
        "{text}"
    );
    assert!(text.contains("bare\tno record\n"), "{text}");
    assert!(
        text.contains("broken\trecord not read: not a run record"),
        "{text}"
    );
    assert!(
        text.contains("stolen\trecord not read: the record names another run"),
        "{text}"
    );

    // A run that `list` shows can be shown, whatever its id.
    let shown = whizbang(&["show", loose], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    assert!(!shown.text().contains('\u{1b}'));
    assert!(shown.text().starts_with("run: Loose \\u{1b}[2J Run\n"));
    let shown = whizbang(&["show", "bare"], &root);
    assert_eq!(shown.code, Some(1));
    assert!(shown.err.contains("the run has no record"), "{}", shown.err);
    let shown = whizbang(&["show", "broken"], &root);
    assert_eq!(shown.code, Some(1));
    assert!(!shown.err.contains('\u{1b}'), "{:?}", shown.err);
    // An output is not handed out as a diagnostic.
    let shown = whizbang(&["show", "bare", "--diagnostic", "mask"], &root);
    assert_eq!(shown.code, Some(1));
    assert!(
        shown.err.contains("is an output, not a diagnostic"),
        "{}",
        shown.err
    );
}

#[test]
fn every_listed_run_can_be_shown_from_its_listed_line() {
    // `list` escapes an id that holds a control character and cuts one over 64
    // characters, so what it prints is not always the id. `show` takes the id as it is
    // listed too: copied from a line of `list`, it finds the run.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (completed, _) = with_two_runs(&root);
    let json = whizbang(&["show", &completed, "--json"], &root);
    let record_of = |run: &str| {
        let named = format!(r#""run":{}"#, serde_json::to_string(run).unwrap());
        let record = json
            .text()
            .replace(&format!(r#""run":"{completed}""#), &named);
        assert!(record.contains(&named));
        record
    };
    let long = format!("long-{}", "z".repeat(70));
    let twins = [
        format!("{}-one", "t".repeat(64)),
        format!("{}-two", "t".repeat(64)),
    ];
    // An id that is, letter for letter, how another id is listed.
    let escaped = "Loose \\u{1b}[2J Run";
    {
        let store = Store::open_existing(&root, Arc::new(RealFs)).unwrap();
        let mut publication = store.begin().unwrap();
        let mut ids = vec!["Loose Run", long.as_str(), escaped];
        ids.extend(twins.iter().map(String::as_str));
        for id in ids {
            let record = record_of(&id.replace("Loose Run", "Loose \u{1b}[2J Run"));
            let kind = Kind::Diagnostic;
            publication
                .put_in(id, "record", kind, record.as_bytes())
                .unwrap();
        }
        publication.publish().unwrap();
        // Written again as the whole store in one file, so that a run's id can be
        // changed by hand (ADR 0047).
        drop(store);
        let file = whizbang_testkit::stored::whole(&root);
        let text = std::fs::read_to_string(&file).unwrap();
        let text = text.replace(r#""Loose Run""#, r#""Loose \u001b[2J Run""#);
        std::fs::remove_file(&file).unwrap();
        std::fs::write(&file, text).unwrap();
    }
    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let lines: Vec<&str> = listed.text().lines().skip(1).collect();
    assert_eq!(lines.len(), 7, "{}", listed.text());
    let mut twice = 0;
    for line in lines {
        let (id, rest) = line.split_once('\t').unwrap();
        assert!(!rest.is_empty(), "{line}");
        let shown = whizbang(&["show", id], &root);
        if id.starts_with("tttt") {
            // Two runs are listed so: `show` says that, and shows neither.
            twice += 1;
            assert_eq!(shown.code, Some(1), "{id}");
            assert!(
                shown.err.contains("2 runs are listed as tttt")
                    && shown.err.contains("`whizbang store list` prints"),
                "{}",
                shown.err
            );
            continue;
        }
        if id == escaped {
            // This line is of the run whose id holds the escape character, and its
            // text is also, letter for letter, the id of another run: `show` refuses
            // to choose, and the last part of this test says what it says.
            assert_eq!(shown.code, Some(1), "{id}");
            continue;
        }
        assert_eq!(shown.code, Some(0), "{id}: {}", shown.err);
        // The run that was shown is the one of that line.
        let first = shown.text().lines().next().unwrap();
        assert_eq!(first, format!("run: {id}"), "{id}");
    }
    assert_eq!(twice, 2);
    // A text that is the id of one run and how another run is listed is not taken
    // for either: an id always means its own run, and here that would show a run
    // other than the one whose line was copied. Both are named, escaped. The run
    // with the escape character is shown by its id itself, and the other by what
    // `list` prints of it, which is no run's id.
    let both = whizbang(&["show", escaped, "--json"], &root);
    assert_eq!(both.code, Some(1));
    assert!(both.out.is_empty());
    assert_eq!(
        both.err,
        "whizbang: Loose \\u{1b}[2J Run is the id of one run and is how `runs list` prints \
         another run. `runs list` prints the first as Loose \\\\u{1b}[2J Run: give that for \
         it. Give the second by its id, which holds a character that is printed escaped, or \
         is longer than is printed; `whizbang store list` prints ids whole, with their \
         escapes\n"
    );
    let raw = whizbang(&["show", "Loose \u{1b}[2J Run", "--json"], &root);
    assert!(
        raw.text().contains(r#""run":"Loose \u001b[2J Run""#),
        "{}",
        raw.text()
    );
    let spelt_so = whizbang(&["show", "Loose \\\\u{1b}[2J Run", "--json"], &root);
    assert!(
        spelt_so.text().contains(r#""run":"Loose \\u{1b}[2J Run""#),
        "{}",
        spelt_so.text()
    );
    // An id comes before what is listed: with the run of the escape character gone,
    // the text means the run of that id and no other.
    {
        let store = Store::open_existing(&root, Arc::new(RealFs)).unwrap();
        store.delete(&["Loose \u{1b}[2J Run"]).unwrap();
    }
    let exact = whizbang(&["show", escaped, "--json"], &root);
    assert!(
        exact.text().contains(r#""run":"Loose \\u{1b}[2J Run""#),
        "{}",
        exact.err
    );
    // An id that `list` cut is taken whole as well.
    for twin in &twins {
        assert_eq!(whizbang(&["show", twin], &root).code, Some(0));
    }
    // The cut id of the long run, as listed, finds it.
    let cut: String = long.chars().take(64).collect();
    let found = whizbang(&["show", &format!("{cut}..."), "--json"], &root);
    assert!(found.text().contains(&long), "{}", found.err);
    // What is listed as no run is still no run.
    let ran = whizbang(&["show", "absent..."], &root);
    assert_eq!(ran.code, Some(1));
    assert!(
        ran.err.contains("the store holds no run absent..."),
        "{}",
        ran.err
    );
}

#[test]
fn a_refusal_is_printed_as_the_core_says_it_once_escaped_and_whole() {
    // A record that is not one, with an escape sequence in a field's name. The core's
    // sentence quotes it escaped; the command prints that sentence as it is, so a
    // backslash is one backslash and the sentence is not cut a second time.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    with_two_runs(&root);
    {
        let store = Store::open_existing(&root, Arc::new(RealFs)).unwrap();
        let mut publication = store.begin().unwrap();
        publication
            .put_in(
                "broken",
                "record",
                Kind::Diagnostic,
                b"{\"record\":\"run/3\",\"\\u001b[2J\":1}\n",
            )
            .unwrap();
        publication.publish().unwrap();
    }
    let expected = "not a run record: unknown field `\\u{1b}[2J`, expected one of `record`";
    let listed = whizbang(&["list"], &root);
    let line = listed
        .text()
        .lines()
        .find(|line| line.starts_with("broken\t"))
        .unwrap();
    assert!(line.contains(expected), "{line}");
    assert!(line.contains(" at line 1 column "), "{line}");
    let shown = whizbang(&["show", "broken"], &root);
    assert_eq!(shown.code, Some(1));
    assert!(shown.err.contains(expected), "{}", shown.err);
    assert!(shown.err.contains(" at line 1 column "), "{}", shown.err);
    assert!(!shown.err.contains('\u{1b}'));

    // A record of the version before this one is another version, and is said to be.
    {
        let store = Store::open_existing(&root, Arc::new(RealFs)).unwrap();
        let mut publication = store.begin().unwrap();
        publication
            .put_in(
                "older",
                "record",
                Kind::Diagnostic,
                b"{\"record\":\"run/1\",\"spend\":[]}\n",
            )
            .unwrap();
        publication.publish().unwrap();
    }
    let shown = whizbang(&["show", "older"], &root);
    assert_eq!(shown.code, Some(1));
    assert!(
        shown.err.contains(
            "a record of another version: run/1, and this build reads run/9, run/8, run/7, run/6, run/5, run/4"
        ),
        "{}",
        shown.err
    );
    // And `runs list` lists the run with the same reason, in place of its fields.
    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let expected = "older\trecord not read: a record of another version: run/1, and this build \
                    reads run/9, run/8, run/7, run/6, run/5, run/4, run/3 and run/2";
    assert!(
        listed.text().lines().any(|line| line == expected),
        "{}",
        listed.text()
    );
}

#[test]
fn runs_show_escapes_every_text_a_run_was_given() {
    // An escape sequence in an argument's text, in an error's message and in the reason
    // a run was invalid: `show` prints none of it as a control character.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (failed, invalid) = {
        let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
        let mut registry = whizbang::wiring::registry().unwrap();
        registry.register(Arc::new(Echo::new())).unwrap();
        let executor = runner(registry, store);
        let failed = executor
            .submit(
                &echo("text \u{1b}[31m red").argument("fail", Value::text("it \u{1b}[2J broke")),
            )
            .unwrap();
        let invalid = executor
            .submit(&echo("fine").argument("invalid", Value::text("no \u{7} bell")))
            .unwrap();
        (
            failed.run().as_str().to_owned(),
            invalid.run().as_str().to_owned(),
        )
    };
    let plain = |text: &str| {
        !text
            .chars()
            .any(|c| c.is_control() && c != '\n' && c != '\t')
    };
    let shown = whizbang(&["show", &failed], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    assert!(plain(text), "{text:?}");
    assert!(
        text.contains("error: echo: it \\u{1b}[2J broke\n"),
        "{text}"
    );
    assert!(
        text.contains("  text = \"text \\u{1b}[31m red\"\n"),
        "{text}"
    );
    let shown = whizbang(&["show", &invalid], &root);
    let text = shown.text();
    assert!(plain(text), "{text:?}");
    assert!(text.contains("invalid: no \\u{7} bell\n"), "{text}");
}

#[test]
fn a_reader_that_stops_reading_is_not_an_error() {
    // The command's output goes to a pipe nobody reads, as `whizbang runs list | head -1`
    // leaves it once `head` has gone. That is not a failure: nothing is said, and the
    // exit is 0. The same for `store list` and `describe`.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (completed, _) = with_two_runs(&root);
    let store = root.to_str().unwrap();
    for args in [
        vec!["runs", "list", "--store", store],
        vec!["runs", "show", &completed, "--json", "--store", store],
        vec!["store", "list", "--store", store],
        vec!["describe"],
    ] {
        let (reader, writer) = std::io::pipe().unwrap();
        drop(reader);
        let out = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))
            .args(&args)
            .stdout(writer)
            .output()
            .unwrap();
        let err = String::from_utf8(out.stderr).unwrap();
        assert_eq!(out.status.code(), Some(0), "{args:?}: {err}");
        assert!(err.is_empty(), "{args:?}: {err}");
    }
}

/// An action whose run cannot be ended: it has the store's file system refuse the next
/// call that changes the disk, which is the first of the publication that ends its run.
struct Boom(ActionDescriptor, Arc<ShimFs>);

impl Action for Boom {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn run(&self, _: &PreparedCall, _: &Context) -> Result<Produced, Failure> {
        self.1.refuse_before(self.1.events().len());
        Ok(Produced::nothing())
    }
}

#[test]
fn a_run_that_was_admitted_and_did_not_end_is_listed_and_shown_as_such() {
    // A run is in the store from its admission. One whose end the store could not
    // write never ends: it stays as it was admitted, which is also what a process that
    // died while an action ran leaves. `runs list` and `runs show` say so, with what
    // the admission holds.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let id = RequestId::parse("order-17").unwrap();
    let request = |action: &str| Request::new(Call::new(action)).with_id(id.clone());
    {
        let fs = Arc::new(ShimFs::new());
        let store = Arc::new(Store::open(&root, fs.clone()).unwrap());
        let mut registry = whizbang::wiring::registry().expect("the registry builds");
        let boom = whizbang_core::contract::Kind::Primitive;
        let boom = ActionDescriptor::draft("boom", "1.2.3", boom, "A test action.");
        registry
            .register(Arc::new(Boom(boom.build().unwrap(), fs)))
            .unwrap();
        let executor = runner(registry, store);
        let unended = executor.request(&request("boom"));
        assert!(matches!(unended, Err(CallError::Store(_))), "{unended:?}");
        // The same request again, in the process that admitted it, is not run again.
        let Ok(Answer::Repeat(earlier)) = executor.request(&request("boom")) else {
            panic!("the request ran again");
        };
        let abandoned = matches!(earlier.state(), RunState::Abandoned { failure: Some(_) });
        assert!(abandoned, "{:?}", earlier.state());
    }
    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let lines: Vec<&str> = listed.text().lines().collect();
    assert_eq!(lines[0], "runs: 1");
    let fields: Vec<&str> = lines[1].split('\t').collect();
    let run = fields[0].to_owned();
    assert_eq!(
        fields[1..3],
        ["admitted, not ended", "boom 1.2.3"],
        "{lines:?}"
    );
    assert!(fields[3].ends_with('Z'), "{lines:?}");
    assert_eq!(fields.len(), 4);

    let shown = whizbang(&["show", &run], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    assert!(
        text.starts_with(&format!(
            "run: {run}\nrequest: order-17\nparent: none\naction: boom 1.2.3\nstatus: admitted, not ended\n\
             started: "
        )),
        "{text}"
    );
    assert!(
        text.ends_with(
            "spend: $0.00 reserved\nrecord: none: the run was admitted and has not ended; it is executing, or the \
             process that ran it ended first\n"
        ),
        "{text}"
    );
    assert_eq!(text.lines().count(), 8, "{text}");
    // Its admission is one of its names, and is printed as it is stored.
    let admission = whizbang(&["show", &run, "--diagnostic", "admitted"], &root);
    let admission = Admission::from_bytes(&admission.out).unwrap();
    assert_eq!(admission.run().as_str(), run);
    assert_eq!(admission.request(), Some(&id));
    // There is no record to print as JSON, and the complaint says why.
    let json = whizbang(&["show", &run, "--json"], &root);
    assert_eq!(json.code, Some(1), "{}", json.err);
    assert!(
        json.err
            .contains("has no record: it was admitted and has not ended"),
        "{}",
        json.err
    );
    assert!(json.out.is_empty());
}

#[test]
fn a_run_a_killed_process_left_is_ended_by_the_next_writing_command_and_then_shown_as_interrupted()
{
    // A process loses power while its action runs: the run stays as it was admitted.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let id = RequestId::parse("order-17").unwrap();
    {
        let fs = Arc::new(ShimFs::new());
        let store = Arc::new(Store::open(&root, fs.clone()).unwrap());
        let mut registry = whizbang::wiring::registry().expect("the registry builds");
        let boom = whizbang_core::contract::Kind::Primitive;
        let boom = ActionDescriptor::draft("boom", "1.2.3", boom, "A test action.");
        registry
            .register(Arc::new(Boom(boom.build().unwrap(), fs)))
            .unwrap();
        let executor = runner(registry, store);
        let left = executor.request(&Request::new(Call::new("boom")).with_id(id));
        assert!(matches!(left, Err(CallError::Store(_))), "{left:?}");
    }
    // A command that reads ends nothing: the run is listed as it was left, by
    // whichever reader, however often.
    for _ in 0..2 {
        let listed = whizbang(&["list"], &root);
        assert!(
            listed.text().contains("\tadmitted, not ended\t"),
            "{}",
            listed.text()
        );
    }
    let run = whizbang(&["list"], &root);
    let run = run
        .text()
        .lines()
        .nth(1)
        .unwrap()
        .split('\t')
        .next()
        .unwrap()
        .to_owned();
    // The next command that opens the store to write recovers it first: here, a
    // prune, by the real binary, with the recovery the binary is wired with.
    let pruned = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))
        .args(["store", "prune", "--store"])
        .arg(&root)
        .output()
        .unwrap();
    assert_eq!(pruned.status.code(), Some(0));
    // The run is ended: an error, interrupted, with what its admission said and
    // everything else named as lost. `runs list` says so in its line.
    let listed = whizbang(&["list"], &root);
    let line: Vec<&str> = listed.text().lines().nth(1).unwrap().split('\t').collect();
    assert_eq!(
        line[..3],
        [
            run.as_str(),
            "error, interrupted (everything but what its admission says is lost)",
            "boom 1.2.3"
        ]
    );
    let shown = whizbang(&["show", &run], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    for line in [
        format!("run: {run}"),
        "request: order-17".to_owned(),
        "action: boom 1.2.3".to_owned(),
        "status: error".to_owned(),
        "error: interrupted: the process that ran it ended before the run did".to_owned(),
        "lost: arguments, settings, inputs, refusals, durations, models, requests, egress, \
         steps, judge, diagnostics, version"
            .to_owned(),
        "egress: unknown".to_owned(),
    ] {
        has_line(text, &line);
    }
    let json = whizbang(&["show", &run, "--json"], &root);
    let document: serde_json::Value = serde_json::from_slice(&json.out).unwrap();
    let schema: serde_json::Value = serde_json::from_str(RUN_RECORD_SCHEMA).unwrap();
    validate(&schema, &document).unwrap();
    assert_eq!(document["outcome"]["error"]["kind"], "interrupted");
    // Its record is the one made from its admission alone.
    let admission = whizbang(&["show", &run, "--diagnostic", "admitted"], &root);
    let admission = Admission::from_bytes(&admission.out).unwrap();
    let made = RunRecord::interrupted(Left {
        run: admission.run(),
        whizbang: document["identity"]["whizbang"].as_str().unwrap(),
        admitted: Some(Admitted {
            request: admission.request(),
            parent: admission.parent(),
            action: admission.action(),
            version: admission.version(),
            reserved_micros: admission.reserved_micros(),
            start_ms: admission.start_ms(),
        }),
        end_ms: document["time"]["end_ms"].as_u64().unwrap(),
    });
    let stored = whizbang(&["show", &run, "--diagnostic", "record"], &root);
    assert_eq!(stored.out, made.unwrap().to_bytes());
    // A second writing command finds it ended, and ends nothing twice.
    let before = whizbang(&["show", &run, "--json"], &root).out;
    let again = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))
        .args(["store", "prune", "--store"])
        .arg(&root)
        .output()
        .unwrap();
    assert_eq!(again.status.code(), Some(0));
    assert_eq!(whizbang(&["show", &run, "--json"], &root).out, before);
}

#[test]
fn a_run_shows_the_request_id_it_was_made_for() {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let run = {
        let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
        let mut registry = whizbang::wiring::registry().expect("the registry builds");
        registry.register(Arc::new(Echo::new())).unwrap();
        let executor = runner(registry, store);
        let request = Request::new(echo("hello")).with_id(RequestId::parse("order-17").unwrap());
        executor
            .request(&request)
            .unwrap()
            .run()
            .as_str()
            .to_owned()
    };
    let shown = whizbang(&["show", &run], &root);
    assert!(
        shown
            .text()
            .starts_with(&format!("run: {run}\nrequest: order-17\n")),
        "{}",
        shown.text()
    );
    let json: serde_json::Value =
        serde_json::from_slice(&whizbang(&["show", &run, "--json"], &root).out).unwrap();
    assert_eq!(json["identity"]["request"], "order-17");
}

#[test]
fn a_run_whose_admission_is_not_one_is_listed_and_shown_with_the_reason() {
    // A run that holds something under `admitted` that this build does not read, and no
    // record: it is not said to have no record and nothing else.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    {
        let store = Store::open(&root, Arc::new(RealFs)).unwrap();
        let mut publication = store.begin().unwrap();
        publication
            .put_in(
                "odd",
                "admitted",
                Kind::Diagnostic,
                b"{\"record\":\"admission/9\"}\n",
            )
            .unwrap();
        publication.publish().unwrap();
    }
    let listed = whizbang(&["list"], &root);
    assert_eq!(
        listed.text().lines().nth(1).unwrap(),
        "odd\tno record; admission not read: not an admission: a record of another kind or \
         version: admission/9"
    );
    let shown = whizbang(&["show", "odd"], &root);
    assert_eq!(shown.code, Some(1));
    assert!(
        shown.err.contains(
            "the run has no record, and its admission is not read: not an admission: a \
             record of another kind or version: admission/9"
        ),
        "{}",
        shown.err
    );
}

/// An action that calls `echo`, and then an action there is none of.
struct Nests(ActionDescriptor);

impl Action for Nests {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn run(&self, _: &PreparedCall, context: &Context) -> Result<Produced, Failure> {
        let inner = context.executor().submit(&echo("inside"));
        assert!(inner.is_ok(), "{inner:?}");
        let refused = context.executor().submit(&Call::new("no\u{1b}such"));
        assert!(matches!(refused, Err(CallError::Refused(_))), "{refused:?}");
        Ok(Produced::nothing())
    }
}

#[test]
fn a_run_another_run_called_is_marked_in_the_list_and_each_is_shown_with_the_other() {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let parent = {
        let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
        let mut registry = whizbang::wiring::registry().expect("the registry builds");
        registry.register(Arc::new(Echo::new())).unwrap();
        let kind = whizbang_core::contract::Kind::Primitive;
        let nests = ActionDescriptor::draft("nests", "1.0.0", kind, "A test action.");
        registry
            .register(Arc::new(Nests(nests.build().unwrap())))
            .unwrap();
        let executor = runner(registry, store);
        let finished = executor.submit(&Call::new("nests")).unwrap();
        assert_eq!(finished.outcome().name(), "completed");
        finished.run().as_str().to_owned()
    };

    // The list marks the run that was called, with the run that called it.
    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let lines: Vec<Vec<&str>> = listed
        .text()
        .lines()
        .skip(1)
        .map(|line| line.split('\t').collect())
        .collect();
    assert_eq!(lines.len(), 2);
    let of = |action: &str| lines.iter().find(|fields| fields[2] == action).unwrap();
    assert_eq!(of("nests 1.0.0").len(), 5);
    assert_eq!(of("nests 1.0.0")[0], parent);
    let child = of("echo 1.0.0")[0].to_owned();
    assert_eq!(of("echo 1.0.0")[5], format!("called by {parent}"));

    // Each is shown with the other: the parent of one, a step of the other. What was
    // refused is shown escaped.
    let shown = whizbang(&["show", &child], &root);
    assert!(shown.text().contains(&format!("\nparent: {parent}\n")));
    assert!(shown.text().contains("\nsteps: none\n"));
    let shown = whizbang(&["show", &parent], &root);
    let text = shown.text();
    assert!(text.contains("\nparent: none\n"), "{text}");
    let step = format!("\nsteps: 1\n  call\t{child}\techo\tcompleted\n");
    assert!(text.contains(&step), "{text}");
    let refusal = "\nrefusals: 1\n  none\tunknown_action\tno action named no\\u{1b}such is \
                   registered\n";
    assert!(text.contains(refusal), "{text}");
    assert!(!shown.out.contains(&0x1b));
}

// --- run/3: what a record lists, and what it has lost (ADR 0013) ------------------------------

const EMPTY: &str = "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/// A `run/3` record of a run that ended by itself, with two settings, a paid request,
/// a refusal of a request and two entries of where data went.
fn ordinary_record() -> String {
    [
        r#"{"record":"run/3","#,
        r#""identity":{"run":"1000-1","request":"req-7","parent":null,"whizbang":"0.0.1"},"#,
        r#""asked":{"action":"heal","version":"1.0.0","#,
        r#""arguments":[{"name":"text","value":{"text":"hello"}}],"#,
        r#""settings":[{"name":"backends.fill.model","value":{"text":"bria-erase"}},"#,
        r#"{"name":"backends.fill.steps","value":{"integer":20}}],"#,
        r#""config":""#,
        EMPTY,
        r#""},"inputs":[],"outputs":[],"#,
        r#""outcome":{"status":"completed","error":null,"invalid":null,"#,
        r#""refusals":[{"action":null,"kind":"request_not_approved","#,
        r#""why":"the recipient is not approved for source images"}],"#,
        r#""refusals_omitted":0,"lost":[]},"#,
        r#""time":{"start_ms":1000,"end_ms":1003,"#,
        r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1}]},"#,
        r#""models":[{"capability":"fill","backend":"fake","model":"m","version":"1","#,
        r#""device":null,"cached":null,"ended":"answered"}],"#,
        r#""spend":{"reserved_micros":500,"requests":[{"request":0,"reserved_micros":500,"#,
        r#""settled_micros":900,"unresolved_micros":0,"stage":"answered","over_bound":true}]},"#,
        r#""egress":[{"origin":"https://api.example.com","account":"acct...","#,
        r#""classes":["source_images","prompts"],"outcome":"sent"},"#,
        r#"{"origin":"https://eu.example.net:8443","account":null,"#,
        r#""classes":["derived_images"],"outcome":"refused"}],"#,
        r#""steps":[],"judge":[],"diagnostics":[]}"#,
        "\n",
    ]
    .concat()
}

/// What `runs show` prints of this record, held by a store as the record of the run
/// `1000-1` and nothing else.
fn shown_of(record: &[u8]) -> String {
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let store = Store::open(&root, Arc::new(RealFs)).unwrap();
    let mut publication = store.begin().unwrap();
    publication
        .put_in("1000-1", "record", Kind::Diagnostic, record)
        .unwrap();
    publication.publish().unwrap();
    drop(store);
    let shown = whizbang(&["show", "1000-1"], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    shown.text().to_owned()
}

fn has_line(text: &str, line: &str) {
    assert!(
        text.lines().any(|shown| shown == line),
        "{line:?} in:\n{text}"
    );
}

#[test]
fn runs_show_prints_the_settings_the_paid_requests_and_where_data_went() {
    let text = shown_of(ordinary_record().as_bytes());
    for line in [
        "settings: 2",
        "  backends.fill.model = \"bria-erase\"",
        "  backends.fill.steps = 20",
        // Money is printed in US dollars, as `whizbang spend status` prints it, and
        // the run's requests are added up: what the run cost.
        "spend: $0.0005 reserved; paid requests: 1; cost: $0.0009",
        "  request 0\tanswered\theld $0.0005\tsettled $0.0009\tunresolved $0.00\tover its bound",
        "egress: 2",
        "  https://api.example.com\tacct...\tsource_images, prompts\tsent",
        "  https://eu.example.net:8443\tnone\tderived_images\trefused",
        "refusals: 1",
        "  none\trequest_not_approved\tthe recipient is not approved for source images",
    ] {
        has_line(&text, line);
    }
    // Nothing of this run is lost, and nothing is said to be.
    assert!(
        !text.contains("unknown") && !text.contains("lost"),
        "{text}"
    );
}

#[test]
fn runs_show_says_how_much_of_what_a_run_cost_is_of_requests_that_no_answer_settled() {
    // A second request, which timed out: no answer settled it, so it counts at its
    // bound, and the cost says how much of the sum is such requests. A run whose
    // requests were all settled by an answer says no such thing.
    let settled = ordinary_record();
    assert!(!shown_of(settled.as_bytes()).contains("of which"));
    let both = settled
        .replace(
            r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1}]"#,
            r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1},{"of":"request","index":1,"start_ms":1002,"ms":1}]"#,
        )
        .replace(
            r#""device":null,"cached":null,"ended":"answered"}],"#,
            r#""device":null,"cached":null,"ended":"answered"},{"capability":"fill","backend":"fake","model":"m","version":"1","device":null,"cached":null,"ended":"timed_out"}],"#,
        )
        .replace(
            r#""stage":"answered","over_bound":true}]"#,
            r#""stage":"answered","over_bound":true},{"request":1,"reserved_micros":500,"settled_micros":500,"unresolved_micros":500,"stage":"unresolved","over_bound":false}]"#,
        )
        .replace(r#""spend":{"reserved_micros":500,"#, r#""spend":{"reserved_micros":1000,"#);
    assert_ne!(both, settled);
    let text = shown_of(both.as_bytes());
    has_line(
        &text,
        "spend: $0.001 reserved; paid requests: 2; cost: $0.0014, of which $0.0005 is of \
         requests that no answer settled",
    );
    has_line(
        &text,
        "  request 1\tunresolved\theld $0.0005\tsettled $0.0005\tunresolved $0.0005",
    );
}

#[test]
fn runs_show_adds_up_what_the_runs_a_cancelled_run_called_cost() {
    // A recipe cancelled while its fill was out: the recipe sent no request of its own,
    // and its child's request, which no answer settled, is booked at its bound.
    let child = ordinary_record()
        .replace(
            r#""identity":{"run":"1000-1","request":"req-7","parent":null,"#,
            r#""identity":{"run":"1000-2","request":null,"parent":"1000-1","#,
        )
        .replace(r#""status":"completed""#, r#""status":"cancelled""#)
        .replace(r#""ended":"answered""#, r#""ended":"timed_out""#)
        .replace(
            r#""spend":{"reserved_micros":500,"requests":[{"request":0,"reserved_micros":500,"settled_micros":900,"unresolved_micros":0,"stage":"answered","over_bound":true}]}"#,
            r#""spend":{"reserved_micros":40000,"requests":[{"request":0,"reserved_micros":40000,"settled_micros":40000,"unresolved_micros":40000,"stage":"unresolved","over_bound":false}]}"#,
        );
    assert!(child.contains(r#""unresolved_micros":40000"#), "{child}");
    let parent = ordinary_record()
        .replace(r#""status":"completed""#, r#""status":"cancelled""#)
        .replace(r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1}]"#, r#""durations":[]"#)
        .replace(
            r#""models":[{"capability":"fill","backend":"fake","model":"m","version":"1","device":null,"cached":null,"ended":"answered"}],"#,
            r#""models":[],"#,
        )
        .replace(
            r#""spend":{"reserved_micros":500,"requests":[{"request":0,"reserved_micros":500,"settled_micros":900,"unresolved_micros":0,"stage":"answered","over_bound":true}]}"#,
            r#""spend":{"reserved_micros":40000,"requests":[]}"#,
        )
        .replace(
            r#""steps":[]"#,
            r#""steps":[{"step":"call","run":"1000-2","action":"fill","status":"cancelled"}]"#,
        );
    assert!(
        parent.contains(r#""requests":[]"#) && parent.contains("1000-2"),
        "{parent}"
    );
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let store = Store::open(&root, Arc::new(RealFs)).unwrap();
    let mut publication = store.begin().unwrap();
    publication
        .put_in("1000-1", "record", Kind::Diagnostic, parent.as_bytes())
        .unwrap();
    publication
        .put_in("1000-2", "record", Kind::Diagnostic, child.as_bytes())
        .unwrap();
    publication.publish().unwrap();
    drop(store);
    let shown = whizbang(&["show", "1000-1"], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    let text = shown.text();
    // Its own line says what it alone sent; the next adds the runs it called.
    has_line(
        text,
        "spend: $0.04 reserved; paid requests: none; cost: $0.00",
    );
    has_line(
        text,
        "with the runs it called: 1 run; paid requests: 1; cost: $0.04, of which $0.04 is \
         of requests that no answer settled",
    );
    // A run that called nothing says no such line.
    let alone = whizbang(&["show", "1000-2"], &root);
    assert!(
        !alone.text().contains("with the runs it called"),
        "{}",
        alone.text()
    );
}

#[test]
fn runs_show_adds_up_a_grandchilds_cost_and_says_how_many_runs_below_could_not_be_read() {
    // A loop (1000-1) called a recipe (1000-2), which called a fill (1000-3) that was
    // settled at four cents, and a run (1000-9) the store holds no record of.
    let unresolved = r#""spend":{"reserved_micros":500,"requests":[{"request":0,"reserved_micros":500,"settled_micros":900,"unresolved_micros":0,"stage":"answered","over_bound":true}]}"#;
    let none = r#""spend":{"reserved_micros":40000,"requests":[]}"#;
    let models_none = |record: String| {
        record
            .replace(r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1}]"#, r#""durations":[]"#)
            .replace(
                r#""models":[{"capability":"fill","backend":"fake","model":"m","version":"1","device":null,"cached":null,"ended":"answered"}],"#,
                r#""models":[],"#,
            )
            .replace(unresolved, none)
    };
    let top = models_none(ordinary_record()).replace(
        r#""steps":[]"#,
        r#""steps":[{"step":"call","run":"1000-2","action":"recipe","status":"completed"}]"#,
    );
    let middle = models_none(ordinary_record())
        .replace(
            r#""identity":{"run":"1000-1","request":"req-7","parent":null,"#,
            r#""identity":{"run":"1000-2","request":null,"parent":"1000-1","#,
        )
        .replace(
            r#""steps":[]"#,
            r#""steps":[{"step":"call","run":"1000-3","action":"fill","status":"completed"},{"step":"call","run":"1000-9","action":"fill","status":"completed"}]"#,
        );
    let leaf = ordinary_record()
        .replace(
            r#""identity":{"run":"1000-1","request":"req-7","parent":null,"#,
            r#""identity":{"run":"1000-3","request":null,"parent":"1000-2","#,
        )
        .replace(
            unresolved,
            r#""spend":{"reserved_micros":40000,"requests":[{"request":0,"reserved_micros":40000,"settled_micros":40000,"unresolved_micros":0,"stage":"answered","over_bound":false}]}"#,
        );
    assert!(top.contains("1000-2") && middle.contains("1000-9") && leaf.contains("1000-3"));
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let store = Store::open(&root, Arc::new(RealFs)).unwrap();
    let mut publication = store.begin().unwrap();
    for (run, record) in [("1000-1", &top), ("1000-2", &middle), ("1000-3", &leaf)] {
        publication
            .put_in(run, "record", Kind::Diagnostic, record.as_bytes())
            .unwrap();
    }
    publication.publish().unwrap();
    drop(store);
    let shown = whizbang(&["show", "1000-1"], &root);
    assert_eq!(shown.code, Some(0), "{}", shown.err);
    has_line(
        shown.text(),
        "with the runs it called: 2 runs; paid requests: 1; cost: $0.04; 1 run below it could \
         not be read, so this is at least what it cost",
    );
}

#[test]
fn show_prints_an_installations_identity_whole_and_two_installations_are_told_apart() {
    // Two requests of one run to one local model, answered from two installations
    // whose identities differ in their last seven digits alone: what a cut at 64
    // characters left the same. Each is printed whole, with the device that answered
    // and the cache the kind does not have (`run/4`, ADR 0025).
    let first = format!("sha256:{}{}", "a".repeat(57), "1234567");
    let second = format!("sha256:{}{}", "a".repeat(57), "7654321");
    assert_eq!(first.len(), 71);
    assert_eq!(first[..64], second[..64]);
    let model = |identity: &str, device: &str| {
        format!(
            r#"{{"capability":"segment","backend":"pack","model":"sam3","version":"{identity}","device":"{device}","cached":false,"ended":"answered"}}"#
        )
    };
    let record = ordinary_record()
        .replacen(r#""record":"run/3""#, r#""record":"run/4""#, 1)
        .replace(
            r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1}]"#,
            r#""durations":[{"of":"request","index":0,"start_ms":1001,"ms":1},{"of":"request","index":1,"start_ms":1002,"ms":1}]"#,
        )
        .replace(
            r#"{"capability":"fill","backend":"fake","model":"m","version":"1","device":null,"cached":null,"ended":"answered"}"#,
            &format!("{},{}", model(&first, "mps"), model(&second, "cpu")),
        );
    let text = shown_of(record.as_bytes());
    has_line(&text, "models: 2");
    has_line(
        &text,
        &format!("  segment\tpack sam3 {first}\tanswered\t1 ms\tdevice mps\tnot cached"),
    );
    has_line(
        &text,
        &format!("  segment\tpack sam3 {second}\tanswered\t1 ms\tdevice cpu\tnot cached"),
    );
    // A `run/3` record is shown as it was read: where its request was answered is
    // not known, and nothing of it is said to be lost.
    let text = shown_of(ordinary_record().as_bytes());
    has_line(
        &text,
        "  fill\tfake m 1\tanswered\t1 ms\tdevice not known\tcache not known",
    );
}

#[test]
fn runs_show_says_unknown_for_every_group_a_record_has_lost_and_never_none() {
    let run = RunId::parse("1000-1").unwrap();
    let request = RequestId::parse("req-7").unwrap();
    let admitted = Admitted {
        request: Some(&request),
        parent: None,
        action: "heal",
        version: "1.0.0",
        reserved_micros: Some(250_000),
        start_ms: 1000,
    };
    let left = |admitted| Left {
        run: &run,
        whizbang: "0.0.1",
        admitted,
        end_ms: 5000,
    };
    let lost = [
        "arguments: unknown",
        "settings: unknown",
        "inputs: unknown",
        "refusals: unknown",
        "models: unknown",
        "egress: unknown",
        "steps: unknown",
        "judge: unknown",
        "diagnostics: unknown",
        "config: unknown",
        "whizbang: 0.0.1 (the version that ended it; the version that ran it is unknown)",
    ];
    // A run a dead process left, its admission read: what the admission gives is
    // shown, and an interrupted run never reads as one that spent nothing.
    let interrupted = RunRecord::interrupted(left(Some(admitted))).unwrap();
    let text = shown_of(&interrupted.to_bytes());
    let known = [
        "action: heal 1.0.0",
        "request: req-7",
        "parent: none",
        "status: error",
        "spend: $0.25 reserved; paid requests: unknown; cost: unknown",
        "lost: arguments, settings, inputs, refusals, durations, models, requests, egress, \
         steps, judge, diagnostics, version",
    ];
    for line in lost.iter().chain(&known) {
        has_line(&text, line);
    }
    assert!(!text.contains("nothing reserved"), "{text}");
    let none: Vec<&str> = text.lines().filter(|l| l.ends_with(": none")).collect();
    // A root has no parent, which the admission says; and no run that did not
    // complete has an output, which is known and not lost.
    assert_eq!(none, ["parent: none", "outputs: none"], "{text}");

    // The same, its admission not readable: the action, the start and what was
    // reserved are unknown too, and so are the request's id and the parent.
    let unread = RunRecord::interrupted(left(None)).unwrap();
    let text = shown_of(&unread.to_bytes());
    let known = [
        "action: unknown unknown",
        "request: unknown",
        "parent: unknown",
        "started: unknown",
        "spend: unknown; paid requests: unknown; cost: unknown",
        "lost: arguments, settings, inputs, refusals, durations, models, requests, egress, \
         steps, judge, diagnostics, version, admission",
    ];
    for line in lost.iter().chain(&known) {
        has_line(&text, line);
    }
    let none: Vec<&str> = text.lines().filter(|l| l.ends_with(": none")).collect();
    assert_eq!(none, ["outputs: none"], "{text}");
    assert!(!text.contains("nothing reserved"), "{text}");
}

#[test]
fn runs_list_and_runs_show_show_an_interrupted_run_as_ended_in_error_interrupted_with_what_is_lost_escaped()
 {
    // Two runs a dead process left, as a recovery ends them: one whose admission
    // was read, and said an action whose name holds an escape sequence, as an
    // admission that other hands wrote can; and one whose admission was not read.
    // Beside them, a run that ended by itself in an error it calls interrupted.
    let dir = Scratch::new("runs");
    let root = dir.path().join("store");
    let (read, unread) = (
        RunId::parse("1000-1").unwrap(),
        RunId::parse("1000-2").unwrap(),
    );
    let request = RequestId::parse("req-7").unwrap();
    let admitted = Admitted {
        request: Some(&request),
        parent: None,
        action: "he\u{1b}[31mal",
        version: "1.0.0",
        reserved_micros: Some(250_000),
        start_ms: 1000,
    };
    let left = |run, admitted| Left {
        run,
        whizbang: "0.0.1",
        admitted,
        end_ms: 5000,
    };
    let own = ordinary_record().replace("1000-1", "1000-3").replace(
        r#""status":"completed","error":null"#,
        r#""status":"error","error":{"kind":"interrupted","message":"its own word"}"#,
    );
    {
        let store = Store::open(&root, Arc::new(RealFs)).unwrap();
        let mut publication = store.begin().unwrap();
        let records = [
            (
                "1000-1",
                RunRecord::interrupted(left(&read, Some(admitted)))
                    .unwrap()
                    .to_bytes(),
            ),
            (
                "1000-2",
                RunRecord::interrupted(left(&unread, None))
                    .unwrap()
                    .to_bytes(),
            ),
            ("1000-3", own.into_bytes()),
        ];
        for (run, record) in &records {
            publication
                .put_in(run, "record", Kind::Diagnostic, record)
                .unwrap();
        }
        publication.publish().unwrap();
    }
    let listed = whizbang(&["list"], &root);
    assert_eq!(listed.code, Some(0), "{}", listed.err);
    let text = listed.text();
    assert!(!text.contains('\u{1b}'), "{text:?}");
    let lines: Vec<Vec<&str>> = text
        .lines()
        .skip(1)
        .map(|l| l.split('\t').collect())
        .collect();
    assert_eq!(
        lines[0][..3],
        [
            "1000-1",
            "error, interrupted (everything but what its admission says is lost)",
            "he\\u{1b}[31mal 1.0.0"
        ]
    );
    assert_eq!(lines[0][4], "4000 ms");
    assert_eq!(
        lines[1],
        [
            "1000-2",
            "error, interrupted (everything is lost, its admission too)",
            "unknown unknown",
            "unknown",
            "unknown"
        ]
    );
    // A run whose own error is called interrupted lost nothing, and is not said to.
    assert_eq!(lines[2][..2], ["1000-3", "error"]);
    // `runs show`: the error, what is lost, and the action escaped.
    let shown = whizbang(&["show", "1000-1"], &root);
    let text = shown.text();
    assert!(!text.contains('\u{1b}'), "{text:?}");
    has_line(text, "action: he\\u{1b}[31mal 1.0.0");
    has_line(text, "status: error");
    has_line(
        text,
        "error: interrupted: the process that ran it ended before the run did",
    );
    has_line(
        text,
        "lost: arguments, settings, inputs, refusals, durations, models, requests, egress, \
         steps, judge, diagnostics, version",
    );
    let shown = whizbang(&["show", "1000-2"], &root);
    has_line(shown.text(), "action: unknown unknown");
    assert!(shown.text().contains(", diagnostics, version, admission\n"));
    let shown = whizbang(&["show", "1000-3"], &root);
    has_line(shown.text(), "error: interrupted: its own word");
    assert!(!shown.text().contains("lost:"), "{}", shown.text());
}

#[test]
fn runs_show_prints_a_run_2_record_as_it_did() {
    // A record the tag `m1a` wrote: every line as that build printed it.
    let record = [
        r#"{"record":"run/2","#,
        r#""identity":{"run":"1000-1","request":null,"parent":null,"whizbang":"0.0.1"},"#,
        r#""asked":{"action":"echo","version":"1.0.0","#,
        r#""arguments":[{"name":"text","value":{"text":"hello"}}],"settings":[],"#,
        r#""config":""#,
        EMPTY,
        r#""},"inputs":[],"outputs":[],"#,
        r#""outcome":{"status":"completed","error":null,"invalid":null,"refusals":[],"refusals_omitted":0},"#,
        r#""time":{"start_ms":1000,"end_ms":1003,"durations":[]},"#,
        r#""models":[],"spend":{"reserved_micros":null,"requests":[]},"egress":[],"steps":[],"#,
        r#""judge":[],"diagnostics":[]}"#,
        "\n",
    ]
    .concat();
    let text = shown_of(record.as_bytes());
    let expected = format!(
        "run: 1000-1\nrequest: none\nparent: none\nwhizbang: 0.0.1\naction: echo 1.0.0\n\
         status: completed\nrefusals: none\nstarted: 1970-01-01T00:00:01.000Z\n\
         ended: 1970-01-01T00:00:01.003Z (3 ms)\nconfig: {EMPTY}\nsettings: none\n\
         arguments: 1\n  text = \"hello\"\ninputs: none\noutputs: none\nmodels: none\n\
         spend: nothing reserved; paid requests: none\negress: none\nsteps: none\n\
         judge: none\ndiagnostics: none\n"
    );
    assert_eq!(text, expected);
}

// --- `runs stats` and `runs export` (plan 2C, task E1, item 5) ------------------------------

/// A matrix of arm F over these items under a judge on loopback: a run of `check` for
/// each, with its run of `align` measured first.
fn checked(label: &str, items: &[&str]) -> crate::anthropic::Judged {
    use crate::anthropic::submission;
    use crate::matrix::{matrix_of, ran, run_matrix, world_with};
    let (judged, tiny) = world_with(label, items);
    let matrix = matrix_of("F", 1, 2);
    let answers = vec![submission("held", "Kept."); items.len()];
    let (report, _) = run_matrix(&judged, answers, &|e| {
        ran(e, &judged, &tiny, &matrix, 20_000_000, &|| false)
    });
    assert_eq!(report.unwrap().completed, items.len());
    judged
}

#[test]
fn stats_over_a_tool_report_count_outcomes_verdicts_time_and_cost() {
    let judged = checked("runs-stats", &["a", "b", "c"]);
    let root = &judged.world.root;
    let stats = crate::wired::whizbang(&["runs", "stats", "--tool", "align"], root);
    assert_eq!(stats.code, Some(0), "{}", stats.err);
    let lines: Vec<&str> = stats.out.lines().collect();
    assert_eq!(lines[0], "runs: 3");
    assert_eq!(lines[1], "completed: 3 (100.0%)");
    assert_eq!(lines[5], "interrupted: 0 (0.0%)");
    assert_eq!(
        lines[6],
        "verdicts: 0 (pass 0, fail 0, unsure 0); unsure rate -"
    );
    assert!(lines[9].starts_with("time: median ") && lines[9].contains(" ms, 95th percentile "));
    assert_eq!(lines[10], "cost: $0.00 settled, $0.00 unresolved");
    // The runs of check, by their use case: each judged once and passed, at a cost.
    let stats = crate::wired::whizbang(&["runs", "stats", "--use-case", "source-fidelity"], root);
    let lines: Vec<&str> = stats.out.lines().collect();
    assert_eq!(lines[0], "runs: 3");
    assert_eq!(
        lines[6],
        "verdicts: 3 (pass 3, fail 0, unsure 0); unsure rate 0.0%"
    );
    assert_eq!(lines[7..9], ["retries: 0", "repairs: 0"]);
    assert!(
        lines[10].starts_with("cost: $") && !lines[10].starts_with("cost: $0.00 "),
        "{}",
        lines[10]
    );
    // A filter no run passes.
    let none = crate::wired::whizbang(&["runs", "stats", "--model", "gpt-6.1-terra"], root);
    assert!(none.out.starts_with("runs: 0\n"), "{}", none.out);
    let refused = crate::wired::whizbang(&["runs", "stats", "--since", "18-11-2026"], root);
    assert_eq!(refused.code, Some(1));
}

#[test]
fn export_writes_one_json_object_per_run_and_no_label() {
    let judged = checked("runs-export", &["a", "b"]);
    let root = &judged.world.root;
    let all = crate::wired::whizbang(&["runs", "export"], root);
    assert_eq!(all.code, Some(0), "{}", all.err);
    let lines: Vec<&str> = all.out.lines().collect();
    // Two runs of check, two of align, and the runs of view or resize none.
    let records: Vec<serde_json::Value> = lines
        .iter()
        .map(|line| serde_json::from_str(line).unwrap())
        .collect();
    let actions: Vec<&str> = records
        .iter()
        .map(|r| r["asked"]["action"].as_str().unwrap())
        .collect();
    assert_eq!(
        actions.iter().filter(|a| **a == "check").count(),
        2,
        "{actions:?}"
    );
    assert_eq!(
        actions.iter().filter(|a| **a == "align").count(),
        2,
        "{actions:?}"
    );
    // Each line is the record as `runs show --json` gives it.
    let first = records[0]["identity"]["run"].as_str().unwrap();
    let shown = crate::wired::whizbang(&["runs", "show", first, "--json"], root);
    assert_eq!(format!("{}\n", lines[0]), shown.out);
    // No record holds a label: the set's words for its items are in none of them.
    assert!(!all.out.contains("\"expected\""));
    assert!(!all.out.contains("adjudicated"));
    let tool = crate::wired::whizbang(&["runs", "export", "--tool", "align"], root);
    assert_eq!(tool.out.lines().count(), 2);
}

#[test]
fn a_first_attempt_says_first_attempt_and_the_share_its_fill_repainted() {
    use whizbang::play_result::Repaint;
    // Plan mU, task B0e, item 2: `runs show` says what a retry changed only for a retry,
    // and every attempt says the share of the picture its fill repainted, from that fill
    // run's own report. One attempt that passes, in a store in memory, read in process
    // by what `runs show` reads it with; the binary's whole line, and a retry's, are held
    // by `stats::runs_stats_counts_a_loops_attempts_and_retries`.
    use crate::checked::{Looped, Setup, passes};
    let world = Looped::new("runs-attempts", &Setup::answering(vec![passes()]));
    let looped = world.run(&world.call());
    let attempted = world.attempts(&looped);
    let attempt = &attempted.list[0];
    // The share, as the attempt's one fill run states it in its `fill.json`.
    let mut runs = attempt.runs.clone();
    let mut fills = Vec::new();
    while let Some(run) = runs.pop() {
        let record = world.record(&run);
        runs.extend(record.steps().iter().map(|step| step.run().to_owned()));
        if record.asked().action.as_deref() == Some(whizbang_rascal::fill::NAME) {
            fills.push(run);
        }
    }
    assert_eq!(fills.len(), 1, "one fill in the attempt");
    let report = world
        .diagnostic(&fills[0], whizbang_rascal::fill::REPORT)
        .unwrap();
    let report: serde_json::Value = serde_json::from_str(&report).unwrap();
    assert_eq!(report["measurements"][0]["name"], "painted_share");
    let share = report["measurements"][0]["value"].as_f64().unwrap();
    assert!(share > 0.0 && share < 1.0, "{share}");
    let reader = world.reader();
    let generation = reader.snapshot().unwrap();
    let read = whizbang::play_result::attempt_painted_share(&reader, &generation, &attempt.runs);
    assert_eq!(read, Some(Repaint::Share(share)));
    assert_eq!(
        whizbang::play_result::attempt_change(attempt, read),
        format!("first attempt\trepainted {:.1} %", share * 100.0)
    );
    // An attempt whose fill kept no report says so, and never that nothing changed.
    assert_eq!(
        whizbang::play_result::attempt_change(attempt, None),
        "first attempt\tno repaint measured"
    );
    // A later attempt whose record names no change says that it names none.
    let mut later = attempt.clone();
    later.attempt = 2;
    assert_eq!(
        whizbang::play_result::attempt_change(&later, read),
        format!("no change recorded\trepainted {:.1} %", share * 100.0)
    );
}

#[test]
fn an_attempt_whose_fill_failed_says_so_and_not_the_share_its_report_states() {
    use whizbang::play_result::Repaint;
    // The fill run writes its report `fill.json` before it asks the filler, so a fill
    // whose request failed keeps a share it never painted: the attempt says its fill
    // failed, and the host gives no share.
    // The retry's fill fails; the first attempt's painted.
    use crate::checked::{Looped, Setup, passes, remains};
    let setup = Setup {
        fill_fails_from: Some(2),
        ..Setup::answering(vec![remains(), passes()])
    };
    let world = Looped::new("runs-attempt-fill-failed", &setup);
    let looped = world.run(&world.call());
    let attempted = world.attempts(&looped);
    let reader = world.reader();
    let generation = reader.snapshot().unwrap();
    let read = |at: usize| {
        let runs = &attempted.list[at].runs;
        whizbang::play_result::attempt_painted_share(&reader, &generation, runs)
    };
    assert!(matches!(read(0), Some(Repaint::Share(_))), "{:?}", read(0));
    assert_eq!(read(1), Some(Repaint::Failed));
    let said = whizbang::play_result::attempt_change(&attempted.list[1], read(1));
    assert!(
        said.ends_with("\tits fill failed, nothing repainted"),
        "{said}"
    );
    // The failed fill run read alone gives no share either (a follow-up of plan mU, task
    // B0e): its report states one, and it repainted nothing.
    let failed = (attempted.list[1].runs.iter())
        .filter_map(|run| whizbang::play_result::record_in(&reader, &generation, run))
        .flat_map(|top| whizbang::play_result::tree(&reader, top))
        .find(|one| {
            one.asked().action.as_deref() == Some(whizbang_rascal::fill::NAME)
                && one.outcome().status != whizbang_core::contract::record::Status::Completed
        })
        .expect("the failed fill run");
    let run = whizbang_core::contract::RunId::parse(&failed.identity().run).unwrap();
    let report = world.diagnostic(run.as_str(), whizbang_rascal::fill::REPORT);
    assert!(report.is_some(), "the failed fill kept its report");
    assert_eq!(
        whizbang::play_result::painted_share(&reader, &[failed]),
        None
    );
}
