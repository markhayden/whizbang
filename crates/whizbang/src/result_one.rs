//! `result/1` (ADR 0054; plan mU, task B5a): what the stdio MCP server and the engine API
//! hand a program beside a call's text, one JSON object a run, and the `outputSchema` of
//! each tool, generated from its action's descriptor.
//!
//! The object is built from the run's outcome and what the store holds of the run: its
//! record, and the records of the runs it called. Its cost, measurements, evidence,
//! `painted_share` and verdict are read through the same functions as the playground's
//! record route ([`crate::play_result`], [`crate::door::verdict`]), so the two never say
//! different things of one run. Every key is always present; a key with nothing to say is
//! `null` or an empty list, and a run whose record cannot be read says only what its
//! outcome says.
//!
//! **Nothing of a path or a key.** A diagnostic is named by its name in the run, never by
//! its place on disk; an output is named by its identity, and over HTTP by the path of the
//! route that serves it, relative to the server; a backend by the config's name for it.
//! The error's words are the executor's, as the text prints them: the executor took the
//! secrets out of them, and nothing else is taken out.

use std::path::Path;
use std::sync::Arc;

use serde_json::{Map, Value as Json, json};
use whizbang_core::contract::record::RunRecord;
use whizbang_core::contract::{ActionDescriptor, Outcome, ResultKind, RunId};
use whizbang_core::store::Reader;
use whizbang_core::store::fs::RealFs;

use crate::door::{self, printable};
use crate::play_result;

/// The format word every object carries.
pub const FORMAT: &str = "result/1";

/// The outcomes a run ends with, as `GET /v1/runs/<run id>` names them.
pub const OUTCOMES: [&str; 4] = ["completed", "cancelled", "error", "invalid"];

/// Where a program fetches an output from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fetch {
    /// It shares the store with the server, and reads an artifact by its identity:
    /// `fetch` is null (the stdio server).
    Store,
    /// Over HTTP, from `GET /v1/artifacts/<identity>`: `fetch` is that path, relative to
    /// the server, which behind a proxy does not know its own address (the engine API).
    Http,
}

/// What names a backend by the config's name for it, from a request's capability and the
/// kind and model its backend declared ([`play_result::Resolve`]).
pub type Resolve<'a> = play_result::Resolve<'a>;

/// The record of the run `run`, from the store opened to read.
fn stored(reader: &Reader, run: &RunId) -> Option<RunRecord> {
    play_result::record_of(reader, run).ok()
}

/// The action the run `run` was a call of, as its record names it: the tool's name.
pub fn action_of(root: &Path, run: &RunId) -> Option<String> {
    let reader = Reader::open(root, Arc::new(RealFs)).ok()?;
    stored(&reader, run)?.asked().action.clone()
}

/// What the outcome says of an error: `null` for a run that completed or was cancelled.
fn error_of(outcome: &Outcome) -> Json {
    match outcome {
        Outcome::Error { kind, message } => {
            json!({"kind": printable(kind), "message": printable(message)})
        }
        Outcome::Invalid { why } => json!({"kind": "invalid", "message": printable(why)}),
        Outcome::Completed { .. } | Outcome::Cancelled => Json::Null,
    }
}

/// The run's outputs, in the order the text lists them.
fn outputs_of(outcome: &Outcome, fetch: Fetch) -> Vec<Json> {
    let Outcome::Completed { outputs } = outcome else {
        return Vec::new();
    };
    (outputs.iter())
        .map(|committed| {
            let id = committed.id().to_string();
            let fetched = match fetch {
                Fetch::Store => Json::Null,
                Fetch::Http => json!(format!("/v1/artifacts/{id}")),
            };
            json!({"port": printable(committed.port()), "type": committed.artifact().name(),
                   "id": id, "fetch": fetched})
        })
        .collect()
}

/// The verdict, its reasons as the text says them, and what the record keeps of its
/// findings.
fn verdict_of(root: &Path, run: &RunId, descriptor: Option<&ActionDescriptor>) -> Json {
    let answers = |kind| descriptor.is_some_and(|d| d.answers_with(kind));
    if !answers(ResultKind::Verdict) {
        return Json::Null;
    }
    let Some(stated) = door::verdict(root, run) else {
        return Json::Null;
    };
    let reasons: Vec<String> = match stated.items.is_empty() {
        true => vec![printable(&stated.why)],
        false => stated.items.iter().map(|item| printable(item)).collect(),
    };
    let findings = match (&stated.findings, answers(ResultKind::Findings)) {
        (Some(found), true) => {
            let counts: Vec<Json> = (found.counts.iter())
                .map(|count| {
                    json!({"obligation": printable(&count.obligation),
                           "disposition": count.disposition, "confidence": count.confidence,
                           "count": count.count})
                })
                .collect();
            let places: Vec<Json> = (found.places.iter())
                .map(|place| {
                    let mut at = Map::new();
                    at.insert("image".to_owned(), json!(place.image.to_string()));
                    if let Some(boxed) = place.boxed {
                        at.insert("box".to_owned(), json!(boxed));
                    }
                    if let Some(polygon) = &place.polygon {
                        at.insert("polygon".to_owned(), json!(polygon));
                    }
                    Json::Object(at)
                })
                .collect();
            json!({"complete": found.complete,
                   "left_out": {"findings": found.left_out.findings,
                                "places": found.left_out.places},
                   "counts": counts, "places": places})
        }
        _ => Json::Null,
    };
    json!({"decision": printable(&stated.word), "reasons": reasons, "findings": findings})
}

/// The `result/1` of the run `run` of the tool `name`, which ended with `outcome`, read
/// from the store at `root`: see the module.
pub fn of(
    root: &Path,
    name: &str,
    descriptor: Option<&ActionDescriptor>,
    run: &RunId,
    outcome: &Outcome,
    fetch: Fetch,
    resolve: &Resolve<'_>,
) -> Json {
    let reader = Reader::open(root, Arc::new(RealFs)).ok();
    let records = (reader.as_ref())
        .and_then(|reader| Some(play_result::tree(reader, stored(reader, run)?)))
        .unwrap_or_default();
    let (measurements, evidence) = match (reader.as_ref(), records.first()) {
        (Some(reader), Some(record)) => (
            play_result::measurements_json(reader, run, record),
            play_result::evidence_json(record),
        ),
        _ => (Vec::new(), Json::Null),
    };
    let painted = reader
        .as_ref()
        .and_then(|reader| play_result::painted_share(reader, &records));
    json!({
        "format": FORMAT,
        "run": run.as_str(),
        "action": printable(name),
        "outcome": outcome.name(),
        "error": error_of(outcome),
        "outputs": outputs_of(outcome, fetch),
        "measurements": measurements,
        "verdict": verdict_of(root, run, descriptor),
        "painted_share": painted,
        "cost": play_result::cost(&records, resolve),
        "evidence": evidence,
    })
}

fn text() -> Json {
    json!({"type": "string"})
}

fn object(properties: Json) -> Json {
    let required: Vec<&String> = properties
        .as_object()
        .map(|p| p.keys().collect())
        .unwrap_or_default();
    json!({"type": "object", "properties": properties, "required": required})
}

fn or_null(schema: Json) -> Json {
    json!({"anyOf": [{"type": "null"}, schema]})
}

/// The `outputSchema` of the tool of this action: an object with every key of `result/1`
/// required, its outputs each one of the descriptor's output ports by name and type, its
/// verdict and findings an object only when the descriptor answers with them. Other keys
/// are left open, so a later format's key does not break a client holding this schema.
pub fn schema(descriptor: &ActionDescriptor) -> Json {
    let identity = json!({"type": "string", "pattern": "^sha256:[0-9a-f]{64}$"});
    let ports: Vec<Json> = (descriptor.outputs().iter())
        .map(|port| {
            object(json!({
                "port": {"const": port.name()},
                "type": {"const": port.artifact().name()},
                "id": identity,
                "fetch": {"type": ["string", "null"]},
            }))
        })
        .collect();
    let most: Option<u64> = (descriptor.outputs().iter())
        .map(|port| port.count().max().map(u64::from))
        .sum();
    // A port whose count has no most leaves the list without one; no port at all, an
    // empty list.
    let mut outputs = json!({"type": "array"});
    if !ports.is_empty() {
        outputs["items"] = json!({ "anyOf": ports });
    }
    if let Some(most) = most {
        outputs["maxItems"] = json!(most);
    }
    let number = json!({"type": "number"});
    let findings = object(json!({
        "complete": {"type": "boolean"},
        "left_out": object(json!({"findings": {"type": "integer", "minimum": 0},
                                  "places": {"type": "integer", "minimum": 0}})),
        "counts": {"type": "array", "items": object(json!({
            "obligation": text(),
            "disposition": text(),
            "confidence": {"type": ["string", "null"]},
            "count": {"type": "integer", "minimum": 1},
        }))},
        "places": {"type": "array", "items": {
            "type": "object", "required": ["image"],
            "properties": {
                "image": identity,
                "box": {"type": "array", "items": number, "minItems": 4, "maxItems": 4},
                "polygon": {"type": "array", "items": {"type": "array", "items": number,
                                                        "minItems": 2, "maxItems": 2}},
            },
        }},
    }));
    let verdict = match descriptor.answers_with(ResultKind::Verdict) {
        false => json!({"type": "null"}),
        true => or_null(object(json!({
            "decision": {"enum": ["pass", "fail", "unsure"]},
            "reasons": {"type": "array", "items": text()},
            "findings": match descriptor.answers_with(ResultKind::Findings) {
                true => or_null(findings),
                false => json!({"type": "null"}),
            },
        }))),
    };
    let line = object(json!({
        "capability": text(), "backend": text(), "model": text(),
        "requests": {"type": "integer", "minimum": 0}, "cost": number, "free": {"type": "boolean"},
    }));
    object(json!({
        "format": {"const": FORMAT},
        "run": text(),
        "action": {"const": descriptor.name()},
        "outcome": {"enum": OUTCOMES},
        "error": or_null(object(json!({"kind": text(), "message": text()}))),
        "outputs": outputs,
        "measurements": {"type": "array", "items": object(json!({
            "name": text(), "value": number, "unit": text(),
        }))},
        "verdict": verdict,
        "painted_share": or_null(json!({"type": "number", "minimum": 0, "maximum": 1})),
        "cost": object(json!({
            "total": number, "unresolved": number,
            "lines": {"type": "array", "items": line},
        })),
        "evidence": or_null(object(json!({"name": text(), "key": text()}))),
    }))
}
