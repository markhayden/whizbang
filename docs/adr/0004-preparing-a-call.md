# 0004. Preparing a call: what a call may hold, what prepare sees, and what it is bound to

Status: accepted
Date: 2026-11-12
Amended: 2026-11-12, inside checkpoint 1A, after the review of the code that came with it.
Corrected: what the decision on derivations guarantees (a mask made by hand on a
derivation's binding is the same artifact as the rebound one, so "a mask names another
image only through a rebind" was untrue, and closing `Derivation::stated` cannot make
prepare refuse it); "No side effects", which said prepare locks nothing (each input read
shares the current generation's file) and that the type holds `Backends` to asking nothing
(the trait's shape does, and an implementor could do otherwise); where the run id's rule
had been left open (a code comment and a line of the plan, not `docs/carry-over.md`).
Added: the fingerprint's tags and orders stated exactly, and a second fixed vector; a
refused input as a typed fault, and a failure of the store kept apart from a refusal, with
no path in its text; negative zero prepared as zero; that the same artifact may be given
more than once; that a refused run id is echoed up to 64 characters; that stored run ids
are not held to the run id's rule.
Amended: 2026-11-12, after the review of the amendment above. Added: what a diagnostic
reference does to a call, under a run's names and under an artifact's own; that the
reason left out of a store failure is not left out of a refused input, which can pass on
a decoder's sentence; that neither `{:?}` nor an error's chain of causes shows a path.
Changed: "the same call may be answered once the store is sound" did not hold for a
diagnostic at an artifact's name.
Amended: 2026-11-12, with ADR 0005, which runs an action. Changed: `submit` no longer
refuses a ready call with `NothingRunsYet`; an executor built over a read of a store
refuses it with `ReadOnly`, and one built over a store opened to write runs it. The types
an executing action is handed are now used, and `Context` has a place for diagnostics.
Amended: 2026-11-12, with ADR 0006, which resolves a backend. Changed: `Backends`'s one
question also takes the call's choice of backend, and prepare hands it none until a
descriptor says which argument is the choice; the consequence that said the
fingerprint's kind would change when `Backends` gained the choice, which it does not.
Amended: 2026-11-12, with the second part of ADR 0006. Changed: prepare hands
`Backends` the choice a call names, where the descriptor says which argument that is;
the handles are the capability interfaces' and can be made; the count of zero requests
on the capabilities is shown, and the ledger's half of that test still waits. The
fingerprint stays `prepared/1`: no field was added and none changed its encoding, which
the two fixed vectors show by being as they were; and a choice still changes the
fingerprint, by the argument that holds it and by the model it resolves to
(`prepare::the_backend_a_choice_resolves_to_is_part_of_what_a_preparation_saw`).
Amended: 2026-11-12, with the last part of ADR 0006, which took the decision this record
left to task A8. Changed: "Who may state a derivation". `Derivation::stated` is closed,
a derivation is made only by `Derivation::checked`, and the trust boundary for prepare
is the maker's statement; the prepare test of a moved mask is rewritten with
`Mask::from_core` under a new name.
Amended: 2026-11-12, with ADR 0007, which looks a request id up and admits a run.
Changed: the executor has a third method, `request`, and the look for a request id is
built; a `CallError` has a third kind, a record of a request that this build does not
read; a read of the store can also give a record the executor wrote.
Amended: 2026-11-12, with the second part of ADR 0007. Changed: prepare returns an
estimate, which is not in the fingerprint; `Backends` has a second question, the bound;
the config's digest is read each time a call is prepared; and comparing a preparation
with the call prepared again is done, at admission.
Amended: 2026-11-12, with the last part of ADR 0007. Changed: the bound a backend
states is an `Estimate`, not a bare number; that prepare reserves nothing is shown
against a ledger that counts.
Amended: 2026-11-13, at the exit check of checkpoint 1A (task A12). Added, in "What
prepare does, in order": the two bounds on what a call may hold, its texts and its
inputs, which ADR 0008 decides.
Spec: section 3, "The execution contract", "Identities" and "Storage"; section 6,
"Readiness"
Amended: 2026-11-15, at the exit check of checkpoint 1B (task Z1): notes after sentences
that said something was still to come; no decision changed.
Amended: 2026-11-18, with task Q1 of checkpoint 1D. Added, in step 6 and in "Conditions
on a value are not added": the features a need asks of its backend may include one that
the value of an argument names (ADR 0003, "A feature a call chooses"), worked out here and
so again at admission. Which capabilities a call needs still follows from names alone.
Amended: 2026-11-19, with task K1 of plan m4. Added: "A call's plan": an action that
plans states, while its call is prepared, the requests of each capability, a loop's
attempts and whether it checks; the plan decides the needs and the estimate, is in the
fingerprint (`prepared/2`), and is held at admission (`Stale::Plan`). A call whose action
plans nothing is prepared as before.

## Context

`SPEC.md` section 3 says of prepare: it resolves a call's artifact bindings and returns
readiness for these exact arguments; it has no side effects and never spends; its result is
bound to the digests of the inputs, the config and the model identities it saw. Admission
(task A6 of the plan for checkpoint 1A) revalidates a prepared call against those digests
and refuses a stale one. Section 6 gives prepare the question "can this exact call run
now?", answered without a network.

Three questions were open for this task. The first and the third were on
`docs/carry-over.md`; the second was a comment in the store's code and a line of the plan:

- **Who vouches for a derivation.** `Mask::rebind` (ADR 0002) checks a derivation's
  statement and trusts that it is true. `Derivation::stated` is open to any caller, so a
  mask can be moved onto an unrelated image of the same size. ADR 0002 left the gate to
  "the executor or the fill composite", and asked this task to decide the way round it: a
  mask made directly on a hand-made binding, by `Mask::from_core` or by a file brought in
  with `whizbang store import`, never meets a derivation at all.
- **The run id's rule.** The store refuses an empty id and one with a control character
  (`Publication::put_in`), and says the task that makes runs may ask for more.
- **Whether a condition on an argument's value is needed** for prepare (ADR 0003 has
  conditions on whether an argument is given, and no others).

What exists to prepare against: the store (ADR 0002's artifacts in it), and nothing else.
There is no config type, no backend, no ledger and no code that executes an action.

## Decision

The code is in `crates/whizbang-core/src/contract/` (`call.rs`, `prepare.rs`, `engine.rs`,
`run.rs`, `context.rs`); the tests that hold it to this record are in
`crates/whizbang-core/tests/it/contract/prepare.rs` and `run.rs`.

### A call

A `Call` holds an action's name, values for arguments by name, and for each input port a
list of artifact identities. It holds nothing else: no artifact, no binding, no
derivation. An input is something the store already holds.

### What prepare does, in order

1. Finds the action in the registry. An unknown name is refused.
2. Checks the arguments against the descriptor (ADR 0003): none that is not declared, every
   required one, each a value its type accepts. An argument left out takes its default; one
   left out with no default has no value. The texts of one call are 64 KiB together at
   most (ADR 0008, "What a call and a run may hold").
3. Checks the inputs: no port that is not declared, at each port as many artifacts as
   it takes, and 1,024 over all the ports at most (the same section).
4. Reads each input from the store as the type its port takes. One the store does not
   hold, and one it holds as another type, is refused; so a rendering is refused where a
   mask is required, here as everywhere. So is content stored under an artifact's name
   that is not that artifact.
5. Where a port says its artifact belongs to the image at another port, checks that it
   does: the same canonical pixels in the same space. A mask on another image of the same
   size is refused, and so is any artifact whose image has those pixels under another
   space.
6. Asks, for each capability the call needs (`needs_for`, from the names of the arguments
   given), which model would answer it with the features needed, for the backend the
   call chose or for the default when it chose none (ADR 0006, "How a call names its
   choice").

It answers with a `PreparedCall`: the action and its version, every argument that has a
value, every input, each need with the model that would answer or none, the output ports
that return something for this call, and readiness. Readiness is `Ready`, or `NotReady`
with each need that nothing answers and why. A call that is not ready is still prepared:
that it cannot run now is the answer, not a failure to answer.

A `Refusal` is what comes back instead when the call is not one the descriptor allows, or
an input is not what its port takes. A refusal is not an outcome: no run exists.

A refused input says which case it is as a type, not only as a sentence: the port, the
type the port takes, the artifact's identity, and an `InputFault`, one of `Missing`,
`WrongType`, `WrongImage` and `NotTheArtifact`. A door can tell them apart without reading
the text.

**A failure of the store is not a refusal.** Every method of the executor answers with a
`CallError`: `Refused`, with the refusal, or `Store`, with a `StoreFailure`. (A third
kind, `Record`, is ADR 0007's: a record of a request that this build does not read. It
is met only where a request id is looked up.) The store
failing is not a judgement of the call. There are three kinds:

- content that a generation names and that is missing or damaged;
- a file that cannot be read, or a generation file that is not one;
- a diagnostic reference under an artifact's own name, outside runs, which the store
  refuses to read as an output. No publication makes such a reference; a generation file
  that other hands wrote can hold one.

For the first two, the same call may be answered once the store is sound. Not for the
third: it stays refused until the reference is one of an output.

**A diagnostic is never an input, wherever it is held.** An artifact is looked for among
the names outside runs. A run's diagnostics are among the run's names, so an identity
that a run holds only as a diagnostic is not in the store as an artifact, and a call that
gives it is refused with `Missing`, like any identity the store does not hold. That is
the case a tool will meet when it is handed something an earlier run kept as evidence.

**No path in what is said.** The text of a `StoreFailure` and of every refusal holds no
path. In a `StoreFailure`, a file of the store is named by its last part, which for
stored content is its digest, and the reason a file was found damaged is left out, since
it can quote the file. What `{:?}` prints of a `CallError` holds no path either. The
store's own error, with its paths, is kept for whoever runs the store and is had by name
(`StoreFailure::cause`); it is not the error's source, and a `CallError` has no source,
so a chain of causes printed for a caller neither reaches a path nor says a refusal
twice.

That a reason is left out holds for a store failure only. A refused input of the kind
`NotTheArtifact` passes on the sentence of whatever read the content: for an image, the
PNG or JPEG decoder's own, which can quote a chunk's four type bytes, escaped, and
checksum values. It quotes bytes of the content, never a place on the machine, and is
kept, because it is what tells one broken file from another.

**The same artifact may be given more than once.** Prepare holds a call to its
descriptor: the type at each port, how many, and which image each belongs to. It does not
ask whether the artifacts differ. The same image twice at a port that takes several, and
the image of one port given again at another, are accepted, listed as they were given and
counted each in the fingerprint. Whether a repeat makes sense is for the action to say
when it runs.

### No side effects, by what prepare is given

Prepare is given two things. Through neither can it make a durable change.

- **A read of the store** (`artifact::Contents`: the current generation and the content of
  an entry; and, since ADR 0007, the content of an entry of either kind, which prepare
  does not use and the look for a request id does). It has no way to write, and it takes no part in the writer lock. It is not
  free of locks: each input read asks for the current generation, and a reader then
  shares that generation's file: a shared advisory lock (`flock`; the store's module
  `fs`), which can wait behind a prune that holds the file alone for the moment it takes
  to remove it. The executor's reader keeps the share until its next snapshot or
  until it is dropped, so that a prune leaves the generation it last read and what that
  names. Nothing durable changes by it. The empty generation has no file and is not
  shared.
- **`Backends`**, two questions. What would using this capability cost at most with
  this model (ADR 0007, "The estimate")? And: which model would answer this capability, for a call
  that chose this backend or chose none, with these features? It is meant to be answered
  from what is configured (ADR 0006, "Resolution").

The tests hold the first on a file system that records every change: preparing calls that
are ready, not ready and refused creates, writes, syncs, renames and removes nothing,
takes no lock file, and leaves every file's bytes as they were. Sharing a file is not one
of the changes that file system records.

The second is held by the shape of the `Backends` trait and no further: its one method
is handed a capability, a choice and features, and is handed neither a request nor a
ledger. An
implementor could still do anything inside `resolve`; nothing checks that it sends
nothing. A count of zero requests on the capabilities themselves is shown against task
A8's fakes (`prepare::prepare_sends_no_capability_request`). A count of zero reservations
is shown against the fake ledger of ADR 0007, which the executor under test holds
(`prepare::prepare_makes_no_reservation`).

### Bound to what it saw

A `PreparedCall` carries a fingerprint, kind `prepared/1`, hashed in the encoding ADR 0001
gives every identity: `whizbang:`, the kind, a zero byte, then the fields. A field is a
tag and a value: `b`, a length as eight bytes and that many bytes; `u`, eight bytes;
`f`, a double; `d`, a digest. The fields, in order:

1. the action's name (`b`) and its version (`b`);
2. the count of arguments that have a value (`u`); then each, in the order the descriptor
   declares its arguments, as its name (`b`) and its value. An argument has a value when
   the call gave one or the descriptor has a default; one with neither is not counted and
   not written. A value is its kind (`u`: 0 a number, 1 a whole number, 2 a boolean, 3 a
   text) and then itself: a number as `f`, with negative zero as zero; a whole number as
   `u` holding the eight bytes of its two's complement; a boolean as `u` 0 or 1; a text,
   and a choice, which is a text, as `b`;
3. the count of inputs (`u`); then each as its port's name (`b`) and its identity (`d`).
   Inputs are in the order the descriptor declares its ports, and within one port in the
   order the call gave them. That order is significant: the same artifacts at one port
   the other way round are another preparation;
4. the config's digest (`d`);
5. the count of needs (`u`); then each, in the order the descriptor declares them, as the
   capability's name (`b`: `segment`, `fill` or `judge`), the count of its features (`u`)
   and each feature (`b`) in the order the descriptor declares them, and then `u` 1 and
   the backend (`b`), the model (`b`) and the version (`b`) of the model that would
   answer, or `u` 0 where none would.

Every name, port, feature and part of a model's identity is the `b` of its UTF-8 bytes,
and a text is hashed as it was given: nothing is normalised, so one word composed (NFC)
and decomposed (NFD) is two values and two preparations.

Two tests pin a fingerprint each. The first has one argument, by default. The second has
a value of each kind, an argument with no value, inputs at two ports, and two needs with
features, one answered and one not; its digest was computed by a script written from this
text and ADR 0001's, apart from the code, which is not kept in the repository.

A prepared argument that is a number holds zero where the call gave negative zero, so
what is bound and what an action is handed do not differ by a sign.

- An input's identity is the digest of its content (ADR 0002), so the fingerprint is
  bound to the inputs' digests without reading them twice.
- Arguments enter after defaults are applied, so a default given by hand and the same
  default left out are one preparation.
- A need that nothing answers is hashed as such, so ready and not ready are two
  preparations.

Preparing the same call again and comparing is how a stale preparation is found. It is
done at admission, part by part, so that the refusal says what differs (ADR 0007, "A
preparation handed to admission").

The config's digest is read each time a call is prepared (`ConfigSource`). An executor
built with a digest has that one config for as long as it lives. The binary gave the
digest of no bytes while there was no config; since task W1 of checkpoint 1B its
executor asks a source of snapshots, and a command that names no config is under the
empty config, whose digest it records (ADR 0011, "The digest"; ADR 0015, "The binary
wired").

### Who may state a derivation

The composite does, by checking the two pictures; no caller can, and since the last
part of ADR 0006 no other code can either.

- **A call has no place for one.** Nothing that arrives through a door can state a
  derivation or ask for a rebind. A mask given as an input is used on the image at the
  port it belongs to, or refused (step 5).
- **`Derivation::stated` is closed.** It stayed open to code while nothing else made a
  derivation. The fill composite now does (ADR 0006), through `Derivation::checked`,
  which sees both pictures and refuses unless every protected pixel and every pixel
  outside the support is the original; nothing outside the derivation's module can
  state one from a binding alone. A mask can still be made by hand on a binding that
  places one image onto another, and prepare accepts it on the first; a test pins this
  (`prepare::a_mask_made_by_hand_on_an_image_placed_onto_another_is_taken_at_its_makers_word`).
  The test ADR 0002 named, of a derivation taken at its word, is replaced by the refusal
  (`rebind::a_derivation_is_made_only_of_two_pictures_that_differ_inside_a_mask_alone`).
- **A mask made by hand is the statement of whoever made it.** A mask made directly on an
  image, by `Mask::from_core` or as a file brought in with `whizbang store import`, is
  accepted on that image, and its origin says how it was made. Whizbang cannot tell a good
  mask from a bad one by its provenance, and does not try.
- **A rebound mask and a mask made by hand can be one artifact.** A derivation holds a
  binding and adds nothing to it, and an origin is not part of an identity. So a mask made
  with `Mask::from_core` directly on the binding that places a second image onto the first
  by the identity has the same identity as the first image's mask rebound through a
  derivation of the second from the first, and its origin has no `rebind` step. A test pins the equality
  (`prepare::a_mask_made_by_hand_on_a_derivations_binding_is_the_rebound_mask`), and
  prepare accepts either on the second image.

What holds, then, is this and no more: **a mask is used only on the image its binding's
source names.** It does not hold that a mask names a second image only through a rebind,
nor that its origin records one. Closing `Derivation::stated` closed one way of making
such a mask, in the API; it does not make prepare refuse the artifact. Two decisions were
open to task A8: the trust boundary is the maker's statement, and the prepare test is
rewritten with `Mask::from_core` and stays accepted; or prepare requires, for a mask
whose binding places its image onto another, a record the executor wrote itself, of the
composite and the derivation it checked, which a mask made by hand cannot have. ADR 0006
took the first ("Who vouches for a derivation"), and says why.

### The run id

A `RunId` is a lower-case letter or a digit, then lower-case letters, digits, `_` or `-`;
64 characters at most. So it is one path segment, one word on a command line and one part
of an address with nothing to escape, and two ids never differ by letter case alone.

It is enforced where a `RunId` is made (`RunId::parse`), and the executor, the only thing
that makes a run, names it with one. The store keeps its looser check as the floor: it is
the layer below, and its own tests publish under ids this rule refuses. Every `RunId` is
an id the store takes. How an id is minted is in ADR 0005.

A refusal shows what was refused escaped, and its first 64 characters at most, with its
length when it was longer.

The layering holds by convention. `Publication::put_in` is public and takes any id the
store's rule allows, and a generation file is not checked against either rule when it is
read. So an id read back from a store is not a `RunId` and is not trusted to be one; what
lists and shows runs must take stored ids as they are (`docs/carry-over.md`).

### The executor's interface, and the types around execution

`Executor` has three methods, and each answers with what it was asked for or a
`CallError`. `prepare` is the above. `submit` is the entry point for a call
that is to run, the one place a call comes in whatever door it came through; `request` is
the same entry point for a call that may carry a caller's request id, which is looked
up there before anything else (ADR 0007); then each prepares,
and refuses a call that is not ready. What happens to a ready call is ADR 0005's: an
executor that was given a store to write to runs it and writes its record; one that was
given only a read of a store refuses it with `ReadOnly`.

`Engine` is the implementation: a registry, the backends, a store and the config's
digest. The binary builds it in the functions its tests share
(`crates/whizbang/src/wiring.rs`), with no backends: `executor`, over a read of a store,
and `runner`, over a store opened to write.

The types an executing action is handed and hands back:

- `Context`: a cancellation signal, a deadline, an event sink for progress, a spend
  allowance, a read of the store, capability handles, the executor, and a place to write
  diagnostics. ADR 0005 says what each holds when an action runs today.
- `SegmentHandle`, `FillHandle`, `JudgeHandle`, and `Capabilities`, which offers each or
  none. The handles are the capability interfaces' (ADR 0006); the executor hands an
  action none of them yet. `Allowance` is empty, until there is a ledger. (Since then:
  an action is handed the handles of the backends its call resolved, ADR 0009, and
  an allowance is what its run may still spend, ADR 0016.)
- `Outcome`: completed with its committed outputs, cancelled, error with a type and a
  message, or invalid with a reason; and `Finished`, an outcome with its run's id. The
  executor makes the outcome; what an action hands back is `Produced` or a `Failure` (ADR
  0005).

### Conditions on a value are not added

Prepare needs none. One thing short of a condition is taken, with task Q1 of checkpoint
1D: the features a need asks of its backend may include the one an argument's value
names (`feature_from`; ADR 0003, "A feature a call chooses"). Step 6 asks the backend for
the features stated and that one (`Requirement::features_for`); the need, its features
and so the fingerprint hold it, and a backend that does not declare it leaves the call
not ready. Admission prepares the call again, so it is checked there too. Which
capabilities are needed is still decided from the names of the arguments given. Every action of checkpoint 1A (`echo`, `grow`, `view`, `check`) needs
the same capabilities whatever its arguments' values. Rascal's `remove_prompt` is the
known case that does not, and it goes with rascal's recipes to milestone 3
(`docs/carry-over.md`).

### A call's plan

Added with plan m4 (`docs/plans/archive/m4-the-loop-and-a-release.md`), task K1, item 1. A loop
needs what fixed needs cannot give: fewer attempts when the cap of one call covers fewer,
and to go on without a judge when none is ready. So an action may **plan**.

- **Who plans.** An action whose descriptor says so (`Draft::plans`; the description lists
  it as `plans: true`, version 10). Such a descriptor names no capability in two needs.
- **What it is shown** (`Planning`), while its call is prepared, after the arguments and
  inputs are checked and every need that applies by the arguments given is resolved: the
  call's arguments; each of those capabilities with whether a model answers it, the bound
  of one request to that model, and the requests the descriptor states; and the cap of one
  call of the config's snapshot (`spend.call_cap_usd`), when it sets one. It is given
  nothing to send with, to reserve with or to read the store with.
- **What it states** (`Plan`): for each capability it names, how many requests this call
  may send it, in place of what the descriptor states, none leaving the capability out;
  for a loop, how many attempts were asked, how many the plan allows and whether each is
  checked; and a reason, in one line of at most 200 characters. A capability it does not
  name stands as the descriptor states it. An action may also plan nothing for a call
  (`None`).
- **What the plan decides.** The needs and the estimate. A capability the plan leaves out
  is no need of the call: it is not among the needs, it is not missing when nothing
  answers it, and nothing is reserved for it. The bound of a need is the bound of one
  request times the plan's requests. A capability the plan keeps that nothing answers
  leaves the call not ready, as ever: that is how a caller who requires a check is told
  what is missing.
- **It is settled once.** The plan is part of the prepared call (`PreparedCall::plan`) and
  of its fingerprint. A call with a plan has a fingerprint of the kind `prepared/2`:
  everything of `prepared/1`, then the count of capabilities the plan names and each as
  its name and its requests; then 1 and the attempts asked, the attempts allowed and
  whether it checks, or 0; then 1 and the reason, or 0. A call with no plan is of
  `prepared/1`, byte for byte as before.
- **Admission holds it.** Admission prepares the call again, which asks the action again,
  and a preparation whose plan is not the one made now is refused as stale, with the
  reason `Stale::Plan`: a judge's key that has appeared or gone, a cap that changed. It
  is looked at after the call itself and before the needs, the inputs and the config,
  since the plan decides the needs. No plan is fitted at admission.
- **The run reads it.** The action is handed the prepared call, its plan in it, and does
  not work it out again. The run's record keeps it (`run/6`, ADR 0005).
- **A repeated request id** is answered before anything is prepared (ADR 0007), with the
  run its first admission made, whose record holds the plan that run had.
- **A plan that is none** (a capability that is no need of the call, or named twice; no
  attempt allowed, more allowed than asked, or more than 16; a reason that is not one
  line) refuses the call as invalid, naming the fault: it is the action's mistake, and
  nothing runs on it.
- **A panic while planning** is the action's fault too: it is caught where the action is
  asked, the call is refused as invalid, and nothing is undone, since preparing changes
  nothing.
- **The command's door** says a planned call's plan before the call runs, and sends the
  request with that preparation. A request whose id the store already holds is not told
  a plan beforehand: it is told the plan in its first run's record.
- **An action that plans nothing** is prepared exactly as before: the same needs,
  estimate, fingerprint and record.

Tests: `prepare::an_action_that_plans_is_prepared_with_the_needs_and_the_estimate_of_its_plan`,
`prepare::a_plan_fitted_to_the_call_cap_says_what_was_asked_and_what_it_allows`,
`prepare::a_capability_the_plan_leaves_out_is_not_resolved_and_nothing_is_reserved_for_it`,
`prepare::the_plan_is_in_the_fingerprint_of_the_prepared_call`,
`prepare::an_action_that_plans_nothing_is_prepared_as_before`,
`admit::a_preparation_whose_plan_would_now_differ_is_refused_as_stale`,
`admit::a_repeated_request_id_answers_with_the_run_and_the_plan_of_its_first_admission`,
`executor::an_action_is_handed_the_plan_it_was_prepared_with`.

## Consequences

- A door, the evaluation harness and a tool that calls another tool all need only a
  `Call` and an `Executor`.
- Prepare reads every input whole and decodes every image input, to check it as the store
  checks it. That costs time and memory in proportion to the inputs, on each preparation
  and again at admission.
- A call that names its filler or its segmenter is prepared against that choice.
  Resolution (an explicit choice, then the default) is ADR 0006's: `Backends` takes the
  choice, and prepare hands it the text of the argument the descriptor names. The
  fingerprint's kind does not change with it, as this record first said it would: a choice is an argument of the call, the model it resolves to is a
  need's, and both were hashed already, in an encoding that stays as it is.
- Every method of `Executor` returns when it has its answer. Section 3 wants execution
  asynchronous, with status and cancel answered while a run executes. How that is
  scheduled is not decided, and `submit`'s shape may change when it is; it is cheap to
  change while nothing runs.
- `Context` and `Outcome` are shapes read from section 3. One fake action, `echo`, uses
  them (ADR 0005); the proofs of checkpoint 1A may still change them, and the plan says a
  proof is never bent to fit.
- Closing `Derivation::stated` changed every test that stated one. The vector of a
  rebound mask did not change: a derivation holds a binding and adds nothing to it, and
  the vector is now made by hand on that binding. For the same reason closing it did not
  change what prepare accepts (above).

What this record does not decide: an estimate, admission, request ids and reservations,
which are ADR 0007's;
an action's commit step and cancellation. Executing an action, the run record and how a
run id is minted are ADR 0005's.

## Alternatives

- **Close `Derivation::stated` now.** Turned down: with the composite not built there
  would be no derivation at all, and the rebind's own tests and vectors need one. It
  closes with the composite.
- **Accept a rebind when the new image's origin names the mask's image as an input,** as
  the carry-over row offered. Turned down: an origin travels in a file and is not part of
  an identity, so it is as easy to state as the derivation is. Only the pixels, or a
  record the executor wrote itself, vouch for anything.
- **Refuse a mask made by hand, or one that was imported.** Turned down: a fixture is one,
  and so is every mask a person draws. Nothing in a mask's planes says it was copied from
  another image's mask.
- **Tighten the store's rule for a run id.** Turned down: the store is the layer below
  the contract and is tested on its own terms; the narrower rule belongs to what makes
  runs.
- **Bind a preparation to the store's generation number.** Turned down: any publication
  would make every preparation stale. The inputs' identities are what the call depends on.
- **Let an action add its own check to prepare.** Turned down until one needs it: what
  prepare does today is the same for every action, and is read from the descriptor.
