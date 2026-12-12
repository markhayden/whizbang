# 0005. The run record: one fixed shape with every group, written one way

Status: accepted. Changed by ADR 0013: the record this build writes is `run/3`, and
`run/2` is read as this record has it. Changed by ADR 0048: `run/7`, a model's card and
`replayed`
Date: 2026-11-12
Amended: 2026-11-12, inside checkpoint 1A, with the code that runs an action and writes
its run. Added: "Running an action, and writing its run". Changed: the sentences that said
nothing wrote a record, a journal or a diagnostic yet, and the list of what this record
does not decide.
Amended: 2026-11-12, a second note, after the second review of the record. Added: a
secret is trimmed of the white space at its ends, and of nothing else; the forms of
percent-encoding that are not found; what the pass costs, with a figure; that a line and
a diagnostic cannot be read from JSON except by the two readers; that what a refusal
quotes is cut at 64 characters. Corrected: a secret that ends in a quote had a wrong JSON
form; "one case can break" a JSON body is two; and the consequence that said each of the
eight groups brings a new version, which did not agree with the shared step to `run/2`.
Amended: 2026-11-12, a third note, after the review of running an action. Corrected: a
run's id was said to stay free until its run was published because one process writes a
store; two executors in one process could give two runs one id, and the store merged
them. The count is now the process's, the store refuses to make a run it already holds,
and the executor names the run again. Added: a secret is refused as a diagnostic's name;
a reader's reason is cut at 200 characters, a quoted name at 64; that a refusal inside a
run is not recorded yet; what `--diagnostic` prints; that a record does not give back the
fingerprint of a call whose argument held a secret; a closed pipe is not an error.
Amended: 2026-11-12, a fourth note, with ADR 0007, which admits a run. Changed: a run is
in the store from its admission, in a publication of its own, and its end is a second
publication that adds to it; so "nothing durable says so until step 5" and "a run is in
the store whole or not at all" no longer hold as they were written, and "What `submit`
does" and "What is not built" are written again. `identity.request` is filled, and a
record whose `request` is no request id is refused. `runs list|show` say when a run was
admitted and has not ended.
Amended: 2026-11-12, a fifth note, with the last part of ADR 0007, which reserves. The
record is `run/2`, the shared step this record allowed: `spend` is an object that says
what was reserved for the run, and holds the list of paid requests, which is the empty
one now. Seven lists are empty where eight were. The schema is `run-2.json`. A `run/1`
record is another version, and is refused. The admission (ADR 0007) is still
`admission/1` though it gained a field: it has no schema and no reader outside this
code, and one written before is refused for the field it lacks.
Amended: 2026-11-12, a fifth note, with the second part of ADR 0007. Changed: the end of
a run is published with `Publication::close_run`.
Amended: 2026-11-12, a sixth note, with ADR 0008, which commits a run's outputs.
Changed, in "Running an action, and writing its run": an action hands back artifacts
(`Produced` held nothing); a completed run has outputs, published with its record; a
panic in an action is caught and ends its run as an error (it unwound through `submit`
and the run stayed admitted). The list of what is not built and of what this record does
not decide lose both.
Amended: 2026-11-13, with the third pull request of task A7 (ADR 0008). Changed: what an
action is handed, and the sentence that said nothing can cancel a run.
Amended: 2026-11-13, with the last pull request of task A7 (ADR 0008, "Nested calls").
Changed: `identity.parent`, `steps` and `outcome.refusals` are filled, in `run/2`, and
`outcome` gains `refusals_omitted`; five lists hold nothing, and a sixth inside `spend`.
Amended: 2026-11-13, with ADR 0009 (task A11). Changed: `models`, `time.durations` and
`judge` are filled, in `run/2`; three lists hold nothing, where six did; a diagnostic
whose name starts with `exchange-` is the executor's.
Amended: 2026-11-13, at the exit check of checkpoint 1A (task A12). Changed: an action
is handed the store's failures in words that hold no path, where one action chose the
right call and nothing held the next to it; a run writes 1,024 diagnostics at most; a
diagnostic that is a file of its own format is written exactly or not at all; `runs
show` takes a run as `runs list` prints it.
Amended: 2026-11-14, after the review of that pull request. Changed: an id comes
before what is listed, a text that could mean two runs is refused, and `store delete`
finds a run as `runs show` does.
Spec: section 3, "What every run records", "The execution contract", "Storage" and "Metrics
from ordinary runs"
Amended: 2026-11-15, at the exit check of checkpoint 1B (task Z1): notes after sentences
that said something was still to come; no decision changed.

Amended: 2026-11-19, with task K1 of plan m4. Added: "run/6": the plan of a call, where a
recipe's run started, what is kept of findings, and a loop's attempts, each a group after
the diagnostics, written only where the run has it.
Amended: 2026-11-26, with task L1 of plan mE. Added: "run/8": why a loop's attempts
ended, as one word of a closed set beside the sentence, in the group `attempts`.
Amended: 2026-12-08, with task B0c of plan mU. Added: "run/9": the run a recipe's run
continues, and where a check took its job from, each a group after `replayed`, set from
what the door checked at admission.

## Context

`SPEC.md` section 3 says every run, whatever its outcome, writes one record with a fixed,
versioned shape, and lists what it always stores in eleven groups: identity, what was
asked, inputs and outputs, outcome, time, models, spend, egress, steps, judge runs and
diagnostics. It is the single source for debugging, audit and metrics, so nothing in it is
optional. Diagnostics are kept for failed and cancelled runs as for completed ones, secrets
are redacted before anything is written, and records are removed only by the store's
delete and prune commands. A metric is a query over these records.

What there is to build it on:

- The store (`crates/whizbang-core/src/store/`): runs, each with names of its own, and two
  kinds of reference, a committed output and a diagnostic. A diagnostic is read like
  anything else and refused where an output is asked for. Everything enters by a
  publication, which is atomic and durable before it is reported.
- A prepared call (ADR 0004): the action, its version, every argument that has a value,
  every input, the config's digest. And an outcome: completed, cancelled, error or invalid.
- Two things the old tools had. Rascal wrote an operation record for each committed
  invocation (`crates/rascal-core/src/workspace/record.rs`): the step, the operation and
  its version, the resolved parameters, the identities of inputs and outputs by port, and
  an identity of its own hashed over all of that. Squint redacted every secret from a text
  before storing it (`crates/squint-core/src/artifacts.rs`, `redact`) and kept a journal of
  typed events as a file it appended to and synced one event at a time
  (`crates/squint-core/src/journal.rs`).

What there is not: a capability request, a ledger, a recipient of data, a recipe step, a
nested call, a judge turn, a config, a request id. Six of the eleven groups record things
that nothing can do yet.

The record's shape is costly to reverse: once a store is kept, every record in it has it.

## Decision

The code of the record is in `crates/whizbang-core/src/contract/` (`record.rs`,
`redact.rs`, `journal.rs`), the schema in `crates/whizbang-core/schemas/run-2.json`, and
the tests that hold them to this record in
`crates/whizbang-core/tests/it/contract/record.rs` and `redact.rs`.

### The shape, `run/2`

A record is one JSON object with thirteen fields, always all of them, in this order:

| Field | Group of the spec | What it holds |
|---|---|---|
| `record` | | The kind and version: `run/2` |
| `identity` | Identity | `run`, the run's id; `request`, the caller's request id, or null; `parent`, the run that called this one, or null; `whizbang`, the version that ran it |
| `asked` | What was asked | `action` and `version`; `arguments`, each as its `name` and its `value`; `settings`; `config`, the digest of the config the settings came from |
| `inputs` | Inputs and outputs | Each input as its `port`, its `type`, the identity of the `artifact` and the identity of the `binding` the artifact belongs to |
| `outputs` | Inputs and outputs | Each committed output as its `port`, its `type` and the identity of the `artifact` |
| `outcome` | Outcome | `status`: `completed`, `cancelled`, `error` or `invalid`; `error`, its `kind` and `message`, or null; `invalid`, the reason, or null; `refusals`, each call from inside the run that was refused, as its `action` or null, its `kind` and `why`, at most 256; `refusals_omitted`, how many more there were (ADR 0008, "Nested calls") |
| `time` | Time | `start_ms` and `end_ms`, in milliseconds since the Unix epoch; `durations`, one for each capability request and each call that ended (ADR 0009) |
| `models` | Models | Each capability request the run sent, in order, at most 1,024: `capability`, `backend`, `model`, `version`, `device` and `cached` (both null: not known), and `ended` (ADR 0009) |
| `spend` | Spend | `reserved_micros`, what was reserved for the run when it was admitted, in millionths of a US dollar, or null when nothing was; `requests` |
| `egress` | Egress | |
| `steps` | Steps | Each call the run made of another action that was admitted, in order, at most 256: `step`, the word `call`; `run`, the run the call made; `action`; `status`, how that run had ended, or null (ADR 0008, "Nested calls") |
| `judge` | Judge runs | Each request to a judge as a `turn`, in order, a summary that names the diagnostic holding the whole exchange; then the `verdict`, when the run concluded one (ADR 0009) |
| `diagnostics` | Diagnostics | Each diagnostic of the run as its `name` among the run's names in the store, the `digest` of what is stored under it, and its length in `bytes`; in the order of their names |

An argument's value is an object with one field, named for its kind: `number`, `integer`,
`boolean` or `text`. So a number that happens to be whole is still a number, and a record
is read back to the value that was written. Arguments are in the descriptor's order, after
defaults (ADR 0004), and an argument that has no value is not listed. A digest is its text,
`sha256:` and 64 hex digits. A type is an artifact type's name (ADR 0002).

A record is made from a prepared call and an outcome (`RunRecord::of`), with the run's
id, the version, the two times and the run's diagnostics: the action, its version, the
arguments, the inputs and the config's digest are the prepared call's; the status, the
error or the reason, and the outputs are the outcome's. An end that is before the start,
as a clock that went back gives, is written as the start.

### What is empty in `run/2`, and how it stops being empty

Two lists hold nothing in this version, and cannot: `asked.settings` and `egress`; and
a third inside `spend`, `spend.requests`. (`outcome.refusals` and `steps` were two more
until nested calls filled them: ADR 0008. `time.durations`, `models` and `judge` were
three more until the first action asked a capability through the executor: ADR 0009.)
Each is there, as an empty list, in every record. In the code the
element of each is a type that has no value; in the schema each has at most zero items. A
record with anything in one of them is not a `run/2` record.

**What `run/2` filled, so far.** `spend` was an empty list in `run/1`. It is an object:
`reserved_micros`, the amount of the reservation the run was admitted with (ADR 0007,
"The reservation"), or null when the executor that admitted it had no ledger and nothing
was reserved; and `requests`, the list the spec asks for, of every paid request with what
was reserved for it, what was settled and what is unresolved. No request is dispatched or
settled before the ledger of checkpoint 1B, so that list is the empty one. The amount is
of the run and not of a request, which is why it is not an element of the list. It is
written when the run ends, from what admission reserved; a run that never ends has no
record, and its admission and its reservation say the same amount. The largest amount
there is is no amount (ADR 0007): the types refuse it, and the schema does not: the
validator holds a number to a maximum as a double, which cannot tell that amount from
the ones beside it.

**What reading does with a `run/1` record.** It is refused as another version, like any
other. A store is not kept before the tag of checkpoint 1A, so nothing is migrated
(`record::a_record_of_another_version_is_another_version_not_damage`).

The shape of what goes in them is not decided here, because it follows from things that
do not exist: the request and response of a capability, the ledger's reservation, a
recipient, a recipe step, a judge's turn. Whatever first fills one of these lists defines
its elements and writes a new version of the record, with its own decision record or an
amendment of this one.

**When a store starts being kept, and what a version costs before and after.** A store is
kept from the tag that closes checkpoint 1A. Before that tag a store written by earlier
code of the checkpoint is discarded, as ADR 0002 says of masks, and the fills of the empty
lists that the checkpoint's own tasks make (request ids and admission; nested calls,
cancellation and publication; the capability interfaces; the two proofs) may share one
step to `run/2`, each adding to it as it lands. `run/2` is frozen at that tag. After it,
every fill is a new version, and whatever reads records goes on reading the frozen
versions.

`identity.parent` is null for a run that nothing called, and names the run that called
it for any other (ADR 0008, "Nested calls").
`identity.request` is the caller's id for the request that made the run, or null when it
gave none (ADR 0007). They are strings when they are filled, and filling them does not
change the version: a reader of `run/1` already accepted both. A `request` that is there
is a request id, 1 to 128 characters of its alphabet: the types refuse any other text,
and the schema holds it to the two lengths.

### Written one way, and read strictly

A record is written as JSON on one line: no space between tokens, the fields of every
object in the order this record gives them, strings escaped as `serde_json` escapes them,
a number in the shortest form that reads back to the same double, with a point or an
exponent, a whole number without one. One newline follows.

Reading refuses, in this order:

- more than 4 MiB (4,194,304 bytes, `RECORD_MAX_BYTES`): a record is read whole and
  written again to be compared, so what is read is bounded first. From a store, the
  entry's length is looked at and the content is not read at all;
- a record of another version, as another version: the `record` field is looked at first
  and by itself, and a store written by other code is not migrated. What a record says
  its version is can be anything, and the refusal keeps its first 64 characters;
- anything that is not of the shape: a field that is not known; a field left out,
  `request`, `parent`, `error` and `invalid` among them, which may be null and may not be
  absent; a digest, a type or a status that is none; a value under two kinds or under
  none; a number under zero where a time or a length goes;
- a `request` that is a text and is no request id (ADR 0007);
- a record of the right shape that says what no run can: an empty run id, version, action
  name, argument name or port; an `error` without the status `error` or the status
  without it; the same for `invalid`; an output of a run that did not complete; an end
  before the start; a diagnostic whose name is neither `journal` nor `diagnostics/` and a
  plain name (a lower-case letter or a digit, then lower-case letters, digits, `_`, `-`
  or `.`, 64 characters at most), so that `record` itself is not one; diagnostics out of
  the order of their names, or one name twice;
- bytes that are not the bytes this code writes for the record they hold.

A refusal can quote what was read: an unknown field's name, a version. What it quotes is
shown escaped and cut, so nothing stored reaches a terminal as a control character
through a refusal, and a refusal is never as long as what it refuses. A name that is kept
(a version, the id of another run that a record names) is cut at 64 characters
(`QUOTED_LIMIT`). A reader's reason, which holds the name and then where in the bytes it
was met, is cut at 200 (`REASON_LIMIT`), with three dots when there was more. A failure
of the store under a record is said as ADR 0004 says a store's failure:
no path, as text or as `{:?}`, and the store's own error by name.

The last rule is ADR 0002's for an artifact file, and for the same reason: one record has
one form, so two stores that hold the same record hold the same bytes, and the digest the
store names it by means the record.

The record has no identity of its own, and is not hashed into anything. Rascal's operation
record had one, over everything but the duration and a sequence number. A run is named by
its id, and what is stored is named by the digest of its bytes; nothing needs a third
name.

### The schema

`crates/whizbang-core/schemas/run-2.json` is the JSON Schema (2020-12) of a `run/2`
record, written by hand, and the core carries it as text (`RUN_RECORD_SCHEMA`). It and the
types are two statements of one shape, and the tests hold them together in three ways:

- Records written by hand, and records made from a prepared call and an outcome, are read
  by the types and validated against the schema.
- For every kind of thing the shape refuses (an unknown field at the top and in each
  group, each field left out, a digest of the wrong length, a type or status that is
  none, a value under two kinds or none, a number under zero, a name that is empty, each
  list that must be empty holding something), one document is made with that one fault,
  and both the types and the schema must refuse it
  (`record::what_is_not_a_record_is_refused_by_the_types_and_by_the_schema` and the two
  tests beside it). A schema that is loosened in one of these places fails a test.
- What the schema cannot say is listed, and pinned as a document the schema takes and
  the types refuse (`record::what_the_schema_cannot_say_the_types_still_refuse`).

What the schema cannot say, with the vocabulary it uses (no pattern, no rule across two
fields):

- that a digest's 64 characters are hex digits: it holds a digest to its length only;
- the rules across fields: `error` exactly with the status `error`, `invalid` exactly
  with `invalid`, outputs only of a completed run, the end not before the start;
- what a diagnostic's name may be, the order of the diagnostics, and that no name is
  there twice;
- the alphabet of a request id: it holds a `request` to its two lengths only;
- that what was reserved is not the largest amount there is;
- the one way of writing, and the limit on a record's bytes: both are of the bytes, not
  of the document.

The validator is the test kit's (`whizbang_testkit::schema`): the keywords this schema
uses and no others. It reads a schema whole before it holds a document to it, and
refuses a keyword it does not know, a keyword whose value is not of the kind the keyword
takes, and a reference that leads back to itself, wherever in the schema they are; so a
schema never passes for holding less than it says. No schema library is added to the
build.

### Redaction

`Secrets` holds the values that must never be written, and does not print them. The pass
began as squint's, which replaced a secret by `[redacted]` where it stood as it was and
where it stood as a JSON string escapes it. Here:

- **It works on bytes, whatever their encoding.** A body with one byte that is not UTF-8,
  as a worker's error output cut in the middle of a character is, is searched like any
  other (`Secrets::redact_bytes`); a text is redacted as its bytes.
- **Four forms of each secret are searched for:** as it is; as a JSON string escapes it;
  the same with each `/` written `\/`; and percent-encoded, as a URL holds it, with the
  hex digits in either case.
- **Everything is found before anything is replaced.** Every form of every secret is
  looked for over the bytes as they were given; stretches that overlap are one stretch;
  each stretch is replaced once. So a secret that holds another is replaced whole, two
  secrets that overlap leave no tail of either, a secret that is part of the marker
  cannot rewrite the marker, and a secret that ends in a backslash does not leave half
  of its own JSON escape behind.
- **It is one pass.** At each byte, only the forms that start with that byte are
  compared. The cost is the length of the body times the number of forms that share a
  first byte, not times the number of secrets; there is no bound on how many secrets
  there are. That is fine at the counts a config holds, a handful of keys, and it is not
  free at any count: the review of this pass measured about 3 seconds for 1 MiB of JSON
  against 2,000 keys that share a three-byte prefix, where every key's forms are tried
  wherever that first byte stands.
- **A secret is at least 8 bytes** (`SECRET_MIN_BYTES`). A shorter value would match
  inside ordinary words and inside JSON's own escapes: a secret `n` would turn `\n` into
  `\[redacted]`. A shorter value is refused when the secrets are built
  (`SecretRefused`), and then none are built: whoever meant to protect it is told that it
  is not protected. One value is left out without a refusal, the empty one: it is what a
  variable that was never set expands to, and refusing it would make every key that is
  not configured an error.
- **A value is trimmed first, of ASCII white space at its two ends and of nothing
  else.** A value read from a file or a variable often carries a line break, and the key
  with its line break is in no body. A value that is empty once trimmed is left out as
  an empty one is, and the 8 bytes are counted on the trimmed value. Quotes around a
  value are not taken off: whether they are part of the key is known to whoever reads
  the file the value came from, which is the config's business (checkpoint 1B). The
  refusal says how long the value was and never shows it; naming the variable it came
  from is the config's too.

A redacted body is searched as bytes, not as JSON. A body that was JSON is still JSON
after it wherever a secret stood whole in one of its forms. Two cases can break it, both
where a secret is found as it stands across the edge of an escape that is not its own: a
secret that ends in a backslash, in front of the rest of an escape, as `abcdefgh\` in
`abcdefgh\"`, where the string then ends early; and a secret that begins with a letter
an escape can end in, behind a backslash, as `nabcdefgh` in `x\nabcdefgh`, which leaves
the backslash in front of the marker. A test pins the second.

#### What redaction does not find

Redaction is by value and by form. It finds the secrets it was told of, in the four forms
above, and nothing else:

- a key it was not told of: it does not know a key by its shape;
- a secret inside base64, as in a basic authorization header (`user:<key>`, encoded);
- a secret with a character written as a `\u00XX` escape that a JSON writer need not
  have used;
- a secret in UTF-16 or any encoding in which its bytes are not its UTF-8 bytes;
- percent-encoding that is not the one form searched for, in which every byte that is
  not a letter, a digit, `-`, `.`, `_` or `~` is encoded and the hex digits are all of one
  case: the two cases mixed in one value; a reserved byte left plain beside encoded ones;
  a space written `+`; a byte encoded that need not be; a value encoded twice;
- a secret split across two texts, or across two lines of a journal;
- a secret compressed, hashed, or inside an image.

A test pins base64, the `\u00XX` escape, UTF-16 and the five forms of percent-encoding
as getting through, so that this list stays true. They are on `docs/carry-over.md` for checkpoint 1B, where a config first holds a
key and a worker first returns a body.

**By construction, where it is cheap.** A line of a journal is made by a constructor that
takes the secrets (`JournalLine::new`), and a diagnostic by one of two
(`Diagnostic::journal`, from such lines, and `Diagnostic::written`, which takes the
content and the secrets, checks the name, and gives back the bytes to store with the
digest of those bytes). Their fields are not public. Beside these, a line and a diagnostic
come only from reading what was stored, which reading checks: neither type, nor the
record, can be read from JSON by other code. The readers (`read_journal`,
`RunRecord::from_bytes`) use private types of their own for what is stored. That holds by
the absence of an implementation, which no test at run time can show; adding one back
would be a change to this record. So a record cannot list a
diagnostic, and a journal cannot hold a line, that did not pass through redaction; what
is not held by construction is that the bytes then stored are the bytes that were given
back.

In a record, redaction is applied to each text that comes from outside the build, before
the record is encoded: an argument's value when it is a text, an error's kind and
message, and the reason a run was invalid. It is not applied to the encoded JSON, so it
cannot break the record's shape. Names that come from a descriptor, identities, numbers,
booleans and times are not texts from outside and are written as they are.

So "its exact arguments" (the spec) holds except where an argument held a secret: there
the record holds `[redacted]`, because the spec also says a secret is never written. One
thing follows: the fingerprint of the prepared call (ADR 0004) cannot be worked out again
from such a record, since the fingerprint hashed the argument as it was given; and the
record does not store the fingerprint.

An error's message is otherwise kept as it was given. It can carry the sentence of
something the action called, a decoder's for one (ADR 0004, "No path in what is said"),
and that sentence is kept in the record, since it says what failed.

Redaction is by value. It takes out the secrets it was told of, and nothing else: it does
not find a key by its shape. What keeps other private things out of a record is the shape:
it has no field for a path, a host name, a user or an environment variable. A free text
is the one place the shape does not reach: an action that writes a path into its error's
message has written it into the record. A `CallError` shows no path,
as its text or as `{:?}`; the store's own error does. So an action is never handed the
store's own error. The store in a context answers every failure as
`store::Error::WithoutPaths`, which holds the failure's words without paths
(`store::Error::without_paths`) and nothing else of it: a file is named by its last
part, a digest or a fixed name, and the reason a file was found damaged is left out.
An artifact's error that holds such a failure prints it so, as its text, as `{:?}` and
as its source. Whatever an action then copies into a message, a progress event or a
diagnostic, it writes nothing of where the store is; it is held by what the action is
given, and no action has to choose the right call. The executor in a context is the
other thing that hands an action a failure of the store, and it answers the same way
(ADR 0008, "Nested calls")
(`execute::an_action_is_handed_the_stores_failures_without_a_path_however_it_quotes_them`,
`execute::a_snapshot_that_fails_inside_an_action_is_said_without_a_path_as_well`,
and through each of the three actions:
`grow_action::a_failure_of_the_store_inside_a_running_grow_leaves_no_path_in_its_record`,
`check::a_failure_of_the_store_inside_a_running_view_or_check_leaves_no_path_in_its_record`).
A path an action builds for itself, from something that is not the store, is still the
action's to keep out.

### Where a record is, in a store

A run's record is the name `record` among the names of that run (the store's
`Publication::put_in`), as a diagnostic reference. The run's admission, `admitted`, is
another of its names and is ADR 0007's; it is not one of the diagnostics a record lists. It is not an output: nothing may take a
record as an input, and the store refuses a diagnostic where an output is asked for. Being
one of the run's names, it goes when the run is deleted and its content at the next prune,
and by nothing else, which is what the spec asks.

Beside it, under the names the record lists in `diagnostics`: the run's journal, at
`journal`, and what the action wrote, each at `diagnostics/<name>` (`RECORD_NAME`,
`JOURNAL_NAME`, `DIAGNOSTICS_PREFIX`). All of them are diagnostic references.

`record::stored` reads the record of a run by whatever id the store holds the run under.
That id is not a `RunId` (ADR 0004, "The run id"): a store can hold runs that other code
made, and such a run is read, or reported as having no record or none this build reads.
A record that names another run than the one it is stored in is refused. `RunId` is not
deserialized from a record: the record's `run` is a text.

### The journal

A journal is the run's progress events, each as a JSON object on a line of its own: `seq`,
its place from 0; `at_ms`, when it was reported; `message`, what was said, with the
secrets taken out. It is read strictly: every line is an event in its place, and the last
ends with a newline. An empty journal is no bytes.

Squint dropped a torn last line when it read a journal, because it appended to a file. A
journal here is published whole or not at all, so a torn line is damage and is not
forgiven. Squint's typed events (a turn sent, a tool called, a repair) are the judge
loop's, and are on `docs/carry-over.md` with it.

### A failed run

Its record has the same thirteen fields. `status` is `error`, `error` holds the type and
the message, and `outputs` is empty: a record with an output and a status other than
`completed` is refused on reading. Its diagnostics are listed as a completed run's are. A
run that found its input invalid is the same with `invalid` and its reason; a cancelled
run has neither.

### Running an action, and writing its run

The code is in `crates/whizbang-core/src/contract/` (`engine.rs`, `registry.rs`,
`context.rs`, `journal.rs`); the tests are in
`crates/whizbang-core/tests/it/contract/execute.rs` and `crates/whizbang/tests/it/runs.rs`.

**An action runs.** `Action::run` is handed the prepared call and a `Context`, and returns
when the action is over: `Produced`, or a `Failure`. A `Failure` is an error, with a type
and a message, or an invalid input, with the reason. `Produced` holds the artifacts the
action made, each at an output port: handing one back commits nothing, and the executor
commits them all in the step that ends the run (ADR 0008).
An action that does not define `run`, as a fixture that only describes itself, fails with
the type `not_runnable`.

**Two executors.** `Engine::new` is given a read of a store; it prepares calls and
refuses to run one (`Refusal::ReadOnly`), because it was given no way to write.
`Engine::over` is given a store opened to write, which makes its process the store's one
writer for as long as the executor lives; it reads that store and writes its runs to it.
Since task K1 of plan m4 both are a test's alone, and every build has the same two under
a source of the config, `Engine::reading` and `Engine::writing` (ADR 0015, "One snapshot
of the config").

**What `submit` does, in order.** `Executor::request`, which takes a call that may carry
a request id, first looks the id up (ADR 0007), and then does the same.

1. Prepares the call. A refusal, or a call that is not ready, is answered as ADR 0004
   says: there is no run and nothing is written.
2. Notes the time, names the run, and admits it: one publication of the store makes the
   run (`Publication::create_run`) with its admission, and the record of the request's
   id when it has one (ADR 0007, "Admission"). The store refuses a publication that
   makes a run it already holds, looking inside its publishing step; the executor then
   names the run again and publishes again, up to eight namings, after which the refusal
   is handed back as the store's failure. From here there is a run, durably.
3. Runs the action, with a context of its own.
4. Makes the outcome: completed, with the outputs the action handed back once they were
   held to the ports the call returns (ADR 0008); error, which is also how a panic in
   the action and a refusal of what it handed back end; or invalid. The secrets are taken
   out of an error's type and message and of an invalid run's reason here, so what is
   handed back holds none, as what is written holds none.
5. Publishes the end, in one publication that adds to the run and says the run must be
   there (`Publication::close_run`): the journal under `journal`, each diagnostic the
   action wrote under `diagnostics/<name>`, and the record under `record`, each as a
   diagnostic reference of the run; and, for a run that completed, each output twice,
   as a committed output: among the run's names, under `outputs/<port>/<n>`, and under
   its artifact's name outside runs (ADR 0008, "The commit step").
6. Answers with the run's id and its outcome, after that publication is durable.

So a run is in the store in one of two states, each whole: admitted, with its admission
alone, or ended, with everything; and a run that was reported survives a loss of power.
When the store fails in step 2 before the admission is visible, there is no run. When it
fails in step 5, `submit` answers with the store's failure (ADR 0004's
`CallError::Store`), not with a finished run, and the run stays as it was admitted. The
store's own exception (`Unacknowledged`) applies to each publication: it became visible
and its last sync failed, and then the run is admitted, or ended, and was not reported.

**A run's id** is the time it started, in milliseconds since the Unix epoch, a hyphen, and
a count: `1794519513123-1`. The count is the process's, one for every executor in it, so
two executors over one store never make the same id from the same time; and it goes up
past any id the store holds when the run is named. It is a `RunId` (ADR 0004) by
construction. Runs that started at different milliseconds sort, by id, in the order they
started, while the time has as many digits; within one millisecond the count is compared
as text, so `-10` comes before `-9`.

**One id, one run, held by the store.** That an id is free when a run is named does not
make it free when the run is admitted: anything that writes the store can publish a run
between the two. So it is not left to the naming. Adding names to a run
(`Publication::put_in`) and making a run (`Publication::create_run`) are two operations
of the store; a publication that makes a run is refused with `RunExists`, and publishes
nothing, when the generation it would be published onto holds that run. Two runs are
never merged under one id, whoever named them. And a run that was deleted while it
executed is not made again by its end: that publication is refused with `NoSuchRun`.

**What an action is handed.** The run's cancellation signal, and its deadline when its
request came with one (ADR 0008, "Cancellation"); an event sink, which is the run's
journal; an empty allowance; the store as it was when the run's admission began; a
handle on each backend the executor was given, bound to that signal and that deadline;
an executor that refused every call, until calls nested (ADR 0008, "Nested calls": it
now admits a call under the run, and the allowance holds what was reserved); and a
place for diagnostics.

**Diagnostics.** `Context::diagnostics` takes bytes under a name: a lower-case letter or a
digit, then lower-case letters, digits, `_`, `-` or `.`, 64 characters at most, written
once in a run, and not starting with `exchange-`: those names are the executor's, for
the exchanges with a judge (ADR 0009). A run's action writes 1,024 at most
(`DIAGNOSTICS_LIMIT`; ADR 0008, "What a call and a run may hold"). The content has the
secrets taken out before it is kept, whatever its encoding; bytes that are a file of a
format of their own, a picture or an artifact's canonical file, are written with
`write_exact` instead, which keeps them as they were given or, when they hold a
secret, refuses and keeps nothing (ADR 0009, "Evidence"). The name is a key in the store, written as it is in the generation file and in
the record: a name that redaction would change, because it is or holds a secret, is
refused, and the refusal does not show it. No other name of a run comes from outside the
build: a port and an argument are named by the action's descriptor, a call that names
any other is refused before a run exists, and the run's id is made by the executor. A progress event's message has the secrets taken out when it is
reported. Both are held in memory until the run ends, and are then stored as step 5 says.

**The time** comes from a clock the executor is built with (`Clock`), so that a test can
fix it and the record of a run can be compared with bytes written by hand.

**The binary.** `whizbang runs list --store <dir>` lists each run with its status, its
action, when it started and how long it took; `whizbang runs show <run> --store <dir>`
shows one record for a person, every group, the empty ones said to be empty; `--json`
prints the record as it is stored, and `--diagnostic <name>` what the run holds under one
name, which is any diagnostic name of the run and also `record`, as the bytes that are
stored: they are not escaped, and the help says so. A reader that stops reading, as
`head` does, is not an error: the command says nothing and exits 0. Both read only. Neither holds a run's id to the rule of a `RunId`: a
run is looked up under whatever the store has it under, and everything read from a store
is printed escaped, except the bytes asked for with `--json` and `--diagnostic`. `list`
prints an id with a control character escaped, in a form no shell gives back, and cuts
one over 64 characters, so `show` takes a run as `list` prints it as well as by its id.
An id always means its own run; a text that is no run's id is taken as `list` prints a
run, when it prints exactly one so. Two cases are refused, with exit code 1, and
nothing is chosen: a text that is one run's id and also how `list` prints another run,
where the complaint names both; and a text that is no id and is how `list` prints
several. `store delete` finds each run through the same function, so the run that was
shown is the run that is deleted, and one text that could mean two deletes nothing
(`runs::every_listed_run_can_be_shown_from_its_listed_line`,
`store::delete_means_the_run_that_show_means_and_refuses_a_text_that_could_mean_two`).
A run
that was admitted and has not ended is listed and shown as such, from its admission (ADR
0007); one with no record and no admission, or with a record this build does not read,
is listed with the reason. No
command of the binary runs an action yet; the tests run `echo` through the executor the
binary builds (`wiring::runner`). (Since then `whizbang rascal grow` runs one: ADR
0008, "The first door".)

**What is not built, and what follows from that.**

- Admission is built (ADR 0007): a run is recorded durably when it is assigned, and
  a process that dies while an action runs leaves the run, admitted. It leaves no
  journal and no diagnostic: those are durable only when the run ends, and cannot be
  read while it executes.
- `submit` returns only when the run is over; `start` does not wait, and a run's status
  is read, and the run cancelled, while it executes (ADR 0008).
- A refusal inside a run was not recorded when this was written. It is since nested
  calls were built: `outcome.refusals` of `run/2` (ADR 0008, "Nested calls").
- Diagnostics are held in memory, without a bound, until the run ends.

### The origin does not name the run or the models

`docs/carry-over.md` asked whether an artifact's origin (ADR 0002) should name the run
that made the artifact and the models the run used, as a new version of the origin. It
does not; the run record alone holds them.

- An artifact's identity does not cover its origin, and a store holds one file for one
  identity. The same artifact made by two runs is one artifact with one stored origin,
  which could name one of the runs at most, and which one would depend on which was
  published first. The run record has no such limit: each run's record lists the outputs
  it committed, by identity, so "which runs made this artifact" is a query over records,
  and answers with all of them.
- The models are a property of a run's requests, with a device and whether the answer
  came from a cache. That is the `models` group of the record.
- A new version of the origin changes the bytes of every canonical file.

What the origin keeps is what ADR 0002 gave it: each step's action, version, arguments and
inputs. "Every artifact records what produced it" (the spec's invariant) holds by that.

### run/6

Added with plan m4 (`docs/plans/archive/m4-the-loop-and-a-release.md`), task K1, item 4, written
whole so that the version changes once: the tasks after it (K2, L1, L2) fill these groups
and add no field. `run/6` is `run/5` (ADR 0033) with four groups after `diagnostics`, each
written only where the run has it, and one of them at least. Its schema is
`crates/whizbang-core/schemas/run-6.json`.

- `plan`: the plan of the call, for an action that planned it (ADR 0004, "A call's
  plan"): `sends`, each a capability and its requests; `attempts`, the attempts asked and
  allowed and whether each is checked, or null; `why`, or null.
- `started`: where a recipe's run started (ADR 0033, "A run from a step"): `from`, the
  step, and `given`, each artifact given in place of an output of a step that did not
  run: the step, the port, the type and the identity.
- `findings`: what is kept of the findings the run handed back (ADR 0035, "Findings"):
  the `decision` they carry, whether they were `complete` and what was `left_out`;
  `counts`, how many findings cite each obligation with each disposition and confidence,
  in the order of those three, a finding that cites two obligations counted under each;
  and `places`. Only of a run that completed. The findings themselves are handed to the
  caller and are not in the record.
- `attempts`: a loop's attempts. `list`: for each its number, from 1 and in order; the
  `runs` it made, in order; its `verdict`, or in `unchecked` the reason there is none,
  one of the two and never both; `changed`, what the retry changed to make it (`wider`
  with the pixels of the wider `grow`, or `located` with the crops cut and the mask each
  gave or null), null for the first; and `settled_micros`, what its requests settled.
  Then `kept`, the number of the attempt kept, or null, and `ended`, why the attempts
  ended, in one line. An action notes them as it goes (`RunFacts::attempt`,
  `RunFacts::attempts_ended`), so they are in the record whatever the run's outcome; a
  note that a record would not hold is answered no and not taken. One thing depends on
  the outcome: `kept` is null in the record of a run that did not complete, whatever the
  run noted, because such a run committed nothing (plan m4, task L2).

A plan's reason has the executor's secrets taken out as every text has; one that the
redaction made longer than a reason may be is cut, and the plan is kept. The reader's
sentence for a field it does not know names the first field it expected and how many
more there are, so that it stays within what a refusal quotes.

**The oldest version that holds all of it**, as since `run/5`: a record that has none of
the four is written as `run/5` or `run/4` as before, byte for byte. So this build reads
`run/6`, `run/5`, `run/4`, `run/3` and `run/2`; a store written before it reads as it
did, nothing in one is migrated, and the store's own format does not change. A build
before this one refuses a `run/6` record as another version, and reads every other run of
the same store.

Tests: `record::run_6_holds_a_plan_a_start_findings_and_a_loops_attempts`,
`record::run_6_reads_a_record_of_run_5`.

### run/8

Added with plan mE (`docs/plans/mE-evidence-and-edit-quality.md`), task L1, item 1. A
loop's attempts said why they ended in a sentence alone, and `runs stats` counted the
sentences with each number taken out: a sentence reworded split a count, and one that
carried a backend's words made a row of its own. `run/8` is `run/7` (ADR 0048) whose
`attempts` hold one more field after `ended`: `reason`, why the attempts ended as one word
of a closed set, `passed`, `findings_cut_short`, `damaged_something_preserved`,
`nothing_says_it_remains`, `last_attempt_of_the_plan`, `wider_mask_already_used`,
`mask_is_the_one_before`, `one_unchecked_pass`, `check_could_not_run`, `budget_ran_out`,
`deadline_passed` or `retry_could_not_be_made` (`record::AttemptsEnded`). The sentence is
kept beside it. The words are those `whizbang eval loop score` and
`scripts/loop-evidence.py` read an older record's sentences as, so a count by word and a
count by sentence agree. Its schema is `crates/whizbang-core/schemas/run-8.json`.

A loop says the word with its sentence (`RunFacts::attempts_ended_as`), and only a loop that
said it has one: a record holds `reason` in `run/8` alone, and a `run/8` record holds it.
A loop stopped before it said why its attempts ended has no word, and its record is
written as before, with the sentence of `ATTEMPTS_NOT_ENDED`. The rule of the versions
before it holds: a record without the word is written in the oldest version that holds
all of it, byte for byte as before, so this build reads `run/8` and every version before
it, and a store written before it reads as it did. A build before this one refuses a
`run/8` record as another version, and reads every other run of the same store.
`runs stats` counts a `run/8` record by its word and an older one by the word its sentence
reads as (`loop_score::reason_of`), or by the sentence where it reads as none. An offline
replay compares the word only where the original holds one, so a loop run recorded
before `run/8` replays as reproduced
(`record::a_loop_run_recorded_before_run_8_replays_as_reproduced`; ADR 0049).

Test: `record::run_8_holds_why_a_loops_attempts_ended_as_a_word_and_older_records_read_as_they_did`.

### run/9

Added with plan mU (`docs/plans/archive/mU-build.md`), task B0c, items 5 and 5a (D-02). A run that
continued another, from where it stopped, failed or was cancelled, said so nowhere but in
the identities of what it was given, which two runs that made identical artifacts share;
and a check sent from a removal took its job from that run, and its record kept the job
and not where it came from. `run/9` is `run/8` with two groups more after `replayed`,
each written only where the run has it, and a `run/9` record holds one of them at least:

- `continued`: `{run, step, case}`, the run this run continues, the step it ended at (the
  one its `until` named, or the one that failed or was cancelled) and how, `stopped`,
  `failed` or `cancelled` (`record::Continued`). It names the immediate source only: a
  continuation of a continuation names the run it continued, and no run before it.
- `job_of`: where a check took its job from, exactly one of `{run}`, `{example}` (a saved
  example's id, 16 lower-case hex digits) or `{bundle, step}` (a bundle's digest and a
  step it has) (`record::JobSource`).

Both are set at admission from what the door checked, never read back from identities: the
playground host holds a start that `continues` a run to that run's record before anything
is admitted (ADR 0041, its milestone U rows), and reads a check's job from the source it names
when it makes the call. Each is part of the request's fingerprint (`Request::continuing`,
`Request::job_from`, kind `provenance/1`), so the same call continuing another run, or
taking its job from another source, is another request. The executor notes them for the
run a request makes, and for no run that run calls (`RunFacts::continued`,
`RunFacts::job_of`). A run a dead process left has neither: its record is made from its
admission, which does not hold them, as it does not hold `replayed`. A record still over
its limit with no output in it, which leaves out what was noted of the run (ADR 0013),
keeps both, and keeps what a stopped run asks to be held outside runs for its
continuation, which no record lists (`Facts::without_what_was_noted`). Its schema is
`crates/whizbang-core/schemas/run-9.json`.

The rule of the versions before it holds: a record with neither is written in the oldest
version that holds all of it, byte for byte as before, so this build reads `run/9` and
every version before it, and a store written before it reads as it did; a `run/8` or older
check has no `job_of`, and whoever shows it treats its job as given. Once the run or source
a record names is deleted, the record still names it, and the playground's record route
says `gone: true` beside it; the check's own job, held in its call, is unchanged.

**Rolling back.** A build before this one refuses a `run/9` record as another version, and
reads every other run of the same store. So a revert of task B0c keeps the reader of
`run/9` and drops its writer and the host's route field: a store may hold `run/9` records
by then, and every one stays readable.

Tests: `record::run_9_reads_and_writes_continued_and_job_of_and_run_8_still_reads`,
`play_resume::a_checks_job_of_is_recorded_and_part_of_its_fingerprint`,
`play_resume::provenance_survives_a_reopen_and_says_gone_once_the_source_is_deleted`,
`facts::a_record_over_the_limit_without_its_outputs_still_says_the_run_it_continues_and_its_job`.

## Consequences

- Whatever lists, shows, counts or exports runs reads one shape. An export of one JSON
  object per line (the spec's `runs export`) can write the stored bytes as they are.
- Filling the empty lists changes the version: once, to `run/2`, for all that the
  tasks of checkpoint 1A fill, and once for each fill after the store is kept ("When a
  store starts being kept", above). Reading then has to choose: read both versions, or
  refuse the old one. Before a store is kept, refusing is free.
- The schema and the types can drift apart where no test compares them. The tests compare
  them on hand-written records, on records made from a prepared call and an outcome, on
  every list that must be empty, and on the records the executor writes.
- Redaction is only as good as the list of secrets the executor is given
  (`Engine::with_secrets`). There is no config yet and nothing reads a key, so the binary
  gives none. (Since checkpoint 1B it gives the values its config's env file holds:
  ADR 0011, "The source over both files"; ADR 0015, "The binary wired".)
- A record is read whole and written again to be compared, on every read.
- Reversing this costs every stored record. A change to the fields is a new version.

What this record does not decide, and the code does not do: admission, which is ADR
0007's; an action's outputs with their commit step, nested calls and cancellation, which
are ADR 0008's; how a run that takes long
is scheduled and watched; the elements of the empty lists; `runs stats` and `runs export`,
which are milestone 2's (`SPEC.md` section 16); labels for evaluation runs; whether a diagnostic body is cut short (squint cut a
long body and recorded its full digest; that is on `docs/carry-over.md` with the judge
loop).

## Alternatives

- **Define the elements of every group now,** from the spec's table (a model's backend,
  version, device and cache flag; a reservation's amounts). Turned down: nothing would
  write them, so nothing would test them, and the capability interfaces and the ledger
  would have to fit shapes chosen before they existed.
- **Leave out the groups nothing fills.** Turned down: the spec says nothing in the record
  is optional, and a reader should not have to tell "none" from "not recorded".
- **Hash the record as ADR 0001 hashes an identity,** in a binary encoding. Turned down:
  the record is read by people and by tools outside whizbang, and nothing is addressed by
  a record's identity.
- **Keep the record outside any run,** where no command removes it. Turned down: the spec
  says records are removed by the store's delete and prune commands. Request-id and spend
  records are the ones that outlive a run.
- **Store the record as an output.** Turned down: an output is what another action may
  take as an input.
- **A journal file appended to and synced event by event,** as squint's was. Turned down:
  the store has one way in, and a file written beside it would be a second owner of
  durable state, outside the writer lock and outside prune.
- **A new version of the origin that names the run and the models.** Turned down above.
- **A schema library in the build.** Turned down: one schema, a few keywords, and the
  check is wanted in tests only.
