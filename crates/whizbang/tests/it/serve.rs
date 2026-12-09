//! `serve::…`: the MCP server over stdio (plan 2C, task M1; ADR 0031), in process over
//! in-memory pipes: a client of the test's writes frames to the server's input and
//! reads every line of its output. The executor is the binary's runner; a judge is
//! scripted on loopback, and the pack's worker is the fakes' through the test kit's
//! guard. The server's thread is the test kit's, and every test ends the server's input
//! and waits for the server on its way out.

use std::io::{BufRead, BufReader, PipeReader, PipeWriter, Write};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use serde_json::{Value as Json, json};
use whizbang::serving::Actions;
use whizbang_core::contract::{
    Action, ActionDescriptor, Argument, Context, Engine, Executor, Failure, Kind, Outcome, Plan,
    Planning, PreparedCall, Produced, Registry, RunId, RunState, Value, ValueType,
};
use whizbang_core::store::Store;
use whizbang_core::store::fs::RealFs;
use whizbang_serve::{Door, Limits};
use whizbang_testkit::scratch::Scratch;

/// What the scripted action `waits` says, in order, before it waits: the second holds
/// an escape sequence and a line break, which the client is shown escaped.
const SAID: [&str; 2] = [
    "waiting for a cancel",
    "a \u{1b}[31mred\u{1b}[0m word\nand a second line",
];

/// `waits`: says [`SAID`], then waits until its run is cancelled or its deadline
/// passes, looking every 10 ms, 30 seconds at most.
struct Waits(ActionDescriptor);

impl Action for Waits {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn run(&self, _: &PreparedCall, context: &Context) -> Result<Produced, Failure> {
        for said in SAID {
            context.events().progress(said);
        }
        for _ in 0..3000 {
            if context.cancellation().is_cancelled() || context.deadline_passed() {
                return Err(Failure::error("stopped", "the run was told to stop"));
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        Ok(Produced::nothing())
    }
}

fn waits() -> Arc<dyn Action> {
    let draft = ActionDescriptor::draft("waits", "1.0.0", Kind::Primitive, "A test action.");
    Arc::new(Waits(draft.build().unwrap()))
}

/// `deaf`: sleeps 600 ms and ignores its run's cancel and deadline.
struct Deaf(ActionDescriptor);

impl Action for Deaf {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn run(&self, _: &PreparedCall, _: &Context) -> Result<Produced, Failure> {
        std::thread::sleep(Duration::from_millis(600));
        Ok(Produced::nothing())
    }
}

/// A client of a server running on a thread of the test kit's.
pub struct Client {
    to: Option<PipeWriter>,
    from: BufReader<PipeReader>,
    server: Option<JoinHandle<std::io::Result<()>>>,
}

impl Client {
    pub fn new(executor: Arc<dyn Executor>, door: Arc<dyn Door>, limits: Limits) -> Client {
        let (input, to) = std::io::pipe().unwrap();
        let (from, output) = std::io::pipe().unwrap();
        let server = whizbang_testkit::threads::spawn(move || {
            whizbang_serve::serve(executor, door, limits, input, output)
        });
        Client {
            to: Some(to),
            from: BufReader::new(from),
            server: Some(server),
        }
    }

    pub fn line(&mut self, line: &str) {
        let to = self.to.as_mut().unwrap();
        to.write_all(line.as_bytes()).unwrap();
        to.write_all(b"\n").unwrap();
    }

    pub fn send(&mut self, message: &Json) {
        self.line(&message.to_string());
    }

    /// The next line the server wrote, which must be a message of the protocol.
    pub fn read(&mut self) -> Json {
        let mut line = String::new();
        let read = self.from.read_line(&mut line).unwrap();
        assert!(read > 0, "the server's output ended");
        protocol(&line)
    }

    /// The answer to the request of this id, the notifications before it kept.
    pub fn answer(&mut self, id: i64, notes: &mut Vec<Json>) -> Json {
        loop {
            let message = self.read();
            if message.get("id") == Some(&json!(id)) {
                return message;
            }
            assert!(message.get("method").is_some(), "{message}");
            notes.push(message);
        }
    }

    pub fn initialized(&mut self) {
        self.initialized_under("2025-06-18");
    }

    /// Initialized under this revision of the protocol, which the server agrees.
    pub fn initialized_under(&mut self, revision: &str) {
        self.send(&json!({"jsonrpc": "2.0", "id": 0, "method": "initialize",
                          "params": {"protocolVersion": revision, "capabilities": {},
                                     "clientInfo": {"name": "test", "version": "1"}}}));
        let answer = self.read();
        assert_eq!(answer["result"]["protocolVersion"], revision);
        self.send(&json!({"jsonrpc": "2.0", "method": "notifications/initialized"}));
    }

    pub fn call(&mut self, id: i64, tool: &str, arguments: Json, token: Option<&str>) {
        let mut params = json!({"name": tool, "arguments": arguments});
        if let Some(token) = token {
            params["_meta"] = json!({"progressToken": token});
        }
        self.send(&json!({"jsonrpc": "2.0", "id": id, "method": "tools/call", "params": params}));
    }

    /// Ends the server's input, and waits for the server: every line it wrote after
    /// what was read, each a message of the protocol.
    pub fn close(mut self) -> Vec<Json> {
        drop(self.to.take());
        let mut rest = Vec::new();
        for line in (&mut self.from).lines() {
            rest.push(protocol(&line.unwrap()));
        }
        let served = self.server.take().unwrap().join().unwrap();
        served.unwrap();
        rest
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        drop(self.to.take());
        if let Some(server) = self.server.take() {
            let _ = server.join();
        }
    }
}

/// A line of the server's output, held to the protocol: a JSON-RPC 2.0 message,
/// an answer to a request or a notification.
pub fn protocol(line: &str) -> Json {
    let message: Json = serde_json::from_str(line.trim_end_matches('\n'))
        .unwrap_or_else(|_| panic!("not a message of the protocol: {line:?}"));
    assert_eq!(message["jsonrpc"], "2.0", "{line}");
    let answers = message.get("id").is_some()
        && (message.get("result").is_some() != message.get("error").is_some());
    let notes = message.get("id").is_none() && message["method"].is_string();
    assert!(answers || notes, "{line}");
    message
}

/// The text of a tool's result, and whether it is an error.
fn result_text(answer: &Json) -> (String, bool) {
    let result = &answer["result"];
    let text = result["content"][0]["text"].as_str().unwrap().to_owned();
    (text, result["isError"].as_bool().unwrap())
}

/// A store in a scratch folder, and the binary's runner over it with `waits` beside
/// the build's actions; and the door over the same actions.
fn waiting(label: &str) -> (Scratch, Arc<Engine>, Arc<Actions>) {
    let dir = Scratch::new(label);
    let root = dir.path().join("store");
    let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
    let mut registry: Registry = whizbang::wiring::registry().unwrap();
    registry.register(waits()).unwrap();
    let draft = ActionDescriptor::draft("deaf", "1.0.0", Kind::Primitive, "A test action.");
    registry
        .register(Arc::new(Deaf(draft.build().unwrap())))
        .unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let engine = crate::runner(registry, store);
    (
        dir,
        Arc::new(engine),
        Arc::new(Actions::new(descriptors, root, None)),
    )
}

/// The run a call started, from its first progress.
fn started(notes: &[Json]) -> RunId {
    let said = notes[0]["params"]["message"].as_str().unwrap();
    let id = said
        .strip_prefix("run ")
        .unwrap()
        .strip_suffix(" started")
        .unwrap();
    RunId::parse(id).unwrap()
}

/// Reads notifications until one says this, keeping them.
fn until_said(client: &mut Client, said: &str, notes: &mut Vec<Json>) {
    for _ in 0..16 {
        let note = client.read();
        let found = note["params"]["message"] == said;
        notes.push(note);
        if found {
            return;
        }
    }
    panic!("never said: {said}");
}

fn ended(executor: &Engine, run: &RunId) -> Outcome {
    match executor.wait(run).unwrap().state() {
        RunState::Ended(outcome) => outcome.clone(),
        other => panic!("the run did not end: {other:?}"),
    }
}

#[test]
fn initialize_lists_each_action_as_a_tool_with_its_schema() {
    let (_dir, executor, door) = waiting("serve-tools");
    let mut client = Client::new(executor, door, Limits::default());
    // Nothing is listed before the client initialized.
    client.send(&json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}));
    assert_eq!(client.read()["error"]["code"], -32002);
    client.initialized();
    client.send(&json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}));
    let listed = client.read();
    let tools = listed["result"]["tools"].as_array().unwrap();
    let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    let registry = whizbang::wiring::registry().unwrap();
    let mut actions: Vec<&str> = registry.descriptors().map(|d| d.name()).collect();
    actions.extend(["waits", "deaf"]);
    assert_eq!(names, actions);
    let tool = |name: &str| tools.iter().find(|t| t["name"] == name).unwrap();
    // `grow`: each argument of its type and bounds, its mask by identity, required.
    let grow = &tool("grow")["inputSchema"];
    assert_eq!(grow["type"], "object");
    assert_eq!(grow["additionalProperties"], false);
    assert_eq!(grow["properties"]["px"]["type"], "number");
    assert_eq!(grow["properties"]["px"]["maximum"], 10_000.0);
    assert_eq!(
        grow["properties"]["mask"]["pattern"],
        "^sha256:[0-9a-f]{64}$"
    );
    let required: Vec<&str> = (grow["required"].as_array().unwrap().iter())
        .map(|name| name.as_str().unwrap())
        .collect();
    assert!(
        required.contains(&"px") && required.contains(&"mask"),
        "{required:?}"
    );
    assert_eq!(grow["properties"]["request_id"]["maxLength"], 128);
    // `check`: the use case, the images with their roles, the brief.
    let check = &tool("check")["inputSchema"];
    assert_eq!(
        check["properties"]["use_case"]["enum"],
        json!(whizbang_squint::use_case::NAMES)
    );
    let role = &check["properties"]["images"]["items"]["properties"]["role"]["enum"];
    assert_eq!(role, &json!(["candidate", "source", "reference"]));
    assert_eq!(check["properties"]["images"]["maxItems"], 10);
    assert_eq!(check["properties"]["brief"]["type"], "string");
    assert!(client.close().is_empty());
}

#[test]
fn initialize_lists_each_recipe_before_the_primitives() {
    let (_dir, executor, door) = waiting("serve-recipes");
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    client.send(&json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}));
    let listed = client.read();
    let tools = listed["result"]["tools"].as_array().unwrap();
    let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    // Every recipe of the registry, and then every other action.
    let registry = whizbang::wiring::registry().unwrap();
    let recipes: Vec<&str> = (registry.descriptors())
        .filter(|d| d.kind() == Kind::Recipe)
        .map(|d| d.name())
        .collect();
    assert_eq!(
        recipes,
        [
            "check",
            "remove_prompt",
            "remove",
            "repair_area",
            "mask_rect",
            "protect",
            "repair",
            "seam",
            "source-fidelity",
            "reference-consistency",
            "reality-checks",
            "brief-compliance",
            "product-fidelity"
        ]
    );
    assert_eq!(names[..recipes.len()], recipes[..]);
    assert!(
        names[recipes.len()..]
            .iter()
            .all(|name| !recipes.contains(name))
    );
    // `remove_prompt` as a tool with its schema: its picture and its protect by
    // identity, its phrase a text, the overrides and the step to stop after.
    let tool = tools.iter().find(|t| t["name"] == "remove_prompt").unwrap();
    assert!(
        tool["description"]
            .as_str()
            .unwrap()
            .starts_with("Removes what a phrase names")
    );
    let schema = &tool["inputSchema"];
    assert_eq!(
        schema["properties"]["image"]["pattern"],
        "^sha256:[0-9a-f]{64}$"
    );
    assert_eq!(
        schema["properties"]["protect"]["pattern"],
        "^sha256:[0-9a-f]{64}$"
    );
    assert_eq!(schema["properties"]["prompt"]["type"], "string");
    assert_eq!(
        schema["properties"]["until"]["enum"],
        json!([
            "segment", "select", "grow", "close", "plug", "subtract", "feather"
        ])
    );
    let required: Vec<&str> = (schema["required"].as_array().unwrap().iter())
        .map(|name| name.as_str().unwrap())
        .collect();
    assert!(
        required.contains(&"image") && required.contains(&"prompt"),
        "{required:?}"
    );
    assert!(!required.contains(&"protect"), "{required:?}");
    assert!(client.close().is_empty());
}

#[test]
fn check_over_stdio_returns_the_verdict_of_each_use_case_under_a_scripted_judge() {
    use crate::anthropic::{
        CHECK_CLASSES, Judged, checklist_of, import_picture, serving, submission_of,
    };
    let judged = Judged::new("serve-check");
    let scratch = judged.world.beside("pictures");
    std::fs::create_dir_all(&scratch).unwrap();
    let root = &judged.world.root;
    let candidate = import_picture(root, &scratch, "candidate", 200);
    let other = import_picture(root, &scratch, "other", 10);
    let brief = "A grey picture with a red band. No text.";
    let cases = [
        ("source-fidelity", Some("source"), 0),
        ("reference-consistency", Some("reference"), 1),
        ("reality-checks", None, 0),
        ("brief-compliance", None, 0),
        ("product-fidelity", Some("reference"), 1),
    ];
    let answers = cases.iter().map(|(use_case, role, references)| {
        let job = whizbang_squint::job::Job::shorthand(
            use_case,
            *role == Some("source"),
            *references,
            Some(brief),
        );
        let ids = checklist_of(&job);
        let ids: Vec<&str> = ids.iter().map(String::as_str).collect();
        submission_of(&ids, "held", "Looked at.")
    });
    let (listener, log) = serving(&judged.pki, answers.collect());
    let origin = format!("https://127.0.0.1:{}", listener.port());
    let over = judged.over_with(
        &judged.address(listener.port()),
        Some(&origin),
        &CHECK_CLASSES,
        "",
    );
    let executor = Arc::new(judged.runner(&over));
    let registry = whizbang::wiring::registry().unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let door = Arc::new(Actions::new(descriptors, root.clone(), None));
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    for (at, (use_case, role, _)) in cases.iter().enumerate() {
        let mut images = vec![json!({"id": candidate, "role": "candidate"})];
        if let Some(role) = role {
            images.push(json!({"id": other, "role": role}));
        }
        let arguments = json!({"use_case": use_case, "images": images, "brief": brief,
                               "details": "none"});
        let id = at as i64 + 1;
        client.call(id, "check", arguments, None);
        let answer = client.answer(id, &mut Vec::new());
        let (text, error) = result_text(&answer);
        assert!(!error, "{use_case}: {text}");
        let lines: Vec<&str> = text.lines().collect();
        assert!(
            lines[0].starts_with("run ") && lines[0].ends_with(" completed"),
            "{text}"
        );
        assert_eq!(lines[1], "verdict: pass", "{use_case}");
        assert!(lines[2].starts_with("reason: chk:ob:"), "{text}");
    }
    assert!(client.close().is_empty());
    assert_eq!(listener.finish(), cases.len());
    // Each use case's rules reached the judge, in the order of the calls.
    let log = log.lock().unwrap();
    for ((use_case, ..), (_, body)) in cases.iter().zip(log.iter()) {
        let sent: Json = serde_json::from_slice(body).unwrap();
        let rule = match *use_case {
            "source-fidelity" => "SF1",
            "reference-consistency" => "RC1",
            "reality-checks" => "RE1",
            "brief-compliance" => "BC1",
            _ => "PF1",
        };
        assert!(sent["system"].to_string().contains(rule), "{use_case}");
    }
}

#[test]
fn a_use_case_called_with_nothing_set_is_the_control_arm_and_offers_no_resize() {
    // Plan m4, task A1, item 4: over MCP a use case called by a client that sets nothing
    // is the control arm of the gate of details first, whole, by either of its tools:
    // `check` in the shape a caller of a judge asks in, and the use case's recipe by its
    // own name.
    use crate::anthropic::{CHECK_CLASSES, Judged, import_picture, serving, submission};
    use crate::matrix::{argument, runs_of, steps_of};
    let judged = Judged::new("serve-control-arm");
    let scratch = judged.world.beside("pictures");
    std::fs::create_dir_all(&scratch).unwrap();
    let root = &judged.world.root;
    let source = import_picture(root, &scratch, "source", 10);
    let candidate = import_picture(root, &scratch, "candidate", 200);
    // To `check`, the judge calls `align` and then answers; to the recipe, it answers.
    let align = json!({"image": "candidate", "against": "source"});
    let answers = vec![
        crate::check::calling("toolu_a", "align", align),
        submission("held", "Looked at."),
        submission("held", "Looked at."),
    ];
    let (listener, log) = serving(&judged.pki, answers);
    let origin = format!("https://127.0.0.1:{}", listener.port());
    let over = judged.over_with(
        &judged.address(listener.port()),
        Some(&origin),
        &CHECK_CLASSES,
        "",
    );
    let executor = Arc::new(judged.runner(&over));
    let registry = whizbang::wiring::registry().unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let door = Arc::new(Actions::new(descriptors, root.clone(), None));
    // The schema says what a call with no `details` is.
    let check = (door.tools().into_iter())
        .find(|tool| tool.name == "check")
        .unwrap();
    let details = &check.schema["properties"]["details"];
    assert_eq!(details["default"], "none");
    assert_eq!(details["enum"], json!(["none", "first"]));
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    // `check`, with its use case and its images and nothing else.
    let images = json!([{"id": candidate, "role": "candidate"}, {"id": source, "role": "source"}]);
    let arguments = json!({"use_case": "source-fidelity", "images": images});
    client.call(1, "check", arguments, None);
    let (text, error) = result_text(&client.answer(1, &mut Vec::new()));
    assert!(!error, "{text}");
    assert_eq!(text.lines().nth(1), Some("verdict: pass"), "{text}");
    // The recipe by its own name, with its job and its images and no override.
    let job = whizbang_squint::job::Job::shorthand("source-fidelity", true, 0, None);
    let arguments = json!({"job": job.to_json(), "images": [candidate, source]});
    client.call(2, "source-fidelity", arguments, None);
    let (text, error) = result_text(&client.answer(2, &mut Vec::new()));
    assert!(!error, "{text}");
    assert!(client.close().is_empty());
    assert_eq!(listener.finish(), 3);
    // On the wire: every request offered `view` and `align` and no `resize`, no opening
    // held a detail measured first, and the judge's call of `align` was answered with
    // the fixed sentence and its picture, nothing measured.
    let sent: Vec<Json> = (log.lock().unwrap().iter())
        .map(|(_, body)| serde_json::from_slice(body).unwrap())
        .collect();
    assert_eq!(sent.len(), 3);
    for sent in &sent {
        let offered: Vec<&str> = (sent["tools"].as_array().unwrap().iter())
            .map(|tool| tool["name"].as_str().unwrap())
            .collect();
        assert_eq!(offered, ["view", "align", "submit_verdict"]);
        let opening = sent["messages"][0]["content"].as_array().unwrap();
        assert!(
            !opening.iter().any(|part| {
                let text = part["text"].as_str().unwrap_or_default();
                text == whizbang_squint::details::DETAILS_INTRO || text.starts_with("align (")
            }),
            "{opening:?}"
        );
    }
    let answered = &sent[1]["messages"].as_array().unwrap().last().unwrap()["content"][0];
    let content = answered["content"].as_array().unwrap();
    let said: Json = serde_json::from_str(content[0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(
        said["summary"],
        "Result computed; its measurements are withheld."
    );
    assert_eq!(said["measurements"], json!([]));
    assert_eq!(content.iter().filter(|p| p["type"] == "image").count(), 1);
    // In the store: both calls ran the recipe, whose step `details` measured nothing and
    // started no tool, and whose judge's step ran under the control arm's settings. The
    // door's call states them; the recipe's own call leaves them to the recipe.
    let recipes = runs_of(root, "source-fidelity");
    assert_eq!(recipes.len(), 2);
    let stated: Vec<bool> = (recipes.iter())
        .map(|(_, record)| argument(record, "set").is_some())
        .collect();
    assert_eq!(stated.iter().filter(|stated| **stated).count(), 1);
    let details = runs_of(root, "details");
    assert_eq!(details.len(), 2);
    for (_, record) in &details {
        assert_eq!(argument(record, "details").as_deref(), Some("none"));
        assert_eq!(steps_of(record), [] as [&str; 0]);
    }
    let checks = runs_of(root, "check");
    assert_eq!(checks.len(), 2);
    for (_, record) in &checks {
        assert_eq!(argument(record, "tools").as_deref(), Some("view,align"));
        assert_eq!(
            argument(record, "projection").as_deref(),
            Some("visual_only")
        );
    }
}

#[test]
fn nothing_but_the_protocol_is_written_to_stdout() {
    let (_dir, executor, door) = waiting("serve-protocol");
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    // Each of these is answered with one message and nothing else; `Client::read` and
    // `Client::close` hold every line to the protocol.
    client.line("not json");
    client.line(&"[".repeat(40));
    client.line(&format!(
        "{{\"pad\":\"{}\"}}",
        "x".repeat(whizbang_serve::frame::MESSAGE_LIMIT)
    ));
    client.line("{\"jsonrpc\":\"1.0\",\"id\":5,\"method\":\"ping\"}");
    client.send(&json!({"jsonrpc": "2.0", "id": 6, "method": "no/such"}));
    client.send(&json!({"jsonrpc": "2.0", "id": {"an": "object"}, "method": "ping"}));
    client.send(&json!({"jsonrpc": "2.0", "method": "notifications/whatever"}));
    client.call(7, "grow", json!({"mask": "not an identity", "px": 2}), None);
    client.call(8, "nothing-of-that-name", json!({}), None);
    client.send(&json!({"jsonrpc": "2.0", "id": 9, "method": "ping"}));
    let codes: Vec<Json> = (0..9).map(|_| client.read()).collect();
    let errors: Vec<&Json> = codes.iter().map(|m| &m["error"]["code"]).collect();
    assert_eq!(
        errors[..6],
        [-32700, -32600, -32600, -32600, -32601, -32600]
    );
    let (text, error) = result_text(&codes[6]);
    assert!(error);
    assert_eq!(
        text,
        "mask is no artifact identity: an identity is sha256: and 64 lower-case hex digits"
    );
    assert_eq!(codes[7]["error"]["code"], -32602);
    assert_eq!(codes[8], json!({"jsonrpc": "2.0", "id": 9, "result": {}}));
    assert!(client.close().is_empty());
}

#[test]
fn progress_reaches_the_client_as_notifications() {
    let (_dir, executor, door) = waiting("serve-progress");
    let mut client = Client::new(executor.clone(), door, Limits::default());
    client.initialized();
    client.call(1, "waits", json!({}), Some("tok"));
    let mut notes = Vec::new();
    until_said(&mut client, &whizbang_serve::escaped(SAID[1]), &mut notes);
    // Each event reached the client while the run was still going, in order, under the
    // token, its control characters escaped.
    let run = started(&notes);
    assert!(matches!(
        executor.status(&run).unwrap().state(),
        RunState::NotEnded { here: true }
    ));
    let said: Vec<&str> = (notes.iter())
        .map(|note| note["params"]["message"].as_str().unwrap())
        .collect();
    assert_eq!(
        said[1..],
        [
            SAID[0],
            "a \\u{1b}[31mred\\u{1b}[0m word\\nand a second line"
        ]
    );
    let progress: Vec<i64> = notes
        .iter()
        .map(|n| n["params"]["progress"].as_i64().unwrap())
        .collect();
    assert_eq!(progress, [1, 2, 3]);
    assert!(notes.iter().all(|n| n["params"]["progressToken"] == "tok"));
    // The end of the input cancels the run, and the server waits for it.
    assert!(client.close().is_empty());
    assert_eq!(ended(&executor, &run), Outcome::Cancelled);
}

#[test]
fn a_cancelled_call_ends_its_run_as_cancelled() {
    let (_dir, executor, door) = waiting("serve-cancel");
    let mut client = Client::new(executor.clone(), door, Limits::default());
    client.initialized();
    client.call(1, "waits", json!({}), Some("tok"));
    let mut notes = Vec::new();
    until_said(&mut client, SAID[0], &mut notes);
    let run = started(&notes);
    client.send(
        &json!({"jsonrpc": "2.0", "method": "notifications/cancelled",
                        "params": {"requestId": 1, "reason": "no longer wanted"}}),
    );
    assert_eq!(ended(&executor, &run), Outcome::Cancelled);
    // The cancelled call is never answered: the next message is the ping's answer.
    client.send(&json!({"jsonrpc": "2.0", "id": 2, "method": "ping"}));
    let mut after = Vec::new();
    let pong = client.answer(2, &mut after);
    assert_eq!(pong["result"], json!({}));
    assert!(
        after.iter().all(|note| note.get("id").is_none()),
        "{after:?}"
    );
    assert!(client.close().iter().all(|m| m.get("id").is_none()));
}

#[test]
fn a_run_waiting_past_its_stated_time_gives_up() {
    let (_dir, executor, door) = waiting("serve-gives-up");
    let limits = Limits {
        wait: Duration::from_millis(300),
        ..Limits::default()
    };
    let mut client = Client::new(executor.clone(), door, limits);
    client.initialized();
    client.call(1, "waits", json!({}), Some("tok"));
    let mut notes = Vec::new();
    let answer = client.answer(1, &mut notes);
    let run = started(&notes);
    let (text, error) = result_text(&answer);
    assert!(error);
    let said = format!(
        "gave up on run {} after its stated time of 0.3 s, and cancelled it\nrun {} ",
        run.as_str(),
        run.as_str()
    );
    assert!(text.starts_with(&said), "{text}");
    // The run had its deadline at the stated time too, and ended.
    let outcome = ended(&executor, &run);
    assert!(matches!(
        outcome,
        Outcome::Cancelled | Outcome::Error { .. }
    ));
    // Given up and then ended: the run's end is known, and its result is sent (ADR 0054).
    let structured = &answer["result"]["structuredContent"];
    assert_eq!(structured["format"], "result/1", "{answer}");
    assert_eq!(structured["run"], run.as_str());
    assert_eq!(structured["outcome"], outcome.name());
    assert!(client.close().is_empty());
}

#[test]
fn a_run_its_deadline_ended_before_the_server_looked_is_answered_as_given_up() {
    // The race behind a flake of the test above (the review of task M1): the run's own
    // deadline, at the stated time, ends it before the server looks again. Looking
    // only every 1.5 s makes that the order every time.
    let (_dir, executor, door) = waiting("serve-gives-up-late");
    let limits = Limits {
        wait: Duration::from_millis(200),
        look: Duration::from_millis(1500),
        ..Limits::default()
    };
    let mut client = Client::new(executor.clone(), door, limits);
    client.initialized();
    client.call(1, "waits", json!({}), Some("tok"));
    let mut notes = Vec::new();
    let answer = client.answer(1, &mut notes);
    let run = started(&notes);
    let (text, error) = result_text(&answer);
    assert!(error);
    let said = format!(
        "gave up on run {} after its stated time of 0.2 s",
        run.as_str()
    );
    assert!(text.starts_with(&said), "{text}");
    assert!(client.close().is_empty());
}

#[test]
fn end_of_input_cancels_waits_and_stops_the_worker() {
    use crate::pack::{Local, one};
    use whizbang_backends::pack::queue::Status;
    let local = Local::new("serve-end");
    let over = local.over(&one("fake-wait", "call_limit_s = 20\n"));
    let executor = Arc::new(local.runner(&over));
    let descriptors = local.registry().descriptors().cloned().collect();
    let worker: Arc<whizbang::pack::OneWorker> = (*local.worker).clone();
    let door = Arc::new(Actions::new(descriptors, local.root.clone(), Some(worker)));
    let mut client = Client::new(executor.clone(), door, Limits::default());
    client.initialized();
    client.call(1, "finds", json!({}), Some("tok"));
    let mut notes = vec![client.read()];
    let run = started(&notes);
    // The model's call is in the worker, and waits for a cancel.
    let written = |status: &Status| {
        status
            .calling
            .as_ref()
            .is_some_and(|calling| calling.kind == "segment" && calling.written)
    };
    assert!(local.worker.wait_for(Duration::from_secs(20), &written));
    // The input ends: the run is cancelled and waited for, and then the worker stopped.
    notes.extend(client.close());
    assert!(notes.iter().all(|m| m.get("id").is_none()), "{notes:?}");
    assert_eq!(ended(&executor, &run), Outcome::Cancelled);
    assert!(whizbang_testkit::worker::pack_children().is_empty());
}

#[test]
fn a_run_given_up_after_its_grace_no_longer_counts_toward_the_limit_of_calls() {
    // The bound as it is (ADR 0031, "Threads"; the review of task M1): a run whose action
    // ignores its cancel is answered and dropped from the server's list once the grace
    // after its stated time has passed, though it may still be running. The server's
    // limit of calls then lets another start beside it; only the executor's own bound
    // on started runs holds them both.
    let (_dir, executor, door) = waiting("serve-grace");
    let limits = Limits {
        wait: Duration::from_millis(100),
        grace: Duration::from_millis(100),
        calls: 1,
        ..Limits::default()
    };
    let mut client = Client::new(executor.clone(), door, limits);
    client.initialized();
    client.call(1, "deaf", json!({}), Some("one"));
    let mut notes = Vec::new();
    let answer = client.answer(1, &mut notes);
    let (text, error) = result_text(&answer);
    assert!(
        error && text.ends_with("it was cancelled and has not ended"),
        "{text}"
    );
    // Its end is not known: no structured result is sent (ADR 0054).
    assert!(
        answer["result"].get("structuredContent").is_none(),
        "{answer}"
    );
    let first = started(&notes);
    assert!(matches!(
        executor.status(&first).unwrap().state(),
        RunState::NotEnded { here: true }
    ));
    // A second call starts while the first still runs: the limit of one is not met.
    client.call(2, "deaf", json!({}), Some("two"));
    let mut second = Vec::new();
    let answer = client.answer(2, &mut second);
    let (text, _) = result_text(&answer);
    assert!(!text.starts_with("the server is busy"), "{text}");
    let second = started(&second);
    for run in [&first, &second] {
        executor.wait(run).unwrap();
    }
    drop(client.close());
}

const LINGERS: &str = r#"import subprocess, time
def run(context):
    child = subprocess.Popen(['/bin/sleep', '30'])
    with open(context.arguments['phrase'] + '.new', 'w') as noted:
        noted.write(str(child.pid))
    import os
    os.rename(context.arguments['phrase'] + '.new', context.arguments['phrase'])
    time.sleep(30)
    return {}
"#;

#[test]
fn end_of_input_ends_the_tool_workers_group_with_a_child_holding_its_pipes() {
    use crate::tool_file::{BOUNDS, Tools, tool_text};
    let tools = Tools::new(
        "serve-tool-group",
        &[("lingers.py", tool_text("lingers", BOUNDS, LINGERS))],
    );
    let over = tools.over(None);
    let executor = Arc::new(tools.runner(&over));
    let registry = whizbang::wiring::registry_over(&over, false).unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let worker: Arc<whizbang::pack::OneWorker> = (*tools.worker).clone();
    let door = Arc::new(Actions::new(descriptors, tools.root.clone(), Some(worker)));
    let mut client = Client::new(executor.clone(), door, Limits::default());
    client.initialized();
    // The tool starts a process that holds the worker's input and error output, notes
    // its id where the test says, and waits, deaf to everything.
    let noted = tools.dir.path().join("child");
    let arguments = json!({"source": tools.image, "candidate": tools.image,
        "phrase": noted.to_str().unwrap()});
    client.call(1, "lingers", arguments, Some("tok"));
    let mut notes = vec![client.read()];
    let run = started(&notes);
    let mut child = None;
    for _ in 0..2_000 {
        if let Ok(text) = std::fs::read_to_string(&noted) {
            child = text.trim().parse::<u32>().ok();
            break;
        }
        std::thread::park_timeout(Duration::from_millis(5));
    }
    let child = child.expect("the tool noted its child");
    // The input ends: the run is cancelled, and the tool worker's group ended, the
    // child with it, and waited for.
    notes.extend(client.close());
    assert_eq!(ended(&executor, &run), Outcome::Cancelled, "{notes:?}");
    let lives = whizbang_testkit::worker::processes()
        .iter()
        .any(|listed| listed.pid == child && !listed.state.starts_with('Z'));
    assert!(!lives, "the tool's child {child} outlived the server");
    assert_eq!(tools.worker.tool_pid(), None);
    assert!(whizbang_testkit::worker::pack_children().is_empty());
}

#[test]
fn a_client_names_a_picture_by_its_identity_in_the_store_and_never_by_a_path_or_its_bytes() {
    // Plan m3, task O5 (pictures from callers): over MCP a client passes a picture, or
    // any artifact, as its identity in the store, `sha256:` and 64 hex digits, and
    // nothing else. No tool takes a path, a file's bytes or base64; a picture comes
    // into the store by `whizbang store import`, on the command line, alone.
    let (_dir, _executor, door) = waiting("serve-pictures");
    let registry = whizbang::wiring::registry().unwrap();
    let identity = json!("^sha256:[0-9a-f]{64}$");
    for tool in door.tools() {
        let properties = tool.schema["properties"].as_object().unwrap();
        assert_eq!(tool.schema["additionalProperties"], false, "{}", tool.name);
        // `check` is offered in a shape of its own, held below.
        let found = registry.descriptors().find(|d| d.name() == tool.name);
        let Some(descriptor) = found.filter(|_| tool.name != "check") else {
            continue;
        };
        for port in descriptor.inputs() {
            let schema = &properties[port.name()];
            let pattern = schema.get("pattern").or(schema["items"].get("pattern"));
            assert_eq!(pattern, Some(&identity), "{}: {}", tool.name, port.name());
        }
        for argument in descriptor.arguments() {
            let name = argument.name();
            // (A `path` of `line` and `stroke` is points on the picture, not a file's.)
            let words = ["file", "dir", "folder", "base64", "bytes", "url"];
            assert!(
                !name.split('_').any(|part| words.contains(&part)),
                "{}: {name}",
                tool.name
            );
        }
    }
    let check = door
        .tools()
        .into_iter()
        .find(|t| t.name == "check")
        .unwrap();
    let image = &check.schema["properties"]["images"]["items"];
    let keys: Vec<&str> = image["properties"]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    assert_eq!(keys, ["id", "label", "role"]);
    assert_eq!(image["additionalProperties"], false);
    assert_eq!(image["properties"]["id"]["pattern"], identity);
    // A path, a data address or base64 where an identity belongs is refused before a
    // run, and so is a property no tool has.
    let call = |name: &str, arguments: Json| door.call(name, arguments.as_object().unwrap());
    let digest = format!("sha256:{}", "0".repeat(64));
    for after in [
        "/etc/hosts",
        "data:image/png;base64,iVBORw0KGgo=",
        "aVZCT1J3MEtHZ289",
    ] {
        let refused = call("measure", json!({"after": after, "mask": digest})).unwrap_err();
        assert!(refused.contains("no artifact identity"), "{refused}");
        assert!(!refused.contains(after), "{refused}");
    }
    let refused = call(
        "measure",
        json!({"after": digest, "mask": digest, "picture": "aVZCT1J3MEtHZ289"}),
    )
    .unwrap_err();
    assert!(refused.contains("does not take"), "{refused}");
    for picture in [
        json!({"path": "/etc/hosts", "role": "candidate"}),
        json!({"id": digest, "role": "candidate", "base64": "aVZCT1J3MEtHZ289"}),
        json!({"id": "/etc/hosts", "role": "candidate"}),
    ] {
        let refused = call(
            "check",
            json!({"use_case": "reality-checks", "images": [picture]}),
        )
        .unwrap_err();
        assert!(refused.starts_with("images 1:"), "{refused}");
        assert!(!refused.contains("/etc/hosts"), "{refused}");
    }
}

#[test]
fn a_request_id_reserved_for_a_labs_cells_is_refused_and_nothing_runs() {
    let (_dir, executor, door) = waiting("serve-reserved");
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    let id = "cell.lab-0123456789ab-0123456789abcdef.0123abcd.1";
    client.call(1, "deaf", json!({"request_id": id}), None);
    let mut notes = Vec::new();
    let answer = client.answer(1, &mut notes);
    let (text, error) = result_text(&answer);
    assert!(error, "{answer}");
    assert!(text.contains("reserved for the cells of a lab"), "{text}");
    assert!(notes.is_empty(), "{notes:?}");
    drop(client.close());
}

// --- a planned call (plan m4, task K1, item 1; ADR 0004, "A call's plan") -----------------------

/// What `plans` did, in order: each plan it stated and each run it made.
pub type Events = Arc<std::sync::Mutex<Vec<String>>>;

/// How many attempts the plan of `plans` allows at most: what a test changes where a
/// config's cap would change, between two preparations of one call.
pub static ALLOWS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(2);

/// `plans`: a fake action that plans. Asked for `attempts`, its plan allows two of them
/// at most, unchecked; with `plain` it plans nothing. Its run notes that it ran.
struct Plans(ActionDescriptor, Events);

impl Action for Plans {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn plan(&self, planning: &Planning<'_>) -> Option<Plan> {
        if planning.argument("plain") == Some(&Value::Boolean(true)) {
            return None;
        }
        let Some(Value::Integer(asked)) = planning.argument("attempts") else {
            return None;
        };
        let asked = *asked as u32;
        let most = ALLOWS.load(std::sync::atomic::Ordering::SeqCst);
        let plan = Plan::new().attempts(asked, asked.min(most), false);
        Some(plan.because("a test's plan"))
    }

    fn run(&self, call: &PreparedCall, _: &Context) -> Result<Produced, Failure> {
        let handed = call.plan().map(Plan::line);
        self.1.lock().unwrap().push(format!("ran under {handed:?}"));
        Ok(Produced::nothing())
    }
}

/// A store, the binary's runner over it with `plans` beside the build's actions, the
/// door over the same actions, and what `plans` did.
pub fn planning(label: &str) -> (Scratch, Arc<Engine>, Arc<Actions>, Events) {
    let dir = Scratch::new(label);
    let root = dir.path().join("store");
    let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
    let events = Events::default();
    let draft = ActionDescriptor::draft("plans", "1.0.0", Kind::Loop, "A test action that plans.")
        .argument(Argument::with_default(
            "attempts",
            "How many attempts, at most.",
            ValueType::integer(Some(1), Some(3)),
            Value::Integer(3),
        ))
        .argument(Argument::optional(
            "plain",
            "Plans nothing.",
            ValueType::Boolean,
        ))
        .plans();
    let mut registry: Registry = whizbang::wiring::registry().unwrap();
    let plans = Plans(draft.build().unwrap(), events.clone());
    registry.register(Arc::new(plans)).unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let engine = crate::runner(registry, store);
    let door = Arc::new(Actions::new(descriptors, root, None));
    (dir, Arc::new(engine), door, events)
}

#[test]
fn a_planned_call_answers_with_its_plan() {
    let (_dir, executor, door, events) = planning("serve-plan");
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    let mut notes = Vec::new();
    client.call(1, "plans", json!({"attempts": 3}), None);
    let (text, error) = result_text(&client.answer(1, &mut notes));
    assert!(!error, "{text}");
    // The plan the run was admitted under, then the run.
    let mut lines = text.lines();
    assert_eq!(
        lines.next(),
        Some("plan: 2 of 3 attempts asked, unchecked; a test's plan")
    );
    let run = lines.next().unwrap();
    assert!(
        run.starts_with("run ") && run.ends_with(" completed"),
        "{text}"
    );
    // And it is the plan the action was handed.
    assert_eq!(
        *events.lock().unwrap(),
        ["ran under Some(\"plan: 2 of 3 attempts asked, unchecked; a test's plan\")"]
    );
    // A call the action plans nothing for answers with no plan.
    client.call(2, "plans", json!({"plain": true}), None);
    let (text, error) = result_text(&client.answer(2, &mut notes));
    assert!(
        !error && text.starts_with("run ") && !text.contains("plan:"),
        "{text}"
    );
    client.close();
}

#[test]
fn check_over_stdio_answers_with_the_counts_of_its_findings() {
    use crate::anthropic::{
        CHECK_CLASSES, Judged, checklist_of, import_picture, serving, submission_of,
    };
    // Plan m4, task K2, item 4: the server's answer for `check` carries what the run's
    // record keeps of its findings, after the verdict and its reasons, as the command
    // prints them.
    let judged = Judged::new("serve-findings");
    let scratch = judged.world.beside("pictures");
    std::fs::create_dir_all(&scratch).unwrap();
    let root = &judged.world.root;
    let candidate = import_picture(root, &scratch, "candidate", 200);
    let source = import_picture(root, &scratch, "other", 10);
    let job = whizbang_squint::job::Job::shorthand("source-fidelity", true, 0, None);
    let ids = checklist_of(&job);
    let ids: Vec<&str> = ids.iter().map(String::as_str).collect();
    let answers = vec![submission_of(&ids, "violation", "Looked at.")];
    let (listener, _) = serving(&judged.pki, answers);
    let origin = format!("https://127.0.0.1:{}", listener.port());
    let over = judged.over_with(
        &judged.address(listener.port()),
        Some(&origin),
        &CHECK_CLASSES,
        "",
    );
    let executor = Arc::new(judged.runner(&over));
    let registry = whizbang::wiring::registry().unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let door = Arc::new(Actions::new(descriptors, root.clone(), None));
    let mut client = Client::new(executor, door, Limits::default());
    client.initialized();
    let images = json!([{"id": candidate, "role": "candidate"}, {"id": source, "role": "source"}]);
    let arguments = json!({"use_case": "source-fidelity", "images": images, "details": "none"});
    client.call(1, "check", arguments, None);
    let answer = client.answer(1, &mut Vec::new());
    let (text, error) = result_text(&answer);
    assert!(!error, "{text}");
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines[1], "verdict: fail", "{text}");
    assert_eq!(
        lines[lines.len() - 3..],
        [
            "findings: complete",
            "finding: SF1 violation confident: 1",
            "finding: SF2 violation confident: 1"
        ],
        "{text}"
    );
    assert!(client.close().is_empty());
    assert_eq!(listener.finish(), 1);
}

#[test]
fn the_loop_is_offered_as_a_tool_and_answers_with_its_plan_its_verdict_and_whether_it_was_checked()
{
    use crate::checked::{Looped, PHRASE, Setup, passes};
    // Plan m4, task L1, item 10: the loop over stdio, in a store on the real disk,
    // which the server reads, under a judge that passes the one attempt asked.
    let setup = Setup::answering(vec![passes()]).on_disk();
    let world = Looped::new("serve-loop", &setup);
    let engine = world.engine();
    let registry = whizbang::wiring::registry_over(&world.over, false).unwrap();
    let descriptors: Vec<_> = registry.descriptors().cloned().collect();
    let door = Arc::new(Actions::new(descriptors, world.root.clone(), None));
    // It is offered after the recipes and before the primitives, as a loop.
    let offered: Vec<String> = (whizbang_serve::Door::tools(door.as_ref()).iter())
        .map(|tool| tool.name.clone())
        .collect();
    let at = offered
        .iter()
        .position(|name| name == "remove_checked")
        .unwrap();
    assert_eq!(offered[at - 1], "product-fidelity");
    assert_eq!(offered[at + 1], "align");
    let mut client = Client::new(Arc::new(engine), door, Limits::default());
    client.initialized();
    let mut notes = Vec::new();
    client.call(
        1,
        "remove_checked",
        json!({"image": world.image, "prompt": PHRASE, "attempts": 1}),
        None,
    );
    let (text, error) = result_text(&client.answer(1, &mut notes));
    assert!(!error, "{text}");
    let lines: Vec<&str> = text.lines().collect();
    // Its plan, its run, the short result, and the kept attempt's verdict.
    assert_eq!(
        lines[0],
        "plan: 1 of 1 attempts asked, checked; segment 1; fill 1; judge 16"
    );
    assert!(
        lines[1].starts_with("run ") && lines[1].ends_with(" completed"),
        "{text}"
    );
    assert_eq!(
        lines[2..6],
        [
            "attempts: 1 made, attempt 1 kept",
            "ended: attempt 1 passed",
            "checked: yes",
            "verdict: pass",
        ]
    );
    assert!(
        text.contains("\nimage sha256:") && text.contains("\nmask sha256:"),
        "{text}"
    );
    // An unchecked pass is said by the same lines: `cli::rascal_remove_checked_prints_…`.
    client.close();
}

// --- typed events are not sent to a client (plan m5, task K1) --------------------------------

/// `typed`: says `m1`, a typed event, `m2`, and then, when `wait` is set, waits as
/// `waits` does; otherwise it ends. With `hold`, it stops at the barrier `half` between
/// the typed event and `m2`.
struct Typed {
    descriptor: ActionDescriptor,
    wait: bool,
    hold: Option<whizbang_testkit::barrier::Barriers>,
}

impl Action for Typed {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.descriptor
    }

    fn run(&self, _: &PreparedCall, context: &Context) -> Result<Produced, Failure> {
        context.events().progress("m1");
        context
            .events()
            .event(&whizbang_core::contract::Event::StepStarted {
                step: "one".to_owned(),
                action: "typed".to_owned(),
                attempt: None,
            });
        if let Some(barriers) = &self.hold {
            barriers.stop_at("half");
        }
        context.events().progress("m2");
        for _ in 0..3000 {
            if !self.wait {
                break;
            }
            if context.cancellation().is_cancelled() || context.deadline_passed() {
                return Err(Failure::error("stopped", "the run was told to stop"));
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        Ok(Produced::nothing())
    }
}

fn typed_world(
    label: &str,
    wait: bool,
    hold: Option<whizbang_testkit::barrier::Barriers>,
) -> (Scratch, Arc<Engine>, Arc<Actions>) {
    let dir = Scratch::new(label);
    let root = dir.path().join("store");
    let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
    let mut registry = Registry::new();
    let draft = ActionDescriptor::draft("typed", "1.0.0", Kind::Primitive, "A test action.");
    registry
        .register(Arc::new(Typed {
            descriptor: draft.build().unwrap(),
            wait,
            hold,
        }))
        .unwrap();
    let descriptors = registry.descriptors().cloned().collect();
    let engine = crate::runner(registry, store);
    (
        dir,
        Arc::new(engine),
        Arc::new(Actions::new(descriptors, root, None)),
    )
}

/// The messages and the progress numbers of these notifications.
fn told(notes: &[Json]) -> (Vec<String>, Vec<i64>) {
    let said = notes
        .iter()
        .map(|n| n["params"]["message"].as_str().unwrap().to_owned());
    let numbers = notes
        .iter()
        .map(|n| n["params"]["progress"].as_i64().unwrap());
    (said.collect(), numbers.collect())
}

#[test]
fn a_typed_event_sends_no_notification_while_the_run_goes() {
    // The client is sent what it was sent before typed events: the run started and its
    // two messages, numbered 1, 2 and 3.
    let (_dir, executor, door) = typed_world("serve-typed-going", true, None);
    let mut client = Client::new(executor.clone(), door, Limits::default());
    client.initialized();
    client.call(1, "typed", json!({}), Some("tok"));
    let mut notes = Vec::new();
    until_said(&mut client, "m2", &mut notes);
    let run = started(&notes);
    let (said, numbers) = told(&notes);
    assert_eq!(
        said,
        [
            format!("run {} started", run.as_str()),
            "m1".into(),
            "m2".into()
        ]
    );
    assert_eq!(numbers, [1, 2, 3]);
    // The run had said its typed event, which the client was not sent.
    let typed = executor.status(&run).unwrap();
    assert!(typed.events().iter().any(|line| line.event().is_some()));
    assert!(client.close().is_empty());
    assert_eq!(ended(&executor, &run), Outcome::Cancelled);
}

#[test]
fn a_run_that_ends_between_looks_is_told_from_its_journal_once_and_without_typed_lines() {
    // The client is sent `m1` while the run goes; then the run says its typed event and
    // `m2` and ends before the server looks again, so the rest comes from its journal:
    // `m1` is not sent twice, and the typed line is not sent at all.
    let barriers = whizbang_testkit::barrier::Barriers::new();
    let (_dir, executor, door) = typed_world("serve-typed-ended", false, Some(barriers.clone()));
    let mut client = Client::new(executor.clone(), door, Limits::default());
    client.initialized();
    client.call(1, "typed", json!({}), Some("tok"));
    let mut notes = Vec::new();
    until_said(&mut client, "m1", &mut notes);
    barriers.arrived("half", 1);
    barriers.release("half");
    let answer = client.answer(1, &mut notes);
    let run = started(&notes);
    assert!(!result_text(&answer).1, "{answer}");
    let (said, numbers) = told(&notes);
    assert_eq!(
        said,
        [
            format!("run {} started", run.as_str()),
            "m1".into(),
            "m2".into()
        ]
    );
    assert_eq!(numbers, [1, 2, 3]);
    assert!(client.close().is_empty());
}

// --- structured results (plan mU, task B5a; ADR 0054) ---------------------------------

/// The variable the kit's filler's made-up key is under.
const KIT_KEY: &str = "PLAYKIT_FILL_KEY";

/// The kit's made-up key, assembled so that no scan of this file finds one.
fn kit_key() -> String {
    ["made", "up", "serve", "kit", "key", "0123456789"].join("-")
}

/// The config of the kit's backends: a free segmenter, a filler that costs four cents
/// under a key, and a judge, each at an address of the reserved `.example` domain, which
/// nothing contacts.
fn kit_config() -> String {
    use whizbang_testkit::playkit::KIND;
    format!(
        "[backends.segment]\ndefault = \"local-seg\"\n\n\
         [backends.segment.local-seg]\nkind = \"{KIND}\"\nmodel = \"local-seg\"\n\
         url = \"https://segment.example.org/v1\"\n\n\
         [backends.fill]\ndefault = \"cloud-fill\"\n\n\
         [backends.fill.cloud-fill]\nkind = \"{KIND}\"\nmodel = \"fill\"\n\
         url = \"https://fill.example.org/v1\"\nkey_env = \"{KIT_KEY}\"\n\n\
         [backends.judge]\ndefault = \"cloud-judge\"\n\n\
         [backends.judge.cloud-judge]\nkind = \"{KIND}\"\nmodel = \"judge\"\n\
         url = \"https://judge.example.org/v1\"\n\n\
         [egress.recipients.segment]\norigin = \"https://segment.example.org\"\n\
         classes = [\"prompts\", \"source_images\"]\n\n\
         [egress.recipients.fill]\norigin = \"https://fill.example.org\"\n\
         classes = [\"source_images\", \"derived_images\"]\n\n\
         [egress.recipients.judge]\norigin = \"https://judge.example.org\"\n\
         classes = [\"prompts\", \"source_images\", \"derived_images\", \"evidence\"]\n"
    )
}

/// The binary's runner and door over the test kit's backends, in a store of its own with
/// ten dollars to spend, under a config and an env file beside it.
struct Kitted {
    dir: Scratch,
    root: std::path::PathBuf,
    kit: Arc<whizbang_testkit::playkit::PlayKit>,
    store: Arc<Store>,
    executor: Arc<Engine>,
    door: Arc<Actions>,
}

impl Kitted {
    fn new(label: &str) -> Kitted {
        use whizbang::wiring::{self, Over};
        let dir = Scratch::new(label);
        let root = dir.path().join("store");
        let (config, env) = (dir.path().join("kit.toml"), dir.path().join("kit.env"));
        std::fs::write(&config, kit_config()).unwrap();
        std::fs::write(&env, format!("{KIT_KEY}={}\n", kit_key())).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&env, std::fs::Permissions::from_mode(0o600)).unwrap();
        }
        let kit = whizbang_testkit::playkit::PlayKit::new();
        let worker = whizbang::pack::OneWorker::installed();
        let mut kinds = wiring::kinds(&worker);
        kinds.register(kit.kind()).unwrap();
        let over = Over::nothing()
            .config(Some(&config))
            .env_file(Some(&env))
            .kinds(kinds)
            .installed(wiring::Models::shipped().unwrap())
            .unwrap();
        let store = Arc::new(Store::open(&root, Arc::new(RealFs)).unwrap());
        let ten = whizbang_core::spend::Amount::new(10_000_000).unwrap();
        whizbang_core::spend::reset(&store, ten, 1).unwrap();
        let registry = wiring::registry_over(&over, false).unwrap();
        let descriptors = registry.descriptors().cloned().collect();
        let executor = Arc::new(wiring::runner(registry, store.clone(), &over).unwrap());
        let rows = whizbang::backend_status::readiness(&over).unwrap();
        let door = Actions::new(descriptors, root.clone(), None).with_backends(&rows);
        Kitted {
            dir,
            root,
            kit,
            store,
            executor,
            door: Arc::new(door),
        }
    }

    /// A picture of 64 by 48 imported into the store: its identity.
    fn picture(&self, shade: u8) -> String {
        use whizbang::import;
        use whizbang_core::artifact::Artifact;
        use whizbang_core::identity::{DecodeLimits, Digest, Projection, identify};
        let picture = image::RgbImage::from_fn(64, 48, |x, y| {
            image::Rgb([shade, (x * 3) as u8, (y * 5) as u8])
        });
        let mut png = Vec::new();
        picture
            .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .unwrap();
        let limits = DecodeLimits::default();
        let identified = identify(&png, &limits).unwrap();
        let image = import::image_of_identified(&identified, &limits, Projection::Flat).unwrap();
        let id = image.id().to_string();
        let from = Some((import::IMPORTED, Digest::of_bytes(&png)));
        import::commit_to(&self.store, &Artifact::Image(image), from, &[]).unwrap();
        id
    }

    fn client(&self, revision: &str) -> Client {
        let executor: Arc<dyn Executor> = self.executor.clone();
        // Looked at every 5 ms, so that a quick run is answered quickly.
        let limits = Limits {
            look: Duration::from_millis(5),
            ..Limits::default()
        };
        let mut client = Client::new(executor, self.door.clone(), limits);
        client.initialized_under(revision);
        client
    }
}

/// The answer to a call of `tool`: its result.
fn called(client: &mut Client, id: i64, tool: &str, arguments: Json) -> Json {
    client.call(id, tool, arguments, None);
    client.answer(id, &mut Vec::new())["result"].clone()
}

/// The run a result's text names on its first line that starts `run `.
fn run_of(result: &Json) -> String {
    let text = result["content"][0]["text"].as_str().unwrap();
    let line = text.lines().find(|line| line.starts_with("run ")).unwrap();
    line.split(' ').nth(1).unwrap().to_owned()
}

/// Whether `value` conforms to `schema`, of the parts of JSON Schema `result_one` writes:
/// `type`, `const`, `enum`, `anyOf`, `properties`, `required`, `items`, `minItems`,
/// `maxItems`, `minimum`, `maximum` and `pattern` (the identity's, alone).
fn conforms(value: &Json, schema: &Json) -> Result<(), String> {
    let at = |why: &str| Err(format!("{why}: {value} against {schema}"));
    if let Some(any) = schema.get("anyOf").and_then(Json::as_array) {
        return match any.iter().any(|one| conforms(value, one).is_ok()) {
            true => Ok(()),
            false => at("none of anyOf"),
        };
    }
    if let Some(wanted) = schema.get("const")
        && wanted != value
    {
        return at("not the const");
    }
    if let Some(listed) = schema.get("enum").and_then(Json::as_array)
        && !listed.contains(value)
    {
        return at("not in the enum");
    }
    if let Some(kind) = schema.get("type") {
        let kinds: Vec<&str> = match kind {
            Json::Array(many) => many.iter().filter_map(Json::as_str).collect(),
            one => vec![one.as_str().unwrap()],
        };
        let is = |kind: &str| match kind {
            "null" => value.is_null(),
            "boolean" => value.is_boolean(),
            "string" => value.is_string(),
            "number" => value.is_number(),
            "integer" => value.is_u64() || value.is_i64(),
            "array" => value.is_array(),
            "object" => value.is_object(),
            other => panic!("a type the test does not know: {other}"),
        };
        if !kinds.into_iter().any(is) {
            return at("not of its type");
        }
    }
    if let Some(number) = value.as_f64() {
        let below = schema
            .get("minimum")
            .and_then(Json::as_f64)
            .is_some_and(|m| number < m);
        let above = schema
            .get("maximum")
            .and_then(Json::as_f64)
            .is_some_and(|m| number > m);
        if below || above {
            return at("out of its bounds");
        }
    }
    if let (Some(text), Some(pattern)) = (value.as_str(), schema.get("pattern")) {
        assert_eq!(pattern, "^sha256:[0-9a-f]{64}$");
        let hex = text.strip_prefix("sha256:").unwrap_or("");
        if hex.len() != 64
            || !hex
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        {
            return at("not an identity");
        }
    }
    if let Some(list) = value.as_array() {
        let count = list.len() as u64;
        let fewer = schema
            .get("minItems")
            .and_then(Json::as_u64)
            .is_some_and(|m| count < m);
        let more = schema
            .get("maxItems")
            .and_then(Json::as_u64)
            .is_some_and(|m| count > m);
        if fewer || more {
            return at("of the wrong length");
        }
        if let Some(items) = schema.get("items") {
            for item in list {
                conforms(item, items)?;
            }
        }
    }
    if let Some(object) = value.as_object() {
        for required in schema
            .get("required")
            .and_then(Json::as_array)
            .into_iter()
            .flatten()
        {
            if !object.contains_key(required.as_str().unwrap()) {
                return at("a required key is missing");
            }
        }
        let properties = schema.get("properties").and_then(Json::as_object);
        for (key, property) in properties.into_iter().flatten() {
            if let Some(held) = object.get(key) {
                conforms(held, property)?;
            }
        }
    }
    Ok(())
}

/// The keys of every `result/1`, in no order.
const RESULT_KEYS: [&str; 11] = [
    "format",
    "run",
    "action",
    "outcome",
    "error",
    "outputs",
    "measurements",
    "verdict",
    "painted_share",
    "cost",
    "evidence",
];

/// The `outputSchema` of each tool, by its name, as `tools/list` gives it under 2025-06-18.
fn output_schemas(client: &mut Client) -> std::collections::BTreeMap<String, Json> {
    client.send(&json!({"jsonrpc": "2.0", "id": 900, "method": "tools/list"}));
    let listed = client.answer(900, &mut Vec::new());
    (listed["result"]["tools"].as_array().unwrap().iter())
        .map(|tool| {
            let schema = tool.get("outputSchema").cloned().unwrap_or(Json::Null);
            (tool["name"].as_str().unwrap().to_owned(), schema)
        })
        .collect()
}

#[test]
fn mcp_a_tool_result_carries_structured_content_by_result_1() {
    let world = Kitted::new("serve-result-1");
    let picture = world.picture(90);
    let mut client = world.client("2025-06-18");
    let schemas = output_schemas(&mut client);
    let held = |result: &Json, tool: &str| {
        let structured = &result["structuredContent"];
        conforms(structured, &schemas[tool]).unwrap();
        let keys: Vec<&str> = structured
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        assert!(
            RESULT_KEYS.iter().all(|key| keys.contains(key)),
            "{structured}"
        );
        assert_eq!(structured["format"], "result/1");
        assert_eq!(structured["run"], run_of(result));
        assert_eq!(structured["action"], tool);
        structured.clone()
    };
    // A segmenter that costs nothing: its mask, fetched from the store by its identity.
    let point = json!({"image": picture, "kind": "point", "query": "8,8", "max_instances": 1});
    let segmented = called(&mut client, 1, "segment", point);
    assert_eq!(segmented["isError"], false, "{segmented}");
    let structured = held(&segmented, "segment");
    let text = segmented["content"][0]["text"].as_str().unwrap();
    let mask = text
        .lines()
        .find_map(|line| line.strip_prefix("mask "))
        .unwrap();
    assert_eq!(structured["outcome"], "completed");
    assert_eq!(structured["error"], Json::Null);
    assert_eq!(
        structured["outputs"],
        json!([{"port": "mask", "type": "mask", "id": mask, "fetch": null}])
    );
    assert_eq!(structured["verdict"], Json::Null);
    assert_eq!(structured["painted_share"], Json::Null);
    assert_eq!(structured["evidence"], Json::Null);
    assert_eq!(
        structured["cost"],
        json!({"total": 0.0, "unresolved": 0.0, "lines": [
            {"capability": "segment", "backend": "local-seg", "model": "local-seg",
             "requests": 1, "cost": 0.0, "free": true}]})
    );
    // A paid fill: what it measured, the share it repainted, and four cents, under the
    // config's name for its backend.
    let filled = called(
        &mut client,
        2,
        "fill",
        json!({"image": picture, "mask": mask}),
    );
    assert_eq!(filled["isError"], false, "{filled}");
    let structured = held(&filled, "fill");
    let measured = structured["measurements"].as_array().unwrap();
    let share = measured
        .iter()
        .find(|one| one["name"] == "painted_share")
        .unwrap();
    assert_eq!(structured["painted_share"], share["value"]);
    let share = share["value"].as_f64().unwrap();
    assert!(share > 0.0 && share <= 1.0, "{structured}");
    assert_eq!(structured["outputs"][0]["port"], "image");
    assert_eq!(structured["cost"]["total"], 0.04);
    assert_eq!(structured["cost"]["lines"][0]["backend"], "cloud-fill");
    assert_eq!(structured["cost"]["lines"][0]["free"], false);
    // A check the judge fails, citing a place: its verdict, its reasons as the text says
    // them, and its findings.
    world.kit.set("fail,placed").unwrap();
    let images = json!([{"id": picture, "role": "candidate"}]);
    let arguments = json!({"use_case": "reality-checks", "images": images, "details": "none"});
    let checked = called(&mut client, 3, "check", arguments);
    let structured = held(&checked, "check");
    let verdict = &structured["verdict"];
    assert_eq!(verdict["decision"], "fail", "{structured}");
    let text = checked["content"][0]["text"].as_str().unwrap();
    let reasons: Vec<&str> = text
        .lines()
        .filter_map(|line| line.strip_prefix("reason: "))
        .collect();
    assert_eq!(verdict["reasons"], json!(reasons));
    let findings = &verdict["findings"];
    assert_eq!(findings["complete"], true, "{findings}");
    assert_eq!(
        findings["counts"][0]["disposition"], "violation",
        "{findings}"
    );
    assert_eq!(
        findings["places"][0]["image"],
        picture.as_str(),
        "{findings}"
    );
    assert_eq!(findings["places"][0]["box"].as_array().unwrap().len(), 4);
    assert!(client.close().is_empty());
    // And none of the three holds a path or a key.
    world.holds_no_path_or_key(&[segmented, filled, checked]);
}

#[test]
fn mcp_each_tool_lists_an_output_schema_from_its_descriptor() {
    let (_dir, executor, door) = waiting("serve-output-schema");
    let mut client = Client::new(executor.clone(), door.clone(), Limits::default());
    client.initialized();
    let schemas = output_schemas(&mut client);
    let registry = whizbang::wiring::registry().unwrap();
    let mut names: Vec<&str> = registry.descriptors().map(|d| d.name()).collect();
    names.extend(["waits", "deaf"]);
    assert_eq!(schemas.len(), names.len());
    for tool in door.tools() {
        // Each is the schema of its own descriptor, every key required.
        let schema = &schemas[&tool.name];
        assert_eq!(Some(schema), tool.output.as_ref(), "{}", tool.name);
        assert_eq!(schema["properties"]["action"]["const"], tool.name.as_str());
        let required: Vec<&str> = (schema["required"].as_array().unwrap().iter())
            .map(|key| key.as_str().unwrap())
            .collect();
        assert!(
            RESULT_KEYS.iter().all(|key| required.contains(key)),
            "{}",
            tool.name
        );
        assert!(
            schema.get("additionalProperties").is_none(),
            "{}",
            tool.name
        );
    }
    // `fill`: its two output ports by name and type, one of each; no verdict.
    let fill = &schemas["fill"];
    let ports = &fill["properties"]["outputs"];
    let named: Vec<(&Json, &Json)> = (ports["items"]["anyOf"].as_array().unwrap().iter())
        .map(|port| {
            (
                &port["properties"]["port"]["const"],
                &port["properties"]["type"]["const"],
            )
        })
        .collect();
    assert_eq!(
        named,
        [
            (&json!("image"), &json!("image")),
            (&json!("mask"), &json!("mask"))
        ]
    );
    assert_eq!(ports["maxItems"], 2);
    assert_eq!(fill["properties"]["verdict"], json!({"type": "null"}));
    // `check` answers with a verdict and its findings.
    let verdict = &schemas["check"]["properties"]["verdict"];
    let object = verdict["anyOf"]
        .as_array()
        .unwrap()
        .iter()
        .find(|one| one["type"] == "object");
    let findings = &object.unwrap()["properties"]["findings"];
    assert!(findings["anyOf"].as_array().is_some(), "{verdict}");
    // `waits` hands back nothing.
    assert_eq!(
        schemas["waits"]["properties"]["outputs"],
        json!({"type": "array", "maxItems": 0})
    );
    // Under an older revision no tool has one.
    let mut older = Client::new(executor, door, Limits::default());
    older.initialized_under("2025-03-26");
    assert!(output_schemas(&mut older).values().all(Json::is_null));
    assert!(client.close().is_empty());
    assert!(older.close().is_empty());
}

#[test]
fn no_structured_result_holds_a_path_or_key() {
    let world = Kitted::new("serve-no-path");
    let picture = world.picture(30);
    let mut client = world.client("2025-06-18");
    let point = json!({"image": picture, "kind": "point", "query": "8,8", "max_instances": 1});
    // A run that completed, one that found what it was given invalid (a point outside the
    // picture), and a paid fill that failed, its backend keyed by the env file. A run a
    // judge checked is held to the same in the test above.
    let mut results = vec![called(&mut client, 1, "segment", point)];
    let text = results[0]["content"][0]["text"]
        .as_str()
        .unwrap()
        .to_owned();
    let mask = text
        .lines()
        .find_map(|line| line.strip_prefix("mask "))
        .unwrap();
    let outside = json!({"image": picture, "kind": "point", "query": "900,900"});
    results.push(called(&mut client, 2, "segment", outside));
    world.kit.set("fail-at-fill").unwrap();
    results.push(called(
        &mut client,
        3,
        "fill",
        json!({"image": picture, "mask": mask}),
    ));
    assert!(client.close().is_empty());
    let outcomes: Vec<&str> = (results.iter())
        .map(|result| result["structuredContent"]["outcome"].as_str().unwrap())
        .collect();
    assert_eq!(outcomes, ["completed", "invalid", "error"]);
    // The error's words are the text's, and it hands back nothing.
    let failed = &results[2];
    let structured = &failed["structuredContent"];
    assert_eq!(structured["outputs"], json!([]));
    let message = structured["error"]["message"].as_str().unwrap();
    assert!(
        failed["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains(message),
        "{failed}"
    );
    world.holds_no_path_or_key(&results);
}

impl Kitted {
    /// Holds the structured result of each of these results to no path and no key: not the
    /// store's, the scratch folder's, the config's or the env file's, nor the key or its
    /// variable's name.
    fn holds_no_path_or_key(&self, results: &[Json]) {
        let world = self;
        let places = [
            world.dir.path().to_string_lossy().into_owned(),
            world.root.to_string_lossy().into_owned(),
            std::env::temp_dir().to_string_lossy().into_owned(),
        ];
        for result in results {
            let structured = &result["structuredContent"];
            assert_eq!(structured["format"], "result/1", "{result}");
            let said = structured.to_string();
            assert!(!said.contains(&kit_key()), "{said}");
            assert!(!said.contains(KIT_KEY), "{said}");
            for place in &places {
                assert!(!said.contains(place.as_str()), "{said}");
            }
            // No text in it reads as a path: none starts at a root or a home, or names a
            // drive or a file address.
            let mut texts = Vec::new();
            strings(structured, &mut texts);
            for text in texts {
                let pathlike = text.starts_with('/')
                    || text.starts_with('~')
                    || text.contains(":\\")
                    || text.contains("file:")
                    || text.contains(".toml")
                    || text.contains(".env");
                assert!(!pathlike, "{text}");
            }
        }
    }
}

/// Every string a JSON value holds, keys and values.
fn strings<'a>(value: &'a Json, into: &mut Vec<&'a str>) {
    match value {
        Json::String(text) => into.push(text),
        Json::Array(many) => many.iter().for_each(|one| strings(one, into)),
        Json::Object(map) => map.iter().for_each(|(key, one)| {
            into.push(key);
            strings(one, into);
        }),
        _ => {}
    }
}

#[test]
fn a_client_reading_text_reads_what_it_read_before() {
    let world = Kitted::new("serve-text");
    let picture = world.picture(60);
    let point = json!({"image": picture, "kind": "point", "query": "8,8", "max_instances": 1});
    let mut texts = Vec::new();
    for (at, revision) in ["2025-06-18", "2024-11-05"].into_iter().enumerate() {
        let mut client = world.client(revision);
        let result = called(&mut client, at as i64 + 1, "segment", point.clone());
        assert!(client.close().is_empty());
        // One text block, as before; the structured result only under 2025-06-18.
        assert_eq!(result["content"].as_array().unwrap().len(), 1, "{result}");
        assert_eq!(result["content"][0]["type"], "text");
        let mut keys: Vec<&str> = result
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        keys.sort_unstable();
        match revision {
            "2025-06-18" => assert_eq!(keys, ["content", "isError", "structuredContent"]),
            _ => assert_eq!(keys, ["content", "isError"]),
        }
        // The text is what the door says of the run, its lines escaped, as before.
        let run = RunId::parse(&run_of(&result)).unwrap();
        let said = whizbang_serve::Door::said(
            world.door.as_ref(),
            "segment",
            &run,
            &ended(&world.executor, &run),
        );
        let lines: Vec<String> = said.text.split('\n').map(whizbang_serve::escaped).collect();
        let text = result["content"][0]["text"].as_str().unwrap();
        assert_eq!(text, lines.join("\n"));
        let mut shape = text.lines();
        assert_eq!(
            shape.next(),
            Some(format!("run {} completed", run.as_str()).as_str())
        );
        assert!(shape.next().unwrap().starts_with("mask sha256:"), "{text}");
        assert_eq!(shape.next(), None, "{text}");
        texts.push(text.replace(run.as_str(), "<run>"));
    }
    assert!(texts.windows(2).all(|two| two[0] == two[1]), "{texts:?}");
}
