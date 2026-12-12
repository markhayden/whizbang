# 0033. Recipes: the format, the runner, `run/5`

Status: accepted.
Date: 2026-11-18
Amended: 2026-11-19, with task K1 of plan m4. Added: "A run from a step": the runner's
`from`, the artifacts given in place of the outputs of the steps before it, what is
refused, and the plan that reserves for the stretch alone; and that a recipe hands back
the findings of a last step that declares them (ADR 0035).
Amended: 2026-12-08, with task B0c of plan mU. Added: "What a stopped run keeps": the
outputs a recipe's run that ended before its last step keeps for the run that continues
it, held until it is deleted.
Spec: section 3 ("Primitives, recipes and loops", "Nested calls", "What every run records"),
sections 4 and 6; plan m3 (`docs/plans/archive/m3-milestone-3.md`), task R1; ADR 0003, ADR 0005,
ADR 0008, ADR 0009, ADR 0013, ADR 0016, ADR 0025, ADR 0032

## Context

`SPEC.md` section 3 makes a recipe a named, typed sequence of steps over primitives and
other recipes, the level that is advertised first. Rascal ran its tasks as recipe files
(`crates/rascal-core/src/recipe.rs` and `docs/recipes.md` at the commit `docs/sources.toml`
pins), each step an op of its registry, with its own journal. Whizbang has the pieces a
runner needs already: an action of the kind `Recipe` (ADR 0003), nested calls through the
executor in a context, each a run of its own under its caller with a share of the caller's
allowance (ADR 0008, ADR 0016), and a run that freezes the actions it calls (ADR 0009).

## Decision

**The format, `recipe/1`, is rascal's file** (`crates/whizbang-core/src/recipe/mod.rs`): the
keys `version` (1), `name`, `use_case` and `projection` (read and kept), `[inputs]` (each an
artifact type or `Text`, and `optional`), `[[step]]` (an `id`, an `op` of the build, `inputs`
binding each port to `inputs.<name>` or `<step>.<output>`, `constants`, and every other key an
argument), and `[outputs]`. Two keys more are required of a recipe whizbang runs: `purpose`,
what it is for, and `use`, when to use it, each one line under the rule of a purpose. A file
is at most 64 KiB, and a recipe has 1 to 32 steps, each setting at most 16 arguments.
Rascal's `[outputs] render` is read and refused when the recipe is checked: a rendering is a
step of the action `render`.

**Checked when it is read, against the descriptors** (`Recipe::check`): every op an action of
the build; step ids names of the rule of an action, each once; every binding an earlier
step's output or a declared input, of the port's type; a port that takes several bound to an
output that returns several, and one that takes one to one that returns one (rascal's rule;
its `<port>_<n>`, one artifact of several, is not taken); a text input bound only to a text
or a choice argument, never a port; an optional input only where the port or the argument
may be left out; every required port and argument given; every argument the action's, of its
type (a whole number is a number where the action takes a number, as rascal resolved it); a
constant set the action's argument `constants`, a choice of its sets' names. Every refusal
names the recipe and the step.

**The runner** (`crates/whizbang-core/src/recipe/runner.rs`) makes a checked recipe an action
of the kind `Recipe`: an argument for each text input and a port for each artifact input;
`set`, the overrides of one run; `until`, a choice of the step ids; an output for each of the
recipe's, which applies only without `until`; and the needs of its steps' actions, one need of
each capability, for as many requests as the steps send together. Its run:

- notes the digest of the recipe's text as the setting `recipe.digest`, so every run pins the
  file it ran;
- refuses, before anything runs and naming the step, an override whose step the recipe has
  not, or whose argument the step's action does not take, or whose value its type refuses,
  or whose argument chooses a need's backend or names one of its features: what the steps
  need was reserved for at admission, and an override does not change it;
- freezes its calls to its steps' actions (ADR 0009), so it calls nothing else and gives a
  step only its own inputs and what an earlier step committed;
- calls each step through the executor in its context, in order, with values passed by their
  identities, an absent optional input leaving its port or argument out; each is a run of
  its own, a child of the recipe's, whose share is taken from the recipe's allowance: the
  recipe was reserved for all its steps once, and nothing is reserved twice;
- looks at its signal before each step: a cancelled recipe's step is cancelled with it (its
  signal is under the recipe's), and no other starts;
- ends with the step that failed, naming it, when one does not complete;
- with `until`, stops after that step and hands back that step's outputs as its own, at
  the ports `until_<step>_<port>` (amended with plan m3, task Q1's third pull request: a
  step's own outputs are names of the recipe's run alone, which no later command could
  take; handed back, the recipe's run commits them outside runs and holds them, so the id
  a door prints is an input of any later call until that run is deleted;
  `runner::a_run_until_a_step_hands_back_its_outputs_which_a_later_call_takes_until_the_recipe_is_deleted`,
  `cli::rascal_remove_prompt_until_feather_hands_back_the_mask`).

A user's own recipes are files listed under `[recipes] paths` in the config, at most 16
absolute paths (not in the config's digest: the run records the file's), each read once as a
regular file under its own name, not a link, not writable by its group or others, and checked
as a shipped recipe is. A recipe file holds no code and names only actions of the build, so
it runs nothing the build does not. The shipped recipes are files under
`crates/whizbang-rascal/recipes/`, built in, read and checked the same way.

**`describe` and the server.** A descriptor may say `use` (description version 8); a recipe
does. A description lists recipes first already (version 3); `whizbang serve` now lists its
tools in that order too.

**`run/5` (amends ADR 0013, after ADR 0025).** A step of a recipe is a step of the kind
`recipe`: the call's `run`, `action` and `status` as before, the step's `id`, the `arguments`
the recipe gave the call (overrides applied, the constant set apart, each text with the
secrets taken out and cut at 64 characters, at most 16), and `constants`, the set it named or
null. A record is written in the oldest version that holds all of it: one that lists a step
of a recipe is `run/5`; any other is `run/4`, as before, so no
record and no test of a run that is no recipe changes. `run/5` is read beside `run/4`,
`run/3` and `run/2`; a step of a recipe in a record of another version is refused, and a
step that says what its kind does not is not written back as it was, and is refused. The
schema is `crates/whizbang-core/schemas/run-5.json`; the fixed vector is `of_a_recipe` in
`crates/whizbang-core/tests/it/contract/record.rs`. A record's steps of a recipe add at most
32 × 16 × about 450 bytes, about 230,000, inside the room ADR 0025's sum left.

**How a parent reads what a child committed (amends ADR 0008).** The names a child committed
are resolved once, when its end is published, from the generation current then; a look at
the parent's store then adds them with no read (`context::a_childs_names_are_resolved_once_and_a_look_reads_no_file`).
Where that read fails, the names are left to the next look, which reads as every look did.

**How many calls a run makes (ADR 0008, kept).** Two limits, not to be confused: a recipe
has at most 32 steps, its own limit (`recipe::STEPS_MAX`, checked when it is read); any run,
a recipe's among them, makes at most 256 nested calls (`STEPS_LIMIT`). `STEPS_LIMIT` stays 256. Measured on the
owner's Mac in the tests' build, one run of nested calls of an action that does nothing, in a
store that held nothing else (`store::volume`): 32 calls in 1,932 ms, 256 in 18,879 ms (about
74 ms a call, two publications each, every one synced), the last generation 149,793 bytes
(585 bytes a run); a first try at 300 took 23,294 ms. A thousand would take over a minute, so
the limit is not raised: a recipe has at most 32 steps, well under it, and what a call costs
is the syncs of its two publications more than the size of the generation. CI runs eight
calls, under a second (`store::volume::a_run_of_many_nested_calls_publishes_within_the_measured_bound`);
the run at the limit is `#[ignore]`d and run by hand.

**The order of a segmenter's answer** is fixed by `segment` (version 2.1.0), whatever backend
answered: best score first, then the box's top, left, right and bottom, then the predicted
IoU, none first and then the higher, then the plane's bytes (`segment::in_order`).

**`until` and the last step (amended with F1's second pull request of plan m3).** `until`
names a step before the last: running to the last step is running the recipe, so a recipe
of one step has no `until`. A capability only the last step needs (no earlier step states
it) is needed only when `until` is not given (`When::NotGiven`), so a run that stops
early reserves nothing for a step it never reaches and needs no backend for it:
`remove_prompt` ends in `fill`, and `--until feather` gives the mask alone with no filler
configured (`cli::rascal_remove_prompt_until_feather_hands_back_the_mask`). A need an
earlier step states too is needed whatever `until` says
(`recipe::a_checked_recipe_gives_each_value_its_arguments_type_and_states_what_its_steps_need`).
A condition on the value of `until` (a need for each step it may stop before) would take
a new kind of condition in the descriptor, which says only whether an argument is given;
the recipes that fill end in `fill`, so the last step is where the paid need is.

**`until` alone plans its stretch (amended with plan mU, task B0e, item 4).** Not every
recipe that fills ends in `fill`: `seam` fills, then puts the canvas back, so its filler
was needed whatever `until` said. A call with `until` and no `from` is now planned as a
run from a step is (ADR 0004, "A call's plan"; "A run from a step" below): the stretch
from the first step to `until`, for each capability the requests of its steps alone. So
a capability no step of the stretch needs is not needed, not resolved and not reserved,
and `seam` until `ramp` is ready with no filler configured
(`recipe::a_seam_until_ramp_needs_no_filler_and_reserves_nothing_for_one`); the whole
recipe, and a stretch that reaches its `fill`, still need one
(`recipe::a_seam_whole_still_needs_its_filler`). A call with neither `from` nor `until`
plans nothing, as before. Being planned, a door's call with `--until` alone now prints its
`plan:` line before it runs and is sent expecting that plan, as one with `--from` was.

**What a recipe hands back is its steps'.** An output a step committed is taken as the
recipe's output by the executor's check of what an action hands back, since a run the
recipe called committed it (ADR 0008; plan m3, F1's second pull request: a stored
artifact handed back is taken as it is only when the call gave it or a run it called
made it; any other must be one the store holds as this action's).

### A run from a step

Added with plan m4 (`docs/plans/archive/m4-the-loop-and-a-release.md`), task K1, item 2. The loop
must see a mask before it pays for a fill, and a recipe hands back nothing before its
end but through `until`. So the runner gains `from`, the mirror of `until`.

- **The argument.** `from` names a step after the first. The recipe runs that step and
  those after it; the steps before it do not run. With `until`, it runs the stretch from
  the one to the other. A recipe of one step has neither.
- **What is given.** For each output port of each step before the last, the recipe has
  an input port `from_<step>_<port>`, of the port's type, taking as many artifacts as
  the port hands back at most. What is given there stands in place of that output: a
  later step, or an output of the recipe, bound to it takes what was given. The recipe's
  own inputs are given as for any run of it, those only a skipped step takes among them:
  what a port or an argument requires does not depend on another argument.
- **What is refused, before any step runs.** A step the recipe does not have, and its
  first step (the argument's choices); an artifact that is not of its port's type (the
  input is refused when the call is prepared, as any input is): neither makes a run. And
  the run is invalid, with no step run: when `from` comes after `until`; when something
  is given for a step that runs, or with no `from`; when a step of the stretch, or an
  output the recipe hands back, takes an output of a skipped step that was not given,
  whether the port that takes it requires one or may be left unbound, since a whole run
  binds what that step made (only an output that step may hand back none of may be
  left out); when more than 64 artifacts are given, which is as many as the record
  lists; and when a step of the stretch takes what a skipped step measured, which
  nobody can give. A recipe's own input may not be named `from`, nor begin with
  `from_`: those are the runner's names, and such a recipe is refused when read.
- **Nothing is reserved for a step that does not run.** The recipe plans such a call (ADR
  0004, "A call's plan"): its plan states, for each capability, the requests of the
  steps of the stretch alone, so a capability only skipped steps need is not resolved,
  is not missing where none is configured, and adds nothing to the estimate. The
  features asked of a capability stay those of every step that names it. A call without
  `from` plans nothing and is prepared as before, `until` included (amended with plan mU,
  task B0e: a call with `until` alone plans its stretch too, above).
- **The record** says where the run started and what it was given (`started`, `run/6`,
  ADR 0005), and lists the steps that ran.

Tests: `runner::a_run_from_a_step_runs_that_step_and_those_after_it_with_what_it_was_given`,
`runner::a_run_from_one_step_until_another_runs_that_stretch_alone`,
`runner::a_run_from_a_step_reserves_nothing_for_the_steps_before_it`,
`runner::a_run_from_a_step_that_lacks_an_output_a_later_step_needs_is_refused_before_anything_runs`.

### What a stopped run keeps

Added with plan mU (`docs/plans/archive/mU-build.md`), task B0c, item 3 (D-02). A run from a step
is how a recipe's run that ended early is continued: the playground offers it for a run
that stopped where `until` said, failed at a step, or was cancelled at a step. What a
step's run commits is a name of the recipe's run alone, which only the runs under it read
(plan m3, task Q1, item 3), so a new run of another tree could not take it; only the
outputs of the step `until` named were held outside runs, as the recipe's own.

- **Where a continuation starts** (`recipe::resume::Shape::resumes`). From the step after
  the one `until` named, or from the step that failed or was cancelled; and, where a step
  from there to the stretch's end takes what an earlier step measured, which no artifact
  holds and nobody can give, from the earliest such measuring step, again until none does.
  A start at the recipe's first step is no continuation: the run is run again.
- **What crosses** (`Shape::crossing`). Every output of a step before the start that any
  step from the start to the recipe's last takes, or that an output of the recipe takes:
  to the last step even for a run with its own `until`, since its continuation, which
  keeps that `until`, stops there and is continued again, and binds what crossed into it.
- **What is kept.** A recipe's run that nothing called and that ends before its last
  step, by `until` or by a failure or a cancellation at a step, asks that each output its
  own steps committed that crosses into a continuation from where it ended be held
  outside runs once it ends (`RunFacts::keep_outside`): the executor holds it, in the one
  publication that ends the run, as the run holds what it commits, until the run is
  deleted. What it was given in place of the steps before its start it holds already, as
  it holds every input it takes. Nothing else of its steps is held: an output only an
  earlier step took stays the run's alone. A run that completed whole keeps nothing more.
  A run stopped by `until` asks only once it has read back the outputs of the step
  `until` named: one that cannot read them ends as an error of the type `output` and
  holds nothing for a continuation
  (`runner::a_run_until_a_step_whose_outputs_cannot_be_read_holds_nothing_for_a_continuation`).
- **A continuation of a continuation.** The run it continues was given, at its
  `from_<step>_<port>`, what crossed into it; its `Started.given` (`run/6`) says so, and the
  door binds those identities again (`play_resume`). Provenance names the immediate
  source only (`run/9`, ADR 0005). Once that source is deleted, the continuation's record
  offers no continue: it is run again.

Tests: `recipe::a_recipe_that_fails_at_fill_keeps_the_outputs_that_cross_the_boundary_until_it_is_deleted`,
`play_resume::a_continue_past_a_measuring_step_starts_at_the_measuring_step`,
`play_resume::stop_continue_fail_continue_binds_the_skipped_steps_outputs_from_the_middle_runs_given`,
`play_resume::a_continuation_whose_source_was_deleted_offers_no_continue`.

## Consequences

The tasks of rascal and the use cases of squint are recipe files from here on (O1 to O5, Q1).
Two needs of one capability across steps are one need of the recipe, with every feature any
step asks: a recipe whose steps ask one capability of two backends is handed the first's
(the carry-over row on two needs of one capability). The executor built with a digest alone
(`Engine::over`) is not changed here (the carry-over row on `Engine::over`).

## Alternatives

- **Recipes as Rust code.** No file a user can write; rejected by `SPEC.md` section 3 and by
  rascal's practice.
- **`until` changing the recipe's outputs.** The executor holds what a run hands back to its
  descriptor's ports; a step's outputs are not the recipe's. The step's run already committed
  them, and the record names that run.
- **Always writing `run/5`.** Every record and every fixed vector of a run that is no recipe
  would change for nothing it says.
- **The overrides as a structured argument.** An argument is a number, a whole number, a
  boolean or a text; the overrides are one text, a line each, which the record keeps whole.
