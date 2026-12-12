# 0054. Structured tool results: `result/1` beside the text, on MCP and the engine API

Status: accepted. Changes ADR 0031: a tool's result carries `structuredContent` beside its
text, and `tools/list` gives each tool an `outputSchema`, under the revision 2025-06-18.
Changes ADR 0045: the same over HTTP, and `GET /v1/runs/<run id>` gains `result` for a run
that ended.
Date: 2026-12-08; amended by task B5a, 2026-12-08 (the rule for a result without
structured content, the two ways of giving up, the error's words, how the run route names
the tool, the revision the stdio server keeps, and the evidence picture over stdio)
Spec: sections 1, 3 and 10; the spec of milestone U (`docs/plans/archive/mU-playground-redesign.md`),
section 2, item 9 (D-03); plan mU (`docs/plans/archive/mU-build.md`), tasks B0d and B5a; ADR 0031,
ADR 0035, ADR 0041, ADR 0045

## Context

Section 1 names two doors for a program: the MCP server over stdio for a local agent, and
the engine API, the same server over HTTP, for a hosted app. Both answer a `tools/call` with
one text block (`content`, one item of type `text`) and `isError`; the text is what the
binary's door says of a run that ended (`whizbang::serving::Actions::said`): the line
`run <id>`, the plan when the call was planned, a check's verdict, its reasons and the
counts of its findings, the loop's short result, then one line for each output, its port
and its identity. Each line has its control characters escaped (`escaped`). Over HTTP the
result's `_meta` names the run again (`whizbang/run`).

A program that wants a number has to read it out of those lines, and most numbers are not
in them: what a tool measured, the share of the picture a fill repainted, the cost, and the
evidence picture a measuring tool kept are read today only by the playground, from its own
route (`GET /api/runs/{id}/record`, ADR 0041; `crates/whizbang/src/play_result.rs`). The
spec of milestone U (section 2, item 9) gives U the decision D-03: structured tool results
on both doors, built with the "Use it › In your app" slice (task B5a), with its shape
decided in an ADR first. This is that ADR.

MCP's revision 2025-06-18, the newest the stdio server speaks and the only one the engine
API speaks, has the two parts this needs: a tool may declare an `outputSchema`, a JSON
Schema of an object, and a result may carry `structuredContent`, an object that conforms to
it; when a tool declares a schema, the server must give structured results that conform to
it. The revisions 2025-03-26 and 2024-11-05, which the stdio
server also speaks (`PROTOCOL_VERSIONS`), have neither.

## Decision

**One object a run, `result/1`.** Each run a call made is described by one JSON object,
built by the binary from the run's record and what the run kept, by one module
(`crates/whizbang/src/result_one.rs`), which reads them through the same functions as the
playground's record route (its cost, measurements, evidence, `painted_share` and verdict),
so the two never say different things of one run. Every key is always present; a key with
nothing to say is `null` or an empty list.

| Key | What it holds |
|---|---|
| `format` | `"result/1"` |
| `run` | The run's id |
| `action` | The tool the call named; at `GET /v1/runs/<run id>`, which knows no call, the action the run's record names, which is offered as a tool too (a call of `check` is a run of its use case's recipe, `reality-checks` say, so the two name it apart) |
| `outcome` | `completed`, `cancelled`, `error` or `invalid`, as `GET /v1/runs/<run id>` names it |
| `error` | `null` for a run that completed or was cancelled; otherwise `{"kind", "message"}`: for `error` the failure's kind and what it said, for `invalid` the kind `invalid` and its reason; the same words the text says, secrets already taken out by the executor |
| `outputs` | A list, in the order the text lists them, of `{"port", "type", "id", "fetch"}`: the output port, the artifact's type by its name (`image`, `mask`, …), its identity (`sha256:` and 64 hex digits), and the address to fetch it at. Over HTTP `fetch` is the path `/v1/artifacts/<identity>`, relative to the server, since behind a proxy the server does not know its own public address; over stdio it is `null`, since the agent shares the store with the server and reads an artifact by its identity. Empty for a run that did not complete |
| `measurements` | A list of `{"name", "value", "unit"}`: what the tool stated in its report, the diagnostic `<action>.json`, as the playground reads it; `value` a finite number. Empty when the tool stated none |
| `verdict` | `null`, or `{"decision", "reasons", "findings"}`: `pass`, `fail` or `unsure`; the reason as the text says it, a list: the items of the reason, in order, from the judge's step when the run is a use case's recipe, or, when there are none, the one reason the record holds; and `findings`, `null` or what the record keeps of them (ADR 0035): `complete`, `left_out` (`findings`, `places`), `counts` (each `obligation`, `disposition`, `confidence`, `count`) and `places` (each `image` and a `box` or a `polygon`, in fractions of that image) |
| `painted_share` | The share of the picture a fill repainted, from 0 to 1, as the playground reads it: a fill run's own, or for a recipe or a loop that called fill, that of the fill run that made its output image; `null` when no fill painted |
| `cost` | `{"total", "unresolved", "lines"}`, in US dollars as numbers, over the run and every run it called: `total` what was settled; `unresolved` what is still held or was settled at its bound with no answer, an overlapping amount and never a third addend (ADR 0016); `lines` one for each capability and backend, each `capability`, `backend` (the config's name for it), `model`, `requests`, `cost` and `free` (no paid request in it) |
| `evidence` | `null`, or `{"name", "key"}`: the name of the evidence picture the tool kept as a diagnostic, and what its colours mean in the tool's words (`whizbang_squint::evidence_pictures`) |

Every text in it has its control characters escaped as the text's lines do (`escaped`). Its
lists are held to the record's own limits (the outputs to the descriptor's counts, the
places of the findings to `FINDING_PLACES_LIMIT`), so it is never larger than what the run
recorded.

**What is never in it.** No path that `result/1` adds: not the store's, the config's, the
env file's, the models directory's, nor a diagnostic's place on disk; a diagnostic is named
by its name in the run, an output by its identity, a backend by the config's name for it.
No key, token or endpoint, and nothing a provider said of an account beyond the error words
the text already prints. `error.message` is the executor's text, verbatim as the text prints
it: the executor has taken the secrets out of it, and nothing else is taken out, so what an
action said when it failed (a path among it, if it named one) is said here as it is in the
text, and in no more words. No text a model or a person gave that the text does not already
carry: the verdict's reasons are the words the text prints, and nothing of a judge's turns
is added. Tests hold every result of the fixtures, completed, failed, invalid and judged,
to no path and no key (`serve::mcp_a_tool_result_carries_structured_content_by_result_1`,
which holds all four).

**Its schema, from the descriptor.** Each tool's `outputSchema` is generated from its
action's descriptor by the same module, and handed to the server with the tool
(`whizbang_serve::Tool` gains it; `Door::tools` gives it): an object with every key above
required. `outputs` lists items each of which is one of the descriptor's output ports, with
its name and its type as constants, and holds at most the sum of their counts (a port
whose count has no maximum leaves the list without one). `verdict` may be an object only
when the descriptor answers with a verdict (`ResultKind::Verdict`); otherwise the schema
says `null`. `findings` likewise with `ResultKind::Findings`. `measurements` is a list for
every tool, since a tool may state a measurement in its report without declaring the kind
(`fill` states `painted_share`). The schema leaves other keys open (no `additionalProperties`
of `false`), so a client that holds a later result to a schema it listed earlier is not
broken by a key a later format adds; a new key is still a new format (below).

**On the stdio server.** The server keeps the revision its `initialize` agreed for the
session. When it is 2025-06-18, `tools/list` gives each tool its `outputSchema`, and every
answer about a run that ended carries the run's `result/1` as `structuredContent`, whatever
its outcome, with `isError` as today. A repeat of a request id, and a check answered from
the decision cache, carry the `result/1` of the run the text names. Under 2025-03-26 and
2024-11-05 nothing changes: no schema, no structured content.

**The rule: a result goes without `structuredContent` only when `isError` is true.** Each
answer that carries none says of no run that ended, and is an error as today: a call
refused before it started, the server busy, a repeat of a run that has not ended here, an
answer about a run that was removed from the store, abandoned, or is not running in this
process, a status the executor refused, and a run whose end is not known when the server
stops waiting for it (below). A test holds both doors to it
(`structured::a_result_goes_without_structured_content_only_when_it_is_an_error`).

**Giving up on a run at its stated time** has two ends. The run is cancelled at its stated
time; when it then ends within the grace, the answer says the server gave up on it and
carries the `result/1` of the run as it ended (cancelled, or in an error), `isError` true.
When the grace runs out and the run's end is still not known, the answer says so and
carries none, since there is no end to describe
(`structured::a_run_given_up_carries_its_result_once_it_ended_and_none_when_its_grace_ran_out`
on HTTP; `serve::a_run_waiting_past_its_stated_time_gives_up` and
`serve::a_run_given_up_after_its_grace_no_longer_counts_toward_the_limit_of_calls` over
stdio).

**On the engine API.** The same, over `POST /mcp`: the result at the end of a call's event
stream, and the one JSON body that answers a repeat of a run that has ended, carry
`structuredContent` beside `_meta`, under the same rule and the same two ends of giving
up. `GET /v1/runs/<run id>` gains `result`, the run's `result/1`, once the run has ended and
the store holds its record; `outputs` and `record` stay as they are. The route has no tool
name to hand on, so the door gives it: `Hosted::result(run, outcome)`, beside
`Hosted::record`, which the binary answers with the tool named as the record names the
action the run was a call of.

**The text stays as it is.** The text block is the same, byte for byte, as before this ADR,
under every revision, so a client that reads text reads what it read before
(`serve::mcp_a_tool_result_carries_structured_content_by_result_1`, a client under each
revision; the words themselves held by the older tests of the text). The serialized object is not
added as a second text block.

**The version word.** `format` is `result/1`. Any change a reader could notice, a key added,
removed or renamed, or a meaning changed, makes `result/2`, as the description's version goes
up with any change a reader could see (ADR 0003). The server answers in one format; there
is no asking for another.

**Where it lives.** The object and its schema are built in the binary, which reads the store
and knows the descriptors; the server holds the protocol and puts them where MCP says
(`Said` gains the object beside its text). No MCP type leaves `whizbang-serve`, and the core
gains nothing.

## What it leaves

- **The evidence picture by either door.** `evidence` names the picture; the engine API has
  no route that serves a run's diagnostics, and the stdio server no tool that does, and none
  is added here. An agent on the same machine reads it with
  `whizbang runs show <run> --diagnostic diagnostics/<name>`, outside MCP.
- **A loop's attempts, a recipe's steps and its plan** as structure: the text carries the
  loop's short result and the plan, as before; the record that `GET /v1/runs/<run id>` and
  the playground's record route give has the rest.
- **Structured progress.** Progress stays `notifications/progress` with its message.

## Consequences

- A program reads a run's numbers, verdict and outputs without parsing lines, on both doors,
  and an agent's client can check a result against the tool's schema.
- The playground's record route and `result/1` are read by the same functions; a change to
  one reading changes both, and a change that a reader of `result/1` could see changes its
  format word too.
- `docs/guides/serve.md` and `docs/guides/engine-api.md` each show one result (task B5a).
- Reversing it is a revert of B5a: results go back to text alone. It is shipped behaviour
  once released, so the release notes of that version say so.

## Alternatives

- **The serialized object as a second text block,** which the protocol suggests for clients
  that do not read structured content. Rejected: a client that joins the text blocks would
  read a changed answer. The cost is that a client that reads text alone misses what the
  text does not print, the measurements, the cost and `painted_share` among it; such a
  client can read them from `GET /v1/runs/<run id>` (its `result`) over HTTP.
- **The run's record as the structured result.** Rejected: the record is the store's format
  (ADR 0005), with fields a caller does not need, and it changes version with the store's
  needs; `result/1` is a door's contract, versioned on its own.
- **A schema of one shape for every tool.** Rejected: a schema from the descriptor tells a
  client which ports a tool hands back and whether it ever gives a verdict, which the
  descriptor already knows.
- **Structured content under the older revisions too.** Rejected: neither 2025-03-26 nor
  2024-11-05 has the field, and a client of those revisions would not look for it.
- **An absolute address to fetch an output.** Rejected: behind the operator's proxy the
  server does not know the address its caller sees (ADR 0045, "Where it listens").
