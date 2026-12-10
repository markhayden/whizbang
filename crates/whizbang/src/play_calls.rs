//! A run's calls, in five forms (plan mU, task B5b; D-05; frame 05b, "Use it › In your
//! app"): the run's call, and before it each run it is linked to, said as a command line,
//! Python, TypeScript, curl and MCP's JSON, for `GET /api/runs/{id}/calls`.
//!
//! **The sequence comes from recorded links only.** Before a run come the runs its record
//! names: the run it continues (`continued`, `run/9`), the run a check took its job from
//! (`job_of`, `run/9`) and the run it replays (`replayed`, `run/7`), each when the store
//! still holds it; then, for an input no run already in the sequence made, took or made
//! inside it, the one ended run of the store that made that identity at an output, when
//! exactly one did. When none or several did, the input is a placeholder, a file you give,
//! and when several did the answer says so (`several`). A check whose job came from a
//! saved example or a bundle's step has nothing before it: its record says where its job
//! and pictures came from, and no run is looked for. Each run is in the sequence once,
//! every run before the runs that take from it, at most [`CALLS_LIMIT`]; nothing is
//! guessed, and the same store gives the same answer.
//!
//! **No path, no key, no token.** The command line names the store, the config, the env
//! file and the models directory by variables (`$WHIZBANG_STORE` and so on), never by their
//! paths; the engine API's forms name its address and its token by variables
//! (`WHIZBANG_URL`, `WHIZBANG_TOKEN`). A placeholder is a variable holding the identity the
//! run was given. Every text a person gave is written as a string literal, each character
//! outside printable ASCII escaped, and a command line that cannot say a word safely is not
//! said (`play_result::said_safely`).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value as Json, json};
use whizbang_core::contract::record::JobSource;
use whizbang_core::contract::record::RunRecord;
use whizbang_core::contract::{RunId, Value};
use whizbang_serve::play::Refused;

use crate::play_result::{Commanded, quoted, said_safely};
use crate::playing::Playground;

/// The most calls a sequence holds: a bundle's chain at most.
pub const CALLS_LIMIT: usize = whizbang_core::contract::record::BUNDLE_STEPS_LIMIT as usize;

/// The variables the command line names its files by, in the order it says them.
pub const STORE_VARIABLE: &str = "WHIZBANG_STORE";
pub const CONFIG_VARIABLE: &str = "WHIZBANG_CONFIG";
pub const ENV_FILE_VARIABLE: &str = "WHIZBANG_ENV_FILE";
pub const MODELS_VARIABLE: &str = "WHIZBANG_MODELS_DIR";
pub const RECIPE_VARIABLE: &str = "WHIZBANG_RECIPE_FILE";
/// The engine API's address and token, by variables of the app's.
pub const URL_VARIABLE: &str = "WHIZBANG_URL";
pub const TOKEN_VARIABLE: &str = "WHIZBANG_TOKEN";

/// The engine API's address when the app sets none: `whizbang serve --http`'s example.
const URL_DEFAULT: &str = "http://127.0.0.1:8080";

/// Why a run is before the next: the link that put it there.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Link {
    Continued,
    JobOf,
    Replayed,
    /// It made an input of a later call, and it alone of the store's runs did.
    Made,
}

impl Link {
    fn word(self) -> &'static str {
        match self {
            Link::Continued => "continued",
            Link::JobOf => "job_of",
            Link::Replayed => "replayed",
            Link::Made => "made",
        }
    }
}

/// Where one input of a call comes from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum From {
    /// An output of an earlier call, by its index and port.
    Output { call: usize, port: String },
    /// What an earlier call's step made inside it: said by its identity.
    Inside { call: usize },
    /// A file you give: the placeholder of this name.
    Given(String),
}

/// One input of a call: its port, its identity and where it comes from.
#[derive(Debug, Clone)]
pub struct Taken {
    pub port: String,
    pub id: String,
    pub from: From,
}

/// One call of the sequence.
pub struct Planned {
    pub run: String,
    pub action: String,
    /// Each input, in the record's order.
    pub inputs: Vec<Taken>,
    /// Whether a port takes a list (a count with more than one at most).
    pub lists: BTreeSet<String>,
    /// The arguments, a default left out, and each backend the run chose written out.
    pub arguments: Vec<(String, Value)>,
    /// The later call this one is before, and the link that put it there.
    pub before: Option<(usize, Link)>,
    /// What the command line is asked, by the binary's map.
    pub commanded: Option<Commanded>,
    /// Why no command was asked: the record could not be read as a command.
    pub uncommanded: Option<String>,
}

/// A placeholder: the variable, the identity the run was given, its port, and whether
/// more than one run made it.
#[derive(Debug, Clone)]
pub struct Placeholder {
    pub name: String,
    pub id: String,
    pub port: String,
    pub several: bool,
}

/// The runs of the store as the sequence reads them.
struct Store<'a> {
    all: &'a BTreeMap<String, RunRecord>,
    children: &'a BTreeMap<String, Vec<String>>,
    /// Whether a run was left out because the sequence held [`CALLS_LIMIT`] already.
    cut: std::cell::Cell<bool>,
}

impl Store<'_> {
    /// A run the store holds a record of, that nothing called.
    fn top(&self, run: &str) -> Option<&RunRecord> {
        self.all
            .get(run)
            .filter(|record| record.identity().parent.is_none())
    }

    /// Every identity a run's steps made, at any depth, beside its own outputs.
    fn made_inside(&self, run: &str) -> BTreeSet<String> {
        let mut made = BTreeSet::new();
        let mut open: Vec<String> = self.children.get(run).cloned().unwrap_or_default();
        let mut seen = BTreeSet::new();
        while let Some(child) = open.pop() {
            if !seen.insert(child.clone()) || seen.len() > 4096 {
                continue;
            }
            if let Some(record) = self.all.get(&child) {
                made.extend(record.outputs().iter().map(|o| o.artifact.to_string()));
            }
            open.extend(self.children.get(&child).cloned().unwrap_or_default());
        }
        made
    }

    /// The runs nothing called that made this identity at an output, in the order of
    /// their ids.
    fn makers(&self, id: &str) -> Vec<String> {
        (self.all.iter())
            .filter(|(_, record)| record.identity().parent.is_none())
            .filter(|(_, record)| {
                record
                    .outputs()
                    .iter()
                    .any(|o| o.artifact.to_string() == id)
            })
            .map(|(run, _)| run.clone())
            .collect()
    }
}

/// The runs of the sequence that ends at `run`, in order, each with the later run it is
/// before and why.
fn sequence(store: &Store<'_>, run: &str) -> Vec<(String, Option<(String, Link)>)> {
    let mut order: Vec<(String, Option<(String, Link)>)> = Vec::new();
    let mut visiting = BTreeSet::new();
    visit(store, run, None, &mut order, &mut visiting);
    order
}

/// Whether an identity is explained by a run already in the sequence: one made it, took
/// it, or made it inside.
fn explained(store: &Store<'_>, order: &[(String, Option<(String, Link)>)], id: &str) -> bool {
    order.iter().any(|(run, _)| {
        store.all.get(run).is_some_and(|record| {
            record
                .outputs()
                .iter()
                .any(|o| o.artifact.to_string() == id)
                || record.inputs().iter().any(|i| i.artifact.to_string() == id)
        }) || store.made_inside(run).contains(id)
    })
}

fn visit(
    store: &Store<'_>,
    run: &str,
    before: Option<(String, Link)>,
    order: &mut Vec<(String, Option<(String, Link)>)>,
    visiting: &mut BTreeSet<String>,
) {
    if visiting.contains(run) || order.iter().any(|(seen, _)| seen == run) {
        return;
    }
    if order.len() + visiting.len() >= CALLS_LIMIT {
        store.cut.set(true);
        return;
    }
    let Some(record) = store.top(run) else {
        return;
    };
    visiting.insert(run.to_owned());
    let mut linked: Vec<(String, Link)> = Vec::new();
    if let Some(continued) = record.continued() {
        linked.push((continued.run.clone(), Link::Continued));
    }
    let mut given_whole = false;
    match record.job_of() {
        Some(JobSource::Run { run }) => linked.push((run.clone(), Link::JobOf)),
        Some(JobSource::Example { .. } | JobSource::Step { .. }) => given_whole = true,
        None => {}
    }
    if let Some(replayed) = record.replayed() {
        linked.push((replayed.run.clone(), Link::Replayed));
    }
    for (source, link) in linked {
        if store.top(&source).is_some() {
            visit(
                store,
                &source,
                Some((run.to_owned(), link)),
                order,
                visiting,
            );
        }
    }
    if !given_whole {
        for input in record.inputs() {
            let id = input.artifact.to_string();
            if explained(store, order, &id) {
                continue;
            }
            let makers = store.makers(&id);
            if let [maker] = makers.as_slice()
                && maker != run
            {
                visit(
                    store,
                    maker,
                    Some((run.to_owned(), Link::Made)),
                    order,
                    visiting,
                );
            }
        }
    }
    visiting.remove(run);
    order.push((run.to_owned(), before));
}

/// A placeholder's variable: its port in capitals, `images` as `IMAGE`, with `_2`, `_3`
/// after a name already taken.
fn variable(port: &str, taken: &[Placeholder]) -> String {
    let base: String = port
        .strip_suffix('s')
        .filter(|_| port == "images")
        .unwrap_or(port)
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_uppercase()
            } else {
                '_'
            }
        })
        .collect();
    let base = if base.is_empty() || base.starts_with(|c: char| c.is_ascii_digit()) {
        format!("INPUT_{base}")
    } else {
        base
    };
    let mut name = base.clone();
    let mut at = 2;
    while taken.iter().any(|one| one.name == name)
        || [
            STORE_VARIABLE,
            CONFIG_VARIABLE,
            ENV_FILE_VARIABLE,
            MODELS_VARIABLE,
            RECIPE_VARIABLE,
            URL_VARIABLE,
            TOKEN_VARIABLE,
        ]
        .contains(&name.as_str())
    {
        name = format!("{base}_{at}");
        at += 1;
    }
    name
}

/// The calls of the sequence that ends at `run`, and its placeholders: each input's source
/// found in the calls before it, else a placeholder; `planned` makes a call's arguments
/// and its command's parts from its run.
pub(crate) fn plan(
    all: &BTreeMap<String, RunRecord>,
    children: &BTreeMap<String, Vec<String>>,
    run: &str,
    planned: &dyn Fn(&str) -> Result<Planned, Refused>,
) -> Result<(Vec<Planned>, Vec<Placeholder>, bool), Refused> {
    let store = Store {
        all,
        children,
        cut: std::cell::Cell::new(false),
    };
    if store.all.get(run).is_none() {
        return Err(Refused::new(404, "no run has that id in this store"));
    }
    let order = sequence(&store, run);
    if order.is_empty() {
        return Err(Refused::new(
            422,
            "the run was called by another, and is no call of its own",
        ));
    }
    let index: BTreeMap<&str, usize> = (order.iter().enumerate())
        .map(|(at, (one, _))| (one.as_str(), at))
        .collect();
    let mut calls: Vec<Planned> = Vec::new();
    let mut placeholders: Vec<Placeholder> = Vec::new();
    for (at, (one, before)) in order.iter().enumerate() {
        let mut call = planned(one)?;
        call.before = before
            .as_ref()
            .and_then(|(later, link)| Some((*index.get(later.as_str())?, *link)));
        let record = &store.all[one];
        let mut inputs = Vec::new();
        for input in record.inputs() {
            let id = input.artifact.to_string();
            let from = source(&store, &calls, &order[..at], &id).unwrap_or_else(|| {
                if let Some(held) = placeholders.iter().find(|p| p.id == id) {
                    return From::Given(held.name.clone());
                }
                let several = store.makers(&id).len() > 1;
                let name = variable(&input.port, &placeholders);
                placeholders.push(Placeholder {
                    name: name.clone(),
                    id: id.clone(),
                    port: input.port.clone(),
                    several,
                });
                From::Given(name)
            });
            inputs.push(Taken {
                port: input.port.clone(),
                id,
                from,
            });
        }
        call.inputs = inputs;
        calls.push(call);
    }
    Ok((calls, placeholders, store.cut.get()))
}

/// Where an identity comes from among the calls before: the latest's output, an input
/// it took (from where that came), or what it made inside.
fn source(
    store: &Store<'_>,
    calls: &[Planned],
    order: &[(String, Option<(String, Link)>)],
    id: &str,
) -> Option<From> {
    for (at, (run, _)) in order.iter().enumerate().rev() {
        let Some(record) = store.all.get(run) else {
            continue;
        };
        if let Some(output) = record
            .outputs()
            .iter()
            .find(|o| o.artifact.to_string() == id)
        {
            return Some(From::Output {
                call: at,
                port: output.port.clone(),
            });
        }
    }
    for call in calls.iter().rev() {
        if let Some(taken) = call.inputs.iter().find(|t| t.id == id) {
            return Some(taken.from.clone());
        }
    }
    for (at, (run, _)) in order.iter().enumerate().rev() {
        if store.made_inside(run).contains(id) {
            return Some(From::Inside { call: at });
        }
    }
    None
}

// ---- The forms ----------------------------------------------------------------------

/// A string as a literal of JSON, of JavaScript and of jq, every character outside
/// printable ASCII escaped as `\uXXXX` (a surrogate pair past the first plane); in
/// Python's form, a character past the first plane is `\UXXXXXXXX`.
fn string_literal(text: &str, python: bool) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("\\t"),
            '\r' => out.push_str("\\r"),
            ' '..='~' => out.push(c),
            c if (c as u32) > 0xFFFF && python => {
                out.push_str(&format!("\\U{:08x}", c as u32));
            }
            c => {
                let mut units = [0u16; 2];
                for unit in c.encode_utf16(&mut units) {
                    out.push_str(&format!("\\u{unit:04x}"));
                }
            }
        }
    }
    out.push('"');
    out
}

/// A value as a literal: JSON's (also JavaScript's and jq's), or Python's.
fn literal(value: &Json, python: bool) -> String {
    match value {
        Json::Null => if python { "None" } else { "null" }.to_owned(),
        Json::Bool(true) => if python { "True" } else { "true" }.to_owned(),
        Json::Bool(false) => if python { "False" } else { "false" }.to_owned(),
        Json::Number(number) => number.to_string(),
        Json::String(text) => string_literal(text, python),
        Json::Array(items) => format!(
            "[{}]",
            items
                .iter()
                .map(|item| literal(item, python))
                .collect::<Vec<_>>()
                .join(", ")
        ),
        Json::Object(map) => format!(
            "{{{}}}",
            map.iter()
                .map(|(key, item)| format!(
                    "{}: {}",
                    string_literal(key, python),
                    literal(item, python)
                ))
                .collect::<Vec<_>>()
                .join(", ")
        ),
    }
}

fn value_json(value: &Value) -> Json {
    match value {
        Value::Number(number) => json!(number),
        Value::Integer(number) => json!(number),
        Value::Boolean(boolean) => json!(boolean),
        Value::Text(text) => json!(text),
    }
}

/// One piece of a call's arguments as a form writes it: a literal, or an expression of
/// the form's own that names where an input comes from.
enum Piece {
    Literal(Json),
    Input(From, String),
    List(Vec<(From, String)>),
}

/// A call's arguments as the engine's tool takes them: each argument, then each input
/// port, a port that takes a list as a list.
fn pieces(call: &Planned) -> Vec<(String, Piece)> {
    let mut said: Vec<(String, Piece)> = call
        .arguments
        .iter()
        .map(|(name, value)| (name.clone(), Piece::Literal(value_json(value))))
        .collect();
    let mut ports: Vec<String> = Vec::new();
    for taken in &call.inputs {
        if !ports.contains(&taken.port) {
            ports.push(taken.port.clone());
        }
    }
    for port in ports {
        let given: Vec<(From, String)> = (call.inputs.iter())
            .filter(|t| t.port == port)
            .map(|t| (t.from.clone(), t.id.clone()))
            .collect();
        let piece = match (call.lists.contains(&port), given.as_slice()) {
            (false, [(from, id)]) => Piece::Input(from.clone(), id.clone()),
            _ => Piece::List(given),
        };
        said.push((port, piece));
    }
    said
}

/// A text as a comment of any form says it: printable ASCII as it is, any other character
/// as `\u{…}`, so no text can end the comment's line or read otherwise than it shows.
fn plain(text: &str) -> String {
    text.chars()
        .map(|c| match c {
            ' '..='~' => c.to_string(),
            c => format!("\\u{{{:x}}}", c as u32),
        })
        .collect()
}

/// A line of what each call is, said in a form's comments.
fn heading(calls: &[Planned], at: usize) -> String {
    let call = &calls[at];
    let mut line = format!(
        "{}  {} (run {})",
        at + 1,
        plain(&call.action),
        plain(&call.run)
    );
    if let Some((later, link)) = call.before {
        let why = match link {
            Link::Continued => "continued by",
            Link::JobOf => "its job is taken by",
            Link::Replayed => "replayed by",
            Link::Made => "it made an input of",
        };
        line.push_str(&format!(", {why} call {}", later + 1));
    }
    let inside: BTreeSet<usize> = (call.inputs.iter())
        .filter_map(|t| match t.from {
            From::Inside { call } => Some(call + 1),
            _ => None,
        })
        .collect();
    for made in inside {
        line.push_str(&format!(
            "; an input made inside call {made}, by its identity"
        ));
    }
    line
}

/// The lines of the placeholders, as a form's comment and assignment say them.
fn placeholder_note(placeholder: &Placeholder) -> String {
    let more = if placeholder.several {
        "; this input could come from more than one run"
    } else {
        ""
    };
    format!(
        "{} is a file you give, as {}: this run was given the identity below{more}",
        plain(&placeholder.name),
        plain(&placeholder.port)
    )
}

/// Python: a helper that calls a tool of the engine API and answers its `result/1`, then
/// each call.
fn python(calls: &[Planned], placeholders: &[Placeholder]) -> String {
    let mut out = format!(
        "# The calls of run {run}, in order, through whizbang's engine API (whizbang serve --http).\n\
         import json, os, urllib.request\n\n\
         BASE = os.environ.get(\"{URL_VARIABLE}\", \"{URL_DEFAULT}\")\n\
         TOKEN = os.environ[\"{TOKEN_VARIABLE}\"]\n\n\n\
         def call(tool, arguments):\n    \
             \"\"\"One tools/call; answers its structured result, result/1.\"\"\"\n    \
             body = json.dumps({{\"jsonrpc\": \"2.0\", \"id\": 1, \"method\": \"tools/call\",\n                       \
             \"params\": {{\"name\": tool, \"arguments\": arguments}}}}).encode()\n    \
             headers = {{\"Authorization\": \"Bearer \" + TOKEN, \"Content-Type\": \"application/json\",\n               \
             \"MCP-Protocol-Version\": \"2025-06-18\"}}\n    \
             request = urllib.request.Request(BASE + \"/mcp\", data=body, headers=headers)\n    \
             with urllib.request.urlopen(request) as answer:\n        \
             events = [line[5:] for line in answer.read().decode().splitlines() if line.startswith(\"data:\")]\n    \
             return json.loads(events[-1])[\"result\"][\"structuredContent\"]\n\n\n\
         def output(result, port):\n    \
             return next(o[\"id\"] for o in result[\"outputs\"] if o[\"port\"] == port)\n",
        run = calls.last().map_or("", |c| c.run.as_str()),
    );
    for placeholder in placeholders {
        out.push_str(&format!(
            "\n# {}\n{} = {}\n",
            placeholder_note(placeholder),
            placeholder.name,
            string_literal(&placeholder.id, true)
        ));
    }
    let expression = |from: &From, id: &str| match from {
        From::Output { call, port } => {
            format!("output(call_{}, {})", call + 1, string_literal(port, true))
        }
        From::Inside { .. } => string_literal(id, true),
        From::Given(name) => name.clone(),
    };
    for (at, call) in calls.iter().enumerate() {
        let arguments: Vec<String> = pieces(call)
            .into_iter()
            .map(|(name, piece)| {
                let value = match piece {
                    Piece::Literal(value) => literal(&value, true),
                    Piece::Input(from, id) => expression(&from, &id),
                    Piece::List(items) => format!(
                        "[{}]",
                        items
                            .iter()
                            .map(|(from, id)| expression(from, id))
                            .collect::<Vec<_>>()
                            .join(", ")
                    ),
                };
                format!("    {}: {value},\n", string_literal(&name, true))
            })
            .collect();
        out.push_str(&format!(
            "\n# {}\ncall_{} = call({}, {{\n{}}})\n",
            heading(calls, at),
            at + 1,
            string_literal(&call.action, true),
            arguments.concat()
        ));
    }
    out
}

/// TypeScript: the same, with `fetch`.
fn typescript(calls: &[Planned], placeholders: &[Placeholder]) -> String {
    let mut out = format!(
        "// The calls of run {run}, in order, through whizbang's engine API (whizbang serve --http).\n\
         const BASE = process.env.{URL_VARIABLE} ?? \"{URL_DEFAULT}\";\n\
         const TOKEN = process.env.{TOKEN_VARIABLE};\n\n\
         type Result1 = {{ outputs: Array<{{ port: string; id: string }}> }} & Record<string, unknown>;\n\n\
         /** One tools/call; answers its structured result, result/1. */\n\
         async function call(tool: string, args: Record<string, unknown>): Promise<Result1> {{\n  \
           const answer = await fetch(`${{BASE}}/mcp`, {{\n    \
             method: \"POST\",\n    \
             headers: {{ Authorization: `Bearer ${{TOKEN}}`, \"Content-Type\": \"application/json\", \"MCP-Protocol-Version\": \"2025-06-18\" }},\n    \
             body: JSON.stringify({{ jsonrpc: \"2.0\", id: 1, method: \"tools/call\", params: {{ name: tool, arguments: args }} }}),\n  \
           }});\n  \
           const events = (await answer.text()).split(\"\\n\").filter((line) => line.startsWith(\"data:\"));\n  \
           return JSON.parse(events[events.length - 1]!.slice(5)).result.structuredContent;\n\
         }}\n\n\
         const output = (result: Result1, port: string): string => result.outputs.find((o) => o.port === port)!.id;\n",
        run = calls.last().map_or("", |c| c.run.as_str()),
    );
    for placeholder in placeholders {
        out.push_str(&format!(
            "\n// {}\nconst {} = {};\n",
            placeholder_note(placeholder),
            placeholder.name,
            string_literal(&placeholder.id, false)
        ));
    }
    let expression = |from: &From, id: &str| match from {
        From::Output { call, port } => {
            format!("output(call{}, {})", call + 1, string_literal(port, false))
        }
        From::Inside { .. } => string_literal(id, false),
        From::Given(name) => name.clone(),
    };
    for (at, call) in calls.iter().enumerate() {
        let arguments: Vec<String> = pieces(call)
            .into_iter()
            .map(|(name, piece)| {
                let value = match piece {
                    Piece::Literal(value) => literal(&value, false),
                    Piece::Input(from, id) => expression(&from, &id),
                    Piece::List(items) => format!(
                        "[{}]",
                        items
                            .iter()
                            .map(|(from, id)| expression(from, id))
                            .collect::<Vec<_>>()
                            .join(", ")
                    ),
                };
                format!("  {}: {value},\n", string_literal(&name, false))
            })
            .collect();
        out.push_str(&format!(
            "\n// {}\nconst call{} = await call({}, {{\n{}}});\n",
            heading(calls, at),
            at + 1,
            string_literal(&call.action, false),
            arguments.concat()
        ));
    }
    out
}

/// A word in single quotes for a POSIX shell, always.
fn single_quoted(word: &str) -> String {
    format!("'{}'", word.replace('\'', r"'\''"))
}

/// curl, with jq to build each call's arguments and to read an output of its answer.
fn curl(calls: &[Planned], placeholders: &[Placeholder]) -> String {
    let mut out = format!(
        ": 'The calls of run {run}, in order, through the engine API (whizbang serve --http), with curl and jq.'\n\
         call() {{\n  \
           curl -sN -H \"Authorization: Bearer ${TOKEN_VARIABLE}\" -H 'MCP-Protocol-Version: 2025-06-18' \\\n    \
             -H 'Content-Type: application/json' \"${{{URL_VARIABLE}:-{URL_DEFAULT}}}/mcp\" \\\n    \
             -d \"$(jq -n --arg tool \"$1\" --argjson arguments \"$2\" \\\n      \
               '{{jsonrpc: \"2.0\", id: 1, method: \"tools/call\", params: {{name: $tool, arguments: $arguments}}}}')\" \\\n    \
             | sed -n 's/^data: //p' | tail -n 1\n\
         }}\n\
         output() {{\n  \
           printf '%s' \"$1\" | jq -r --arg port \"$2\" '.result.structuredContent.outputs[] | select(.port == $port) | .id'\n\
         }}\n",
        run = calls.last().map_or("", |c| c.run.as_str()),
    );
    for placeholder in placeholders {
        out.push_str(&format!(
            "\n: {}\n{}={}\n",
            single_quoted(&placeholder_note(placeholder)),
            placeholder.name,
            single_quoted(&placeholder.id)
        ));
    }
    for (at, call) in calls.iter().enumerate() {
        let mut bound: Vec<String> = Vec::new();
        let mut bind = |from: &From, id: &str| -> String {
            let shell = match from {
                From::Output { call, port } => {
                    format!(
                        "\"$(output \"$CALL_{}\" {})\"",
                        call + 1,
                        single_quoted(port)
                    )
                }
                From::Inside { .. } => single_quoted(id),
                From::Given(name) => format!("\"${name}\""),
            };
            bound.push(format!("--arg i{} {shell}", bound.len() + 1));
            format!("$i{}", bound.len())
        };
        let mut fields = Vec::new();
        for (name, piece) in pieces(call) {
            let value = match piece {
                Piece::Literal(value) => literal(&value, false),
                Piece::Input(from, id) => bind(&from, &id),
                Piece::List(items) => format!(
                    "[{}]",
                    items
                        .iter()
                        .map(|(from, id)| bind(from, id))
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
            };
            fields.push(format!("{}: {value}", string_literal(&name, false)));
        }
        let filter = format!("{{{}}}", fields.join(", "));
        let mut jq = String::from("jq -n");
        for one in &bound {
            jq.push_str(&format!(" {one}"));
        }
        out.push_str(&format!(
            "\n: {}\nCALL_{}=$(call {} \"$({jq} {})\")\n",
            single_quoted(&heading(calls, at)),
            at + 1,
            single_quoted(&call.action),
            single_quoted(&filter)
        ));
    }
    out
}

/// MCP's JSON: each call as the `tools/call` message a client sends, one to a line, every
/// input by its identity, as an agent that shares the store names it.
fn mcp(calls: &[Planned]) -> String {
    let lines: Vec<String> = (calls.iter().enumerate())
        .map(|(at, call)| {
            let mut arguments = Map::new();
            for (name, piece) in pieces(call) {
                let value = match piece {
                    Piece::Literal(value) => value,
                    Piece::Input(_, id) => json!(id),
                    Piece::List(items) => {
                        json!(items.into_iter().map(|(_, id)| id).collect::<Vec<_>>())
                    }
                };
                arguments.insert(name, value);
            }
            let message = json!({"jsonrpc": "2.0", "id": at + 1, "method": "tools/call",
                                 "params": {"name": call.action, "arguments": arguments}});
            literal(&message, false)
        })
        .collect();
    format!("[\n  {}\n]\n", lines.join(",\n  "))
}

/// The marks the command's files are given before the binary's map says the command, and
/// the variable each mark becomes.
const MARKS: &[(&str, &str, &str)] = &[
    ("--store=", "@whizbang-store@", STORE_VARIABLE),
    ("--config=", "@whizbang-config@", CONFIG_VARIABLE),
    ("--env-file=", "@whizbang-env-file@", ENV_FILE_VARIABLE),
    ("--models-dir=", "@whizbang-models-dir@", MODELS_VARIABLE),
];
/// The mark of the `n`-th recipe file of the sequence, from 0.
fn recipe_mark(n: usize) -> String {
    format!("@whizbang-recipe-file-{n}@")
}

/// The variable of the `n`-th recipe file of the sequence, from 0: `WHIZBANG_RECIPE_FILE`,
/// then `WHIZBANG_RECIPE_FILE_2` and on.
fn recipe_variable(n: usize) -> String {
    match n {
        0 => RECIPE_VARIABLE.to_owned(),
        n => format!("{RECIPE_VARIABLE}_{}", n + 1),
    }
}

/// The command line: each call's command, said by the binary's map, its files by
/// variables and each placeholder by its variable; or why no command line says them.
fn command_line(
    calls: &[Planned],
    placeholders: &[Placeholder],
    commands: &crate::playing::Commands,
    files: (bool, bool, bool),
) -> Result<String, String> {
    let mut set = vec![format!("{STORE_VARIABLE} to your store")];
    if files.0 {
        set.push(format!("{CONFIG_VARIABLE} to your config"));
    }
    if files.1 {
        set.push(format!("{ENV_FILE_VARIABLE} to its env file"));
    }
    if files.2 {
        set.push(format!("{MODELS_VARIABLE} to your models directory"));
    }
    // One variable for each recipe file of the sequence, the same file one variable.
    let mut recipes: Vec<std::path::PathBuf> = Vec::new();
    for call in calls {
        if let Some(file) = call.commanded.as_ref().and_then(|c| c.recipe_file.clone())
            && !recipes.contains(&file)
        {
            let n = recipes.len();
            set.push(format!(
                "{} to the file of the recipe {}",
                recipe_variable(n),
                plain(&call.action)
            ));
            recipes.push(file);
        }
    }
    let set = match set.split_last() {
        Some((last, [])) => last.clone(),
        Some((last, rest)) => format!("{} and {last}", rest.join(", ")),
        None => String::new(),
    };
    let mut out = format!(
        ": {}\n",
        single_quoted(&format!(
            "The calls of run {}, in order. Set {set}.",
            calls.last().map_or("", |c| c.run.as_str()),
        ))
    );
    for placeholder in placeholders {
        out.push_str(&format!(
            ": {}\n{}={}\n",
            single_quoted(&placeholder_note(placeholder)),
            placeholder.name,
            quoted(&placeholder.id)
        ));
    }
    for (at, call) in calls.iter().enumerate() {
        let Some(asked) = &call.commanded else {
            return Err(call
                .uncommanded
                .clone()
                .unwrap_or_else(|| format!("no command line runs {}", call.action)));
        };
        let mut asked = asked.clone();
        asked.store = MARKS[0].1.into();
        asked.config = files.0.then(|| MARKS[1].1.into());
        asked.env_file = files.1.then(|| MARKS[2].1.into());
        asked.models_dir = files.2.then(|| MARKS[3].1.into());
        let recipe = (asked.recipe_file.as_ref())
            .and_then(|file| recipes.iter().position(|one| one == file));
        if let Some(n) = recipe {
            asked.recipe_file = Some(recipe_mark(n).into());
        }
        let words = commands(&asked)?;
        said_safely(&words).map_err(|refused| refused.why)?;
        let given: BTreeMap<&str, &str> = (call.inputs.iter())
            .filter_map(|t| match &t.from {
                From::Given(name) => Some((t.id.as_str(), name.as_str())),
                _ => None,
            })
            .collect();
        let said: Vec<String> = words
            .iter()
            .map(|word| {
                for (flag, mark, variable) in MARKS {
                    if *word == format!("{flag}{mark}") {
                        return format!("{flag}\"${variable}\"");
                    }
                }
                if let Some(n) = recipe
                    && *word == recipe_mark(n)
                {
                    return format!("\"${}\"", recipe_variable(n));
                }
                if let Some((flag, value)) = word.split_once('=')
                    && flag.starts_with("--")
                {
                    if let Some(name) = given.get(value) {
                        return format!("{flag}=\"${name}\"");
                    }
                    if let Some((port, id)) = value.split_once('=')
                        && let Some(name) = given.get(id)
                    {
                        return format!("{flag}={}\"${name}\"", quoted(&format!("{port}=")));
                    }
                }
                quoted(word)
            })
            .collect();
        let mut line = heading(calls, at);
        if let Some(n) = recipe {
            line.push_str(&format!("; the recipe's file is ${}", recipe_variable(n)));
        }
        out.push_str(&format!(": {}\n{}\n", single_quoted(&line), said.join(" ")));
    }
    Ok(out)
}

/// The form's names, in the order the page shows them.
pub const FORMS: [&str; 5] = ["cli", "python", "typescript", "curl", "mcp"];

/// What `GET /api/runs/{id}/calls` answers of these calls.
pub(crate) fn answer(
    calls: &[Planned],
    placeholders: &[Placeholder],
    commands: Option<&crate::playing::Commands>,
    files: (bool, bool, bool),
    cut: bool,
) -> Json {
    let cli = match commands {
        Some(commands) => command_line(calls, placeholders, commands, files),
        None => Err("this build says no command line of a run".to_owned()),
    };
    // A sequence cut at its limit says so first, as each form writes a comment.
    let note = format!(
        "This sequence was cut short at {CALLS_LIMIT} calls: runs before its first call are not said."
    );
    let form = |name: &str, said: Result<String, String>| match said {
        Ok(text) => {
            let text = match (cut, name) {
                (false, _) | (_, "mcp") => text,
                (true, "python") => format!("# {note}\n{text}"),
                (true, "typescript") => format!("// {note}\n{text}"),
                (true, _) => format!(": {}\n{text}", single_quoted(&note)),
            };
            json!({"form": name, "text": text, "why": null})
        }
        Err(why) => json!({"form": name, "text": null, "why": whizbang_serve::escaped(&why)}),
    };
    let listed: Vec<Json> = (calls.iter().enumerate())
        .map(|(at, call)| {
            let inputs: Vec<Json> = (call.inputs.iter())
                .map(|t| {
                    let from = match &t.from {
                        From::Output { call, port } => json!({"call": call + 1, "port": port}),
                        From::Inside { call } => json!({"call": call + 1, "inside": true}),
                        From::Given(name) => json!({"placeholder": name}),
                    };
                    json!({"port": t.port, "id": t.id, "from": from})
                })
                .collect();
            json!({
                "call": at + 1,
                "run": call.run,
                "action": call.action,
                "before": call.before.map(|(later, link)| json!({"call": later + 1, "link": link.word()})),
                "inputs": inputs,
            })
        })
        .collect();
    json!({
        "run": calls.last().map(|c| c.run.clone()),
        "calls": listed,
        "placeholders": placeholders.iter().map(|p| json!({
            "name": p.name, "id": p.id, "port": p.port, "several": p.several,
        })).collect::<Vec<_>>(),
        "several": placeholders.iter().any(|p| p.several),
        "cut_short": cut,
        "forms": [
            form("cli", cli),
            form("python", Ok(python(calls, placeholders))),
            form("typescript", Ok(typescript(calls, placeholders))),
            form("curl", Ok(curl(calls, placeholders))),
            form("mcp", Ok(mcp(calls))),
        ],
    })
}

/// What the page asks of a run: its calls in five forms.
pub(crate) fn calls(play: &Playground, run: &RunId) -> Result<Json, Refused> {
    let loaded = play.loaded()?;
    let rows = crate::backend_status::readiness(play.over()).unwrap_or_default();
    let resolve = |capability: &str, kind: &str, model: &str| {
        crate::playing::resolved(&rows, capability, kind, model)
    };
    let default_of = |capability: &str| {
        use whizbang_serve::play::Play as _;
        play.default_backend(capability)
    };
    let store = play.store()?;
    let planned = |one: &str| -> Result<Planned, Refused> {
        let top = loaded
            .all
            .get(one)
            .cloned()
            .ok_or_else(|| Refused::new(404, "no run has that id in this store"))?;
        let records = crate::play_result::tree(store.as_ref(), top);
        let Some(action) = records[0].asked().action.clone() else {
            return Err(Refused::new(
                422,
                "a run of the sequence does not say what it asked",
            ));
        };
        let descriptor = play.descriptor(&action);
        let lists: BTreeSet<String> = descriptor
            .map(|d| {
                d.inputs()
                    .iter()
                    .filter(|port| port.count().max() != Some(1))
                    .map(|port| port.name().to_owned())
                    .collect()
            })
            .unwrap_or_default();
        let (commanded, uncommanded) =
            match crate::play_result::commanded(&records, descriptor, &resolve, &default_of) {
                Ok(mut commanded) => {
                    if descriptor.is_some_and(|d| d.kind() == whizbang_core::contract::Kind::Recipe)
                        && !whizbang_rascal::recipes::TITLES
                            .iter()
                            .any(|(name, _)| *name == action)
                        && !crate::play_form::is_use_case(&action)
                    {
                        commanded.recipe_file = play.over().recipe_file_named(&action);
                    }
                    (Some(commanded), None)
                }
                Err(refused) => (None, Some(refused.why)),
            };
        let mut arguments: Vec<(String, Value)> = Vec::new();
        if let Some(commanded) = &commanded {
            arguments.extend(commanded.arguments.iter().cloned());
            arguments.extend(
                (commanded.chosen.iter())
                    .map(|(name, backend)| (name.clone(), Value::text(backend))),
            );
        }
        Ok(Planned {
            run: one.to_owned(),
            action,
            inputs: Vec::new(),
            lists,
            arguments,
            before: None,
            commanded,
            uncommanded,
        })
    };
    let (calls, placeholders, cut) = plan(&loaded.all, &loaded.children, run.as_str(), &planned)?;
    let (config, env_file, models_dir) = play.over().files_named();
    Ok(answer(
        &calls,
        &placeholders,
        play.commands(),
        (config.is_some(), env_file.is_some(), models_dir.is_some()),
        cut,
    ))
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;
    use std::path::PathBuf;
    use std::sync::Arc;

    use serde_json::json;
    use whizbang_core::contract::Value;

    use super::{
        From, Planned, Taken, command_line, curl, literal, python, string_literal, typescript,
        variable,
    };
    use crate::play_result::Commanded;
    use crate::playing::Commands;

    #[test]
    fn a_literal_escapes_every_character_outside_printable_ascii() {
        assert_eq!(
            string_literal("it's \"the\" \\ hose\n", false),
            r#""it's \"the\" \\ hose\n""#
        );
        assert_eq!(
            string_literal("é\u{202e}\u{1b}", false),
            r#""\u00e9\u202e\u001b""#
        );
        assert_eq!(string_literal("😀", false), r#""\ud83d\ude00""#);
        assert_eq!(string_literal("😀", true), r#""\U0001f600""#);
        assert_eq!(
            literal(&json!({"a": [true, null, 1.5]}), true),
            r#"{"a": [True, None, 1.5]}"#
        );
        assert_eq!(
            literal(&json!({"a": [true, null, 1.5]}), false),
            r#"{"a": [true, null, 1.5]}"#
        );
        assert_eq!(variable("images", &[]), "IMAGE");
        assert_eq!(variable("from_feather_mask", &[]), "FROM_FEATHER_MASK");
    }

    /// A call of `action` by these arguments, taking `inputs`, of a recipe from `file`
    /// when one is named.
    fn call(
        run: &str,
        action: &str,
        arguments: Vec<(String, Value)>,
        inputs: Vec<Taken>,
        file: Option<&str>,
    ) -> Planned {
        let commanded = Commanded {
            action: action.to_owned(),
            kind: None,
            arguments: arguments.clone(),
            inputs: (inputs.iter())
                .map(|t| (t.port.clone(), t.id.clone()))
                .collect(),
            defaults: Vec::new(),
            chosen: Vec::new(),
            store: PathBuf::new(),
            config: None,
            env_file: None,
            models_dir: None,
            recipe_file: file.map(PathBuf::from),
        };
        Planned {
            run: run.to_owned(),
            action: action.to_owned(),
            inputs,
            lists: BTreeSet::new(),
            arguments,
            before: None,
            commanded: Some(commanded),
            uncommanded: None,
        }
    }

    /// A map like the binary's for a recipe from a file: `rascal run <file>`, each input
    /// `--input`, then the store.
    fn recipe_commands() -> Commands {
        Arc::new(|asked: &Commanded| {
            let mut words = vec!["whizbang".to_owned(), "rascal".to_owned(), "run".to_owned()];
            words.push(
                asked
                    .recipe_file
                    .as_ref()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned(),
            );
            for (port, id) in &asked.inputs {
                words.push(format!("--input={port}={id}"));
            }
            words.push(format!("--store={}", asked.store.to_string_lossy()));
            Ok(words)
        })
    }

    #[test]
    fn each_recipe_file_of_a_sequence_is_its_own_variable_and_the_same_file_one() {
        let made = format!("sha256:{}", "a".repeat(64));
        let calls = vec![
            call(
                "1-1",
                "make_mask",
                Vec::new(),
                Vec::new(),
                Some("/x/a.toml"),
            ),
            call(
                "2-1",
                "take_mask",
                Vec::new(),
                vec![Taken {
                    port: "mask".to_owned(),
                    id: made.clone(),
                    from: From::Output {
                        call: 0,
                        port: "mask".to_owned(),
                    },
                }],
                Some("/x/b.toml"),
            ),
            call(
                "3-1",
                "make_mask",
                Vec::new(),
                Vec::new(),
                Some("/x/a.toml"),
            ),
        ];
        let text = command_line(&calls, &[], &recipe_commands(), (false, false, false)).unwrap();
        let commands: Vec<&str> = text
            .lines()
            .filter(|l| l.starts_with("whizbang "))
            .collect();
        assert!(
            commands[0].starts_with("whizbang rascal run \"$WHIZBANG_RECIPE_FILE\" "),
            "{text}"
        );
        assert!(
            commands[1].starts_with("whizbang rascal run \"$WHIZBANG_RECIPE_FILE_2\" "),
            "{text}"
        );
        assert!(
            commands[2].starts_with("whizbang rascal run \"$WHIZBANG_RECIPE_FILE\" "),
            "{text}"
        );
        let first = text.lines().next().unwrap();
        assert!(
            first.contains("WHIZBANG_RECIPE_FILE to the file of the recipe make_mask")
                && first.contains("WHIZBANG_RECIPE_FILE_2 to the file of the recipe take_mask"),
            "{first}"
        );
        assert!(!text.contains("/x/"), "{text}");
    }

    #[test]
    fn hostile_words_read_back_exactly_from_every_engine_form() {
        let words = "it's \"q\" $(id) `id` \\ next\nline é 😀 \u{2028} end";
        let calls = vec![call(
            "1-1",
            "remove_prompt",
            vec![("prompt".to_owned(), Value::text(words))],
            Vec::new(),
            None,
        )];
        // TypeScript's literal is JSON's: read back by a JSON reader.
        let typescript = typescript(&calls, &[]);
        let line = (typescript.lines())
            .find_map(|l| l.trim().strip_prefix("\"prompt\": "))
            .unwrap()
            .trim_end_matches(',');
        assert!(line.is_ascii(), "{line}");
        assert_eq!(serde_json::from_str::<String>(line).unwrap(), words);
        // Python's: the same, a character past the first plane written \U.
        let python = python(&calls, &[]);
        let line = (python.lines())
            .find_map(|l| l.trim().strip_prefix("\"prompt\": "))
            .unwrap()
            .trim_end_matches(',');
        assert!(line.is_ascii() && line.contains("\\U0001f600"), "{line}");
        let as_json = line.replace("\\U0001f600", "\\ud83d\\ude00");
        assert_eq!(serde_json::from_str::<String>(&as_json).unwrap(), words);
        // curl's: jq's filter in single quotes; a shell reads it back as the filter, whose
        // string is JSON's.
        let curl = curl(&calls, &[]);
        let line = curl.lines().find(|l| l.starts_with("CALL_1=")).unwrap();
        assert!(line.is_ascii(), "{line}");
        // The filter is one shell word: single-quoted runs, joined only by `\'`, read as a
        // POSIX shell reads them, up to the `)` that closes the command substitution. A bare
        // `'` inside the words would end a run early and leave the rest outside the quotes,
        // which this reading refuses.
        let word = line.split_once("jq -n ").unwrap().1;
        let mut filter = String::new();
        let mut rest = word.chars();
        loop {
            match rest.next() {
                Some('\'') => loop {
                    match rest.next() {
                        Some('\'') => break,
                        Some(c) => filter.push(c),
                        None => panic!("an open quote in curl's filter: {line}"),
                    }
                },
                Some('\\') => {
                    assert_eq!(
                        rest.next(),
                        Some('\''),
                        "only \\' joins the quoted runs: {line}"
                    );
                    filter.push('\'');
                }
                Some(')') => break,
                other => panic!("{other:?} outside the quotes of curl's filter: {line}"),
            }
        }
        let value = filter
            .strip_prefix("{\"prompt\": ")
            .unwrap()
            .strip_suffix('}')
            .unwrap();
        assert_eq!(serde_json::from_str::<String>(value).unwrap(), words);
        // And no comment line of any form holds a line break of the words.
        for form in [&typescript, &python, &curl] {
            assert!(!form.contains("$(id)\n"), "{form}");
        }
    }
}
