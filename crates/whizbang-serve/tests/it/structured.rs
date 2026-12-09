//! `structured::…`: where a tool's result carries `structuredContent` (ADR 0054; plan mU,
//! task B5a), on both doors, with a door of the tests' that says a small object of each
//! run that ended. The rule: a result goes without one only when it is an error. A run
//! the server gave up on carries its run's object once the run ended, and none when the
//! grace ran out with its end unknown; an answer of a run that was removed, abandoned or
//! is not running in this process carries none.

use std::io::{BufRead, BufReader, Write};
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use serde_json::{Value as Json, json};
use whizbang_core::contract::{
    Answer, Call, CallError, Cancel, Executor, Finished, PreparedCall, Refusal, Request, RequestId,
    RunId, RunState, Watched,
};
use whizbang_serve::engine::{Host, Secret, Settings};
use whizbang_serve::{Door, Limits};

use crate::engine_kit::{Engined, TOKEN, TestHosted, events};

/// The one run the fake executor says it started.
const RUN: &str = "r-0123456789abcdef0123456789abcdef";

/// An executor that starts every call as [`RUN`] and answers where it is with one state,
/// whatever was asked: what no executor of the core's can be made to say on demand.
struct Stated(RunState);

impl Executor for Stated {
    fn prepare(&self, _: &Call) -> Result<PreparedCall, CallError> {
        Err(Refusal::NotARequestId {
            why: "a test's".to_owned(),
        }
        .into())
    }
    fn submit(&self, _: &Call) -> Result<Finished, CallError> {
        Err(Refusal::NotARequestId {
            why: "a test's".to_owned(),
        }
        .into())
    }
    fn request(&self, _: &Request) -> Result<Answer, CallError> {
        Err(Refusal::NotARequestId {
            why: "a test's".to_owned(),
        }
        .into())
    }
    fn start(&self, _: &Request) -> Result<Answer, CallError> {
        Ok(Answer::Started(RunId::parse(RUN).unwrap()))
    }
    fn status(&self, run: &RunId) -> Result<Watched, CallError> {
        Ok(Watched::stated(run.clone(), self.0.clone()))
    }
    fn wait(&self, run: &RunId) -> Result<Watched, CallError> {
        self.status(run)
    }
    fn cancel(&self, _: &RunId) -> Result<Cancel, CallError> {
        Ok(Cancel::NotAccepted(self.0.clone()))
    }
    fn request_id(&self, text: &str) -> Result<RequestId, CallError> {
        RequestId::parse(text).map_err(|_| {
            Refusal::NotARequestId {
                why: "a test's".to_owned(),
            }
            .into()
        })
    }
}

/// The three states a run is answered of with no result: removed, abandoned, and not
/// running in this process.
fn unended() -> [(RunState, &'static str); 3] {
    [
        (
            RunState::Removed { ended: None },
            "is no longer in the store",
        ),
        (
            RunState::Abandoned { failure: None },
            "was admitted and will not end here",
        ),
        (
            RunState::NotEnded { here: false },
            "is not running in this process",
        ),
    ]
}

/// The tool result of a call of `quick` over stdio, against this executor.
fn over_stdio(executor: Arc<dyn Executor>, door: Arc<dyn Door>) -> Json {
    let (input, mut to) = std::io::pipe().unwrap();
    let (from, output) = std::io::pipe().unwrap();
    let server = whizbang_testkit::threads::spawn(move || {
        whizbang_serve::serve(executor, door, Limits::default(), input, output)
    });
    let initialize = json!({"jsonrpc": "2.0", "id": 0, "method": "initialize",
                            "params": {"protocolVersion": "2025-06-18"}});
    let call = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                      "params": {"name": "quick", "arguments": {}}});
    for message in [initialize, call] {
        writeln!(to, "{message}").unwrap();
    }
    let mut from = BufReader::new(from);
    let mut answer = Json::Null;
    for _ in 0..8 {
        let mut line = String::new();
        assert!(from.read_line(&mut line).unwrap() > 0, "the output ended");
        let message: Json = serde_json::from_str(&line).unwrap();
        if message["id"] == 1 {
            answer = message;
            break;
        }
    }
    drop(to);
    server.join().unwrap().unwrap();
    answer["result"].clone()
}

#[test]
fn a_result_goes_without_structured_content_only_when_it_is_an_error() {
    let door = Arc::new(TestHosted::of(&["quick"]));
    for (state, why) in unended() {
        // Over stdio.
        let result = over_stdio(Arc::new(Stated(state.clone())), door.clone());
        assert_eq!(result["isError"], true, "{result}");
        assert!(result.get("structuredContent").is_none(), "{result}");
        let text = result["content"][0]["text"].as_str().unwrap();
        assert_eq!(text, format!("run {RUN} {why}"));
        // Over HTTP.
        let mut settings = Settings::new(SocketAddr::from(([127, 0, 0, 1], 0)));
        settings.grace = Duration::from_millis(200);
        let host = Host::start(
            Arc::new(Stated(state)),
            door.clone(),
            settings,
            Secret::new(TOKEN).unwrap(),
        )
        .unwrap();
        let message = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                             "params": {"name": "quick", "arguments": {}}});
        let address = host.address();
        let (named, bearer) = (
            format!("127.0.0.1:{}", address.port()),
            format!("Bearer {TOKEN}"),
        );
        let headers = [
            ("Host", named.as_str()),
            ("Authorization", bearer.as_str()),
            ("MCP-Protocol-Version", "2025-06-18"),
            ("Content-Type", "application/json"),
        ];
        let body = message.to_string();
        let bytes = crate::request("POST", "/mcp", &headers, Some(body.as_bytes()));
        let answer = crate::send(address, &bytes);
        let result = events(&answer.text()).pop().unwrap()["result"].clone();
        assert_eq!(result["isError"], true, "{result}");
        assert!(result.get("structuredContent").is_none(), "{result}");
        let stopper = host.stopper();
        stopper.quit();
        stopper.quit();
        host.wait();
    }
}

#[test]
fn a_run_given_up_carries_its_result_once_it_ended_and_none_when_its_grace_ran_out() {
    let engined = Engined::start("st-gave-up", |settings| {
        settings.wait = Duration::from_millis(150);
        settings.grace = Duration::from_millis(300);
    });
    // `heeds` ends once it is cancelled at its stated time: it is answered as given up,
    // with the result of the run that ended.
    let heeds = engined.open_call("heeds", json!({}));
    let run = heeds.run();
    let result = events(&heeds.rest()).pop().unwrap()["result"].clone();
    assert_eq!(result["isError"], true, "{result}");
    let text = result["content"][0]["text"].as_str().unwrap();
    assert!(text.starts_with(&format!("gave up on run {run}")), "{text}");
    assert_eq!(
        result["structuredContent"],
        json!({"format": "test", "run": run, "outcome": "cancelled"})
    );
    // `deaf` heeds nothing: at the end of the grace its end is not known, and nothing is
    // said of it but the text.
    let deaf = engined.open_call("deaf", json!({}));
    let result = events(&deaf.rest()).pop().unwrap()["result"].clone();
    assert_eq!(result["isError"], true, "{result}");
    let text = result["content"][0]["text"].as_str().unwrap();
    assert!(
        text.ends_with("it was cancelled and has not ended"),
        "{text}"
    );
    assert!(result.get("structuredContent").is_none(), "{result}");
}
