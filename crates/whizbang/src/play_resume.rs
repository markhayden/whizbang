//! Continuing a recipe's run from where it ended (plan mU, task B0c; D-02): a run that
//! stopped where it was asked to (`until`), failed at a step, or was cancelled at a step
//! offers a draft that runs the rest of it as a new run, and the host checks a start
//! that says it continues one against the run it names before anything is admitted.
//!
//! **Where it starts** ([`Ended`]). Stopped at the step `until` named: from the step
//! after it, without `until`. Failed or cancelled at a step: from that step, with the
//! run's own `until` kept. A run that ended at its recipe's first step offers no draft:
//! it is run again. When a step from there on takes what an earlier step measured, which
//! no artifact holds, the start moves back to that step, which runs again, and the draft
//! says so ([`Shape::resumes`]).
//!
//! **What crosses** ([`Shape::crossing`]). Each output of a step before the start that
//! any step from the start to the recipe's last, or an output of the recipe, takes, the
//! run's own `until` or not (a continuation that stops at it is continued again), bound
//! at its
//! `from_<step>_<port>` to the identity the run had for it: what its own step made, as
//! that step's record says, or, for a step it did not run because it was itself a
//! continuation, what it was given there, as its `Started.given` says. Every other input
//! and argument is the run's. The runner keeps exactly those outputs of a run that ended
//! early, held until the run is deleted (`whizbang_core::recipe::runner`).
//!
//! **No draft** when the run's recipe is not this build's text of it (its digest), when
//! the start would move back before the run's own start, when an identity cannot be
//! read or a step before the run's own start that must make something was given nothing, when the run is a continuation whose source is gone, and for any run that is
//! not a recipe's, nothing called, in one of the three cases.
//!
//! **The start, checked** ([`checked`]): a start that names `continues: {run, step}`
//! is refused 409 unless the run offers a draft that ended at that step, and the call
//! starts where the draft does, stops where it does, binds every crossing port to
//! exactly what the draft binds and nothing else at a `from_` port, and gives every
//! input a step before the start takes, and every override of such a step, as the run
//! had them. What it continues is then part of the request and of its record (`run/9`).

use std::collections::BTreeMap;

use serde_json::{Map, Value as Json, json};
use whizbang_core::artifact::{ArtifactId, ArtifactType};
use whizbang_core::contract::record::{
    self, ArgumentValue, Continued, ContinuedCase, JobSource, RunRecord, Status,
};
use whizbang_core::contract::{Call, Kind, RunId, Value};
use whizbang_core::identity::Digest;
use whizbang_core::recipe::resume::{Again, Shape};
use whizbang_core::recipe::runner::DIGEST_SETTING;
use whizbang_core::recipe::{FROM, SET, UNTIL, from_port};
use whizbang_core::store::Store;
use whizbang_serve::escaped;
use whizbang_serve::play::Refused;

use crate::play_result::{Given, Tasks, record_in, record_of};

/// How a recipe's run ended, and where the run that continues it starts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ended {
    pub case: ContinuedCase,
    /// The step it ended at: the one `until` named, or the one that failed or was
    /// cancelled.
    pub step: String,
    /// The step the continuation starts from, and the steps that run again for what
    /// they measured.
    pub from: String,
    pub again: Vec<Again>,
    /// The `until` the continuation keeps: the run's own, for a failure or a
    /// cancellation.
    pub until: Option<String>,
    /// Every crossing port, `from_<step>_<port>`, with its type and the identities bound
    /// there, in the order of the steps.
    pub crossing: Vec<(String, ArtifactType, Vec<Digest>)>,
    /// The recipe's inputs a step before the start takes, and the run's overrides of
    /// such steps: what the continuation is given as the run was.
    pub before: Vec<String>,
    pub set_before: Vec<String>,
}

fn text_argument<'a>(record: &'a RunRecord, name: &str) -> Option<&'a str> {
    let argument = record.asked().arguments.iter().find(|a| a.name == name)?;
    match &argument.value {
        ArgumentValue::Text(text) => Some(text),
        _ => None,
    }
}

/// The run's lines of `set` that name one of these steps, in order.
fn set_lines(set: Option<&str>, steps: &[&str]) -> Vec<String> {
    (set.unwrap_or("").lines())
        .filter(|line| !line.trim().is_empty())
        .filter(|line| {
            let named = line.split_once('.').map(|(step, _)| step);
            named.is_some_and(|step| steps.contains(&step))
        })
        .map(str::to_owned)
        .collect()
}

/// Whether the output `port` of the recipe's step `step` may hand back no artifact, as
/// its action's descriptor says.
pub type MayBeNone<'a> = dyn Fn(&str, &str) -> bool + 'a;

/// How the run whose record this is ended, and what its continuation is given, when it
/// offers one; `text` is this build's text of its recipe.
pub fn ended(
    store: &Store,
    record: &RunRecord,
    text: &str,
    may_be_none: &MayBeNone<'_>,
) -> Option<Ended> {
    let generation = store.snapshot().ok()?;
    // A recipe's run nothing called, that ended by itself, of this build's recipe.
    if record.identity().parent.is_some() || !record.outcome().lost.is_empty() {
        return None;
    }
    let digest = Digest::of_bytes(text.as_bytes()).to_string();
    let ran = (record.asked().settings.iter()).find(|setting| setting.name() == DIGEST_SETTING);
    if !ran.is_some_and(|ran| *ran.value() == ArgumentValue::Text(digest)) {
        return None;
    }
    // A continuation whose source is gone is the end of its line: it is run again.
    if let Some(continued) = record.continued()
        && generation.run(&continued.run).is_none()
    {
        return None;
    }
    let shape = Shape::of_text(text).ok()?;
    let ids = shape.steps();
    let final_step = ids.len().checked_sub(1)?;
    let first = match record.started() {
        Some(started) => shape.place(&started.from)?,
        None => 0,
    };
    let until = text_argument(record, UNTIL);
    let last = match until {
        Some(until) => shape.place(until)?,
        None => final_step,
    };
    let steps: Vec<(&str, &record::Step)> = (record.steps().iter())
        .filter_map(|step| Some((step.recipe()?.id.as_str(), step)))
        .collect();
    let error_kind = record.outcome().error.as_ref().map(|e| e.kind.as_str());
    let (case, at, to) = match record.outcome().status {
        Status::Completed if until.is_some() => (ContinuedCase::Stopped, last + 1, final_step),
        Status::Completed => return None,
        status => {
            let cancelled = status == Status::Cancelled || error_kind == Some("cancelled");
            let case = match cancelled {
                true => ContinuedCase::Cancelled,
                false => ContinuedCase::Failed,
            };
            // The first step of its stretch that did not complete: one that ended
            // otherwise, or the next after the last that did.
            let unfinished = steps
                .iter()
                .find(|(_, step)| step.status() != Some(Status::Completed));
            let at = match unfinished {
                Some((id, _)) => shape.place(id)?,
                None => steps.last().map_or(Some(first), |(id, _)| {
                    shape.place(id).map(|place| place + 1)
                })?,
            };
            (case, at, last)
        }
    };
    if at > to || at == 0 {
        return None;
    }
    let step = match case {
        ContinuedCase::Stopped => ids[last].to_owned(),
        _ => ids[at].to_owned(),
    };
    let (from, again) = shape.resumes(at, to);
    // Before the run's own start, a step that did not run in it would run again from
    // what the run was never given.
    if from == 0 || from < first {
        return None;
    }
    // What crosses is what any step to the recipe's last takes, `until` or not: a
    // continuation that stops at its own `until` is continued again from there, and its
    // own continuation binds what crossed into it.
    let mut crossing = Vec::new();
    for (of, port) in shape.crossing(from, final_step) {
        let place = shape.place(&of)?;
        let bound: Vec<(ArtifactType, Digest)> = if place >= first {
            // What its own step made, as that step's record says.
            let (_, step) = steps.iter().find(|(id, _)| *id == of)?;
            if step.status() != Some(Status::Completed) {
                return None;
            }
            let made = record_in(store, &generation, step.run())?;
            (made.outputs().iter())
                .filter(|output| output.port == port)
                .map(|output| (output.artifact_type, output.artifact))
                .collect()
        } else {
            // What it was given there, in place of a step it did not run.
            let started = record.started()?;
            (started.given.iter())
                .filter(|given| given.step == of && given.port == port)
                .map(|given| (given.artifact_type, given.artifact))
                .collect()
        };
        let Some((kind, _)) = bound.first() else {
            // A step before the run's own start that it was given nothing for: none is
            // right only where that step may make none; else what it made is unknown.
            if place < first && !may_be_none(&of, &port) {
                return None;
            }
            continue;
        };
        let kind = *kind;
        let identities = bound.into_iter().map(|(_, id)| id).collect();
        crossing.push((from_port(&of, &port), kind, identities));
    }
    let before_steps: Vec<&str> = ids[..from].to_vec();
    Some(Ended {
        case,
        step,
        from: ids[from].to_owned(),
        again,
        until: match case {
            ContinuedCase::Stopped => None,
            _ => until.map(str::to_owned),
        },
        crossing,
        before: shape.inputs_before(from),
        set_before: set_lines(text_argument(record, SET), &before_steps),
    })
}

/// The draft "Continue" opens (plan mU, task B0c, items 1, 2 and 6): the run's call
/// starting where [`ended`] says, as "Run again" makes one, with `continues` naming the
/// run and the step it ended at; how it ended; the steps kept and those that run, and
/// each that runs again and why; the fields whose change makes it an ordinary run of the
/// whole recipe (`before`), and what is taken out of `kept` then (`dropped`, with
/// `continues`). None when the run offers none.
pub fn draft(
    store: &Store,
    record: &RunRecord,
    tasks: &Tasks<'_>,
    used: &BTreeMap<String, String>,
) -> Option<Json> {
    let action = record.asked().action.clone()?;
    let descriptor = tasks.descriptor(&action)?;
    if descriptor.kind() != Kind::Recipe {
        return None;
    }
    let text = tasks.recipes.get(&action)?;
    let ended = ended(store, record, text, &may_be_none_of(tasks, text))?;
    let mut arguments: Vec<record::Argument> = (record.asked().arguments.iter())
        .filter(|argument| argument.name != FROM && argument.name != UNTIL)
        .cloned()
        .collect();
    arguments.push(record::Argument {
        name: FROM.to_owned(),
        value: ArgumentValue::Text(ended.from.clone()),
    });
    if let Some(until) = &ended.until {
        arguments.push(record::Argument {
            name: UNTIL.to_owned(),
            value: ArgumentValue::Text(until.clone()),
        });
    }
    let mut inputs: Vec<Given> = (Given::of(record).into_iter())
        .filter(|input| !input.port.starts_with("from_"))
        .collect();
    for (port, kind, ids) in &ended.crossing {
        inputs.extend(ids.iter().map(|id| Given {
            port: port.clone(),
            artifact_type: *kind,
            id: id.to_string(),
        }));
    }
    let Json::Object(mut draft) = tasks.draft_of(&action, &arguments, &inputs, used, None)? else {
        return None;
    };
    let shape = Shape::of_text(tasks.recipes.get(&action)?).ok()?;
    let all = shape.steps();
    let from = shape.place(&ended.from)?;
    let to = match &ended.until {
        Some(until) => shape.place(until)?,
        None => all.len() - 1,
    };
    draft.insert(
        "continues".to_owned(),
        json!({"run": record.identity().run, "step": ended.step}),
    );
    draft.insert("case".to_owned(), json!(ended.case.word()));
    draft.insert("kept_steps".to_owned(), json!(all[..from]));
    draft.insert("runs".to_owned(), json!(all[from..=to]));
    let again: Vec<Json> = (ended.again.iter())
        .map(|again| {
            json!({"step": again.step, "why": format!("the step {} takes what {} measured",
                   again.taken_by, again.step)})
        })
        .collect();
    draft.insert("again".to_owned(), Json::Array(again));
    let mut before = ended.before.clone();
    if !ended.set_before.is_empty() {
        before.push(SET.to_owned());
    }
    draft.insert("before".to_owned(), json!(before));
    let mut dropped = vec![FROM.to_owned()];
    dropped.extend(ended.crossing.iter().map(|(port, _, _)| port.clone()));
    draft.insert("dropped".to_owned(), json!(dropped));
    Some(Json::Object(draft))
}

/// [`MayBeNone`] for this build's text of a recipe, by its steps' actions' descriptors:
/// an output this build cannot say of is taken as one that cannot be none.
fn may_be_none_of<'a>(tasks: &'a Tasks<'a>, text: &str) -> impl Fn(&str, &str) -> bool + 'a {
    let ops: BTreeMap<String, String> = whizbang_core::recipe::Recipe::read(text)
        .map(|recipe| {
            (recipe.steps.into_iter())
                .map(|step| (step.id, step.op))
                .collect()
        })
        .unwrap_or_default();
    move |step: &str, port: &str| {
        (ops.get(step))
            .and_then(|op| tasks.descriptor(op))
            .and_then(|descriptor| descriptor.output(port))
            .is_some_and(|output| output.count().min() == 0)
    }
}

fn conflict(why: &str) -> Refused {
    Refused::new(409, why)
}

/// A call's argument as JSON, as a draft gives one.
fn value_json(value: &Value) -> Json {
    match value {
        Value::Number(number) => json!(number),
        Value::Integer(number) => json!(number),
        Value::Boolean(boolean) => json!(boolean),
        Value::Text(text) => json!(text),
    }
}

/// A start that says it continues the run `run` from the step `step` it ended at, held to
/// that run (the module's words): what its record then says it continues, or 409.
/// `used` names the backend each capability was answered by in a run and those it
/// called, as the record route writes them out in a draft.
pub fn checked(
    store: &Store,
    tasks: &Tasks<'_>,
    used: &dyn Fn(&RunRecord) -> BTreeMap<String, String>,
    call: &Call,
    run: &str,
    step: &str,
) -> Result<Continued, Refused> {
    let recipes = tasks.recipes;
    let refused = || conflict("that run offers no continue from that step");
    let id = RunId::parse(run).map_err(|_| refused())?;
    let record = record_of(store, &id).map_err(|_| refused())?;
    if record.asked().action.as_deref() != Some(call.action()) {
        return Err(conflict(
            "the call is not of the action of the run it continues",
        ));
    }
    let text = recipes.get(call.action()).ok_or_else(refused)?;
    let ended = ended(store, &record, text, &may_be_none_of(tasks, text)).ok_or_else(refused)?;
    if ended.step != step {
        return Err(refused());
    }
    // What the draft gives each field, the backends the run chose written out.
    let draft = draft(store, &record, tasks, &used(&record)).ok_or_else(refused)?;
    let drafted = |name: &str| (draft["values"].get(name)).or_else(|| draft["kept"].get(name));
    let arguments = call.arguments();
    let text_of = |name: &str| match arguments.get(name) {
        Some(Value::Text(text)) => Some(text.as_str()),
        _ => None,
    };
    let until_given = arguments.contains_key(UNTIL);
    if text_of(FROM) != Some(ended.from.as_str())
        || until_given != ended.until.is_some()
        || text_of(UNTIL) != ended.until.as_deref()
    {
        return Err(conflict(
            "a continue starts and stops where the run it continues offers",
        ));
    }
    // Every `from_` port: exactly what the run had for it.
    let bound: BTreeMap<&str, Vec<ArtifactId>> = (ended.crossing.iter())
        .map(|(port, _, ids)| {
            (
                port.as_str(),
                ids.iter().map(|id| ArtifactId(*id)).collect(),
            )
        })
        .collect();
    let given: BTreeMap<&str, &Vec<ArtifactId>> = (call.inputs().iter())
        .filter(|(port, ids)| port.starts_with("from_") && !ids.is_empty())
        .map(|(port, ids)| (port.as_str(), ids))
        .collect();
    let same = given.len() == bound.len()
        && (bound.iter()).all(|(port, ids)| given.get(port).is_some_and(|given| *given == ids));
    if !same {
        return Err(conflict(
            "a continue is given at each from_ port what the run it continues made there, \
             and nothing else",
        ));
    }
    // What a step before the start takes, as the run had it.
    for name in &ended.before {
        let had: Vec<ArtifactId> = (record.inputs().iter())
            .filter(|input| input.port == *name)
            .map(|input| ArtifactId(input.artifact))
            .collect();
        let inputs = call.inputs().get(name).cloned().unwrap_or_default();
        let same = match (had.is_empty(), inputs.is_empty()) {
            (true, true) => arguments.get(name).map(value_json).as_ref() == drafted(name),
            _ => inputs == had,
        };
        if !same {
            return Err(conflict(
                "an input a step before the start takes is not what the run it continues had",
            ));
        }
    }
    let all: Vec<String> = Shape::of_text(text)
        .map(|shape| shape.steps().into_iter().map(str::to_owned).collect())
        .unwrap_or_default();
    let from = all.iter().position(|id| *id == ended.from).unwrap_or(0);
    let before: Vec<&str> = all[..from].iter().map(String::as_str).collect();
    if set_lines(text_of(SET), &before) != ended.set_before {
        return Err(conflict(
            "an override of a step before the start is not what the run it continues had",
        ));
    }
    Ok(Continued {
        run: record.identity().run.clone(),
        step: ended.step,
        case: ended.case,
    })
}

/// What the record route says of the run a run continues (`run/9`): the run, the step it
/// ended at, how it ended, and whether it is gone from the store. Null for a run that
/// continues none.
pub fn continued_json(store: &Store, record: &RunRecord) -> Json {
    let Some(continued) = record.continued() else {
        return Json::Null;
    };
    let gone = store
        .snapshot()
        .map_or(true, |generation| generation.run(&continued.run).is_none());
    json!({"run": continued.run, "step": escaped(&continued.step),
           "case": continued.case.word(), "gone": gone})
}

/// What the record route says of where a check took its job from (`run/9`): the source as
/// the page names one (`job_of`), and whether it is gone from the store; the check's own
/// job, held in its call, is unchanged. Null for a record that names none, a `run/8` or
/// older one among them.
pub fn job_of_json(store: &Store, record: &RunRecord) -> Json {
    let Some(source) = record.job_of() else {
        return Json::Null;
    };
    let generation = store.snapshot().ok();
    let (mut said, gone) = match source {
        JobSource::Run { run } => {
            let gone = generation.as_ref().is_none_or(|g| g.run(run).is_none());
            (json!({"run": run}), gone)
        }
        JobSource::Example { example } => {
            let gone = generation
                .as_ref()
                .is_none_or(|g| crate::play_saved::example_in(store, g, example).is_none());
            (json!({"example": example}), gone)
        }
        JobSource::Step { bundle, step } => {
            let digest = bundle.to_string();
            let gone = crate::play_bundles::step_record(store, &digest, *step).is_err();
            (json!({"bundle": digest, "step": step}), gone)
        }
    };
    said["gone"] = json!(gone);
    said
}

/// The source a check's call took its job from, as the page named it (`job_of`), for its
/// record: the host read the job there when it made the call, which it refuses when the
/// source is not one (`play_result::job_and_measuring_of`).
pub fn job_source(arguments: &Map<String, Json>) -> Option<JobSource> {
    let named = arguments.get(crate::play_result::JOB_OF)?;
    match crate::play_result::JobOf::of(named).ok()? {
        crate::play_result::JobOf::Run(run) => Some(JobSource::Run { run }),
        crate::play_result::JobOf::Example(example) => Some(JobSource::Example { example }),
        crate::play_result::JobOf::Step { bundle, step } => Some(JobSource::Step {
            bundle: bundle.parse().ok()?,
            step,
        }),
    }
}
