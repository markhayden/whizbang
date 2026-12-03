# 0008. Executing a call: one commit step for outputs and the completed status

Status: accepted. Changed by ADR 0016, from the second pull request of its task on: an
allowance holds a signed balance, is debited before a request, is given back to, and
is in debt where an overrun put it
Date: 2026-11-12
Amended: 2026-11-12, with the second pull request of task A7. Added: "Status, waiting,
and a run that was started", which is built. Changed: the paragraph that says which part
builds what; what this record does not decide yet.
Amended: 2026-11-13, in the same pull request, after its review. Added: "How many runs
are started at once" and a run whose thread could not be made, under "Status, waiting,
and a run that was started"; what a wait is told of a run that is deleted; when a wait
answers at the end of a run, and how long a run stays in the table for that; what keeps
a test from making threads without end. Changed: a progress message is cut as the other
texts are.
Amended: 2026-11-13, with the third pull request of task A7. Added: "Cancellation",
which is built: the rule for a cancellation and the commit step, `cancel`, cancelling an
admission, the handles a context binds to its own signal, the generation a run
reads, and one state for a run this process abandoned. Changed: the paragraph that says which part builds what; "What is not built";
what this record does not decide yet.
Amended: 2026-11-13, in the same pull request, after an early review. Changed: a
cancel asks the table of open runs before the store, and with a wait says nothing of an
end until the executor confirmed it; a run that is deleted while it executes is told to
stop; a run's capability handles hold its deadline to the executor's clock. Added: what
a handle kept past its run still does.
Amended: 2026-11-13, with the fourth pull request of task A7. Added: "Nested calls",
which is built as far as it says: a call from inside an action, its allowance, the
refusals, and the record. Changed: the paragraph that says which part builds what;
"What is not built" in "Cancellation"; what this record does not decide yet.
And, from the review of the part before: a run whose end was not confirmed is not let
go of, so a cancel and a wait that begin later say `Abandoned` too ("Visible before
durable").
Amended: 2026-11-13, with the last pull request of task A7. Added, in "Nested calls":
a cancellation that reaches descendants, when a parent is terminal, accounting for
capability requests, and how a parent reads what a child committed. Changed: the
paragraph that says which part builds what; when the commit step begins, in
"Cancellation"; "What is not built" there and in "Nested calls"; what this record
does not decide yet.
Amended: 2026-11-13, with the pull request on the thread rule that followed the second. Changed, under "What keeps a
test from making threads without end": how often the guard counts, when a guard under a
guard leaves the watching to the one above, what the Linux limit does when the user's
threads cannot be counted, that no group of lints is allowed, and what `just test-only`
takes.
Amended: 2026-11-13, with a fix after the task. Changed, in "A wait from inside an
action": a wait by a run whose signal is set says `WaitCancelled` whatever became of
the run it waited for. Added: a deletion tells those who wait; what a store's count of
1 means for a started run.
Amended: 2026-11-13, with `grow` through the executor (task A9), the first command that
runs an action. Added: "The first door". Changed, in "A panic in an action": a door now
installs the hook; in "Cancellation", under a deadline in a run: a context says whether
its deadline has passed, by the executor's clock.
Amended: 2026-11-13, with ADR 0009 (task A11). Changed: a run is handed the backend its
call resolved; capability requests are recorded; a run may freeze the actions its calls
are held to, with two more refusals.
Amended: 2026-11-13, at the exit check of checkpoint 1A (task A12). Added: "What a call
and a run may hold", which bounds a call's texts and inputs and a run's diagnostics
where they come in, so that no record is written that is not read back; "What the store
reads of its own files"; "What deleting a run removes", which decides it and says what
is built. Changed: the last paragraph of "What an action or a panic says is cut", which
said two things were not bounded; the order in which the executor lets go of a run is
held by two tests, where one half of it was held by none; in "The first door", the
parser's usage errors are printed through the door's escape.
Amended: 2026-11-14, after the review of that pull request. Changed: the sum is done
with the schema's longest values; what a store does at the limit on a generation file
is stated. Added, in "Nested calls": the executor in a context answers without the
store's paths.
Spec: section 3, "The execution contract", "What a run publishes", "Nested calls",
"Storage" and "What every run records"; section 6, "Spend"
Amended: 2026-11-15, at the exit check of checkpoint 1B (task Z1): notes after sentences
that said something was still to come; no decision changed.
Amended: 2026-11-17, with task P3a of checkpoint 1C. Changed under "What keeps a test
from making threads without end": the lint is allowed in a third place, the spawner of
the pack's supervisor.
Amended: 2026-11-17, with task P3b of checkpoint 1C. Changed, in the same place: that
spawner holds a process to one worker's three threads, not two; the third writes the
worker's input, so that no write to the worker waits outside the supervisor's clock.
Amended: 2026-11-18, with task X1 of plan 2C (ADR 0032). Changed, in the same place:
that spawner holds a process to two workers' three threads, the model's and the tool
worker's, six in all.
Amended: 2026-11-19, with the third pull request of plan m3, task Q1. Changed: "What
deleting a run removes" is built (its last part says how), and so is the paragraph on the
reference to an output, under "The commit step"; an output of a run that another run
called is a name of the first run of its tree, read by that tree alone ("Nested calls").
Amended: 2026-12-03, with finding O1-70 of plan mE, task O1. Changed, under "What is
handed back is held to the ports the call returns" and "An output the store already
holds": an artifact the store holds already that the call neither gave nor made is held
to the origin of the file handed back, which the run's own reference keeps, and no
longer to the origin of the file the store keeps under the shared name. Two actions
that make the same artifact, such as `fill` and `unwindow` writing the same pixels, both
complete.

## Context

`SPEC.md` section 3 says an action's outputs are committed together when it completes;
that an action that fails or is cancelled commits no outputs; that outputs and the
completed status are committed in one step; that publication is atomic and survives a
crash; and that every run, whatever its outcome, writes one record.

What there was to build it on:

- The executor of ADR 0005 and ADR 0007: a call is prepared, admitted in one publication
  that makes its run, run, and ended in a second publication that adds the journal, the
  diagnostics and the record to the run (`Publication::close_run`) and, for a request
  with an id, makes the id's ending. A run is reported after that publication is durable.
- An action that handed back `Produced`, which held nothing: a completed run had no
  outputs, and nothing but `whizbang store import` put an artifact in a store.
- A panic in an action unwound through `Executor::submit`: the run stayed admitted, with
  no record, and a repeat of its request was told the run had not ended (ADR 0007).
- The store: an artifact is stored under the name `artifacts/<type>/<identity>`, outside
  runs, as its canonical file (ADR 0002); a publication is one replaced pointer, so
  everything in it becomes visible together or not at all; `Publication::put` replaces
  what a name held.
- Rascal's rule for its workspace (`crates/rascal-core/src/workspace/commit.rs`):
  a cancellation was looked at once, before the writer lock was taken, and a commit that
  held the lock ran to its end. The plan for checkpoint 1A says that rule is not carried
  over without being restated.

Task A7 of the plan for checkpoint 1A is delivered in parts, and this record is written
with them. **The first part, which this record came with, builds** the commit step and
what a panic does. **The second builds** a run's status and progress while it executes,
waiting for a run, and starting one without waiting. **The third builds** the rule for a
cancellation and the commit step, cancel itself, and what goes with them; rascal's rule
is restated there. **The last builds** nested calls, in two pull requests. The first: a
call from inside an action, its allowance, the refusals of a fifth level and of a call
back, and what the record says of them. The second: a cancellation that reaches
descendants, what makes a parent terminal, and how a parent reads what a child
committed.

The code is in `crates/whizbang-core/src/contract/` (`engine.rs`, `registry.rs`),
`crates/whizbang-core/src/artifact/stored.rs` and
`crates/whizbang-core/src/store/mod.rs`; the tests that hold it to this record are in
`crates/whizbang-core/tests/it/contract/commit.rs`, `store/runs.rs` and `store.rs`, and
`crates/whizbang/tests/it/runs.rs`. The two later sections name their own.

## Decision

### What an action hands back

`Action::run` returns `Produced`: the artifacts the action made, each with the name of
the output port it is returned at (`Produced::nothing().with(port, artifact)`). Handing
an artifact back commits nothing, and an action has no other way to put an output in the
store: the store an action is handed reads only (`Context::store`).

What `{:?}` prints of a `Produced` is each output's type, port and identity, and never a
plane or a pixel.

### What is handed back is held to the ports the call returns

When an action returns `Produced`, the executor holds it to the output ports the
prepared call returns (ADR 0004: the ports of the descriptor whose condition holds for
the arguments the call gave), before anything is published:

- an artifact at a name that is no such port is refused, a port the descriptor declares
  for other arguments included;
- an artifact of another type than its port's is refused;
- a port with more artifacts than its count allows, or fewer than it requires, is
  refused.

A refusal ends the run as an error of the type `output`, with a sentence of fixed words,
the numbers, and the port's name as the action wrote it, escaped and cut at 64
characters. The secrets are taken out of that name first, while it is whole: a secret
that the cut went through, or that the escaping changed, would no longer be found, and
what was left of it would be reported and written
(`commit::a_secret_in_a_port_name_that_is_cut_is_taken_out_before_the_cut`). Nothing of
what was handed back is committed, the artifacts that were right
included (`commit::what_an_action_hands_back_is_held_to_the_ports_its_call_returns`).

**Held to the relations its ports state** (task F1 of plan m3; this paragraph said they
were not checked): after the ports, and before anything is published, each artifact is
read back from its canonical file within the executor's decode limits; one the store
does not already hold has an origin whose last step that is not a rebind names the
action; an artifact a port says is on an image (`OutputPort::on`) is on that image; a
mask rebound onto an output image (`rebound_onto`) is on it, its binding placing it onto
the image its port names by the identity, or that image is unchanged and the mask keeps
its binding; and an image derived from another (`derived_from`) is its size and differs
from it only where a mask weighs over 0, the masks rebound onto it or else the masks the
call gave on that image. Each refusal is an error of the type `output`, and nothing is
committed (`outputs::…` in the core's tests). An artifact the store already holds keeps
the file it has, so its origin is the one held when it was first committed. It is taken
as it is when the call gave it (an unchanged result) or a run the call made committed it
(a recipe's step). Any other the store holds is held as one it does not hold: the file
handed back must name the action, and that file is what the run's own reference keeps
("An output the store already holds"). So the file a run keeps for an output never names
another action, while the file under the shared name may, a mask's or an image's
identity being of its content and not of its origin
(`outputs::a_stored_artifact_neither_given_nor_made_by_a_call_it_made_is_held_to_its_origin`,
`outputs::two_actions_that_make_the_same_image_both_complete_and_each_run_keeps_its_own_file`).
From F1's second pull request until finding O1-70 of plan mE, such an artifact was held
to the file the store keeps instead, whose origin had to name the action. That refused
an honest run: `unwindow`, writing back a crop of a composite `fill` had made, made the
same pixels, so the same image, and its run failed with "made by another action, which
the call neither gave nor made". It held nothing the run's own reference does not: the
record lists an output by its identity, which is of content alone; which run made an
artifact is a query over records (ADR 0005, "The origin does not name the run or the
models"); a bundle carries a run's outputs from the run's own references (ADR 0048); and
a file published under the shared name by another run while the commit was on its way
was never held to it.

The outputs of a run are listed, in its outcome and in its record, in the order of the
descriptor's ports, and within a port in the order they were handed back.

### The commit step

The end of a run was one publication (ADR 0007). It still is, and for a run that
completed it is the commit step: **one publication** that

- gives the run a reference of its own to each output, among the run's names: the
  name `outputs/<port>/<n>`, where n is the output's place among those returned at
  that port, from 0, as a committed output, with the artifact's canonical file as
  content;
- gives each output its artifact's name outside runs, `artifacts/<type>/<identity>`
  (ADR 0002), as a committed output, with the same file, which is how a later call
  takes it as an input;
- adds the journal, the diagnostics and the record to the run, the record saying
  `completed` and listing every output by port, type and identity;
- for a request with an id, makes the id's ending.

The store's publication is one replaced pointer. So a reader sees a run that
completed, with its reference to every output it lists and every one of them under its
artifact's name, or a run that has not ended, with no reference to an output; there is
no generation in which the run holds its reference to one output without the other's,
an output without the status, or the status without an output. An artifact the store
held under its name before the run is there before and after, whatever the run does
("An output the store already holds", below). The completed outcome is returned after
that publication is durable, as every outcome is.

A run that ended any other way (an error, an invalid input, a panic, a refusal of what
was handed back) is ended by the same publication without the first two of the four: it
commits no output, and holds no reference to one.

Two tests hold this. One loses power before each call that changes the disk between the
moment a fake action hands back two artifacts and the moment its run is reported, under
the ways the test kit's disk can lose what was not yet durable: every name undone,
every name kept, every choice of which directories lose their names, and every choice
of which names outside `staging/` lose theirs, each with the names inside `staging/`
all lost and all kept. It then lets the next writer recover the store, and finds either
the run as it was admitted, with neither output and no reference to one, or both
outputs, each read whole and checked, with the run's two references and the completed
record that lists them; and finds a run reported as completed only in the second case
(`commit::a_run_crashed_inside_its_commit_reopens_with_neither_output_nor_status_or_with_all`).
The names inside `staging/` are not each tried apart from the others. The next writer
removes whatever staging holds before it reads anything else, so which of them a crash
kept is not expected to decide what it then finds; that is an argument, and the two
extremes are what is tested. The cost is why: up to about twenty names are undecided at
one step (with a request id, up to 16 for two outputs, and 20 where the store already
held the artifact), and every choice of which of them a crash keeps is two to the power
of that many crashes there, a million at twenty; trying every name apart took ten
seconds for the steps before that one alone.
The other refuses each of those calls in turn without a crash, and finds the same two
states, the second only where the publication became visible and its last sync failed
(`commit::a_commit_that_the_store_refuses_at_any_step_publishes_no_output_and_no_status`).

**The reference to an output** that the spec asks every record for is the output's
identity with its type, in the record's `outputs`: the artifact is found from it by its
name. The store's own references are the two above. `whizbang store list` counts the
run's among what the run holds
(`runs::a_run_that_committed_an_output_is_shown_and_listed_with_it`, in the binary's
tests), and deleting the run removes them. The artifact's name goes with them once no
remaining run holds it and no import marked it ("What deleting a run removes", as built
since plan m3, task Q1;
`commit::deleting_a_run_removes_its_references_and_the_artifacts_only_it_held`).

### What deleting a run removes

Decided at the exit check of checkpoint 1A, which `docs/carry-over.md` asked to decide
it or give it a milestone. It does both.

**The rule is the spec's, and it stands:** `store delete` and `store prune` remove runs
and what only they reference (`SPEC.md` section 3, "Storage"). An artifact that only a
deleted run accounts for goes with the run. "Nothing, with the spec saying so" was
turned down: a store would then keep every image a deleted run made for as long as the
store lives, with no command that removes one, and a person who deletes a run means
its pictures as well.

**What is built at the tag `m1a` is short of the rule, and says so.** Deleting a run
removes the run's names: its record, its journal, its diagnostics with any evidence,
and its own references to its outputs. It leaves each output's name under `artifacts/`,
so the prune that follows keeps the file
(`commit::deleting_a_run_removes_its_references_and_known_leaves_the_artifacts_it_committed`).
The records of request ids and of spend are outside runs and are never removed, which
is unchanged and is what checkpoint 1B builds on.

**Why it is not built here.** A deletion can remove an artifact's name only when it
knows that nothing else accounts for it, and the store cannot say that today. Three
things can account for an artifact beside the run that committed it: another run that
committed the same identity, which holds a reference of its own, so the generation
shows it; a run that took it as an input, which is in that run's record and in no name
of the store; and `whizbang store import`, which leaves no mark at all. So the rule
needs two more kinds of name before a deletion can be decided from the generation
alone, without reading every other run's record: a run's reference to each input it
took, as it has one to each output, and a mark of an import. That changes what
admission and import publish, each with its crash sweep, and it meets the reference
"that only its parent reads" which the tools a judge may call are owed
(`docs/carry-over.md`). It is milestone 2's, with those tools, and is on the list with
this as its "done when": a deletion removes the name of an artifact that no remaining
run holds a reference to and no import marked, with a test through a deletion and a
prune.

**As built (plan m3, task Q1, its third pull request).** The two kinds of name are there,
and a deletion is decided from the generation alone, inside the publishing step of the one
publication that deletes:

- **A run holds what it takes and what it commits.** The publication that admits a run
  gives it, for each input that is a name outside runs, the name `holds/<that name>`, a
  reference to the same content (`Publication::hold_in`); the publication that ends a run
  that nothing called does the same for each output it commits. Where a deletion removed
  the name between the reading of the input and the admission, the admission gives it
  back as it was read: whoever took an artifact holds it.
- **An import marks what it brings in**: `whizbang store import` gives the name
  `imported/<that name>`, with the same content (`Publication::mark_imported`), and marks
  an artifact the store held already the same way.
- **A deletion** removes the deleted runs' names, then each name outside runs that one of
  them held and that no remaining run holds and no import marked. A name under `requests/`
  or `spend/` is never held and never removed.
- **Every name of an artifact outside runs is accounted for when it is written**: the run
  that commits it holds it, and whatever stores one from outside a run (`artifact::put`,
  which `store import` and the tests use) marks it. So the holds and the marks are the
  whole account, and a deletion that finds a name it released held by neither may remove
  it. A store written before this has names that neither holds; a deletion there could
  take one that a run took and that was never that run's. So the generation format goes
  from 3 to 4, and a store of format 3 is refused whole with "another format", as #238
  refused a store of format 2; it is not migrated
  (`store::runs::a_generation_file_of_another_format_is_refused_as_another_format_not_as_damage`).
  Within a store of format 4, a name an import marked or a surviving run holds outlives the
  deletion of a run that took it or committed the same bytes
  (`store::holds::a_name_another_run_or_an_import_accounts_for_outlives_a_run_that_took_or_recommitted_it`).
- **The output of a run that another run called** is not a name outside runs: the commit
  step gives it to the first run of its tree, the one nothing called, as a name of that
  run (`Publication::keep_in`). The runs under that run read it, as their view of the store
  adds that run's names (`Generation::scoped_to`); a run of another tree is refused it as
  missing; it goes when that run is deleted. A person reading the store, as `whizbang
  export` does, finds it among any run's names (`artifact::get_anywhere`).
- **`store delete` deletes a run with the runs under it**, at every depth, found from
  their admissions, in the same one publication (`Remover::delete_with_descendants`): a
  run that another called holds what it took, and left behind it would keep a deleted
  tree's inputs. `Store::delete` itself deletes the runs it is given, and no others.
- **Crash safety** is the publication's: the deletion is one publication, so a crash
  leaves the store before it or after it, whole, and the content it left without a name is
  removed by the prune that `store delete` runs next, or by the next prune.

Held by tests (`crates/whizbang-core/tests/it/store/holds.rs`):
`store::holds::a_deletion_removes_what_no_run_and_no_import_holds` (a run's holds, another
run's, an import's mark, a name older than holds, a made record, and a reader's held
generation, through two deletions and their prunes);
`store::holds::a_crash_at_any_event_of_a_deletion_and_its_prune_leaves_it_done_or_undone_and_never_removes_what_is_held`
(a crash before every event of a deletion and its prune, under every loss the test kit's
disk can bring: the store opens, the deletion is whole or absent, finishing it leaves the
same names, and the content is each remaining name's and no other);
`store::holds::a_run_that_holds_a_name_a_deletion_removed_meanwhile_names_it_again`;
`store::holds::a_name_kept_in_a_run_is_that_runs_alone_and_goes_with_it`;
`store::holds::another_root_run_cannot_read_a_childs_image_of_this_one` (through the
executor); and `commit::deleting_a_run_removes_its_references_and_the_artifacts_only_it_held`.
The crash sweeps of the admission and of the commit step
(`commit::a_run_crashed_inside_its_commit_reopens_with_neither_output_nor_status_or_with_all`,
whose run now holds seven names) reach the holds those publications now give.

**A failure of the store in the commit step** is answered as ADR 0005 says of the end of
a run: with the store's failure, not with a finished run. The run stays as it was
admitted, and no output is committed; where the publication became visible and its last
sync failed, all of it is there and was not reported.

### An output the store already holds

An artifact's identity does not cover its origin (ADR 0002), and its file does. So two
runs can make one artifact with two origins: one name, two files. The store keeps the
first (ADR 0005, "The origin does not name the run or the models": which run made an
artifact is a query over records, and the stored origin is the first one's).

That is decided by the store, inside its publishing step, and not by the executor
looking first: `Publication::keep` gives a name content as an output unless the
generation it is published onto already holds the name as an output, in which case the
name keeps what it holds and the rest of the publication is published all the same. Of
two publications that each keep one name, the first to be published decides its
content, whatever each saw before
(`store::runs::a_name_that_is_kept_holds_the_first_output_it_was_given`;
`commit::an_output_the_store_already_holds_keeps_the_file_it_has`, which publishes the
other file between the moment the commit's content reached `objects/` and its publishing
step). A diagnostic reference under an artifact's name is not the artifact (ADR 0002)
and is replaced.

The run's record lists the output either way: the run produced that artifact. The file
it handed back, with its own origin, is what the run's own reference is to; it goes with
the run. That holds whichever action made the first file: the file the run keeps names
this run's action (above, "Held to the relations its ports state"), and the shared name
may keep a file whose origin names another action that made the same artifact (finding
O1-70 of plan mE).

### What an action or a panic says is cut

A record is read back only when it is at most 4 MiB (ADR 0005, `RECORD_MAX_BYTES`), and
an executor that wrote a larger one would report a run whose repeat is then answered
"not a run record". So the texts an outcome takes from an action are bounded: an error's
type, its message, a panic's message and the reason a run was invalid are each kept to
their first 4,096 characters (`MESSAGE_LIMIT`), with three dots after them when there
were more. The secrets are taken out first, from the whole text, and looked for once
more after the cut. When the three dots themselves complete a secret they are left
off, so that what is kept is never longer than the limit and three dots (ADR 0009). The outcome that is returned and the record hold the same cut text
(`commit::what_an_action_or_a_panic_says_is_cut_and_its_record_is_read_back`,
`commit::a_secret_across_the_place_a_message_is_cut_is_taken_out_before_the_cut`).

A record also lists every output. When the record of a run that handed back outputs
would be over the limit, which takes tens of thousands of them, the run ends as an error
of the type `output` that says how many there were and how large the record would have
been; none is committed, and the record that is written lists none
(`commit::a_run_whose_outputs_make_a_record_too_large_to_read_commits_none_of_them`).

An argument's text, a call's inputs and a run's diagnostics were not bounded when this
was written. They are now, where they come in ("What a call and a run may hold",
below).

### What a call and a run may hold

A record lists what a call gave and what its run wrote, as they were. Three of those
had no bound, and each alone could make a record over 4 MiB, which the executor
published and no reader took: the run was reported one way, and a repeat of its request
was answered "not a run record". Each is bounded where it comes in, so that the refusal
is the caller's or the action's to see, and nothing has to be left out of a record
afterwards.

- **A call's texts: 64 KiB together** (`ARGUMENTS_TEXT_MAX_BYTES`, 65,536 bytes of
  UTF-8, over all the text arguments of one call). Prepare refuses a call over it as
  `Invalid`, in a sentence that gives the length and shows none of the text; admission
  prepares again, so no run is made. A record writes a text as JSON, which can take six
  bytes for one; a secret taken out is ten bytes written for eight or more, which is
  less. So the texts of one call are at most 393,216 bytes of a record
  (`asked::a_calls_text_arguments_are_bounded_where_the_call_comes_in`).
- **A call's inputs: 1,024** (`INPUTS_LIMIT`, over all its ports). A port may take any
  number (`Count::at_least`), and a record lists each input with its binding. Prepare
  refuses a call that gives more, before it reads any of them
  (`execute::a_call_gives_only_so_many_inputs_and_one_more_is_refused_before_any_is_read`).
- **A run's diagnostics: 1,024** (`DIAGNOSTICS_LIMIT`) that its action writes. One more
  is refused where it is written, as a name written twice is, and the action decides
  what that means for its run. The journal is not among them, nor are the exchanges
  the executor keeps, which are bounded with the run's requests (ADR 0009)
  (`execute::a_run_writes_only_so_many_diagnostics_and_one_more_is_refused`,
  `asked::the_exchanges_the_executor_keeps_are_not_counted_among_a_runs_diagnostics`).

**The sum.** With every value at the longest the schema allows: the texts, 393,216;
1,024 inputs and 1,024 diagnostics, about 480,000 together (a port's name of 64
characters, a diagnostic's name of 64, a length of twenty digits); and the lists the
executor fills itself, 2,364,470 at most (ADR 0009, "The sum"). Together about 3.26
megabytes, with an empty record's few hundred bytes: about 0.9 megabytes under the
limit. A test runs one call at all three bounds, with texts whose every byte JSON
writes as six and diagnostics under the longest names, and measures what they add to a
record, about 785,000 bytes, of which the two lists are 392,000, under the figure the
sum is done with
(`asked::everything_a_record_lists_but_outputs_is_bounded_and_the_sum_is_under_the_limit`).
What is left without a bound of its own is what a build declares, which no caller
chooses: the arguments and ports of its descriptors, and a text default that a
descriptor declares, which is recorded for a call that leaves the argument out and is
outside the 64 KiB because it is the build's and not the caller's (it is one plain
line of 200 characters at most, ADR 0003). And the outputs a run hands back, which the
paragraph above this section answers: such a run commits none.

**So a record over the limit is never published.** By the sum, the only run whose
record would be over it is one that handed back outputs, and that run ends as an error
of the type `output` with a record that lists none. The executor's other answer, for a
record over the limit with no outputs (ADR 0009: the type `record`, with the lists of
requests left out), can no longer be reached at the real limit; it is kept as the
backstop behind the sum, and its test lowers the limit through a seam for tests
(`Engine::with_record_limit`,
`asked::a_record_that_would_be_over_the_limit_is_not_published_as_it_is`).

### What the store reads of its own files

A file under `objects/` is read up to the length its entry gives and one byte (above,
with the commit step's first pull request). Three files have no entry, and were read
whole before they were judged. Each has a limit now, and the file system the store is
built on has no way left to read a file whole (`Fs::read_at_most` is its one read):

- **`CURRENT`: 21 bytes** (`POINTER_MAX_BYTES`): twenty digits and a newline. A longer
  file is no pointer, and is refused as damage, as before, with 22 bytes read.
- **A generation file: 64 MiB** (`GENERATION_MAX_BYTES`). One byte more is refused as
  damage, by a reader and by a writer alike. And the store does not write what it will
  not read: a publication whose generation file would be over the limit is refused
  before anything of it is visible (`store::Error::GenerationTooLarge`). A generation
  file grows with the names a store holds, about 400 bytes for the two names of a
  request id, so the limit is about 160,000 request ids; what a store does long before
  that, when each publication writes tens of megabytes, is on `docs/carry-over.md` for
  checkpoint 1B.
  **A store at that limit is full, and not stuck.** A publication that adds names is
  refused with `GenerationTooLarge`: an admission, so no run is made and the caller is
  told of the store's failure; an import; and, when checkpoint 1B builds it, a
  settlement, which adds names too (`docs/carry-over.md`; built, with its case at
  the limit: ADR 0016). A run that was admitted
  before the store filled and cannot publish its end is abandoned, as a run is whose
  end the store refuses for any reason ("A run with nothing behind it"). A deletion
  is still published, because it makes the file smaller, and after it there is room
  again
  (`store::a_publication_that_would_write_a_generation_file_over_the_limit_is_refused_unseen`,
  which lowers the limit on what a store writes through a seam for tests,
  `Store::limit_generations_to`, to the size its generation file then has; the seam
  only lowers, and changes nothing of what is read). What a deletion cannot give back is what was never a run's:
  the names of request ids and of spend are never removed, so a store that request
  ids filled shrinks only by the runs that are deleted from it, and is otherwise full
  for good. That is the cost the row on what every publication writes has to settle
  long before 160,000 ids.
- **`LOCK`: its first 1,024 bytes** (`LOCK_MAX_BYTES`) are read, to show a refused
  writer who holds the store. Nothing is refused for a longer file: the holder's line
  is one short line, and is cut at 200 characters as it always was.

(`store::the_pointer_a_generation_file_and_the_lock_file_are_each_read_up_to_a_limit`,
`store::a_publication_that_would_write_a_generation_file_over_the_limit_is_refused_unseen`.)

### A panic in an action

A panic in `Action::run` is caught by the executor. The run ends as an error of the type
`panic`, through the same end publication as any other run: its journal and the
diagnostics it wrote before the panic are kept, its record is written, the id's ending
is made, and no output is committed. The message is `the action panicked: ` and the text
the panic carried, with the secrets taken out; a panic that carried no text says so.
`Executor::submit` returns the finished run, and the executor goes on to the next call
(`commit::a_panic_in_an_action_ends_its_run_as_an_error_with_its_record`).

What a panic carried is dropped by the executor, and a value can panic when it is
dropped. That second panic is caught as well, and the run ends as the first panic ends
it (`commit::a_panic_whose_payload_panics_when_it_is_dropped_ends_its_run_as_any_panic_does`).

What is not caught: a build whose panics abort the process, and a panic outside
`Action::run`, in the executor's own code.

**The panic hook is not the executor's.** The process's panic hook runs before the
executor catches anything, and the default hook prints the panic's text and the place in
the source it came from to stderr: the whole text, with no secret taken out and nothing
cut. None of that is written to the store, and the executor does not change the hook,
which belongs to the process. A door that runs actions must install its own hook, one
that prints nothing an action said: the command line does ("The first door").

### Status, waiting, and a run that was started

The code is in `crates/whizbang-core/src/contract/` (`engine.rs`, `live.rs`) and
`crates/whizbang-core/src/store/mod.rs`; the tests are in
`crates/whizbang-core/tests/it/contract/watch.rs` and `store/runs.rs`.

**Three more methods of the executor.** `start` takes a request as `request` does, and
answers once the run is admitted, durably, with `Answer::Started` and the run's id; the
action runs on a thread of its own, one for each started run. `status` takes a run's id
and says where the run is now, as a `RunState` (ADR 0007), with the progress events the
run has reported so far when it executes in this process. `wait` is `status` once
nothing in this process works on the run any more. `submit` and `request` still run the
action on the caller's thread and return when the run is over; a run they made is asked
after in the same way, by another caller.

| The run | `status` and `wait` answer |
|---|---|
| Ended, in the store | `Ended`, with the outcome, from its record; no events: they are in its journal |
| Executing in this process | `status`: `NotEnded { here: true }`, with its events so far. `wait`: waits, then answers as for a run that ended |
| Abandoned by this process ("A run with nothing behind it", below) | `Abandoned`, with the store's failure when there was one, and its events; `wait` does not wait |
| Was to be started, and no thread could be made for it | `Ended`, as an error of the type `start`; `Abandoned`, with the store's failure, only when that end could not be written. The caller that started it was handed `CallError::NotStarted` |
| Admitted by a process that is gone | `NotEnded { here: false }`; `wait` does not wait: nothing will end it |
| Not in the store | The refusal `NoSuchRun`: it was never made, or it was deleted |

An executor that only reads a store says `here: false` of every run that has not ended,
as it does for a repeat. A run is asked after by any executor over the same store value:
the second caller in the first of these tests has an executor of its own
(`watch::a_second_caller_reads_the_status_and_the_progress_of_a_run_whose_action_is_busy`,
`watch::a_caller_that_starts_a_run_and_leaves_finds_it_again_by_its_id`,
`watch::waiting_for_a_run_that_no_process_will_end_returns_and_says_so`).

**One table of open runs, which is the store's.** The store already kept the runs its
writer made and has open (`Store::made_here`, ADR 0007). That table now holds, for each
run, what its maker attached to it (`Publication::attach`, `Store::attached`), and the
executor attaches the run's live state: its events, and whether anything still works on
it. There is no second table. The store's rule is the one rule: a run is in the table
from just before the rename that makes it visible, is taken out again if that rename
fails, and leaves only once the generation that closes or deletes it is visible
(`store::runs::what_is_attached_to_a_run_is_had_while_the_writer_has_the_run_open_and_no_longer`).
The publication that closes a run can ask that the run stay in the table past that,
until its closer lets it go (`Publication::keep_until_let_go`, `Store::let_go`): the
executor asks, for every run it ends, and lets the run go when it is done with it ("A
status and a wait at the end of a run", below). A deletion takes a run out whatever
was asked
(`store::runs::a_closed_run_that_was_kept_for_its_closer_stays_in_the_table_until_it_is_let_go`).

**How a status is answered: the store, the table, the store.**

1. The current generation is read. No such run: `NoSuchRun`. A run with its record:
   `Ended`.
2. Otherwise the run was admitted and had no record. The table is asked. Found: the run
   is open in this process.
3. Not found: the current generation is read again, and what it says is the answer; a
   run that still has no record is `NotEnded { here: false }`.

**Why the last look is conclusive.** A run this process made was in the table before it
was visible, so the first look could not have seen it before the table held it. It
leaves the table only after its closing or its deletion is visible. So when step 2 does
not find it, either this process never made it, and since one process writes a store
nobody is working on it; or it has left the table, and then its end or its deletion was
visible before step 2, and is in the generation step 3 reads. Step 3 cannot see a run
of this process that is still open.

Three tests stop at the moments this could go wrong. Straight after the rename that
makes an admission visible, a status says `here: true`
(`watch::a_status_asked_the_moment_a_run_becomes_visible_says_it_is_executing_here`).
Straight after the rename that makes an end visible, while the store still has the run
in its table, a status says `Ended`
(`watch::a_status_asked_the_moment_a_runs_end_becomes_visible_says_it_ended`). And a
status whose run ends between its first look and its look at the table is told `Ended`,
not that no process will end the run
(`watch::a_status_that_races_the_end_of_its_run_is_not_told_the_run_will_never_end`).

**What is held, and for how long.** A status takes the table's lock to read one entry,
and the run's own lock to copy its events or read one flag; neither is held across a
file-system call, and the store's publishing step holds neither while it writes. So a
status is answered while another run's end, or the same run's, is being published: a
test stops a publication after its pointer is replaced and before its last sync, and a
second thread reads the status of that run and of another that is executing
(`watch::a_second_caller_reads_the_status_of_a_run_while_its_end_is_being_published`).

**A status and a wait at the end of a run.** A run's end is visible in the store before
the executor is done with the run: the end publication's last sync comes after the
rename that shows it, and a started run's thread holds its place among the started runs
until that publication has returned. The two questions are answered differently there.

- `status` says what the store says: `Ended`, with the outcome, from the moment the end
  is visible.
- `wait` answers when the executor is done. Having found the end in the store, it looks
  for the run in the table; found there, it waits for the executor, and not found
  there, the executor is done. That is why the run is kept in the table past the
  visibility of its end. The executor lets go in a fixed order: the run's place, then
  the run's entry in the table, and only then are those who wait told. So whoever waited
  for a started run finds its place free, and a `start` straight after the `wait` is not
  refused for that run.

One test stops a run at its end publication's last sync, with a bound of one: a status
says `Ended`, a `start` is refused, a caller that waits is still waiting, and once the
run goes on the wait answers and the `start` after it is admitted
(`started::a_wait_for_a_started_run_answers_only_when_its_place_is_free`). The order of
letting go is held by two tests of its own. One holds the lock a waiter is told under
while the executor lets go, and finds the place free
(`contract::engine::tests::a_runs_place_is_free_before_whoever_waits_for_the_run_is_told`).
The other attaches to a run something that looks for a free place at the moment the
table lets the run go, and finds one: the place before the table, which nothing held
until the exit check, and which is what keeps a wait that finds the run gone from the
table from answering while its place is still taken
(`contract::engine::tests::a_runs_place_is_free_before_the_run_leaves_the_table_of_open_runs`).
For a run that `submit` or `request` ran there is no place, and a `wait` by another
caller answers when that call has all but returned.

**A run that is deleted while someone waits.** A `wait` that began before the run was
deleted is waiting for the run's action, and answers when the action has come back and
the executor is done: with `NoSuchRun`, since the end of a deleted run is refused and
the run is not made again. A `wait` that begins after the deletion is visible answers at
once, with `NoSuchRun`. Deleting a run tells its action to stop ("A run that is deleted
while it executes", below).

**A run whose end was refused stays in the table.** The store takes a run out of its
table of open runs when the generation that closes or deletes it is visible. A run
whose end publication was refused was never closed, so it stays there, with its live
state and its events, until it is deleted or the store value is dropped. That is what
lets `status` say that it was abandoned ("A run with nothing behind it", below) and show
its events; what it costs is the memory of those events for the life of the store value.

**How many runs are started at once.** Each started run has a thread, and a thread is
not free: a caller that started runs without end would take the process, and with it
the machine, down. So `start` is bounded.

- *The bound.* An executor starts a run only while fewer than its bound of started runs
  are live: 64 unless it was built otherwise (`Engine::with_started_bound`,
  `STARTED_RUNS_DEFAULT`). A bound is at least 1 and at most 256
  (`STARTED_RUNS_CEILING`); any other is refused when it is set (`BoundRefused`), so no
  one executor can be told to start thousands.
- *Where it is counted.* In the store value, beside its table of open runs
  (`Store::start_place`): the count is the store writer's, not an executor's. Two
  executors over one store value count the same runs, each against its own bound.
- *What that leaves.* The bound is of one store value. A process that opens several
  stores to write has a count for each, so it can hold as many started runs as it has
  stores, times the bound: with the ceiling, 256 for each. Nothing bounds how many
  stores a process opens. The binary opens one.
- *When a place is taken, and what a refusal leaves.* Before anything else: before the
  request's id is looked up, before the call is prepared, before admission. A request
  over the bound is refused with `Refusal::TooManyStarted`, which carries the bound and
  nothing the caller wrote, on the caller's thread and at once. No run was made,
  nothing was reserved, nothing was written to the store, and the request's id is not
  taken. One case is not refused: a request whose id was admitted before starts
  nothing, and is answered with the run it made, as always.
- *When a place is given back.* When the executor is done with the run, by a guard that
  is dropped however that comes about: the action came back, the action panicked, the
  end publication was refused, the admission failed after the place was taken, the
  thread could not be made. It is given back before whoever waits for the run is told
  that it is over, and a `wait` does not answer before that ("A status and a wait at the
  end of a run", above), so a caller that waited for a run can start the next.
- *What it does not cover.* `submit` and `request` run the action on the caller's own
  thread, take no place and are never refused for this: how many of those run at once
  is the caller's doing. A run started from inside an action takes a place from this
  same count ("Nested calls", "Threads").

The tests hold two or three runs at barriers, never more
(`started::a_start_over_the_bound_is_refused_and_writes_nothing_and_a_run_that_ends_makes_room`,
`started::two_executors_over_one_store_count_the_same_started_runs`,
`started::a_bound_of_none_or_over_the_ceiling_is_refused_when_it_is_set`,
`started::a_started_run_whose_action_panics_gives_its_place_back`,
`started::a_started_run_whose_end_the_store_refuses_gives_its_place_back`,
`started::a_request_that_is_not_admitted_after_its_place_was_taken_gives_the_place_back`).

**What keeps a test from making threads without end.** The bound is the product's. The
tests of this repo are held three ways, because a probe written for the review of this
part parked threads until the system refused one, and the machine went down.

- *Before a thread is made.* A test makes a thread through `whizbang_testkit::threads`
  (`spawn`, `scope`), which counts the live threads it made in the process and panics,
  in the caller, at the 65th: nothing is asked of the system. `clippy.toml` refuses
  `std::thread::spawn`, `std::thread::scope` and a builder's `spawn` everywhere in the
  workspace, tests included, and is allowed in three places: that helper; the
  executor's own spawner (`spawn_thread`), which the bound above holds; and the spawner
  of the pack's supervisor (`whizbang_backends::pack::threads`), which holds a process to
  two workers' three threads each (two readers and a writer; the model's worker and the
  tool worker, ADR 0032), and which a test replaces with
  that helper. `just check`
  lints every target, so a test that makes a thread another way fails it
  (`scripts/tests/test-thread-lint.sh`, on a fixture). This is the stop that works
  against a loop: a loop of raw spawns makes tens of thousands of threads a second.
- *From outside, about three times a second.* Every recipe and script that runs tests runs them
  through `scripts/thread-guard.sh`, which counts the threads of every process under the
  command and kills the whole tree when one process holds more than 300, or when it can
  no longer count. It catches a process that grows slowly, within about a third of a
  second (0.2 seconds between two counts, and the count's own time). It cannot stop a
  tight loop in time, and it does not see a process whose parent has ended. A guard
  under a guard that is at least as strict leaves the watching to the one above; the
  variable that tells it so is believed only when the limit it states is not above the
  guard's own and it names a process the guard descends from whose command names the
  same file by its whole path, which is how a guard runs.
- *By the system, on Linux.* The guard lowers the number of processes and threads the
  command's user may hold to what the user held and 4,096 more, and lowers nothing when
  it cannot count what the user holds. macOS has no limit of that kind that counts
  threads.
- *A group of lints is allowed nowhere.* An `allow` of `warnings`, `clippy::all` or
  `clippy::style` would silence the thread lint without naming it, so the lint test
  refuses one anywhere in the crates, on one line or several, and refuses the same in a
  manifest's lints, a second `clippy.toml`, and a cargo config that caps or allows lints.
- *Some of the tests.* `just test-only` runs without a prompt, so it takes a closed set of
  arguments (`scripts/test-only.sh`) and refuses any other before anything runs: nextest's
  own arguments can name a program to run.

A thread made by the product's own spawner in a test is a started run, and is held by
the bound, which the tests set to 1 or 2. A thread made by something a test depends on,
outside the workspace, is seen by the guard alone.

**A thread that cannot be made.** The thread is made with a name (`run <id>`) through
`std::thread::Builder`, which hands back the system's refusal where `std::thread::spawn`
panics. By then the run is admitted, durably, and its action will never start. The
executor ends it there, on the caller's thread, through the publication that ends any
run: as an error of the type `start` whose message says that the run was admitted and
could not be started. That end is in the store, so it is the same answer for this
process, for another one, after a restart, and for whatever settles the run's
reservation. The caller is handed `CallError::NotStarted`, with the run and the
system's sentence: not a refusal, since it is no judgement of the call. A `wait`, a
`status` and a repeat of the request answer `Ended`, with the error
(`started::a_run_whose_thread_cannot_be_made_is_ended_as_an_error_and_nobody_waits_for_it`).
A run that was cancelled before that moment ends as cancelled, as any run does whose
signal is set before its action starts.

When the store refuses that end as well, there is nothing more the executor can write.
The run is then abandoned, by the guard every admitted run carries ("A run with nothing
behind it", below), with the store's failure: known as abandoned to this process only,
and `NotEnded { here: false }` to any other. The caller is handed `NotStarted` all the
same, and the run's place is given back
(`started::a_run_whose_thread_cannot_be_made_and_whose_end_cannot_be_written_is_abandoned`).
In both tests the executor makes its threads through a function that fails; nothing is
exhausted to show it.

**Progress.** An action's progress events are kept in memory, and are read through
`status` while the run executes here. Each message is kept as the other texts of a run
are ("What an action or a panic says is cut"): the secrets taken out, then its first
4,096 characters, with three dots when there were more
(`started::a_progress_message_is_cut_as_every_text_a_run_keeps_is`). How many events a
run reports is not bounded. They are not published while the run executes: the journal
is durable with the run's end, as before, and a process that dies leaves none of it.
Both stay on `docs/carry-over.md`. The events of a run whose end the store refused stay
readable in the process that ran it. A message is shown as the action gave it apart
from that: a control character in it is passed through, and a door that prints events
escapes them (`docs/carry-over.md`).

**What is not built.** A process that ends while a started run executes leaves the run
admitted.

### Cancellation

The code is in `crates/whizbang-core/src/contract/` (`engine.rs`, `live.rs`,
`context.rs`, `request.rs`) and `crates/whizbang-core/src/store/mod.rs`; the tests are in
`crates/whizbang-core/tests/it/contract/cancel.rs` and `run.rs`, `store/prune.rs`,
`crates/whizbang-testkit/tests/it/capabilities.rs` and `crates/whizbang/tests/it/runs.rs`.

**The rule.** A cancellation is accepted if it arrives before the action's run enters
its commit step, and then nothing is committed: the run ends as `cancelled`, with no
output. One that arrives after is not accepted: the commit runs to its end, and the
cancellation is answered with the completed outcome. This is `SPEC.md` section 3, and it
is rascal's rule restated (`crates/rascal-core/src/workspace/commit.rs`: a cancellation
was looked at once, before the writer lock was taken, and a commit that held the lock
ran to its end), with one change: rascal looked at a flag, and between its look and its
lock a cancellation could be set and lost without anyone being told. Here the look and
the entry are one step, and whoever cancels is told which side of it they were on.

**The commit step begins when the action has come back and nothing it started is
left,** with anything: artifacts, a failure, an invalid input, a panic, or a hand-back
the executor then refuses. Between the action's return and the entry, the executor
waits for the runs the action called and the capability requests it sent ("Nested
calls", below); for an action that called nothing and left no request open that is no
wait at all. Then it enters the commit step, before it looks at what came back and
before the first call of the end publication. So the rule is a cancellation against
the end of the run, for every outcome and not only a completed one, and whichever is
decided first under the run's lock wins: a cancellation accepted while the action
runs, or while the run waits for what the action started, beats whatever the action
came back with, and a cancellation after the entry waits and is answered with how the
run ended.

**One signal for each run, and one lock.** A run has one cancellation signal
(`Cancellation`), from its admission on: the one its request came with
(`Request::cancelled_by`), or one the executor makes. It is the signal in the action's
context, and the one every capability handle of the run is bound to. Each open run has
a lock of its own, in what the executor attaches to the run in the store's table of
open runs ("Status", above), and under it a phase: executing, ending, and then ended
or abandoned. Two things happen under that lock and nowhere else:

- `Executor::cancel` looks at the phase. Executing: it sets the signal, and the answer
  is `Cancel::Accepted`. Ending: too late.
- The executor, when the action has come back, changes the phase to ending and reads
  the signal. Set: the run ends as cancelled, and what the action handed back is
  dropped. Not set: the run ends as its action ended it, and for a completed run the
  publication that follows is its commit.

So a cancellation that was answered `Accepted` was set before the entry, and the entry
saw it; and one that found the run ending changed nothing. There is no moment between a
look and a lock.

`Accepted` promises that nothing of the run is committed. That the run then ends as
cancelled needs the store: when the end of a cancelled run is refused by the store, or
the run's admission was itself not confirmed, the run is abandoned ("A run with nothing
behind it", below), with no output. And it needs the ledger's books: a run whose
admission does not stand on them (ADR 0016, "An admission is confirmed before anything
runs under it") ends as not confirmed, as ADR 0013 has it, whether or not a cancellation
was accepted between its admission's publication and that reading. It never was a run
that could execute; its record and its caller say why, and neither says cancelled.
Nothing of it is committed either way
(`ledger::a_run_cancelled_before_its_admission_is_answered_as_not_standing_ends_as_not_confirmed`).

**What is held, and for how long.** The run's lock is held to read or change the phase
and to set or read the signal: a few instructions. It is never held across a call to
the file system, the store's publishing step, or the action. The table's lock is held
to read one entry, and is let go before the run's lock is taken. A cancel that is too
late waits for the run to be over on the run's condition, holding no lock. So a status
of any run, the one being committed or cancelled included, is answered while a commit
is in progress and while a cancel waits for it: one test stops a commit before its
first call, starts a cancel of that run, waits until the cancel is waiting, and reads
the run's status from a third thread
(`cancel::a_cancel_after_the_commit_step_began_waits_and_returns_the_completed_outcome`);
another does the same and reads the status of a second run, and cancels it
(`cancel::a_status_of_another_run_is_answered_while_a_cancel_waits_for_a_commit`).

**What a cancel is answered.** `Executor::cancel` takes a run's id, and no reason:
nothing a caller says is written. It asks the table of open runs first, and the store
only for a run that is not there, or that the table says is done with.

| The run | `cancel` answers |
|---|---|
| Executing in this process, by any executor over the same store value | `Accepted`, at once. It does not wait for the action to come back: `wait` does, and has no bound on an action that never looks at its signal and never returns |
| In its commit step, or its end visible and its last sync not yet done | It waits until the executor is done with the run. Then `NotAccepted(Ended)`, with the outcome, if the executor confirmed the end, and otherwise the next row |
| In its commit step, and the store then refuses the commit, or does not confirm it | It waits, then `NotAccepted(Abandoned)`, with the store's failure: the run is neither cancelled nor known to be completed |
| Ended, and the executor done with it | `NotAccepted(Ended)`, with the outcome, from the store. Nothing is written |
| Abandoned by this process | `NotAccepted(Abandoned)`, without waiting |
| Made by other code of this process, with no executor's state attached | `NotAccepted(NotEnded { here: true })` |
| Admitted by a process that is gone | `NotAccepted(NotEnded { here: false })`: nothing can be told to stop |
| Not in the store: never made, or deleted | The refusal `NoSuchRun` |

An executor that only reads a store cancels nothing: it answers an ended run with its
outcome, a run that has not ended with `NotEnded { here: false }`, and no run with
`NoSuchRun`. Two cancels of an executing run are both answered `Accepted`: the second
finds the signal set and the run still executing, and the run ends once
(`cancel::a_cancel_is_answered_for_a_run_in_every_state_and_changes_none_that_is_over`,
`cancel::two_cancels_at_once_are_both_accepted_and_the_run_ends_once`,
`cancel::a_cancel_that_waits_for_a_commit_the_store_then_refuses_is_told_the_run_was_abandoned`).

**A run with nothing behind it.** Three things leave a run in the store, admitted and
without a record, and in the table of open runs, with nothing in this process that will
end it: its admission became visible and its last sync failed, so its caller was told
of the store's failure and its action never started; the publication of its end was
refused by the store; or the executor's own code panicked after the admission. The
part before this one answered the second as `NotEnded { here: true }`, which is also
what an executing run is, and a `wait` for the first or the third never returned. All
three are now one state, `RunState::Abandoned`, with the store's failure when one was
the cause. What sets it is a guard that is made with the run's live state before the
admission is published and is dropped when the executor is done with the run, by any
return and by any unwinding: unless the executor said first that the run's end was
published and confirmed, the run's phase becomes abandoned. A status, a wait, a cancel
and a repeat of the run's request all say `Abandoned`, and none waits
(`cancel::a_run_with_nothing_behind_it_is_abandoned_for_whoever_waits_asks_or_cancels`).
An end that became visible and was not confirmed leaves the phase abandoned too. A
status and a repeat look at the store once more and say what it shows, `Ended`; a wait
and a cancel say `Abandoned`, those in flight and those that begin later ("Visible
before durable", below).
Only the process that abandoned a run says so. After it is gone the run is
`NotEnded { here: false }` to everyone, as before.

**Visible before durable.** A run's end is visible before the publication's last sync,
and its caller is answered only after that sync. Between the two, a status says
`Ended`, with the outcome, while the caller that ran it has no answer yet and a `wait`
and a cancel are still waiting ("A status and a wait at the end of a run", above); and
if that sync fails, the caller is told of the store's failure, and the wait and the
cancel that were waiting say `Abandoned` with that failure. So does a wait or a cancel
that begins later: the executor lets go of a run only when its end was confirmed, so a
run whose end was not stays in the table of open runs, abandoned, for as long as this
process has the store open or until the run is deleted
(`cancel::a_cancel_and_a_wait_begun_after_an_end_that_was_not_confirmed_say_abandoned`,
`cancel::a_wait_begun_in_the_commit_step_of_an_end_that_is_then_not_confirmed_says_abandoned`).
The record is in the store in that case; what is not known is that it would survive a
loss of power. A status, and a repeat of the run's request, say what the store shows,
`Ended`: those two can run ahead of the disk, and a cancel and a wait never do. After
the process is gone the store is all there is, and it says `Ended` to everyone if the
record survived.

**The table and a run that is named again.** A run can be named up to eight times
before its admission is published, and an admission can be given up at several
places: refused by the ledger, its id taken, cancelled, the store failing. The table is
the store's, and an entry is made in exactly one place: inside the publishing step,
just before the rename that makes the run visible, under the id that publication
makes, and it is taken out again if the rename fails. An admission that is refused
earlier, by the store's own checks or before it reaches the store, has made no entry,
so there is none to remove or to key again
(`cancel::a_run_that_was_named_again_is_in_the_table_of_open_runs_under_its_last_id_alone`).
What the executor attaches is opaque to the store.

**Why a cancel's answer is never from a stale look, and never ahead of the disk.** A run this
process made is in the table from before it is visible until the executor is done with
it, which is after its end publication's last sync ("A status and a wait at the end of
a run", above). So a cancel finds it there for as long as anything about it is
undecided, and what it finds is the run's live state, whose phase is read under the
run's lock: that is the decision, and it is not a snapshot. A run that is not in the
table is one this process is done with, or never made, and the store says which.

The early review of this part showed why the table comes first. Asked straight after
the rename that makes a commit visible, a cancel that looked at the store first said
`Ended(Completed)`; power was then lost before the last sync, the caller that ran the
run was told of the store's failure, and the store that was opened again held no record
and no output. Now a cancel and a wait asked at that moment both wait, and say
`Completed` only when the executor confirmed the end; when it did not, both say
`Abandoned`, with the store's failure, whatever the store shows
(`cancel::a_cancel_and_a_wait_asked_when_an_end_is_visible_wait_for_its_last_sync`,
`cancel::what_a_cancel_and_a_wait_say_of_an_end_is_what_the_store_holds_after_a_loss_of_power`).
A cancel on the publishing thread itself, inside a hook of the file system, would wait
for the thread it is on: nothing but a test can ask one. Straight after the rename that
makes an admission visible, a cancel is accepted, and the action is never run
(`cancel::a_cancel_asked_the_moment_a_run_becomes_visible_is_accepted_and_its_action_never_runs`).

**A run that is deleted while it executes** leaves the table with the deletion, so a
cancel of it afterwards is answered `NoSuchRun`, as a status is. Its action is told to
stop all the same, by the deletion: the executor asks the store, when it makes the run,
to call it back if the run is deleted while it is open
(`Publication::tell_when_deleted`), and what it does then is set the run's signal if
its end has not begun. The store calls what it was given and looks at nothing. The
run's end then finds no run, and nothing of it is written, as before; what changed is
that its action, its thread and its place among the started runs are not held until
the action returns by itself
(`cancel::an_executing_run_that_is_deleted_is_told_to_stop`).

**A cancelled run's end** is the end publication of any run that did not complete: the
journal, the diagnostics and the record are added to the run, the record says
`cancelled` with no error and no output, and for a request with an id the id's ending
says `cancelled` too. It is one publication, so the record and the ending are there
together or neither is: one test refuses each call of it in turn, another loses power
before each, in the ways the commit's test does
(`cancel::a_cancelled_end_that_the_store_refuses_at_any_step_publishes_no_status_or_both`,
`cancel::a_cancelled_run_crashed_inside_its_end_reopens_with_no_status_or_with_both`).
No output of either kind is committed: neither the run's own references
(`outputs/<port>/<n>`) nor an artifact's name. The run's reservation stays: settling it
is the ledger's, at checkpoint 1B (built: under the real ledger a run's end closes
its reservation, ADR 0016). A repeat of its request is answered
`Ended(Cancelled)`, `wait` and `status` say the same, and `whizbang runs list` and
`runs show` show the run as cancelled.

**An accepted cancellation decides the outcome, whatever the action then does.** An
action that ignores the signal and hands back artifacts has none of them committed. One
that fails, finds its input invalid or panics after the cancellation ends as cancelled
all the same, and its error is not in the record; what it wrote as diagnostics is
(`cancel::whatever_an_action_does_after_an_accepted_cancel_its_run_ends_cancelled`). A
run whose signal is set before its action has started does not run its action.

**Whoever holds the signal can set it.** The caller that kept the signal its request
came with can set it without going through `cancel`; so can the action, through its
context, and a backend, through the bounds it is handed. Set before the entry to the
commit step, it cancels the run, by the same rule; set after, it changes nothing.
Nobody is told which: only `cancel` answers. A signal given to two requests is one
signal, and cancels both.

**A cancellation reaches the action's capabilities.** `Capabilities` holds backends
and no handle. A context makes its own handles when it is made (`Context::new`), each
bound to the context's signal and held to its deadline, and there is no other way to
put a handle in a context: an action cannot be handed a handle that is bound to another
run's signal (`run::the_handles_of_a_context_are_bound_to_its_own_signal_and_deadline`).
The executor is given the backends (`Engine::with_capabilities`) and makes each run's
context with the run's signal and deadline. So once a run is cancelled its handles send
nothing, and a backend that holds a request open sees the signal in its bounds: the
plan's test is built on that, with a fake filler that holds a request at a barrier
(`cancel::while_an_action_is_in_blocking_work_a_second_caller_reads_its_status_and_cancels_it`,
`cancel::each_runs_handles_are_bound_to_its_own_signal_and_deadline`). The executor
hands a run a handle on the backend its call resolved for each capability it needs, and
on no other, and each request is in the run's record (ADR 0009).

A handle can be cloned, and nothing closes it when its run ends as it should: an
action that keeps a handle, or a clone, past its run can still send through it, with
the run's signal, which nobody sets any more, and its deadline. Only a cancelled run's
handles are shut, by the signal. What accounts for every request before a run is
terminal is the next part's.

**Cancelling an admission, and its deadline.** An admission has no run to name. It is
cancelled by the signal its request came with: the caller makes the signal, keeps it,
and sets it. A request may also come with a deadline (`Request::until`). Admission
looks at both before it prepares, and again before each attempt at its publication,
which is each time the ledger is asked: a request whose signal is set is refused with
`Refusal::Cancelled`, one whose deadline has passed with `Refusal::DeadlinePassed`, and
nothing of it is published: no run, no reservation, and its id is not taken. A repeat
is answered before either is looked at. The time is the executor's clock's
(`Clock::now`), so a test moves it
(`cancel::a_cancellation_that_arrives_while_a_ledger_is_asked_again_ends_the_admission`,
`cancel::a_deadline_that_passes_while_a_ledger_is_asked_again_ends_the_admission`;
before the call is prepared:
`cancel::a_request_that_is_cancelled_is_refused_as_cancelled_before_its_call_is_looked_at`).
A signal set after the last look and before the publication is not lost: the run is
admitted with its signal set, its action is not run, and it ends as cancelled.

A caller that is asked again and again is still given no turn: the ledger is asked
without a bound on the count for as long as other admissions are published first. What
ends it is the caller's own signal or deadline. A request that came with neither can
still starve (`docs/carry-over.md`).

**A deadline in a run** is carried, and ends nothing by itself: the action reads it
from its context, and its capability handles send nothing once it has passed (ADR
0006). The executor does not end a run whose deadline has passed. There is one clock
for it: the handles the executor makes hold the deadline to the executor's clock, the
one admission goes by (`Capabilities::timed_by`;
`cancel::a_handle_holds_its_runs_deadline_to_the_executors_clock`). A handle made by
other code goes by the machine's. An action that works for long without a handle asks
its context whether the deadline has passed (`Context::deadline_passed`), which goes by
the same clock, and does not compare the deadline with the machine's: `grow` does, every
64 rows
(`grow_action::grow_stops_when_its_deadline_passes_by_the_executors_clock_and_commits_nothing`).

**The generation a run reads.** A run is admitted against one generation of the store,
and reads that generation until it ends. Before it prepares the call, admission takes
a hold on the current generation (`Store::hold`): a share of the generation's file, as
a reader takes, which this process's own prune finds and leaves, with everything the
generation names. The call is prepared against that generation, and the store in the
action's context is that generation: `snapshot` gives it every time, and what it names
is read from the store. The hold is let go when the executor is done with the run,
before whoever waits for the run is told. So an input a run was admitted against, and
anything else the run reads, cannot be pruned out from under it by a deletion, by a
name being given other content, or by a prune, in this process
(`cancel::a_run_reads_the_generation_it_was_admitted_against_through_a_deletion_and_a_prune`,
`cancel::a_call_is_prepared_from_the_generation_that_was_held_and_not_from_a_later_one`,
`store::prune::what_a_writer_holds_is_left_by_its_own_prune_until_it_lets_go`).

What follows from it, and is known: a run does not see what was published after it was
admitted, its own admission included; an action that keeps a copy of its context past
its run keeps the hold for as long; and a generation that is held is not removed by a
prune, so a run that takes long keeps its generation's content on disk for as long.
What admission decides inside its own publishing step (that the run's id, the request's
id and the reservation's name are free, and what the ledger is shown) is still decided
on the generation that is current then, not on the one that is held. Between the
preparation and the admission's publication nothing holds the config or the backends
still: a config that changes in that window is not seen by that admission. That window
is accepted: the preparation is of the config it read, the record names its digest, and
the next request sees the change.

**What is not built.** Nothing bounds what a run keeps in memory. (A run that a dead
process left is marked by the next open to write: ADR 0015, "The interrupted record,
and what readers say of it".)

### Nested calls

The code is in `crates/whizbang-core/src/contract/` (`nested.rs`, `engine.rs`,
`context.rs`, `live.rs`, `record.rs`, `request.rs`) and
`crates/whizbang-core/src/capability/mod.rs`; the tests are in
`crates/whizbang-core/tests/it/contract/nested.rs` and
`crates/whizbang/tests/it/runs.rs`.

**A call from inside an action is a run of its own.** The executor in an action's
context (`Context::executor`) is no longer one that refuses. `submit`, `request` and
`start` through it admit the call under the action's run: the call is prepared and
admitted as any call is, by its own publication, with its own run id, its own hold on
the generation current at its admission, its own journal, diagnostics and record, and
its own end publication. `submit` and `request` run it on the calling thread and return
its outcome; `start` runs it on a thread of its own. `prepare`, `status`, `wait`,
`cancel` and `request_id` through it are the executor's own. The run that made the
call is its parent, and the call's deadline is the earlier of its parent's and the one
its request came with
(`nested::a_calls_deadline_is_the_earlier_of_its_callers_and_the_one_its_request_came_with`)
(`nested::a_call_from_inside_an_action_is_a_run_of_its_own_under_the_run_that_made_it`).

**Threads.** A call through `submit` or `request` runs on the thread that made it,
makes no thread and takes no place. A call through `start` makes one thread, by the
rule of "How many runs are started at once": before it is admitted it takes a place
from the same count of the store's writer that a request from outside is held to
(64 by default), a full count is a refusal (`Refusal::TooManyStarted`, recorded in
the caller's record) and never a wait, the thread is made where every run's thread is
made, and a thread that cannot be made ends the run as an error of the type `start`
and is the caller's answer (`CallError::NotStarted`). So depth and fan-out cannot
multiply threads past that one count. Inside it a run may have four runs that it
started executing at once (`STARTED_LIMIT`); a fifth is refused
(`Refusal::TooManyStartedUnder`), so one tree cannot take every place: at most 4 + 16
+ 64 = 84 by its own arithmetic, and never more than the count. Both the place and
the run's share of its parent's four come back when the run is over, before whoever
waits for it is told. A started run holds its place while its end waits for the runs
it called, so where the store's count is 1 a started run can never start a child: the
child is refused (`TooManyStarted`), and never waited for; it can still call one on
its own thread. Threads an action makes itself are not counted
(`nested::a_run_started_from_inside_an_action_takes_a_place_among_the_stores_started_runs`,
`nested::a_run_starts_only_so_many_runs_at_once_and_one_more_is_refused`,
`nested::a_run_started_from_inside_an_action_that_gets_no_thread_ends_as_an_error_and_its_caller_is_told`).

**No request id.** A call from inside an action that carries one is refused
(`Refusal::IdInside`), and the id is not looked up or taken. A nested run is known by
its parent and its place among its parent's calls. An id is scoped to the store: a
repeat would answer with a run that some other parent, or none, made, and that run is
not this parent's to wait for, to draw on its allowance, or to list
(`nested::a_call_from_inside_an_action_carries_no_request_id`).

**Levels, and the stack.** A run that nothing called is at level one, and a run at
level four makes no call: `Refusal::TooDeep` (`LEVELS_LIMIT`). A call that names an
action that is already running among the calls that led to it, its caller's or one
further up, is refused: `Refusal::CallBack`. What is on the stack is compared by the
action's name, and nothing else: not the arguments, and not the run, so the same action
called twice in a row by one run is two runs and no call back
(`nested::a_fifth_level_is_refused_and_the_refusal_is_in_the_record_of_the_run_that_made_the_call`,
`nested::a_call_back_into_an_action_on_the_stack_is_refused_by_the_actions_name`).

**The order of the refusals.** A call is held, in this order, to: no request id
(`IdInside`); the levels (`TooDeep`); the stack (`CallBack`); then, under the lock of
what the caller keeps of its calls, whether its action has come back (`CallerOver`),
the runs it has started (`TooManyStartedUnder`, for `start`), the count of its calls
(`TooManyCalls`), and the count of the whole tree (`TreeFull`); and then everything admission holds any call to, with the allowance
after readiness. The first that refuses is the refusal: a call with a request id at a
fifth level is refused for its id. For `start`, a place among the store's started
runs is taken before any of these, so a full count (`TooManyStarted`) is said first.

**Allowances.** `Context::allowance` holds an amount now: what was reserved for the
run at its admission (ADR 0007), or nothing when the executor had no ledger. A nested
call takes its estimate, the one its own admission prepared, from what its parent's
allowance has left, and that amount is its own allowance, on which the runs it calls
draw in turn. The ledger is asked once, for the run nothing called: a nested call asks
no ledger, makes no reservation (no `spend/reservations/<run>`, no name of a ledger's)
and adds nothing to what the store says was reserved (`SPEC.md` section 6: "nothing
is reserved twice"). A call whose estimate is more than is left is refused
(`Refusal::OverCaller`, with both amounts), and one whose cost has no bound is refused
as it is for a run nothing called (`Refusal::NoBound`). A parent with no amount counts
nothing, and its children have none.

*What the allowance does not hold a run to.* Only nested calls draw on it. A run's own
capability requests take nothing from what is left, and nothing checks them against
it: a parent can give all of its allowance to its children and still send requests of
its own. So what a tree really spends can exceed the root's reservation until
checkpoint 1B debits each request before it is sent (`SPEC.md` section 6;
`docs/carry-over.md`). (Built: the meter debits a run's own requests, ADR 0016, "The
meter".)

*Where it is decided.* The look at what is left and the taking are one step under the
allowance's own lock (`Allowance::take`), in memory, in the process that runs the
parent: not from a snapshot of the store, and not in the publishing step, since the
store holds nothing of it until the child is admitted. Two calls made at once cannot
both take the last of it. What was taken is given back only if the admission then
puts nothing in the store. An admission that became visible and was not confirmed
("A run with nothing behind it") is in the store, naming its parent and the amount,
so what was taken for it stays taken, though its action never runs: the admissions
that name a run never add up to more than that run was given
(`nested::a_call_whose_admission_is_visible_and_not_confirmed_keeps_what_was_taken_for_it`).
Nothing is given back when a child ends, however it ended and whatever it used: that
is settlement, and checkpoint 1B's (built: a child's remainder goes back to its
caller, ADR 0016, "An allowance holds a signed balance")
(`nested::a_nested_call_draws_on_the_allowance_of_the_run_that_made_it_and_the_ledger_is_asked_once`,
`nested::two_calls_at_once_cannot_both_take_the_last_of_the_allowance`).

*How it is recorded.* A child has no reservation record. Its admission
(`admission/1`, which gains the field `parent`, a run id or null, after `request`)
names its parent and says the amount in `reserved_micros`; its run record says the
same in `identity.parent` and `spend.reserved_micros`. So what settlement needs is in
the store: the one reservation, of the root; and for every run under it, durably from
its admission on, which run it drew on and how much. A run with a parent and an
amount drew on its parent; a run without a parent has a reservation of that amount. An
admission with a parent and a request id, or one that names itself as its parent, is
refused on reading. The parent's remaining allowance is not written anywhere while the
parent runs: after a crash it is the reservation less the amounts of the admissions
that name the parent.

**What is refused inside a run is in its record.** Every call an action makes through
its context to run another action (`submit`, `request`, `start`) that is refused, for
any reason (the six above and below, an action that is not registered, a call the
descriptor does not allow, an input that is not there, a call that is not ready), is
kept for the record of the run that made it: `outcome.refusals`, in order, each with
the action when what the call named is an action's name by the rule (null otherwise),
the kind of refusal as a word, and the refusal's sentence. No run exists for any of
them. `prepare` and the questions after a run are not calls to run something and are
not recorded. The sentence is redacted and then cut, in that order (the rule of "What
an action or a panic says is cut", and then 512 characters, `REFUSAL_WHY_LIMIT`). A
refusal can quote a part of the call that was cut before it reached the record, so a
call any of whose own texts (the action's name, an argument's name or text, a port's
name) holds a secret is recorded with a sentence of fixed words and no action. The
first 256 refusals are listed (`REFUSALS_LIMIT`) and the rest are counted in
`outcome.refusals_omitted`. A call refused after the record was written, by something
the action left behind, is recorded nowhere
(`nested::what_is_refused_inside_a_run_is_recorded_with_the_secrets_taken_out_and_within_a_bound`).

**The record lists the calls.** `steps` holds one element for each call that was
admitted, in the order of admission: the word `call`, the child's run id, the action,
and how the child had ended, or null for a child that was abandoned ("A run with
nothing behind it"): a run waits for the runs it called, so every other has ended. The child's arguments, inputs and outputs are in the child's own
record, which the step names: that is the spec's "reference to its result". A run
makes at most 256 calls that are admitted (`STEPS_LIMIT`); one more is refused
(`Refusal::TooManyCalls`), so the list is never cut. And the runs under one run that
nothing called, at every level together, are at most 1,024 (`DESCENDANTS_LIMIT`): one
count for the tree, taken when a call is taken and given back if the call puts no run
in the store, and the next call anywhere in the tree is refused (`Refusal::TreeFull`)
and recorded where it was made. Without it four levels of 256 calls would be sixteen
million runs
(`nested::the_runs_under_one_run_that_nothing_called_are_bounded_at_every_level_together`,
with a count of five set for the test). The bound is low because a call
is two publications and the cost of a publication grows with what the store holds:
256 calls from one run took about three seconds on the test kit's disk, and 1,024
took fifty (`docs/carry-over.md`). With both lists full a record stays far under
`RECORD_MAX_BYTES`
(`nested::a_run_calls_as_many_actions_as_its_record_lists_and_one_more_is_refused`).
`run/2` is still the version: these fills are among those it shares until the tag (ADR
0005). The schema and the types refuse the same records, with the differences the
schema cannot state held by the types alone
(`nested::what_is_no_parent_no_step_and_no_refusal_is_refused_by_the_types_and_by_the_schema`).
`whizbang runs show` prints the parent, the steps and the refusals; `runs list` gives
a run that was called one more field, `called by` and its parent.

**A cancellation reaches descendants.** A child's signal is a signal of its own that
is also set whenever its parent's is (`Cancellation::under`), and, when the nested
request came with one, whenever that one is. Nothing is passed down and there is no
list to walk: once a run's signal is set, by `cancel` under the run's lock or by
whoever holds the signal, the signal of every run under it reads as set at that
moment, and their capability handles, which are bound to their own signals, send
nothing more. Cancelling a child sets nothing above it: its parent goes on, and reads
`cancelled` as the child's outcome. Each run still ends by its own rule: a descendant
whose action comes back after the cancellation ends as `cancelled`, with its own
record, and one that had already entered its commit step completes, and keeps what it
committed
(`nested::cancelling_a_run_cancels_every_run_under_it_and_a_call_made_after_is_refused`,
`nested::cancelling_a_run_that_another_run_called_does_not_cancel_the_run_that_called_it`).

Deleting an executing run reaches its descendants in the same way: the deletion sets
the run's signal ("A run that is deleted while it executes"), and every signal under
it reads as set. The callback the store runs for it takes the run's lock to set the
signal, lets it go, and then tells those who wait on the signal; it publishes nothing
and waits for nothing
(`nested::deleting_an_executing_run_tells_the_runs_it_called_to_stop`).

**And refuses new ones.** A call from inside a run whose signal is set, its own or one
above it, is refused (`Refusal::Cancelled`) with no run: the call's signal is under
its caller's, and admission looks at it before it prepares and again before each
attempt at its publication ("Cancelling an admission"). Nothing more is decided under
a lock here, because there is no state to pass down that a lock would guard. A signal
that is set between the last look and the child's publication is not lost: the child
is admitted with its signal set, does not run its action, and ends as `cancelled`.
That window is the one "Cancelling an admission" already accepts, and in it the
difference is a cancelled run with a record in place of a refusal.

**When a parent is terminal.** When an action has come back, by a return or a panic,
its run does three things before it enters its commit step. It closes: from here on a
call through the run's context is refused (`Refusal::CallerOver`), and a request
through one of its capability handles is not sent (the fault `cancelled`); each is
decided under the lock that counts it, so a call or a request is either waited for or
refused. It waits until every call that was taken is refused or has a run that is
over, ended or abandoned; a child waits for its own in the same way, so that is every
descendant. And it waits until every request its handles sent is accounted for.

*Accounting for requests* is what ADR 0006 said it would be: inside the handle, with
no change to a trait. A context's handles share one count (`Tally`). A handle counts a
request just before it calls its backend, after every check that sends nothing, and
accounts for it when the backend's call is over: answered, failed, or unwound by a
panic. A request a backend still holds is outstanding. Each request is kept for the
run's record, in `models` and `time.durations` (ADR 0009).

While it waits, the run is executing: `status` says `NotEnded { here: true }`, `wait`
does not return, the store holds no record of it, and a `cancel` is accepted and
reaches what it waits for
(`nested::a_run_stays_open_while_a_capability_request_is_outstanding_and_ends_when_it_is_accounted_for`,
`nested::a_run_stays_open_while_a_run_it_started_is_not_over_and_a_cancel_still_reaches_both`).

*The limit, which is known.* Neither wait has a bound. A child whose action never
comes back, and a backend that never answers and does not look at its bounds, keep
every run above them executing for as long as the process lives: a cancel is accepted
and changes nothing, and `wait` does not return. Nothing here kills a thread. A
deadline ends nothing by itself, as before; a child's deadline is the earlier of its
parent's and the one its request came with.

**A wait from inside an action.** `wait` through a context's executor is held to two
rules of its own. A wait for the run that asks, or for a run above it, is refused
(`Refusal::WaitAbove`): that run is over only after the one that asks, so the wait
could never end; each run carries the ids of the runs above it for this. And any other
wait is given up when the run that waits is cancelled, itself or through a run above
it (`Refusal::WaitCancelled`): a signal tells those who wait on it when it is set by
a cancellation, after the lock it was set under is let go, and the waiter looks at the
signal under the lock of the run it waits for, so the telling is never between its
look and its wait. The signal decides when both are so: a wait by a run whose signal is
set says `WaitCancelled` whatever became of the run it waited for, one that is over
included, and a wait that is begun by a cancelled run says it at once. Without that
rule the answer depended on who looked first, and one of two runs that waited for each
other was told that the other had ended as cancelled
(`nested::a_wait_by_a_run_that_is_cancelled_is_given_up_whatever_became_of_the_run_it_waited_for`).
The signal is looked at before the wait, in it, and once more when the run has an
answer, so a cancellation that lands at any moment before the wait has returned is
what it says
(`nested::a_cancellation_that_lands_after_a_wait_looked_at_its_signal_still_gives_the_wait_up`,
which stops at the moment between the first look and the look at the run). A signal
that is set after the wait has returned changes nothing of what it returned. A
deletion of a run tells those who wait as a cancellation does
(`nested::deleting_an_executing_run_wakes_a_run_under_it_that_waits_for_another`). So
two runs that wait for each other are freed by cancelling either, or a run above
them. Both refusals are in the record of the run that asked,
with no action. `wait` on an executor from outside is unchanged
(`nested::a_wait_for_the_run_that_asks_or_for_a_run_above_it_is_refused`,
`nested::two_runs_that_wait_for_each_other_are_freed_when_a_run_above_them_is_cancelled`).
What is still without a bound is the wait of a run's end for what its action started.

**A completed child's outputs remain.** A child commits in its own publication, when
it completes, and nothing its parent does afterwards touches that: the parent failing,
being cancelled, panicking, or having its own end refused by the store leaves the
child completed, its outputs under their artifacts' names and among its own names, and
its record naming the parent. "Produced under a failed parent" is read from the two
records: the child's `identity.parent`, and the parent's status, with the child among
its `steps`
(`nested::a_completed_runs_outputs_remain_when_the_run_that_called_it_does_not_complete`).

**How a parent reads what a child committed.** A run reads the generation it was
admitted against ("The generation a run reads"), which is older than anything a run
it called committed. One thing is added to that view: when a child's end is
published, the name of each artifact its outcome lists (`artifacts/<type>/<identity>`)
is added to the parent's view, as the generation current at each look holds it. The
child's outcome, which the nested call returns, gives the identities; the parent reads
them through `Context::store` as it reads any artifact. Nothing else that was
published since the parent's admission is seen: not the child's run, and not an
artifact some other run committed meanwhile. A parent hands such an artifact back as
its own output, and gives it as the input of a second call, which is admitted against
the generation current then and so finds it
(`nested::a_run_reads_what_a_run_it_called_committed_as_its_own_output_and_as_the_input_of_a_second`).
Only the outputs of a run's own children are added, not those of runs further down. An
added name is looked up in the current generation and is not covered by the parent's
hold: content that a later `put` under that name replaced, and a prune then removed,
between a look and the read fails that read. No code of whizbang replaces an
artifact's name with other content while a run executes (`store import` is the one
writer of its store).

Since plan m3, task Q1 (its third pull request), that name is a name of the first run of
the tree, the one nothing called, and not a name outside runs: the commit step of a run
that another run called gives it there ("What deleting a run removes", as built). Every
run's view of the store adds the names of its tree's first run, so a parent, a sibling's
later call and the judge's crops of an aligned frame read it, and the second call above is
admitted with it; a run of another tree is refused it as missing
(`store::holds::another_root_run_cannot_read_a_childs_image_of_this_one`).

**What is not built.** A parent's record does not list a child whose admission became
visible and was not confirmed: that child is abandoned, never ran, and names its
parent in its own admission. What was taken for a child is not given back when it
ends (it is since checkpoint 1B: ADR 0016). The store in a context takes a snapshot of the current generation at every look
once a child has committed (`docs/carry-over.md`).

**What the executor in a context answers holds no path.** An action's messages are
kept in its run's record, and a `StoreFailure` has the store's own error behind it,
by name (`StoreFailure::cause`), with the paths it names. So every answer of the
executor an action is offered is made without them before it leaves: a failure of the
store from `prepare`, `submit`, `request`, `start`, `status`, `wait`, `cancel` and
`request_id`, and the failure inside `RunState::Abandoned` wherever a state is
answered (`Watched`, `Cancel::NotAccepted`, `Answer::Repeat`). What is behind such a
failure is `store::Error::WithoutPaths`, the same words and nothing else. With the
store in a context (ADR 0005, "Redaction"), that is every way an action is handed
anything of the store's: nothing else a context holds, its events, its diagnostics,
its allowance, its capability handles and its signal, has a store's error in it
(`nested::the_executor_in_a_context_answers_a_failure_of_the_store_without_a_path_in_every_method`,
`nested::an_abandoned_run_is_shown_to_an_action_with_a_failure_that_holds_no_path`).
A caller outside an action, a door, is handed the failure with its cause as before.

**A run may freeze the actions its calls are held to** (`Context::freeze_calls`, ADR
0009): a call of any other action is then refused (`Refusal::NotOffered`), and so is a
call that gives an input the run was not given and no run it called committed
(`Refusal::NotReadable`). Each is recorded as any refusal inside a run is.

### The first door

`whizbang rascal grow` is the first command that runs an action
(`crates/whizbang/src/door.rs`). What it does around the executor is what each door
after it does.

- **One entry point.** It makes a `Request` and hands it to `Executor::request`, and waits.
  It prepares nothing itself: a call the action cannot take is refused by the executor,
  in the executor's sentence, before any run exists.
- **A request id goes through the executor.** The text a caller gave as an id is handed
  to `Executor::request_id`, which refuses text that holds a secret without showing it
  (ADR 0007), and never to `RequestId::parse`
  (`rascal::a_request_id_that_holds_a_secret_is_refused_without_being_shown`).
- **The panic hook.** The binary replaces the process's hook, first of all, with one that
  prints one fixed line and nothing of the panic: not its text, and not its place in the
  source. A panic in an action still ends its run as an error, and the door then says so
  from the run's outcome, which has the secrets taken out
  (`rascal::a_panic_leaves_nothing_it_said_and_no_place_in_the_source_on_stderr`). A
  panic outside an action ends the process with the exit code 101 and that one line.
- **What is printed.** What the executor says of a run has had the secrets taken out and
  been cut already; the door escapes it, so that no control character reaches a
  terminal, and cuts nothing shorter. A refusal is the executor's sentence as it is,
  which quotes what it quotes escaped. The binary then passes every complaint, of
  every command, through the same escape where it prints it: a store's failure names a
  path, which is whatever a caller typed or a folder held (`escape.rs`, a test for
  each command). The escape leaves a backslash as it is, so doing it twice is doing it
  once. Text the executor never saw, such as
  something given as an artifact's identity that is none, is not said back: a door holds
  no list of secrets to take out of it. The parser of the command line does say back
  what was typed, in its own usage errors, and printed them itself, a carriage return
  and all: the binary now takes the parser's error and prints it line by line through
  the same escape, with exit code 2 as before. The line breaks are the parser's, and
  one typed inside an argument stays a line break; help and the version hold nothing a
  caller typed and are printed as the parser prints them
  (`escape::a_usage_error_shows_what_was_typed_with_no_control_character`,
  `escape::printable_escapes_every_control_character_and_leaves_nothing_a_terminal_obeys`).
- **One process owns every run it makes.** The command runs the action in its own
  process and waits for it. The table of open runs is that process's ("Cancellation"),
  so no other process can cancel the run or wait for it: a second process sees it as
  admitted and not ended. That is stated, and not solved: a door that is not the process
  that runs the action, such as the server, has to route a cancel, a status and a wait
  to the process that owns the run (`docs/carry-over.md`).
- **Exit codes.** 0 when the run completed; 1 when nothing ran or the run did not
  complete; 2 for a command line that was not understood; 3 when the output could not be
  written. They are those of the store and runs commands.

## Consequences

- An action returns artifacts. `Produced` is no longer made only as nothing, and is no
  longer `Eq`: an artifact holds numbers that are not.
- A completed run's outputs are in the store when the run is reported, and can be the
  inputs of the next call (`commit::an_output_one_run_committed_is_an_input_of_the_next`).
- The end publication of a completed run stages every output's file. An output is a
  whole canonical file held in memory from the moment the action hands it back to the
  end of the publication.
- The store has a third way to give a name outside runs content, `Publication::keep`,
  beside `put`, which replaces, and `create`, which refuses the publication.
- `whizbang store import` still looks at a snapshot and then puts (ADR 0002). It is the
  only writer of its store while it runs.
- A run whose action panicked has a record, and a repeat of its request is answered with
  the error. `RunState::NotEnded { here: true }` no longer covers a panic (ADR 0007),
  nor, since the third part, a run whose end could not be written: that is `Abandoned`.
- A run holds names that are committed outputs, where every name of a run was a
  diagnostic reference before. `runs show --diagnostic` refuses one, as it refused any
  output.
- Deleting a run leaves the artifacts it committed, under their names outside runs.
- Reversing this costs every action written against `Produced`, and the guarantee every
  caller reads a completed outcome by.

- `Executor` has three more methods, and `Answer` a third case, `Started`. `Engine` is
  cloned cheaply: a started run's thread holds one, with the store.
- `Refusal` has `NoSuchRun` and `TooManyStarted`; `CallError` has `NotStarted`.
- A `wait` for a run this process ended answers a little later than a `status` says
  `Ended`: when the executor is done with the run, not when its end is visible.
- A test makes its threads through the test kit, and `just check` refuses one that does
  not.
- A caller that starts runs handles `TooManyStarted`: it waits for one of its runs and
  asks again, under the same request id.
- A progress message over 4,096 characters is cut where it was kept whole.
- A run's events are kept after its end was published or refused, until the last holder
  of its live state lets go.

- `Executor` has `cancel`, and `Cancel` is its answer. `Request` carries a signal and a
  deadline, which are no part of its fingerprint; `Refusal` has `Cancelled` and
  `DeadlinePassed`; `Clock` tells an instant as well as a time of day.
- `Capabilities` holds backends, where it held handles: `Context::new` makes the
  handles, and `Context::capabilities` gives `Handles`. `Engine::with_capabilities`
  gives an executor its backends.
- A run's call is prepared from, and its action reads, the generation that was current
  when its admission began, and never a later one. `Store::hold` is how: a share of a
  generation's file, held by the writer itself.
- `RunState` has `Abandoned`. A caller that matched `NotEnded { here: true }` to mean
  "do not send it again" matches `Abandoned` too.
- A run whose cancellation was accepted says `cancelled` in its record and in its
  request's ending, and what its action answered after the cancellation is recorded
  nowhere but in its diagnostics.

- An action's context holds an executor that runs calls. `Refusal::NoNestedCalls` is
  gone; `Refusal` has `TooDeep`, `CallBack`, `OverCaller`, `CallerOver`,
  `TooManyCalls`, `TreeFull`, `TooManyStartedUnder`, `IdInside`, `WaitAbove` and
  `WaitCancelled`, and each refusal has a kind as a word
  (`Refusal::kind`).
- `Allowance` holds an amount, or none. `Cancellation` can be under others.
- `admission/1` has the field `parent`, and an admission written before it is not
  read; `run/2` fills `identity.parent`, `steps` and `outcome.refusals`, and gains
  `outcome.refusals_omitted`. A store is not kept before the tag of checkpoint 1A
  (ADR 0005).
- A run's end can wait, without a bound, for what its action started.
- The store in a context is no longer one generation exactly: it gains the names of
  what the run's children committed.
- A capability handle made by a context counts its requests, and sends none once the
  run's action has come back. A handle made by other code (`FillHandle::new`) counts
  nothing.

Task A7 is built with this part. What it leaves is on `docs/carry-over.md`.

## Alternatives

- **Let an action write its outputs to the store as it makes them, and mark the run
  completed at the end.** Turned down: a crash between two of those writes leaves an
  output of a run that never completed, which the spec forbids, and something would have
  to find and remove it.
- **Stage outputs in a publication the action holds.** Turned down: the action would
  hold the store's one way in, and a publication that an action abandoned or leaked
  would keep content from a prune for as long as the process lived.
- **The artifact's name alone, and no reference of the run's own.** Turned down: the
  store would then count a run that committed outputs as holding none, the file a run
  made with its own origin would be named by nothing when the store already held the
  artifact, and nothing of a run's outputs would go when the run is deleted.
- **The run's own reference alone.** Turned down: an artifact is taken as an input by
  its identity (ADR 0004), through its name outside runs. What `store delete` should do
  with that name is on `docs/carry-over.md`.
- **Refuse a commit whose artifact the store already holds with another origin.** Turned
  down: the run did its work and produced that artifact; which origin is stored is not
  its failure.
- **Let the executor look for the artifact first and skip the write.** Turned down: that
  is an answer from a snapshot, and another publication can come between the look and
  the publishing step.
- **Let a panic unwind,** as before. Turned down: the run then has no record, its
  diagnostics are lost, and its request is answered for good as a run that has not
  ended.
- **Look at the signal once before the commit, as rascal did.** Turned down: a
  cancellation set between the look and the commit is lost, and whoever set it is told
  nothing, or is told it was accepted when the outputs were committed.
- **Hold one lock for all runs across the commit,** so that a cancel waits on the lock
  itself. Turned down: every status and every other run's cancel would wait for one
  run's publication, which the spec forbids ("status and cancel stay responsive").
- **Let `cancel` wait for an accepted cancellation's run to end.** Turned down: an
  action that does not look at its signal would hold the caller for as long as it
  runs. `wait` is there for a caller that wants the end.
- **Take a reason with a cancellation, and record it.** Turned down for now: it is one
  more text a caller gives that could hold a secret, and nothing reads it.
- **Cancel an admission by its request's id.** Turned down: a request need not have an
  id, and an id that is not admitted yet names nothing in the store, so the executor
  would keep a second table, of admissions in progress, beside the store's table of
  open runs.
- **Let a run read the current generation, and only hold the one it was admitted
  against.** Turned down: what the action reads would then depend on what was
  published while it ran, and a name it was admitted against could be given other
  content under it.
- **Give a child the parent's own signal.** Turned down: cancelling the child would
  cancel its parent, and `cancel` of a child by its id is a cancellation of that run.
- **Keep a list of a run's children and set each one's signal when the run is
  cancelled.** Turned down: a child admitted while the list is walked is missed, or
  the walk holds a lock across admissions. A signal that reads the ones above it has
  no such moment.
- **A reservation record for each child.** Turned down: every reader of reservations,
  the ledger first, would have to tell a child's from a root's to keep from counting
  the same money twice, and the spec says nothing is reserved twice.
- **Decide the child's share in the store's publishing step,** by a name the admission
  makes. Turned down for now: the parent's remaining allowance is not in the store,
  and all the children of a run are admitted by the one process that runs it.
- **Let a nested call carry a request id.** Turned down: see "No request id".
- **Enter the commit step when the action comes back, and wait for its children
  inside it.** Turned down: a cancel of the parent would then be too late, would wait
  for children it could no longer reach, and those children could not be stopped.
- **Let a parent read the current generation.** Turned down for the reason "The
  generation a run reads" gives; adding the children's outputs alone keeps what a run
  reads to what it was admitted against and what it asked for.
- **Return handles, or the artifacts themselves, with the child's outcome.** Turned
  down: an outcome is what `status` and a repeat also answer from a record, and
  artifacts are read from the store by identity everywhere else.
- **Copy a child's arguments into the parent's step.** Turned down: they are in the
  child's record, and are text without a bound in a record that has one.
- **Refuse a prune while a run executes** (`docs/carry-over.md` offered it). Turned
  down: the store would need to know of the executor, and a long run would stop every
  prune instead of keeping one generation.
