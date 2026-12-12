# The playground

`whizbang play` is the door for a person trying tools in a browser (`SPEC.md` section 1): a
page in Google Chrome, served by the `whizbang` process on your own machine. This page covers
starting it, the address and its token, reopening the page, stopping, and then each screen in
turn: Home, a kit's page, a task's form, a run going, its result, two runs compared, saved
examples, bundles and replay, History, a run's report, a tool's page, and Models.

```text
whizbang play --store <dir> [--config <file> [--env-file <file>]] [--models-dir <dir>]
              [--port <port>] [--no-open] [--stdin-quit] [--run-limit-s <seconds>]
```

## How this page is held

What the page says is checked by three tiers, and each part below names the cases that hold
it:

- **The fast tier** (`just check`): Rust tests against the host on a real loopback socket,
  with the test kit's fakes for every model, named here as `play::…`, `play_result::…`,
  `play_models::…`, `play_compare::…`, `play_examples::…`, `play_library::…` and
  `play_guard::…` (and the host's other `play_*` modules); and the interface's own unit
  tests under `ui/src/`. Nothing is sent anywhere.
- **The Chrome tier** (`just e2e`): the cases in `ui/e2e/`, run in Google Chrome against the
  page the fixture host embeds, the host and the interface as they ship with a fake
  segmenter, a scripted fill and a scripted judge in place of real models; the shell's cases
  and the screenshot cases (`gallery*.spec.ts`) run against a gallery build of the same
  interface, the screenshot cases on Linux alone, where their baselines are made. When a
  screenshot moves, CI's Linux job fails and keeps the pictures it drew;
  `just ui-baselines --from-ci` writes them into `ui/e2e/*-snapshots/` and lists them, to be
  looked at before they are committed. `just ui-baselines` draws them in Docker instead. Held to
  240 seconds of test time in all. CI runs it in two shards on each runner,
  `e2e (<runner>, shard <k>)`, each held to 120 seconds. Each case is named here as
  `<file>: <title>`. Nothing is sent anywhere.
- **By hand**: the loop's three cases and a quit during a paid fill, run live in the
  playground with real models on the owner's Mac (plan m5, task E1). Their run ids and
  settled spend are in `docs/results/m5-playground.md`, aggregates only.

`guides::the_playgrounds_guide_names_only_cases_that_exist` fails when a case named here is
not in the tree.

## Starting it

- **It opens Chrome for you** at `http://127.0.0.1:7341/`, and prints that address. Chrome
  is the only browser the playground supports.
- **The store** is made where there is none, as `whizbang store import --create` makes one:
  its last folder alone, for you only. A store whose folder is another user's, or that its
  group or anyone may write, is refused (`chmod go-w` on the folder mends the second).
- **A config that names a key, and no env file,** still opens: the backend whose key is
  missing is shown as not ready (no key), with the variable to set named ("the filler needs
  FAL_KEY in your env file"; a name that does not look like one, short upper-case words joined by
  underscores, is not said back), and work that needs no key runs. Nothing on the page asks
  for a key.
- **The port** is 7341 unless `--port` says otherwise. It stays the same from one launch to
  the next, so that the page keeps what it saved for you (its drafts and a pinned
  baseline). A port in use is refused, and the sentence names `--port`. The playground
  listens on `127.0.0.1` only; there is no flag that would make it listen anywhere else.

Held by `play::hello_answers_the_version_and_the_store_behind_the_guard`,
`play::a_config_naming_a_key_with_no_env_file_opens_and_says_no_key`,
`play::a_variable_is_named_only_when_it_has_the_shape_of_one` and
`play_guard::the_host_listens_on_loopback_only` (fast tier).

## The address and its token

When it starts, the playground makes a token: 32 random bytes, new at every launch. Chrome is
given a small page in the store's folder, `play-open.html`, readable by you only, which sends
it on to the address with the token after `#k=`, so the token is never on a command line; the
page keeps it for that tab and takes it out of the address bar at once. The small page is
removed when the playground stops. Every call the page makes carries the token.

A page without the token, or with the token of an earlier launch, is refused by the host,
and the whole page says so: "This page isn't connected to whizbang", with the command to run
(`whizbang play`) and that each start makes a new key; the host's own sentence is under
**Details**. There is no Try again, since trying again cannot mend it, and the page acts on
nothing in its address.

With `--no-open`, or where Chrome cannot be started, nothing is opened: the address is
printed with its token, for you to open. Treat that line as you would a password for as long
as the playground runs. The token is never written to a log, a run's record or an error.

Held by `play::the_token_is_never_on_the_command_line_that_opens_chrome`,
`play_guard::an_api_call_without_the_token_is_refused_401_and_names_nothing`,
`play_guard::an_api_call_with_a_token_of_an_earlier_launch_is_refused_401` and
`play_guard::the_token_is_in_no_log_event_record_or_error` (fast tier);
`home.spec.ts: the page loads with the token, removes it from the address and shows Home`
and `not-connected.spec.ts: a request without the token shows Not connected and says to run
play again` (Chrome tier).

## Reopening the page

Closing the tab cancels nothing: a run started from the page belongs to the playground's
process, not to the page. Open the address again, or run `whizbang play` again with the same
store: a second `whizbang play` finds the one already serving that store and opens its
address instead of failing. Home then lists the runs still going under Continue, and each
opens and is followed to its end.

While the page cannot reach the host, a band under the top bar says "Can't reach whizbang on
this Mac", when it will try again, and that runs already started keep going; **Try now**
asks at once, and the band goes when the host answers.

A store held by anything else (another command that writes it) is refused, naming the
holder, as every command that writes a store is.

Held by `play::a_second_play_on_a_held_store_opens_the_running_hosts_address` and
`play::a_run_started_by_the_host_is_found_by_its_id_after_its_caller_is_gone` (fast tier);
`reconnect.spec.ts: a reloaded page follows the running run` and `reconnect.spec.ts: a run
from a closed tab ends completed and a new tab finds it in Continue` (Chrome tier).

## Stopping it

Three ways, which do the same:

- **Quit whizbang…** in the top bar's ⋯ menu;
- **Ctrl-C** in the terminal (or a hang-up, or `SIGTERM`);
- under `--stdin-quit`, the end of the standard input, for a script that starts it.

**Quit whizbang…** asks first ("Quit whizbang?"): that it stops the playground on this Mac
and frees the store, and each run still going, with where it is. Under "If you quit now" it
says what quitting would leave: the run ends as cancelled and is kept in History, what it was
charged, what it asked and has no answer to yet (held, and charged at its most if it never
answers), and that drafts and results stay. Its focus starts on **Keep playing** (or **Wait
for it**, with a run going), so a stray Enter quits nothing; Tab stays inside it, Escape
closes it, and **Quit** (or **Cancel the run and quit**) quits. The page then says
"Stopped. You can close this tab.", what it cancelled, and the command that starts it again,
and asks the host nothing more. Closing the tab is not quitting: the playground keeps
running.

The playground stops taking requests, cancels every run it started, and waits up to ten
seconds for each to end, so that each run's record says it was cancelled and what it spent
is accounted for. Then it lets the store go and exits 0. A second Ctrl-C during those ten
seconds ends the wait at once. A run that ignored its cancellation and has not ended is left
to be ended as interrupted by the next command that opens the store to write, and the last
line says how many there were.

Held by `play::a_quit_cancels_every_run_waits_and_releases_the_store`,
`play::two_interrupts_and_an_interrupt_with_every_worker_stalled_each_quit`,
`play::a_second_quit_ends_the_grace_at_once`,
`play::a_quit_while_a_start_is_admitted_cancels_the_run_it_makes` and
`play::a_run_that_outlives_the_grace_is_counted_and_ended_as_interrupted_by_the_next_writer`
(fast tier); `quit.spec.ts: quit cancels the run, records cancelled, leaves no open
reservation and frees the store`, `quit.spec.ts: a terminal interrupt does the same` and the
screenshot case `gallery-saved.spec.ts: Compare, Saved examples, a tool's page and Quit at
1440` (Chrome tier); a quit during a paid fill, by hand (`docs/results/m5-playground.md`).

## A run's stated time

Each run started from the page is cancelled after an hour, or after `--run-limit-s` seconds.
Cancelling a run cancels the runs it called. A run whose work ignores the cancellation is
shown as stopping and keeps its place among the four that may run at once until it ends;
stopping the playground is the way out.

Held by `play::a_run_past_its_stated_time_is_cancelled_with_its_children` and
`play::a_run_that_ignores_its_cancellation_keeps_its_place_and_quit_still_exits_after_the_grace`
(fast tier).

## Around every screen

- **The top bar** holds the wordmark (back to Home); where you are, a kit's chip in its
  colour (which opens the kit switcher) and the task; **Search** with its key; **History**;
  on a page of three columns, the toggles of its left and right panels; the spend meter; and
  ⋯, which holds **Saved examples**, **Bundles** and **Quit whizbang…**.
- **The spend meter** says what is counted against the store's allowance, of the allowance
  ("$7.07 of $25"), over a thin bar; "at least" when the books can only bound it, and "no
  allowance" before any is set. Hovered or focused, a card splits what is counted into
  charged and held, with what is unresolved beside them, not added. It opens Models, and is
  read again when a run ends or the allowance changes.
- **The status bar**, at the foot of Home, History and Models, says whether the host
  answered, the store's folder, each backend's readiness, with why in words where it is not
  ready (no key, not installed), and the version.
- **Search** (⌘K, or the top bar's Search) opens over any page: one field, then the tools,
  the tasks, the saved examples and the pictures it finds, always in that order. ↑ and ↓
  move, ↵ opens, Esc shuts it. A tool opens its page, a task its form, an example a draft of
  its task, and a picture Home with it picked, to start a task with.
- **Keys.** ⌘K search, ⌘↵ Run, ⌘S Save picture, ⌘0 Home, ⌘1 to ⌘9 the kits in their order,
  `[` and `]` the left and right panels, ⌘\ both. On Linux, Control does what ⌘ does.
- **Every text a run hands the page** (a reason, an event's message, a name) is shown as
  those characters and never as markup, and every control character is shown escaped.

The page loads nothing from anywhere but its own host: its fonts and its art are in the
binary. Held by `play::an_event_message_with_an_escape_sequence_is_answered_escaped`,
`play::hello_says_what_a_run_going_holds_apart_from_what_was_spent` and
`play_guard::every_answer_carries_the_guards_headers_and_the_page_its_policy` (fast tier);
`home.spec.ts: the page loads nothing from any origin but its host`,
`home-kits.spec.ts: a third kit shows on Home, the switcher and search`,
`shell.spec.ts: the shell at 1280, 1440 and 1920 keeps its columns`,
`shell.spec.ts: the top bar says spent of the allowance from the host's books` and
`run.spec.ts: the top bar says spent of the allowance, again after a paid run`, and the
screenshot cases `gallery.spec.ts: the shell at 1280, 1440 and 1920` and
`gallery-pages.spec.ts: Home, a kit's page and search open at 1440` (Chrome tier).

## Home

Home (`#/`) is where the page opens.

- **The intro**: the wordmark, the line "Edit pictures and check the result, with models on
  your Mac or in the cloud", and three steps: pick a kit, give it a picture, send it on.
- **Continue** lists the runs still going (asked again every two seconds, each tagged
  RUNNING, or stopping) and your drafts (tagged DRAFT). A run opens its run page; a draft
  opens its task's form with what you gave it.
- **Kits**: a panel for each kit the build describes, with its line, its count of tasks, its
  first four tasks, each with what it takes and gives ("image + words → image"), and the
  rest named after "+n tasks", which opens the kit's page. A kit added to the build shows
  here, in the switcher and in search with no change to the page. Beside them, **Tools**
  lists tools, each opening its page.
- **Pictures**: every picture the store holds as an input of a run or an import, whatever
  gave it: the playground, the command line, the engine API or a bundle. They are newest
  used first, 24 at a time with **Show more**, under four chips: **All**, **Named** (a
  picture given a name in the playground), **Inputs of runs** and **Imported**, each with
  its count. A picture no person named is shown by its identity, shortened. Each tile says
  how many runs took it, or that it was imported and not run yet. A run records nothing
  of the door that started it, so the library says what the store knows instead. **+ Import**
  sends pictures you choose to the store.
  Clicking a picture opens its card (`#/?picture=<identity>`): its name or "No name given",
  its size and bytes, when it was first used (the earliest run that took it, or its import),
  and the runs that took it, each a link to its run. Beside them is every task that takes a
  picture, and picking one opens its form with the picture given. An unrun draft of that
  task is replaced only once you say so ("Replace it", or "Open my draft"). A picture the
  store no longer holds is said to be missing, and no task is offered.

**Drafts** are a task with its inputs given and not yet run. They are kept in Chrome's own
storage for the playground's address, one a task and the twelve newest in all, and are a
convenience: losing them loses no run. A form opened again says when its draft was kept,
with **Start over**; running a draft removes it.

Held by `play_library::the_library_lists_inputs_of_runs_and_imports_by_pages_with_each_cards_runs`,
`play::the_pictures_are_paged_newest_first_and_a_picture_sent_again_keeps_its_newest_name`,
`play::a_picture_is_looked_up_by_its_identity_and_one_not_kept_answers_none` and
`play::hello_lists_the_kits_and_says_why_beside_an_empty_list_of_backends` (fast tier);
`home-kits.spec.ts: lists the pictures of a store filled from the command line, with their
first use`, `home-kits.spec.ts: a third kit shows on Home, the switcher and search`,
`search.spec.ts: a picture picked in search opens a task with it` and `reconnect.spec.ts: a
run from a closed tab ends completed and a new tab finds it in Continue` (Chrome tier).

## A kit's page

A kit's address (`#/k/rascal`, `#/k/squint`), from "+n tasks", the kit switcher or ⌘1 to
⌘9, shows the kit's line, how many tasks, tools and examples it holds, and **Runs in <kit>**,
History narrowed to it. Under **Start with a recipe**, each task is a card saying what kind
it is (a loop, or how many steps), what it does, what it takes and makes and the tools it
uses, each a link to that tool's page; **Start** opens its form as a draft, and nothing runs
until you press Run. Under **Try an example** are the kit's saved examples, each opening
filled in as a draft.

Held by `records.spec.ts: a task's page reads as a person's page, not the developer file`,
which starts from a kit's page, and `home-kits.spec.ts: a third kit shows on Home, the
switcher and search` (Chrome tier).

## A task's form

A task's address (`#/k/<kit>/<task>`) is its draft: the form in the left panel, under the
task's title, its line and when to use it, and the picture it works on in the middle. The
tools run alone the same way, as the kit `tools` (`#/k/tools/<tool>`).

**The fields** are built from what the task describes, each with its words of help, and an
(i) on a term the glossary explains:

- text in a text field; a number or an integer with its bounds; yes or no; a choice among
  the task's values. A value a field refuses is said under it ("A whole number.") and keeps
  Run off; it is never prepared;
- **a picture**, dropped on its field or on the canvas, chosen as a file, or picked from the
  library: the pictures Home lists, whatever door gave them, a page at a time with **More
  pictures**, found by name. A picture is sent to the store as bytes and kept there as a
  snapshot: moving or changing the file afterwards changes nothing of the run. Its metadata
  (EXIF, profiles) is not kept; its name is. The field then names it, with its size and
  "flat" or "360°", and **Change**;
- **a list of pictures**, in order, held to the count the task takes ("2 of 1 to 8"): drop
  or choose more, move each up or down, remove one;
- **a place drawn on the picture**: the tools the task's fields offer, each with its key,
  **Box** (B), **Shape** (P), **Brush** (S), **Line** (L), **Point** (.) and **Move**
  (space), drawn in the picture's own pixels and kept in the store as a location bound to
  that picture. A box can be typed exactly (**Edit box**); one dragged past the picture's
  edge is trimmed to it, and the form says so. For `segment`, a click on the picture is its
  point and a drag its box;
- **another artifact** (a mask, a location, a band, a plan) from the outputs of that type
  the store's earlier runs made, newest first, by pages, each drawn and told apart by what
  its run was asked. The list is the store's, so it is the same after a reload or a restart.
  A port that takes a list of them (`select`'s and `carry`'s masks) is sent a list: each is
  pressed on and off, in the order picked. A mask field also takes a grey mask file dropped
  on it (below); a place field says it can be drawn instead;
- **a backend**, where the task lets you choose one: each choice the config offers with its
  state, READY, NO KEY, NOT APPROVED (its recipient is not approved: "Models and keys"
  below), GET · its size (a model not installed), UPDATE, DAMAGED or NOT READY. A choice
  that is not ready can still be picked; the form then says "<choice> isn't ready" and why,
  with **Approve…** or **Models** to mend it, and Run is off. A choice the task refuses for
  itself is NOT READY with the refusal's words; while the call lacks something of its own (a
  picture not given yet), each choice shows its backend's own state instead.

Squint's checks take their pictures and brief as `whizbang squint check` does: a **Use
case** picked from a list (or "general · any pictures"), the edited picture, the source
where the use case takes one, references in order, **What should be true**, and the
measurements to make first. The host writes the job from them. A job is never typed, and a
job file is not taken from the page.

A removal that ends in a fill offers **Stop before filling** ("Just make the mask, to check
it first"): the run stops after the step before its fill, and can be continued from there
(below, "A result").

**The plan** at the foot of the form is the call prepared again at each change: each need
by its capability, with the backend that will answer it, how many requests it may send and
the most each may cost ("1 × $0.04"; local work says "1 req · free"; a need whose backend is
not ready says "not ready" and why, and is neither local nor free); a loop's attempts as
asked, or how many of them the allowance lets run; and **Up to**, what is held while it
runs. For a paid run the run dock under it says whether it fits: **At most**, and what would
be **Left after** of the allowance; one over what is left says by how much, offers fewer
attempts where that would fit, and **Change the allowance**.

**Run** (⌘↵), "Run · up to $0.04" for a paid run, is offered only on a call prepared and
ready; otherwise it says what is missing ("Give the picture."). Run sends exactly the
preparation of the values on screen. A call that has changed since it was prepared is
refused as stale: the page prepares it again and asks you to look at the plan and press Run
once more. Every run goes through the same preparation, admission, spend and gate as from
the command line.

Held by `play::a_start_without_a_matching_fresh_preparation_is_refused_as_stale`,
`play::a_start_sent_twice_with_one_request_id_answers_one_run`,
`play::a_preparation_made_under_another_config_is_refused_as_stale`,
`play::each_choice_is_prepared_and_answered_with_its_readiness_kind`,
`play::a_backend_is_ready_by_its_own_readiness_and_a_key_not_set_names_its_variable`,
`play::a_choice_refused_for_itself_is_told_apart_from_a_missing_input`,
`play::prepare_shows_a_choice_not_approved_and_nothing_passes_the_dispatch_guard`,
`play::the_first_import_into_a_new_store_keeps_the_picture_and_its_name_in_one_publication`,
`play::a_picture_that_fails_to_decode_leaves_nothing_in_the_store`,
`play::two_pictures_sent_at_once_are_both_kept`,
`play::a_drawn_shape_is_committed_as_a_location_bound_to_its_picture`,
`play::a_line_is_drawn_and_a_path_or_polygon_past_its_points_is_refused`,
`play::history_lists_the_runs_that_made_an_output_of_a_type_with_their_outputs` and
`play::history_of_an_output_type_is_paged_after_the_last_run_shown` (fast tier), and the
form's unit tests (`ui/src/pages/task/`);
`form.spec.ts: a value the field refuses keeps Run off and the prepared call is what is
shown`, `form.spec.ts: each of the five use cases builds its job from pictures and prepares
ready`, `inputs.spec.ts: a list port takes, orders and removes within its count`,
`inputs.spec.ts: an artifact port binds from the library and from a drop, each type read
from the host`, `inputs.spec.ts: box and stroke become the location the prepared call holds;
click and drag become segment's query`, `inputs.spec.ts: a picture picked in search fills
the task's field and its mask port lists the store`, `inputs.spec.ts: a field's library is
Home's library`, `readiness.spec.ts: each choice says ready, no key, get with its size or not
approved; a not-ready choice is pickable and Run says what is missing`,
`readiness.spec.ts: a paid run shows each need's bound and the total before Run`, and the
screenshot cases `gallery-form.spec.ts: the task form at 1440: empty, ready, not ready and
over what is left` and `gallery-inputs.spec.ts: picking inputs at 1440: a list and the
library, a panorama asked about, a sent draft` (Chrome tier).

A picture is held to 64 MiB and to 50,000,000 pixels, and at most two are sent at once; a
picture over either limit is refused with the limit named, and the form refuses one over
50,000,000 pixels before it is sent
(`play_guard::a_picture_over_64_mib_is_refused_413_before_it_is_read_whole`,
`play_guard::a_picture_over_the_pixel_limit_is_refused_413_naming_the_limit` and
`play_guard::a_third_upload_is_answered_429_after_its_headers`, fast tier;
`security-upload.spec.ts: an upload over the pixel limit is refused naming the limit`,
Chrome tier).

**Flat or 360°.** A picture twice as wide as it is tall is asked about once, before it is
sent: "A 360° panorama" or "A flat picture". The answer goes with it
(`POST /api/pictures?projection=equirectangular|flat`), and a panorama is kept with its left
and right edges meeting, so the tools that cut, view or heal a seam treat it as one. A
picture of any other shape is sent without a word, and the host decides as `whizbang store
import --picture` does: the file's own word, else flat.

**A mask dropped.** A grey PNG or JPEG dropped on a mask field is kept as a mask on the
picture the form shows (`POST /api/masks?onto=<picture>`), as `whizbang store import --mask
--onto` keeps one: 255 the mask's core, 1 to 254 its blend, 0 nothing. It must be that
picture's size exactly; one of another size, or with colour or transparency, is refused
naming why, and nothing is kept. The field binds the new mask, and it is the draft's from
then on. With no picture given yet, the field says to give the picture first.

Held by `play_pictures::a_picture_uploaded_as_equirectangular_is_stored_with_its_projection_and_wrapping_edges_after_a_reopen`,
`play_pictures::without_a_projection_the_upload_decides_as_the_command_line_does`,
`play_masks::a_mask_dropped_onto_a_stored_picture_is_a_mask_bound_to_it_and_binds_in_a_draft`
and `play_masks::a_mask_of_another_size_an_unknown_onto_and_a_body_that_is_not_a_picture_are_refused`
(fast tier); `inputs.spec.ts: an artifact port binds from the library and from a drop, each
type read from the host`, which drops a mask onto the picture, and the screenshot case
`gallery-inputs.spec.ts: picking inputs at 1440: a list and the library, a panorama asked
about, a sent draft` (Chrome tier).

## Running

A run's address (`#/run/<id>`) shows it while it goes, asked again four times a second, in
three columns:

- **on the left**, the task, its inputs, locked ("Inputs are locked while it runs."), what
  it may hold ("Up to"), and **Stop** (Escape), which asks the run to stop and says
  "Stopping…" until it has. A stopped run ends cancelled and commits nothing; a paid request
  already sent is still charged, and the page says so;
- **in the middle**, RUNNING with the step it is on ("RUNNING · STEP 1 OF 8"), the step's
  name ("Running segment…"), a bar, and the picture it was given, with the mask once a step
  has made one;
- **on the right**, **So far**: what it has spent of what is held, or "nothing yet"; and the
  steps ("STEPS · 3 OF 8 DONE"), each as it waits, runs (with a bar that says it is going,
  not how far: a request reports no fraction done), ends or fails, with the run that made
  it; a loop's attempts each under its own heading. Messages past what a run keeps are
  counted as not kept. "You can leave this page; it keeps going."

When the run ends, the same address becomes its result.

Held by `play::a_run_started_by_the_host_is_found_by_its_id_after_its_caller_is_gone`,
`play::a_paid_run_says_what_the_ledger_settled_of_what_it_reserved`,
`play::an_ended_run_polled_from_a_place_is_answered_from_its_journal_from_there` and
`play::an_ended_run_past_its_kept_messages_is_polled_with_the_count_skipped` (fast tier);
`run.spec.ts: progress shows each step start and end`,
`run.spec.ts: the running step list shows an attempt started`,
`run.spec.ts: stop ends cancelled and commits nothing`,
`connections.spec.ts: pictures held open take two connections a tab and leave the two that
polls, stop and quit need` and the screenshot case `gallery-run.spec.ts: the run page at
1440: making the mask, painting it out, stopped before sending, done` (Chrome tier).

## A result

When a run ends, its page is the result. At the top is its answer: a badge, DONE, MEASURED
(a measure, which never says pass or fail), HELD, NOT SURE or FAILED (a check), NOT
CHECKED, ERROR, STOPPED BEFORE SENDING or CANCELLED; the sentence it comes to ("Done. It
made a picture and a mask.", "The check held: the edit does what it was asked."); and the
one thing to do next beside **Use it** and **More**: **Save picture** (⌘S), or the
family's own (Save mask, Save crop, Save map, Save view, Save cut-out), which saves what the
run made as the host keeps it, named by the run.

- **The viewer** shows the views the run has: **Before**, **After**, **Swipe** (whose menu
  holds Side by side and Difference), every one at one zoom, and **Mask**, the mask it made
  over the picture it lies on, drawn from its planes as the tool records draw one; or a
  family's own views: what a finder found (**Pick what to keep**, best first), a check's
  **Checked**, with each place the judge cited numbered as the verdict lists them, a loop's
  **Attempts**, a measure's **Measured** and **Evidence**, a band's **Band** and **Tone
  step**, a cut's **Seam**. A run that made several pictures or masks shows each, labelled
  by its port and its place ("Mask 2"). The zoom says the picture's size; at fit a picture
  keeps its own shape. The layer key under the picture says what each colour is.
- **The right panel**, **Result**: what it made, each need with its backend and cost, local
  work free, the total of the run and every run it called, and how long it took; then **How
  it got there**, the steps as the run said them; then **Report** and **Copy command**. A
  family adds its facts: a mask's share of the picture before and after, a measure's worst
  spots, a check's subjects with how sure the judge was, a loop's attempts with which was
  kept and why the loop ended.
- **On the left**, the inputs it was given and **Run again**.

**Evidence**. `edge_similarity`, `change_map` and `align` each keep, beside their numbers, a
picture drawn from what the number was counted from, so a person can confirm or deny it by
eye: the edges both images share and those only one has; the pixels counted as changed; the
inliers and outliers of a registration with the other image's frame. The picture is one of
the run's diagnostics, read with the token from `GET /api/runs/{id}/diagnostics/{name}`
(ADR 0041), and never an output: no judge was shown it. A run of `align` whose pair did not
register keeps no picture, and has no Evidence view. A measure's rows are drawn as one chart,
each measure against its usual, with its worst spots.

A run whose judge had no key is shown NOT CHECKED, each attempt "not checked" with the reason
the record gives, and the judge it named "not used". A run whose prompt found nothing says
so plainly ('Nothing in the picture matched "the thing". Name what to remove more
exactly.'), with the record's own words under Details. A run stopped because a backend's
recipient is not approved is STOPPED BEFORE SENDING, says that nothing was sent, and offers
**Approve <backend>…**, which opens Models on that recipient.

**Continue from <step>**. A run that stopped where it was asked to (Stop before filling), or
that failed or was cancelled at a step after its first, offers **Continue from <step>**: a
draft of its task that says which steps it keeps and which it runs ("Continues <run>: keeps
segment, …, feather; runs fill."). Run, it runs only those, reserves only for them, and its
result says the run it continues. A run that failed at its first step offers Run again
alone.

Held by `play_result::the_record_route_splits_cost_by_capability_and_backend_and_names_free_local_work`,
`play_result::the_record_of_a_run_that_has_not_ended_is_refused_409`,
`play_result::the_record_of_a_run_stopped_while_its_fill_was_out_counts_that_request`,
`play_result::an_unchecked_run_says_which_variable_its_judge_needs_and_never_the_core_words`,
`play_result::a_measuring_tools_record_lists_its_measurements_and_its_evidence_picture_is_served`,
`play_result::an_align_that_did_not_register_has_no_evidence_picture`,
`play_result::a_close_run_names_the_picture_its_masks_lie_on_and_serves_each_mask_over_it`,
`play_result::each_mask_input_and_output_gives_its_core_and_share`,
`play_result::a_removal_says_each_steps_outputs_as_it_ends_and_the_share_its_fill_repainted`,
`play_result::each_attempt_gives_the_share_its_fill_repainted`,
`play_result::select_and_tighten_counts_read_through_the_record_after_a_reopen`,
`play_result::labels_known_and_unknown_with_closest_read_through_the_record_after_a_reopen`,
`play_result::edge_similarity_keeps_both_edge_maps_as_diagnostics_served_by_name`,
`play_resume::a_run_stopped_with_until_continues_from_the_next_step_without_until`,
`play_resume::a_continue_runs_only_the_steps_from_there_and_reserves_only_for_them` and
`play_resume::a_run_failed_at_its_first_step_offers_run_again_and_no_continue` (fast tier),
and the result's unit tests (`ui/src/families/`, `ui/src/pages/result/`);
`run.spec.ts: a rascal task from a picture and words to a result`,
`run.spec.ts: a squint task from two pictures and a brief to a verdict`,
`run.spec.ts: each of the five use cases runs from its form`,
`run.spec.ts: a value the field refuses keeps Run off and what runs is what is shown`,
`run.spec.ts: a stale preparation's start is refused 409, prepared again, and the paid run
then ends DONE`,
`run.spec.ts: a drawn box and stroke run to a result whose location is the one drawn`,
`run.spec.ts: a picture changed on disk after sending leaves the run's input and result,
after a reload too`,
`run.spec.ts: a picture picked in search runs, and the task then lists the run and its mask
after a reload`,
`run.spec.ts: a prompt that matches nothing says so plainly`,
`run.spec.ts: a fill refused by egress stops before sending and says so`,
`compare.spec.ts: side by side, swipe and difference at one zoom`,
`compare.spec.ts: two wide pictures fit side by side at one zoom`,
`canvas.spec.ts: tall and wide pictures keep their shape at fit`,
`results.spec.ts: a mask result shows the mask view from its planes and its area before and
after`, `results.spec.ts: labels names the classes it does not know with the closest ones`,
`results-measure.spec.ts: a measure shows one chart from its series and its worst spots`,
`results-measure.spec.ts: change_map shows frame, against, the map and its legend`,
`results-measure.spec.ts: a band and a plan are drawn from the host's data`,
`results-measure.spec.ts: a ramp result shows its tone step chart from its mask, unlike
profile's`, `results-check.spec.ts: a check shows its verdict, findings and places`,
`results-check.spec.ts: remove and check shows its attempts and why they ended`,
`resume.spec.ts: a run stopped at fill continues from fill and runs only the rest`,
`resume.spec.ts: a run failed at fill continues and its result names what it continued`, and
the screenshot cases `gallery-results.spec.ts: a result of each family at 1440: a place, a
mask made, a mask shaped, things found, a picture painted` and `gallery-results-2.spec.ts: a
result of each B4b family at 1440: a measure, a band, a cut, a check, the loop` (Chrome
tier); the loop's cases by hand (a fail the loop stopped, a clean pass, a vague prompt that
found nothing, and a run with no judge ready left unchecked; `docs/results/m5-playground.md`).

### Use it, Run again, Copy command, More

- **Use it ▾ › In whizbang** finds a task or tool to hand the result to, the suggested ones
  first, each saying whether it is ready or what it still needs. Picking one opens a new
  draft of it with the result's outputs given: a field is filled when it is the only one of
  that task that takes the output's type, and left for you to fill when two or more do. A
  removal sent to "Check an edit" gives its picture as the source, its result as the edit
  and, when it had words, the job the loop writes from them, requirements and all. The draft
  says where it came from ("From <task> · <when>"), marks each field it filled "from the
  run", and leads back with **Back to the run**. A result no task takes says so.
- **Use it ▾ › In your app** gives the calls that make the same result, as the host writes
  them from the run's records, in five forms: **Command line**, **Python**, **TypeScript**,
  **curl** and **MCP**, each with how the engine is reached and what it needs (the command
  line needs the playground quit first: a store takes one writer; the others `whizbang
  serve`). A picture you would give is a variable named as "a file you give"; none of the
  forms holds the token or the store's path. **Copy code** puts the code shown on the
  clipboard. The shape of each call's structured result is shown beside it.
- **Run again** opens a new draft of the same task with the run's inputs and the backends it
  used written out. Changing it changes nothing of the run. Left as it is, it makes the call
  the run made: a check keeps the run's job, requirements and all, though its form shows
  the brief alone, until you change the brief; and what the run was asked that no field
  shows (a recipe's `set`, `from` or `until`, from the command line) is kept and sent as it
  was, which the draft names. A run from a step is let go of as soon as you change a picture
  or another input, since those inputs were made from the pictures given then; settings
  stay.
- **Copy command**, at the foot of the right panel (and on a History row), gives the
  `whizbang` command that makes the same call, shows it, and puts it on the clipboard: every
  input by its identity in the store; the store, config, env file, models directory and a
  recipe file by their absolute paths; each backend the run took from the config's default
  named explicitly; each flag with its value as one word (`--prompt=-a hose`), so a value
  that begins with `-` is never read as a flag; every word quoted for a POSIX shell. When
  the config has changed since the run, the page says the command runs under the config as
  it is now. A run whose words hold a control or format character other than a new line or
  a tab gives no command: no pasted line says it safely. Run it once the playground has
  quit: the store takes one writer.
- **More ▾** holds **Pin as baseline** and **Compare with baseline** (below, "Comparing two
  runs"), **Save as example…** (below, "Saved examples"), **Replay…** and **Bundle this
  run…** (below, "Bundles and replay"). Escape closes it.

Use it and Run again replace a draft of the same task you have not run only once you say so
("Replace it", or "Open my draft").

Held by `play_result::send_to_offers_each_task_whose_ports_a_results_outputs_fill`,
`play_result::send_to_leaves_a_port_empty_when_two_ports_take_the_same_type`,
`play_result::run_again_left_as_it_is_makes_the_recorded_call_with_what_no_field_shows`,
`play_result::run_again_of_a_select_gives_its_masks_as_a_list_and_makes_the_same_call`,
`play_result::the_command_quotes_every_argument_for_a_posix_shell`,
`play_result::words_holding_an_escape_sequence_a_nul_or_a_format_character_are_refused_422`,
`play_result::the_command_copied_from_a_mask_rect_run_makes_the_same_call_with_the_shipped_binary`,
`play_calls::a_runs_sequence_follows_its_recorded_links_in_order` and
`play_calls::each_form_holds_no_path_key_or_token_and_the_cli_form_makes_the_same_call_in_a_shell`
(fast tier); `send.spec.ts: send to check opens it with the source, the edit and the words`,
`send.spec.ts: back to the run returns to the sender`,
`send.spec.ts: run again opens a draft that does not touch the result`,
`send.spec.ts: a result's mask sent to another rascal task binds as its mask with the
sender's identity`, `send.spec.ts: a removal sent to check carries the loop's job`,
`useit.spec.ts: in your app shows the call sequence in five forms and copies one`,
`command.spec.ts: a check sent from a removal carries its whole job`,
`command-copy.spec.ts: copy command makes the same call in a shell` and the screenshot case
`gallery-useit.spec.ts: use it in your app at 1440: a removal's calls as MCP's messages`
(Chrome tier).

## Comparing two runs

Pin a run as the baseline (a result's **More ▾ › Pin as baseline**). Then open another run
of the same task and choose **Compare with baseline** in its More menu. The comparison is at
`#/compare/<baseline>/<attempt>`, and the pin is kept there and in Chrome's storage for the
playground's address, so a reload keeps it; the store keeps no pin. With only a baseline
picked (`#/compare/<baseline>`) the page says how to pick an attempt.

- **On the left**: the baseline (with **Clear**) and the attempt (with **Swap**, which makes
  it the baseline), and **Open baseline** and **Open attempt**.
- **In the middle**: the two runs' pictures side by side at one zoom, or swiped, or as their
  difference.
- **What differs**, on the right: what each was asked, what each capability resolved to,
  the settings it ran under, its inputs and its outcome, each row that differs marked;
  **Show all** puts back the rows that are the same, marked "same". The time and the cost of
  each whole run (every run it called included, with what no answer settled said beside it)
  are among them.

The comparison shows what differs, not which is better, and computes no score. Two runs of
two tasks, or a run another run called, are refused; a run still going ends first.

Held by `play_compare::two_runs_of_one_task_compare_by_settings_inputs_outputs_time_and_cost`,
`play_compare::two_paid_loops_compare_cost_and_models_over_their_families_with_unresolved_spend_said`
and `play_compare::two_tasks_are_refused_422_and_a_run_not_ended_409` (fast tier);
`compare-saved.spec.ts: a pinned baseline and an attempt side by side, the pin surviving a
reload` and the screenshot case `gallery-saved.spec.ts: Compare, Saved examples, a tool's
page and Quit at 1440` (Chrome tier).

## Saved examples

An example is a run's task, inputs and settings kept as a named starting point. **Save as
example…** in a result's More menu asks for a name (at most 80 characters) and optional
notes (at most 2,000), and says that it keeps the run's pictures and settings and runs
nothing when opened. The store keeps it (`examples/<id>`), with each of its pictures, so it
outlives its run: deleting the run, and pruning, leaves the example whole. A store keeps at
most 1,000. No example ships with the binary.

**Saved examples** (⋯ › Saved examples, or `#/examples`) lists every example the store
keeps, grouped by kit and by the tools' families, filtered by name, each a card with its
picture, its name and line, **Open ›** and **Delete**, which asks once; the run and its
pictures stay. A kit's page and search list them too. An example whose task this build no
longer has says so, and can be deleted, not opened.

**Opening one** fills a draft of its task and runs nothing ("From the example "<name>".
Nothing has run."). When that task already has a draft not yet run, the card asks first, in
place, and the draft is replaced only on **Replace draft**; **Open my draft** keeps it. Its
choices of backend are the example's where this config offers them now: a backend the
config no longer names, or one that is not ready (a key not set, a model not installed), is
left to the config's default, and the draft says which and why. Readiness and the plan are
asked again as for any draft, and a run from it is an ordinary run under the config as it is
now. A picture the store let go of with its run is given back from the example as an import
when it is opened. Left as it is, the draft makes the example's call: an example of a check
keeps its job, requirements and all, read from the example itself (so after its run is
gone), until you change the brief.

From the command line, `whizbang store list` lists the examples after the runs, when there
are any, each by its id, task and name, and `whizbang store delete --example <id>` deletes
one.

Held by `play_examples::an_example_keeps_its_inputs_after_its_run_is_deleted_and_pruned`,
`play_examples::opening_an_example_starts_no_run`,
`play_examples::an_example_of_a_check_opened_unchanged_makes_its_recorded_call_after_its_run_is_gone`,
`play_examples::an_example_whose_backend_is_not_offered_now_names_it_and_falls_back`,
`play_examples::a_name_or_notes_holding_markup_are_shown_as_text`,
`play_examples::past_1000_examples_a_new_one_is_refused_naming_the_bound` and
`play_examples::store_list_names_an_example_and_store_delete_example_lets_it_go` (fast tier);
`examples.spec.ts: a saved example opens as a draft after a restart and after its run was
deleted` and `examples.spec.ts: the replace-draft confirmation is on the card` (Chrome tier).

## Bundles and replay

A bundle carries a run, or a chain of runs, out of one store as one file that another store
takes in (`docs/guides/bundles-and-replay.md` says what it holds and how it is checked).

- **Bundle this run…**, in a result's More menu, says what the bundle holds (the run's
  record, steps and pictures, unencrypted) and never holds (no key, token or endpoint), and
  its size: about the sum of what the store holds of the run before it is written, and
  exactly once it is. **Download bundle** saves `<run>.whizbang-bundle`.
- **Make a chain**, in History, bundles several runs as one chain: pick runs in the order
  they ran (up to 16). The host checks each pick and names the links it finds, a later run's
  input that is an earlier pick's output ("↳ link: 1's image → 2's candidate"), or says why
  it refuses the chain; **Bundle chain** saves `chain-<first run>.whizbang-bundle`.
- **Bundles** (⋯ › Bundles, or `#/bundles`) lists the bundles the store holds. A bundle
  file dropped anywhere on the page, or chosen, is first read in the page for what it says
  it holds, and nothing of it is in the store yet; **Import** sends it to the host, which
  reads it whole and checks every member before anything of it is kept, and runs nothing. A
  bundle shown (`#/bundles/<digest>`) lists its steps and their links, whether each step
  replays offline as this build decides it from the step's records (never from what the
  bundle says of itself), and what it holds and what it withholds, each with why. A file
  that is not a bundle this build can read is refused, naming its first fault, and nothing
  is kept. **Delete bundle** asks once, then lets it go: what a run of this store took from
  it stays.

The page never names a file by its path: a bundle goes to the host as its bytes, at most
256 MiB, one of the host's two uploads at a time, and is read and taken in one at a time.
A bundle is not encrypted and holds the runs' pictures and words.

**Replay…**, in a result's More menu, makes a new run compared with this one. **Offline**,
the default, makes the run again with every model's answer the one it recorded: nothing is
called and nothing is spent; the pixel work runs again. **Live** makes the call again under
the config as it is now; its cost is reviewed first, as any paid run's, and the button says
what it may spend ("Replay live · up to $0.04"). A live replay whose worst case is over what
is left of the allowance, or whose cost could not be reviewed, does not start. When the
engine refuses the replay (a run another run called, one that was interrupted, a task this
build does not ship at that version, a tool file offline), the dialog says why in its words.

A replay is a run of the host like any other: followed, stopped and counted among the four
that go at once. Once it has ended, its result opens with the replay's report on top:
**Reproduced**, where it differs (each difference with **Compare side by side**, and the
settings changed since), where it diverged (the replay asked something the run never asked,
and nothing was called), or why it can't be answered offline. What a segmenter's backend read
of the machine as it answered (its device, the memory the GPU held) is not compared, so a
live replay of an unchanged segment is reproduced (`docs/guides/bundles-and-replay.md`).

**A chain**. A chain's bundle shown on Bundles offers **Replay a step at a time**, which
opens the chain's page (`#/chain/<digest>`): on the right its steps, each with its state
(ENDED, TO REVIEW, WAITS, STOPPED, BLOCKED); on the left the current step as a draft ("draft
· step 2 of <chain> · nothing runs until you press Run"). Its inputs the bundle carries are
given to this store as an import, and each input linked to an earlier step is bound to the
output of that step's new run, at the same port and place, beside the one recorded: "same as
recorded", or "differs from recorded" with both identities, and a linked mask shown now
against the one recorded. **Change in the form…** opens the draft in its task's form; **Run
step N** runs that step alone, its cost reviewed first; nothing runs two steps by itself. The
run is an ordinary run under the config as it is now, and its record names the bundle and the
step it makes again. A step left as it is makes the call recorded, but for its linked inputs:
a check's job is the step's, read from the bundle, requirements and all, until you change the
brief.

On the step's result, a card names the step, and **Continue to step N** opens the next step
the same way. A link whose new run made another number of outputs at its port than the
recorded run did stops the chain there, and the step says why, naming both counts. **Stop**
(or **Stop the chain**) stops it; the runs it made stay. The chain's place is kept in the
browser, so closing the tab loses nothing, and the chain's page reads it again from its runs
and its bundle. At the end, **Chain done** offers **Bundle the new chain**, and **Compare
last step** when this store holds the run the bundle recorded for the last step: it opens
the new run beside the recorded one (`#/compare/<recorded>/<new>`).

Held by `play_bundles::a_bundle_uploaded_is_read_whole_before_anything_is_imported`,
`play_bundles::a_bundle_over_256_mib_is_refused_413_before_it_is_read_whole`,
`play_bundles::with_two_bundle_uploads_stalled_a_third_is_refused_429_and_polling_and_stop_are_answered`,
`play_bundles::a_deleted_bundle_leaves_the_artifacts_a_run_names`,
`play_bundles::no_bundle_route_takes_a_path`,
`play_bundles::a_bundle_the_playground_writes_holds_no_token_key_or_path`,
`play_replay::an_offline_replay_from_the_page_spends_nothing_and_shows_reproduced`,
`play_replay::a_live_replay_runs_only_under_the_cost_the_page_showed`,
`replay::two_segment_diagnostics_that_differ_only_in_what_the_backend_read_of_its_machine_are_the_same`,
`play_chain::a_step_runs_only_when_started_and_continue_binds_the_new_output`,
`play_chain::a_link_that_finds_no_output_or_two_stops_the_chain`,
`play_chain::a_run_started_from_a_step_records_the_bundle_and_the_step` and
`play_chain::an_unchanged_step_makes_the_call_it_recorded_requirements_and_all` (fast tier);
`send-bundle.spec.ts: bundle this run imports into another playground`,
`security-bundles.spec.ts: bundle words with markup show as text`,
`replay.spec.ts: reproduced, and a changed one shows where it differs`,
`chain.spec.ts: removal and check replay a step at a time and bind the new output`,
`chain.spec.ts: stop leaves the chain and a reopened tab finds its runs`,
`chain.spec.ts: a link whose output count changed stops the chain and says why`,
`history.spec.ts: make a chain: runs picked in the order they ran, their link named,
bundled as one file` and the screenshot case `gallery-bundles.spec.ts: Bundles, Replay and Chain replay at 1440` (Chrome
tier).

## History

History (the top bar's **History**, or `#/history`) lists every run of the store, newest
first, fifty at a time with **More runs**, and keeps them across restarts: the store holds
them, not the page. Each row has what it made, the task or tool, what was asked (its words
and the names your pictures came with), its outcome, how long it took, its cost and when.
Opening a row opens its run; hovered, it offers **Copy command**, and its ⋯ the run's
report.

- **Filter** by kit, by result (held, failed, not sure, done, cancelled, error,
  interrupted) and by words, matched without case, and to one task's earlier runs (a
  report's "Earlier runs of this task"). The address carries the filter
  (`#/history?kit=…&result=…&words=…&task=…`), and every filter of `whizbang runs stats`
  too (`#/history?action=check&since=2026-11-01`), so a filtered list can be reopened or
  shared with yourself.
- **Replays** are left out unless asked for: the filter **With replays** or **Replays only**
  puts `replayed=include` or `replayed=only` in the address (as `whizbang runs stats
  --replayed` takes it). A run of a replayed family, a chain's step among them, is a replay.
- **Make a chain** turns each row's actions into **Pick** (above, "Bundles and replay").
- **Under the list**, the figures `whizbang runs stats` gives for the same filter: the runs
  with their steps, how many completed and how many ended as errors, and what these runs
  were charged; and **Bundles ›**.

Held by `play::history_filters_by_kit_task_result_and_words`,
`play::history_and_the_figures_read_the_store_again_only_when_it_has_published_since`,
`play::stats_answers_what_runs_stats_answers_for_the_same_filter` and
`play::cache_hits_are_counted_from_the_records` (fast tier);
`history.spec.ts: listed after a restart with result, cost and time`,
`history.spec.ts: filters by kit, result and words`,
`history.spec.ts: a finished run's evidence is the same after a restart`,
`history.spec.ts: replays show only when asked: with replays, or replays only` and the screenshot
case `gallery-history.spec.ts: History and a report of each kit at 1440` (Chrome tier).

## A run's report, and Export

**Report**, on a run that has ended (`#/run/<id>/report`), heads the page with the run, when,
how long and what it cost, its task and its badge, **Copy command** and **Export**, then the
inputs it kept, what it measured and the run it continued, and then the evidence: one HTML
document the host makes from the run's record, with the pictures given and made, each mask
over its picture, the steps, a loop's attempts, a check's verdict, reasons, checklist,
findings with their places drawn, each judge turn (a part the store withheld, a missing
picture or a failed turn said as such), and the cost. It is shown in a frame that runs
nothing and has an origin of its own, so it can reach neither the page nor its token.

**Export** offers **This page, as one file**, the document saved as one HTML file that opens
alone, offline, with its pictures inside; **The run, as a bundle** (above); and **Export
run**, the run's archive, its record and outputs as one `<task>-<run>.tar`.

Held by `play::a_squint_report_holds_its_verdict_findings_places_and_turns_and_no_script`,
`play::every_text_from_a_model_or_a_person_is_escaped`,
`play::the_document_opens_alone_with_its_pictures_inline`,
`play::a_reports_escaping_keeps_tabs_ends_lines_once_and_shows_a_change_of_direction` and
`play::a_withheld_part_a_missing_picture_and_a_failed_turn_each_show_as_such` (fast tier);
`report.spec.ts: a rascal result: steps, masks and cost in place, pictures decoded, styles
applied`, `report.spec.ts: a squint result: verdict, findings and places on the picture`,
`report.spec.ts: both read the same after a restart`, `report.spec.ts: squint's export is
one offline document with its pictures`, `report.spec.ts: model and tool text with markup
shows as text` and `report.spec.ts: the report frame cannot read the page` (Chrome tier).

## A tool's page

A tool's or a task's page (`#/record/<name>`) is the record `docs/reference/tools/<name>.md`
the binary carries, read as a person's page: where it sits and its mark (UNVERIFIED,
EXPERIMENTAL), what it does, **Use it** and **Don't**, its examples with their pictures and
what to look for (a blind spot marked), what it takes and gives, how well it works, and its
limits. **Try it on your pictures** opens its form; **Try this ›** opens an example's
pictures as a draft, running nothing, and asks first when that form has a draft not yet run.
The developer's file stays behind **The full record**. It opens from a kit's page, Home's
Tools and search, and from a task's form (**Read this task's record**, or a tool's **Read this
tool's record**).

Held by `play::the_embedded_records_are_the_reference_folder` (fast tier) and
`records.spec.ts: a task's page reads as a person's page, not the developer file` and
`records.spec.ts: a task's form links to its record, and a tool's form to the tool's` (Chrome
tier).

## Models and keys

The Models screen (`#/models`, from the top bar's spend meter, or from a form's not-ready
choice) says what runs where, what it costs, and what leaves the machine.

**On this Mac** lists the models of the catalogue this build ships (the same list as
`whizbang models list`), with each one's size, state and the tasks that use it. **Get**
installs one as `whizbang models get` does, into the models directory the playground was
started with (`--models-dir`, the config's `[models] dir`, or the platform's), from the
origins the catalogue names and no other. The install runs in the playground's process on a
thread of its own, one at a time: Get on a model that is being installed follows that
install, and Get on another model waits until it ends. Its progress is counted in bytes,
the bytes done of the bytes in all. **Cancel** stops it, and whatever was installed before
stays as it was; a Get while it is stopping is refused until it has. An install another whizbang runs
shows its progress too; Cancel then only stops following it. Stopping the playground
cancels an install that is going, the same way. **Remove** asks first, then removes a model
as `whizbang models remove` does: it waits five seconds for the runs that use it, and if they
have not let it go, it says the model is busy and removes nothing.

A model whose files need a sign-in (SAM 3's do, on Hugging Face) can be got from the page
only when the config names where its token is (`[[models.tokens]]`, `docs/guides/models.md`,
"A model whose files need a token") as a variable of the env file (`key_env`); otherwise its
row says NOT SET UP and **How to add** says what to add. The playground does not read the
Hugging Face command-line sign-in (`sign_in = "huggingface"`): with that in the config, get
the model with `whizbang models get`. The page never asks for a token.

**In the cloud** lists each backend the config offers that sends data somewhere, with KEY
SET when the env file sets the variable the config names for its key, NO KEY when it does
not, NOT APPROVED or APPROVED IN PART when where it sends is not approved for what it would
send, NOT SET UP when the backend cannot be used for another reason, and READY when it needs
nothing; and its price per request as the backend states it. **The playground never shows a
key, never sends one to the page, and never writes the env file.** To add a key, name its
variable in the config (`key_env = "NAME"`), put `NAME=…` in the env file, and start the
playground again with the same `--config` and `--env-file` (`docs/guides/config.md`). A
backend is not contacted from this screen.

**Where pictures go** lists each recipient the config's backends send to, by its address and
account, what it may receive (your pictures, pictures whizbang made, your words, the judge's
evidence), the backends that use it and its status. Nothing is sent to a recipient you have
not approved: a run that would is stopped before it sends (STOPPED BEFORE SENDING, above).
**Approve…** opens the host's review of that recipient, the address whole, its account,
where it forwards, the classes the approval sets and the runs going; its focus starts on
**Not now**, and **Approve <recipient>** saves the approval to the config, writing only that
recipient's entry and keeping every other byte. **Revoke** asks the same way and leaves the
entry approved for nothing. A change applies to runs started from then on: a run going
finishes under the approvals it started with. A config changed while the dialog is open is
refused, and the recipient is picked again. Two accounts that show alike are approved apart.

**The allowance** shows what is spent since the last reset, with the reset's date, what is
left of the allowance over a bar, and the config's cap of one run (`[spend] call_cap_usd`),
which the page shows and does not change. **Change the allowance** asks for the new
allowance in dollars and for the word `reset` typed again, and only then starts a new count,
as `whizbang spend reset --allowance` does: the books close, what was spent before stops
counting, and the new allowance starts with nothing spent. Runs already admitted keep what
they hold, under the count they started in. There is no monthly allowance.

Held by `play_models::models_lists_only_the_catalogues_models_and_the_configs_backends`,
`play_models::a_second_get_attaches_to_the_running_install`,
`play_models::the_models_route_gives_bytes_done_while_an_install_runs`,
`play_models::a_quit_during_an_install_cancels_it_and_leaves_the_earlier_install`,
`play_models::a_get_while_an_install_stops_or_a_removal_waits_is_refused`,
`play_models::a_cancel_of_an_install_another_process_runs_leaves_it_going_and_says_detached`,
`play_models::a_removal_of_a_model_in_use_answers_busy_and_the_model_stays`,
`play_models::a_reset_from_the_page_needs_the_amount_and_the_word_and_closes_the_books`,
`play_models::no_response_of_any_route_holds_a_key_a_sign_in_or_the_token`,
`play_egress::approve_writes_only_the_reviewed_recipients_classes_and_keeps_every_other_byte`,
`play_egress::a_run_admitted_before_a_revoke_finishes_under_its_own_snapshot`,
`play_egress::a_run_admitted_after_a_revoke_is_refused_before_anything_is_sent` and
`play_egress::a_config_changed_while_the_dialog_is_open_is_refused_409` (fast tier);
`models.spec.ts: get installs a model with its progress in bytes, and a second get attaches
to the same install`, `models.spec.ts: cancel leaves the earlier install in place`,
`models.spec.ts: remove of a model in use answers busy and the model stays`,
`models.spec.ts: no key is shown for a backend without one and no key is ever in the page`,
`models.spec.ts: a reset needs the amount and the word reset, and the allowance is then what
is spent since it`, `egress.spec.ts: approve makes the choice ready and revoke makes it not
ready again`, `egress.spec.ts: two accounts that show alike are approved apart`,
`egress.spec.ts: a config changed while the dialog is open asks for a fresh review`,
`egress.spec.ts: a run going keeps its approval after a revoke and the dialog names it` and
the screenshot case `gallery-models.spec.ts: Models, where pictures go, approving a
recipient and changing the allowance at 1440` (Chrome tier); an empty env file showing NO
KEY and Run refused before any run starts, by hand (`docs/results/m5-playground.md`).

## What the playground holds while it runs

- **The store, to write.** While `whizbang play` runs, other commands that write the store
  are refused until it exits; commands that only read it work as always.
- **`play.json`** in the store's folder: its port, its process and its token, readable by
  you only. A second `whizbang play` trusts it only while the folder and the file are yours
  alone. It is removed when the playground stops; one left by a playground that was
  killed is replaced at the next launch.
- **Four runs at once.** A fifth is refused until one ends, and the page says so; polling,
  Stop and the other screens are answered whatever is running.
- **Threads.** The host makes 19 threads, and one more while it installs a model; one
  process holds at most 44 made by playground hosts.
- **Nothing on another machine.** The playground sends nothing off the machine itself; the
  runs it starts go only where your config already approves, as from the command line.

Held by `play::a_hosting_file_that_others_could_have_written_is_not_trusted`,
`play_guard::a_fifth_running_call_is_answered_429_and_polling_cancel_and_quit_are_still_answered`,
`play_guard::a_request_whose_host_is_not_loopback_at_the_port_is_refused_421`,
`play_guard::a_request_from_another_origin_is_refused_403_and_carries_no_allow_origin_header`
and `play_guard::a_request_naming_a_path_in_any_argument_is_refused` (fast tier);
`security.spec.ts: a fetch of the api without the token from another origin is refused`,
`security.spec.ts: a fetch with the token from another origin is refused and the page cannot
read the answer` and `security.spec.ts: a request to the host under another name that
resolves to loopback is refused` (Chrome tier); the quit's release of the store, by hand
(`docs/results/m5-playground.md`).

A store on a network file system is not supported: the store's locks may not hold there,
and the playground holds a store for as long as it runs. A store on a mount of a network
type (NFS, SMB, AFP, WebDAV, 9p, Ceph, GlusterFS, a FUSE mount such as sshfs) is refused when
it is opened, naming the type, and so is one on a file system that grants its writer's lock
twice.

The pictures you send and the shapes you draw are kept until you let them go:
`whizbang store prune --unused-imports-older-than <hours>` removes each one that no run
took and that was sent longer ago than that, with the names the playground keeps beside it,
and then prunes. One a run took stays as long as the run does.

The decisions behind the playground's host are in ADR 0041, and those behind its interface
in ADR 0043.
