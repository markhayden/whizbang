# 0054. Structured tool results: `result/1` beside the text, on MCP and the engine API

Status: accepted. Changes ADR 0031: a tool's result carries `structuredContent` beside its
text, and `tools/list` gives each tool an `outputSchema`, under the revision 2025-06-18.
Changes ADR 0045: the same over HTTP, and `GET /v1/runs/<run id>` gains `result` for a run
that ended.
Date: 2026-12-08
Spec: sections 1, 3 and 10; the spec of milestone U (`docs/plans/mU-playground-redesign.md`),
section 2, item 9 (D-03); plan mU (`docs/plans/mU-build.md`), tasks B0d and B5a; ADR 0031,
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
| `action` | The action's name, as the tool is named |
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

**What is never in it.** No file path: not the store's, the config's, the env file's, the
models directory's, nor a diagnostic's place on disk; a diagnostic is named by its name in
the run. No key, token or endpoint, and nothing a provider said of an account beyond the
error words the text already prints. No text a model or a person gave that the text does
not already carry: the verdict's reasons are the words the text prints, and nothing of a
judge's turns is added. A test holds every result of the fixtures to this
(`serve::no_structured_result_holds_a_path_or_key`).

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

**On the stdio server.** When the session's revision is 2025-06-18, `tools/list` gives each
tool its `outputSchema`, and every answer about a run the call made carries the run's
`result/1` as `structuredContent`, whatever its outcome, with `isError` as today. A
repeat of a request id, and a check answered from the decision cache, carry the `result/1`
of the run the text names. An answer that made no run (a call refused before it started,
the server busy) carries none, since there is no run to describe, and is an error as today.
An answer that the server gave up on a run at its stated time carries none, since the run's
end is not known then. Under
2025-03-26 and 2024-11-05 nothing changes: no schema, no structured content.

**On the engine API.** The same, over `POST /mcp`: the result at the end of a call's event
stream, and the one JSON body that answers a repeat of a run that has ended, carry
`structuredContent` beside `_meta`. `GET /v1/runs/<run id>` gains `result`, the run's
`result/1`, once the run has ended and the store holds its record; `outputs` and `record`
stay as they are.

**The text stays as it is.** The text block is the same, byte for byte, as before this ADR,
under every revision, so a client that reads text reads what it read before
(`serve::a_client_reading_text_reads_what_it_read_before`). The serialized object is not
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

- **The evidence picture over the engine API.** `evidence` names the picture; the engine API
  has no route that serves a run's diagnostics, and none is added here. Over stdio the agent
  reads it from the store, as the playground's route does.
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
  read a changed answer, and the human text already says what such a client needs.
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
