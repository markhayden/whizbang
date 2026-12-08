# Plan: milestone U, the build

Draft 1, 2026-12-07, written from `main` at a334ac7c (the merge of #343, the spec of milestone
U). The spec is `docs/plans/mU-playground-redesign.md` (draft 6, design frozen on 2026-12-07);
it is binding, and where this plan and the spec differ the spec wins until this plan is
amended through its review rounds. This plan turns the spec's phase B (slices B0 to B9 and
S) into tasks a builder finishes in one pull request each, settles the two questions the
spec's section 11 leaves to it, and says how the work is split, tested, tagged and rolled
back.

Milestone U runs beside E (the owner's decision of 2026-12-07, spec section 2, item 5): the
order is 6 → 7 → E and U → 8. Nothing here takes E's work: no tool climbs the ladder, no
model is added, no gate is run.

**Words.** *The old tree* is `ui/`, frozen; *the new tree* is `ui-next/`. *A frame* is a
frame of the design file, named as spec section 12 names it (01, 05a, D1.1b, D3.5b, D4.06,
D6.2); builders read frames with the design tool and nothing exported from it enters the
repository. *A row* is a row of the spec's appendix B (P1–P18, R1–R5, S1–S5, X1–X2, the 62
old browser cases, the old unit groups) or appendix C (O1-01 to O1-93, P-A to P-H); a row
is *green* when its replacement check passes on the new tree and keeps the old case's
assertions. *The fixture host* is `crates/whizbang/examples/play_fixture.rs`, the host over
the test kit's fakes with scripted fill and judge (`x-fixture-script`).

## What the owner decided

Spec section 2 (decisions 1–10) and section 12 (the design frozen on 2026-12-07; where
pictures go approved and revoked in the interface and saved to the config, which answers
section 8's "ask first" for that one route; the loop titled "Remove and check"; the mask
view; the badge words). A plan is approved by two or more outside review rounds
(`AGENTS.md`, "Working with the owner"); building starts once they are recorded.

## The two questions the spec left to this plan

### The page-dir switch, and its absence from release builds

**Settled.** A command-line option, `--page-dir <DIR>`, on `whizbang play` and on the
fixture host, compiled only under `cfg(debug_assertions)`:

- **Where it lives.** `play::Args` (`crates/whizbang/src/play.rs`) gains the field, and the
  host's settings (`crates/whizbang-serve/src/play/mod.rs`, `Settings`) a page source that
  is either the embedded list (`play/assets.rs`, as today) or, in a debug build only, one
  directory. Both the field and the directory variant are behind `#[cfg(debug_assertions)]`,
  so a release build has neither the option nor the code that reads a directory.
  `scripts/release-build.sh` builds with `--release` and names no feature, as today.
- **What it accepts.** One absolute directory, given explicitly; no environment variable
  turns it on. It is canonicalised once at start and must hold `index.html`; otherwise the
  host refuses to start, naming the option. The host prints one line on start saying the
  page comes from a directory, in a debug build.
- **What it reads.** `asset()` (`play/routes.rs`) asks the page source. For a directory: the
  request path is split on `/`; an empty, `.` or `..` part, a `\`, a NUL or any `%` is
  refused 404 before anything is opened; the file is opened by its canonical path, which
  must lie inside the canonical directory (so a symlink that leaves it is refused); only a
  regular file of a listed extension (`html`, `js`, `css`, `woff2`, `svg`, `webp`, `png`) is
  served, with the same content types as the embedded list, up to 16 MiB.
- **What it keeps.** The same response as the embedded page: `Content-Security-Policy`
  (`PAGE_POLICY`) and `X-Frame-Options: DENY` on HTML, every header `http.rs` adds to all
  responses, and `Cache-Control: no-store`. The guard (`play/guard.rs`) is not touched: API
  routes check host, port, token, Origin and `Sec-Fetch-Site` as before, and static files
  need no token, as before. The dev loop is `vite build --watch` into `ui-next/dist` beside
  `whizbang play --page-dir <abs path to ui-next/dist>` from a debug build.
- **Its tests, with the switch on** (fast tier, a debug build):
  `play_page_dir::serves_index_and_assets_with_the_embedded_pages_headers`,
  `play_page_dir::refuses_dot_dot_encoded_backslash_and_absolute_paths`,
  `play_page_dir::refuses_a_symlink_that_leaves_the_directory`,
  `play_page_dir::refuses_to_start_without_index_html_or_with_a_relative_directory`,
  `play_page_dir::a_foreign_origin_and_an_api_call_without_the_token_are_still_refused`.
- **Its absence test.** `scripts/release-absent.sh`, run by `just smoke` after
  `scripts/release-build.sh` (so in CI's `release (<runner>)` jobs and in every
  `prerelease`): `target/release/whizbang play --help` does not name `page-dir`;
  `target/release/whizbang play --page-dir /tmp` exits 2 with clap's unexpected-argument
  refusal and starts nothing; and the release binary, started with `play --no-open
  --stdin-quit --port 0` in a temporary home, refuses an API request with a foreign Origin
  (403) and serves `/` from the embedded page. Held by `scripts/tests/test-release-absent.sh`
  with a fake binary for each failure.

### The counts each family's answer quotes

**Settled.** The spec's section 12 collected D1's notes into two engine items (select: found
against kept; tighten: the stroke's area against the mask's). This plan checked every
family's answer bar against what the record route (`GET /api/runs/{id}/record`, ADR 0041)
already gives, and settles the list as:

| Family | Numbers its answer quotes | Where they come from |
|---|---|---|
| Edit tasks | share repainted, steps, cost | `painted_share` (D-04, merged), the record's steps and cost |
| Checking | verdict, findings, places | the record's verdict and findings |
| Places | a box's size, a stroke's or line's length | the location artifact itself, read by the page (its evidence) |
| Making masks | **select: masks given, masks kept, core pixels; tighten: stroke area, mask area, samples tightened** | **new measurements (task B0f)**; the rest from the mask's core (below) |
| Shaping masks | the mask's area before and after | **new: `core_px` and `share` on each mask input and output of the record (task B0f)** |
| Finding things | masks found; labels' classes found and **names not known** | the record's outputs; labels' measurements, **with unknown names (task B0f)** |
| Painting | share repainted | `painted_share` |
| Measuring | each measurement, the evidence picture | the record's `measurements` and `evidence`; **edge_similarity's two edge maps (task B0f)** |
| Seam bands | the band's rows, the ramp's tone step | the BandProfile and Series artifacts, read by the page |
| Geometry and views | crop size and place, view's measurements | the plan artifact and the record's `measurements` |

`core_px` is computed by the host while it reads masks for `on` (one read per file, as
the record route already does) and is counted in the mask's own pixels; `share` is
`core_px` over the mask's pixels. No family's answer quotes a number the page computes from
pixels. If a builder of B4a or B4b finds an answer bar that quotes a number this table does
not back, it stops and the number is added here, in its own pull request, before the
frame is built.

## What the code says today, checked for this plan

Each B0 item was read in the code at a334ac7c before its task was written.

| Item | What the code does now | Where |
|---|---|---|
| Egress | The policy is a value made from `[egress.recipients.<name>]` (`origin`, `account`, `upstreams`, `classes`, `probe`); the config is re-read on each ask and a run keeps its snapshot. Nothing writes a config; the workspace has `toml` and no `toml_edit` | `egress/policy.rs`; `config/read.rs`, `recipient()`; `Cargo.lock` |
| Preparation | No kind for a recipient not approved; preparation never asks the policy | `contract/prepare.rs`, lines 58–73 |
| Resume (D-02) | `from` and `from_<step>_<port>` exist; no resume draft, no check that what is given is what the failed run made, no statement of what a failed recipe keeps | `recipe/runner.rs`; ADR 0033; `play_result.rs` |
| The title | "Remove, checked" set once, quoted by the reference, ADR 0040 and two tests; the old tree only in its own fixtures | `whizbang-rascal/src/checked.rs`, line 811 |
| "Nothing changed" | `runs show`'s attempt line: `changed` is what a retry changed, `None` on a first attempt; the host gives `null` | `whizbang/src/runs.rs`, lines 862–863; `play_result.rs`, lines 723–724 |
| A loop's offline replay | Admission asks `Snapshot::handed` even offline; the nested judge finds no configured backend | `contract/snapshot.rs`, lines 375–413; `contract/engine.rs`, line 1685 |
| The seam until `ramp` | `until` drops only the last step's needs, and `plan` plans nothing without `from`; the fill is step 7 of 8 | `recipe/runner.rs`, lines 296–297, 332–336, 624–627 |
| labels | The adapter refuses the whole batch for any phrase not a class; labels fails the run | `pack/src/whizbang_pack/eomt_ade20k.py`, line 162; `labels.rs`, lines 205–211 |
| Downloads | `files_done` only | `model_commands.rs`, lines 1156–1158; `play_models.rs`, line 194 |
| select, tighten | No measurements; select's line calls the masks given "kept" | `select.rs`, line 403; `tighten.rs`, line 802 |
| edge_similarity | One evidence picture drawn from both maps, and its report; the diagnostics route serves both | `whizbang-squint/src/compare.rs`, lines 219–226; `evidence_pictures.rs`, line 18 |
| A chain's link | Stops only for one recorded and more made; two recorded and one made binds by place | `whizbang/src/play_bundles.rs`, lines 162–174 |
| Assets | A fixed list of unhashed names, held to `ui/dist/` | `play/assets.rs`; `scripts/ui.sh` |
| Chrome tier | 240 s a run, 120 a shard; the old tree's 62 cases take about 99–110 s of each macOS shard | `scripts/e2e.sh`; `docs/plans/m7-note.md` |
| Fast tier | 300 s a part; UI unit seconds count in `fast`; hosted macOS 196–261 s lately; Vitest runs without the thread guard | `scripts/timing.sh`; `scripts/ui.sh` |

## How new tests stay inside the budgets

**The fast tier (300 s a part).**

- `scripts/ui.sh` runs each tree's Vitest under `scripts/thread-guard.sh`, with a fixed
  pool (`forks`, at most 2 workers), and writes each tree's seconds apart
  (`target/ui/unit-seconds`, `target/ui-next/unit-seconds`); `scripts/timing.sh` counts
  both under the part `fast`, each as its own row.
- **ui-next's unit tests are held to 20 s** on the hosted macOS runner, said by the wrapper
  on every run and failed past it (`scripts/tests/test-ui.sh`). Logic tests run in Node's
  environment; only component tests use happy-dom; a component's visual states are the
  gallery's screenshot cases, not one Vitest each.
- Every task reports, in its pull request, the part `fast` on `check (macos-15)` and on
  the owner's Mac. If either passes 270 s, coverage is reviewed first (spec section 7,
  `SPEC.md` section 13); if the part `sweeps` has room, ui-next's unit seconds may be
  counted there instead, named once in `scripts/timing.sh`, and the owner is told. No limit
  is raised without the owner.
- At S the old tree's unit tests go, which frees their seconds.

**The Chrome tier (240 s, 120 a shard, one total for both trees and the screenshots).**

- `scripts/e2e.sh` runs the old tree's cases and then the new tree's, each with its own
  report (`target/e2e/ui/`, `target/e2e/ui-next/`), prints both tables, and holds their
  **sum** to the limit of the run or shard. Each tree is sharded `k/n` on its own.
- **An old case retires when its row is green.** A replacement case lands in the same
  pull request as a line in `scripts/e2e-retired.tsv` naming the old case (file and title)
  and its replacement. A retired old case leaves the per-pull-request run; it still runs
  whole under `WHIZBANG_E2E_OLD=all scripts/e2e.sh`, which the orchestrator runs before every
  release candidate and before S, while the old tree still ships. The list is held by
  `scripts/tests/test-e2e.sh`: every name exists in `ui/e2e/`, every replacement exists in
  `ui-next/e2e/`, and no old case is listed whose row the spec's appendix B does not give
  to the task that lists it. This moves a test to another tier (`SPEC.md` section 13) and
  raises nothing; the owner is told (below).
- **Viewports.** Every case runs at 1440 × 900, but the layout cases B1c names at 1280 and
  1920. Screenshot cases run on `ubuntu-22.04` only (skipped elsewhere by platform), with
  fonts bundled and animations off.
- Each task states its new cases' seconds; past 220 s of the run, or 110 of a shard, it
  reviews coverage first (merging cases that share a setup, one store per file), and asks
  the owner only with the numbers.

## Acceptance for the milestone

| Clause (spec section 1) | Task | Shown by |
|---|---|---|
| The new interface replaces `ui/` in one pull request | S | `ui/` is the new tree; `play` embeds its build; `scripts/ui.sh check` and `scripts/e2e.sh` run one tree |
| Every kept playground item of `SPEC.md` section 7 passes its Chrome case on it | B2–B9, S | appendix B, subsections 1 and 2: each row's case green on the embedded build in S's run |
| Every old browser case and unit group has its replacement | B1–B9 | appendix B, subsections 3 and 4: every row green; `scripts/e2e-retired.tsv` lists all 62 old cases before S |
| Every O1 finding closed or carried | B0d, B1–B9, N1 | appendix C: each finding's row closed by its task's named test, or a row in `docs/carry-over.md` (the eight, B0d); the five marked "—" closed by a line in the note |
| The engine items the frames need | B0a–B0f, B5a, B9a | each item's tests below |

**S deletes nothing whose row is not green.** S's pull request carries the parity table:
appendix B's rows each with the replacement test's name and its result on S's CI run, and
appendix C's rows each with its closing test or carry-over row.

## How the work is split

Sizes are changed lines of source, tests and hand-written documents (milestone 3's rate:
about 2,500 for a large one); generated reference, lock files, screenshot baselines and
built output apart. Nothing is larger than L; a task that passes about 2,500 splits at the
seam its section names, and the owner is told the count.

| Task | Title | Size | Needs |
|---|---|---|---|
| B0a | Preparation reads the dispatch policy | M | `main` |
| B0b | The egress approve and revoke route | L | B0a |
| B0c | Resume from a failed step (D-02) | M | `main` |
| B0d | The D-03 ADR, the spec's milestone row and the eight carry-over rows | S | `main` |
| B0e | Engine wording and the seam: the rename, the attempt line, the loop's offline replay, a run needs only what it runs | M | `main` |
| B0f | What the answers quote: labels' unknown names, select's and tighten's counts, mask areas, the two edge maps, download bytes | M | `main` |
| B1a | The page-dir switch and its absence from release builds | M | `main` |
| B1b | `ui-next/` skeleton: Vite, tokens, glossary, carried modules, the wrappers and CI | L | B1a |
| B1c | The shell and the gallery of every v1.0 component | L | B1b |
| B2a | The task form: fields from the descriptor, readiness, cost, Run, Run again, drafts | L | B1c, B0a |
| B2b | Picking inputs: drawing places, pictures, masks, keep-out, the binding picker | L | B2a |
| B3 | The run page: live states, stop, reconnect, resume, the answer bar, Use it › In whizbang | L | B2b, B0c |
| B4a | Results I: the viewer, the mask view, places, making and shaping masks, finding, painting | L | B3, B0f |
| B4b | Results II: measuring, seam bands, geometry and views, checking, the loop's attempts | L | B4a, B0e |
| B5a | D-03: structured tool results on MCP and the engine API | M | B0d |
| B5b | D-05 and "Use it › In your app" | M | B3, B5a |
| B6 | Home, kit pages and search | L | B1c |
| B7 | History and Report, with export | L | B4b |
| B8 | Models and where pictures go | L | B1c, B0b, B0f |
| B9a | Bundles, replay of one run, chain replay with the output-count guard | L | B4b |
| B9b | Compare two saved runs, saved examples, tool pages, Quit | L | B4b |
| S | Switch-over | L | every task above; appendix B all green |
| N1 | The note | S | S |

**Waves.** Each task branches from `main` once what it needs has landed.

1. **B0a, B0c, B0d, B0e, B0f, B1a** side by side: engine items and the host switch.
2. **B0b** (after B0a), **B1b** (after B1a), **B5a** (after B0d).
3. **B1c**. Tag `mU-b0` when B0a–B0f have landed.
4. **B2a**; beside it **B6** (spec section 3: B6 beside B2–B4 once B1's shell and client
   are merged) and **B8** (once B0b and B0f's download bytes are merged).
5. **B2b**, B6 and B8 continuing.
6. **B3**.
7. **B4a**, and beside it **B5b**.
8. **B4b**.
9. **B7**, **B9a** and **B9b** side by side.
10. **S**, then **N1**.

**Shared files, each with one owner in a wave.** The second task to land in a wave merges
`main` and, where it applies, runs `just docs` again.

- `docs/reference/`: B0e (the title) and B0f (select's and tighten's results); E's tasks too.
- `contract/engine.rs`: B0a owns `prepare`, B0e the admission's call of `handed`.
- `play/routes.rs`: B1a (`asset()`), B0c (the start route); B0b's routes are a table of
  their own (`play/egress.rs`), registered by one line.
- `whizbang/src/play_result.rs`: B0c (the resume draft), B0e (the attempts' share), B0f
  (`core_px`, the edge maps), each in its own function.
- ADR 0041: each task that adds a route adds its row.
- `scripts/{ui,e2e,timing}.sh`: B1a (the release check) and B1b (the two trees), then S.
- `ui-next/src/api/`: B1b owns it; a later task adds its own file, never edits another's.
- `scripts/e2e-retired.tsv`: each task adds its own lines.
- `docs/carry-over.md`: B0d writes the eight rows; B9a closes plan m7's chain row; N1 the rest.
- `ui/`: nobody, but to fix a breakage.

**Review rule.** Every pull request is reviewed whole by a reviewer that did not write it,
and merged by the orchestrator with a merge commit on green CI and `just scan-range` over
`base..head` (`AGENTS.md`). What each reviewer reads hardest: B0b, that the route can only
write the recipient and classes the person reviewed, refuses anything changed since, and
leaves every other byte of the config as it was; B1a, that the switch cannot exist in a
release build and cannot read outside its directory; B0e, that an offline replay still
reaches no backend; every UI task, that model and person text is shown as text, that the
page uses only v1.0 components and glossary copy, and that the row's old assertions are
all kept.

**Live runs.** None is planned. Every case runs against the fixture host's fakes; see
"Spend".

## B0a. Preparation reads the dispatch policy (medium)

**Goal.** A backend that is installed and keyed but whose recipient, or one of the data classes the
call would send it, is not approved is reported as not ready before Run, per choice
(O1-64), and nothing passes the dispatch guard either way.

1. **A new kind.** `MissingKind::NotApproved` (`contract/prepare.rs`), word
   `not_approved`, with the sentence "not approved to receive <classes>" and the recipient
   as the engine prints it (origin, the account cut, upstreams); `RefusalKind` unchanged.
2. **Preparation asks the policy.** `Engine::prepare` (`contract/engine.rs`) takes the
   snapshot's `DispatchPolicy` and, for each resolved need of a remote backend, asks
   `DispatchPolicy::why_not` with the recipient and the classes the capability sends
   (`egress/classes.rs`); a refusal adds a `Missing` of the new kind. A local backend is
   not asked.
3. **The host says so.** The prepare route's readiness per choice (`play/routes.rs`,
   `own_readiness` and the choice rows) gives `kind: "not_approved"` with the sentence and
   the recipient's printed parts, so the form can offer "Approve…".
4. **Admission unchanged.** A run admitted under a policy keeps it (ADR 0015); the dispatch
   guard stays the last check.

- [ ] Done when: `contract::prepare::a_keyed_backend_whose_recipient_is_not_approved_is_not_ready_naming_the_classes`,
  `contract::prepare::a_recipient_approved_for_other_classes_is_not_ready_for_these`,
  `contract::prepare::a_local_backend_is_never_asked_about_egress`,
  `play::prepare_shows_a_choice_not_approved_and_nothing_passes_the_dispatch_guard`
  pass; ADR 0041's prepare row and `docs/guides/config.md` ("Who may receive data") say it.

Rows: O1-64 (readiness, engine half). Frames: D4 not ready; D3.5b.
Files likely touched: `crates/whizbang-core/src/contract/{prepare,engine}.rs`,
`crates/whizbang-core/src/egress/classes.rs`, `crates/whizbang-serve/src/play/routes.rs`,
`crates/whizbang-core/tests/it/contract/prepare.rs`, `crates/whizbang/tests/it/play.rs`,
the two docs.

## B0b. The egress approve and revoke route (large)

**Goal.** The person approves and revokes a recipient from the interface; the config file is changed
by exactly that, safely, and a change takes effect for runs admitted after it is saved
(spec section 12, "Where pictures go").

1. **What the host lists.** `GET /api/egress`: each recipient the config names and each one
   a configured backend would need, with its origin, its account cut as the engine prints
   it, its upstreams, the classes it may receive, the classes each backend would send it,
   whether it may be probed, the config's digest (`Config::digest`), and the runs going
   (ids and actions) with the digest each was admitted under. No key, no env value.
2. **Approve and revoke.** `POST /api/egress/approve` and `POST /api/egress/revoke`, each with
   the recipient as reviewed (origin, account as printed, upstreams), the classes, and the
   config digest the dialog read. Refused 409, with fixed words, when the config's digest is
   another, when the recipient's account or upstreams are not those reviewed (the same
   origin under another account is another recipient), or when the classes differ from
   those shown; the dialog then asks for a fresh review.
3. **The writer, with no new dependency.** `config::edit` (new,
   `crates/whizbang-core/src/config/edit.rs`): reads the file's bytes, finds the one
   `[egress.recipients.<name>]` table whose `origin`, `account` and `upstreams` are those
   reviewed, and changes only its `classes` line (revoke writes `classes = []`); approving
   a recipient the file does not name appends one new table, named from the backend's
   config name, at the end. The new text is parsed by `Config::parse` and must give the old
   config with that one recipient changed, else nothing is written. It writes a temporary
   file beside the config with the old file's permissions, syncs it, renames it over the
   config and syncs the directory. A recipients table it cannot edit line by line (an
   inline table, a key split over lines) is refused with words that say to edit the config
   by hand. If the builder finds this cannot be done safely by hand, it stops and asks the
   owner for `toml_edit` (spec section 8, a new runtime dependency).
4. **Runs going.** A revoke never cancels a run; the answer names the runs going, which
   finish under their own snapshot. The next preparation reads the new config (B0a).
5. **The fixture host** writes a config with one fake remote filler whose recipient is not
   approved (`cloud-fill-unapproved`, `.example` domain), and a script word that changes the
   config under an open dialog (`touch-config`).
6. **ADR 0041 amended** ("Routes", "Who may call": the first route that writes the config;
   the guard unchanged) and **`docs/guides/config.md`** ("Approving from the playground").

- [ ] Done when: `play_egress::approve_writes_only_the_reviewed_recipients_classes_and_keeps_every_other_byte`,
  `play_egress::revoke_writes_an_empty_class_list_and_a_preparation_made_before_it_is_refused_at_run`,
  `play_egress::a_run_admitted_before_a_revoke_finishes_under_its_own_snapshot`,
  `play_egress::a_run_admitted_after_a_revoke_is_refused_before_anything_is_sent`,
  `play_egress::two_accounts_at_one_origin_are_two_recipients_and_approving_one_leaves_the_other`,
  `play_egress::an_upstream_added_after_review_is_refused_409`,
  `play_egress::a_config_changed_while_the_dialog_is_open_is_refused_409`,
  `play_egress::a_table_it_cannot_edit_is_refused_and_the_file_is_unchanged`,
  `play_egress::without_the_token_or_from_another_origin_nothing_is_written`,
  `config::edit::a_failed_write_leaves_the_old_file_whole` pass.

Rows: D3.5b's route (spec section 12); O1-64 and O1-92 (engine half).
Frames: D3.5, D3.5b. Seam if it grows: the writer (`config::edit`) first, the routes second.
Files likely touched: `crates/whizbang-core/src/config/{mod,edit}.rs`,
`crates/whizbang-serve/src/play/{egress,mod,routes}.rs`, `crates/whizbang/src/play.rs`,
`crates/whizbang/src/playing.rs`, `crates/whizbang/examples/play_fixture.rs`,
`crates/whizbang-testkit/src/playkit.rs`, tests in `crates/whizbang/tests/it/play_egress.rs`
and `crates/whizbang-core/tests/it/config/`, ADR 0041, `docs/guides/config.md`.

## B0c. Resume from a failed step (D-02) (medium)

**Goal.** A recipe run that failed or was stopped at a step can be resumed from that step as a new
run, with a contract the interface can rely on: what it keeps, what the new run records,
what a changed input invalidates, and a fresh readiness and cost.

1. **What a failed recipe keeps.** The builder first shows whether a failed or cancelled
   recipe run's completed steps' outputs stay readable until the run is deleted. If they do
   not, the runner keeps them as names of the failed run, as `until` does
   (`recipe/runner.rs`), and ADR 0033 is amended ("A run from a step": "What a failed run
   keeps").
2. **The draft.** The record route gives a failed or cancelled recipe run a `resume` draft:
   `from` set to the step that failed, each `from_<step>_<port>` input bound to the retained
   output of that step's predecessor, every other input and `set` as the run had them, and
   `resume: {run, step}`.
3. **The start.** `POST /api/runs` takes an optional `resume` object; the host checks that
   the run named failed or was cancelled at that step, that each `from_*` input is the
   identity that run's step made, and refuses 409 otherwise. It is part of the request's
   fingerprint. The new run's provenance is read back by the record route as
   `resumed_from: {run, step}`, found from the identities its `from_*` inputs hold (no new
   record version).
4. **Invalidation.** Any changed picture or input that a step before `from` used drops the
   `resume` object and every `from_*` input; the draft is then an ordinary run (the page's
   rule, written in ADR 0041 beside `kept`).
5. **Readiness and cost** come from an ordinary preparation of the draft: the plan of the
   stretch reserves only the steps that run.

- [ ] Done when: `recipe::a_recipe_that_fails_at_fill_keeps_its_completed_steps_outputs_until_it_is_deleted`,
  `play_resume::a_failed_runs_record_offers_a_resume_draft_from_the_failed_step`,
  `play_resume::a_resume_runs_only_the_steps_from_there_and_reserves_only_for_them`,
  `play_resume::a_resume_whose_inputs_are_not_what_the_run_made_is_refused_409`,
  `play_resume::the_new_runs_record_names_the_run_and_step_it_resumed`,
  `play_resume::a_changed_picture_drops_the_resume_and_its_from_inputs` pass; ADR 0041
  amended with the contract (its D-02 row).

Rows: P5 (resume half). Frames: 03b, 04, D4 error with its action.
Files likely touched: `crates/whizbang-core/src/recipe/runner.rs`,
`crates/whizbang/src/play_result.rs`, `crates/whizbang-serve/src/play/routes.rs`,
`crates/whizbang/tests/it/play_resume.rs`, `crates/whizbang-core/tests/it/recipe/`,
ADR 0033, ADR 0041.

## B0d. The D-03 ADR, the spec's milestone row and the eight carry-over rows (small)

**Goal.** The decisions B5 builds on are written before code, and the findings U does not fix have
their owners.

1. **ADR 0054, "Structured tool results" (D-03).** What a call's result carries on the
   stdio MCP server and the engine API (ADR 0045) beside today's text: one JSON object per
   run with its outputs (port, type, identity, the address to fetch it), its measurements
   (name, value, unit), its verdict and findings, `painted_share`, its cost and its
   evidence picture's name; the MCP tool's `outputSchema` generated from the descriptor;
   a version word (`result/1`); the text content kept for clients that read text; what is
   never in it (paths, keys, account text beyond the engine's print).
2. **`SPEC.md`**, sections 5 and 16: milestone U's row ("Done when" as the spec's section
   1) and the order 6 → 7 → E and U → 8, bringing the spec in line with U's reviewed spec.
3. **`docs/carry-over.md`**: the eight rows of appendix C, "Carry-over rows" (O1-09, 25, 41,
   48, 62, 75, 77, 83), each with its owner (E, 8, or 7's follow-up) and its done-when.

- [ ] Done when: ADR 0054 is accepted in review, `docs/adr/README.md` lists it,
  `SPEC.md` has the row, the eight rows are in the carry-over list, and
  `scripts/tests/test-docs.sh` passes.

Rows: O1-09, 25, 41, 48, 62, 75 (engine half), 77, 83 (carried).
Files likely touched: `docs/adr/0054-structured-tool-results.md`, `docs/adr/README.md`,
`SPEC.md`, `docs/carry-over.md`.

## B0e. Engine wording and the seam (medium)

**Goal.** Four engine items the frames need, each small, in one pull request.

1. **The rename.** "Remove, checked" → "Remove and check" in `checked.rs`'s title, then
   `just docs`; `describe.rs` and `play.rs` tests, `docs/reference/actions.md`
   (generated) and ADR 0040's words. `remove_checked` does not change; no recipe file, bundle
   or record names the title.
2. **The attempt line.** `runs show` (`runs.rs`) says what a retry changed only for a retry:
   a first attempt reads "first attempt", and every attempt gains the share its fill
   repainted ("repainted 3.9 %"), from the attempt's fill run's `fill.json`. The host's
   attempts (`play_result.rs`) gain `painted_share`.
3. **The loop's offline replay.** Admission under an offline replay does not ask
   `Snapshot::handed` for config backends: its handles are the recorded ones (ADR 0049). A
   live replay and every ordinary run still do. ADR 0049 amended with the line.
4. **A run needs only what it runs.** `RecipeAction::plan` plans a call with `until`
   alone as the stretch from the first step to `until`, so a capability no step of the
   stretch needs is not needed, not resolved and not reserved; a seam until `ramp` needs
   no filler. ADR 0033 amended (the line on `until` in "Its own arguments").

- [ ] Done when: `describe::remove_checked_is_titled_remove_and_check`,
  `runs::a_first_attempt_says_first_attempt_and_the_share_its_fill_repainted`,
  `play_result::each_attempt_gives_the_share_its_fill_repainted`,
  `replay::an_offline_replay_of_remove_checked_with_its_judge_reproduces_with_no_backend_configured`,
  `replay::a_live_replay_still_needs_a_configured_backend`,
  `recipe::a_seam_until_ramp_needs_no_filler_and_reserves_nothing_for_one`,
  `recipe::a_seam_whole_still_needs_its_filler` pass; `just docs` committed.

Rows: frames D2.3, D2.4 (rename, wording), D3.8 (replay), D1.7 (seam).
Files likely touched: `crates/whizbang-rascal/src/checked.rs`, `crates/whizbang/src/runs.rs`,
`crates/whizbang/src/play_result.rs`, `crates/whizbang-core/src/contract/engine.rs`,
`crates/whizbang-core/src/recipe/runner.rs`, tests in `crates/whizbang/tests/it/` and
`crates/whizbang-core/tests/it/`, `docs/reference/`, ADRs 0033, 0040, 0049.

## B0f. What the answers quote (medium)

**Goal.** Every number an answer bar quotes is printed by the engine or the host (the settled table
above), and the Models page can show an install's progress in bytes.

1. **labels' unknown names.** The `eomt-ade20k` adapter answers each known class and gives
   an empty answer for each unknown one, naming the unknown names and, for each, the three
   closest known classes by edit distance, in its said line; `labels` puts them in its
   measurements as `unknown: [{name, closest: [...]}]` and fails only when no name is
   known, with the same words. The pack's version is raised and its tests and conformance
   updated.
2. **select and tighten.** Both declare measurements: select `masks_given`, `masks_kept`
   (after `exclude` and the use case), `core_px`; tighten `stroke_area_px`, `mask_area_px`,
   `samples`, `samples_tightened`. select's progress line says given and kept. `just docs`.
3. **Mask areas.** The record route gives each mask input and output `core_px` and `share`,
   computed in the one read it already makes for `on`.
4. **The two edge maps.** edge_similarity keeps each edge map as a diagnostic
   (`edge_similarity-frame-edges.png`, `edge_similarity-against-edges.png`), listed in the
   record and served by the existing diagnostics route; the evidence picture stays. As
   output ports they stay gated (carry-over, O1-24).
5. **Download bytes.** The install's status gains `bytes_done` beside `files_done`
   (`whizbang-backends/src/models/status.rs`, written as each piece is taken in
   `stage.rs`), and the Models route gives it; the fixture's fake download holds after a
   known number of bytes.

- [ ] Done when: `labels::unknown_names_are_measured_with_their_closest_classes_and_known_ones_still_label`,
  `labels::a_call_with_no_known_name_fails_naming_each_with_its_closest`,
  `pack/tests/test_eomt.py: test_unknown_phrases_answer_empty_and_are_named_with_closest`,
  `select::measures_masks_given_and_kept_and_its_core`,
  `tighten::measures_the_strokes_area_against_the_masks`,
  `play_result::each_mask_input_and_output_gives_its_core_and_share`,
  `play_result::edge_similarity_keeps_both_edge_maps_as_diagnostics_served_by_name`,
  `models::an_install_reports_bytes_done_of_bytes`,
  `play_models::the_models_route_gives_bytes_done_while_an_install_runs` pass; the pack's
  conformance suite passes with fake models.

Rows: O1-24 (presentation evidence, engine half), O1-50, O1-54 (counts), O1-92 (progress);
frames D1.2, D1.4b, D1.6, D4 error, D4 not ready.
Files likely touched: `pack/src/whizbang_pack/eomt_ade20k.py`, `pack/tests/test_eomt.py`,
`crates/whizbang-rascal/src/{labels,select,tighten}.rs`,
`crates/whizbang-squint/src/{compare,evidence_pictures}.rs`,
`crates/whizbang/src/{play_result,play_models,model_commands}.rs`,
`crates/whizbang-backends/src/models/{status,stage}.rs`, `docs/reference/`, tool records
of select and tighten (`docs/reference/tools/`).

## B1a. The page-dir switch and its absence from release builds (medium)

**Goal.** The new tree is served by the host itself, same origin, in a debug build only; a release
build cannot have it. Exactly as settled in "The page-dir switch" above.

- [ ] Done when: the five `play_page_dir::*` tests and `scripts/tests/test-release-absent.sh`
  pass, `just smoke` runs `scripts/release-absent.sh` on both runners, and ADR 0041
  ("Who may call") and ADR 0043 ("How it ships") each say the switch exists only in a debug
  build. Reviewed for the guard: the guard's file is unchanged.

Rows: spec section 5 ("Dev loop and tests before S"); spec section 10's risk "test that a
release build refuses a foreign Origin".
Files likely touched: `crates/whizbang/src/play.rs`, `crates/whizbang-serve/src/play/{mod,routes}.rs`,
`crates/whizbang-serve/src/play/page_dir.rs` (new), `crates/whizbang/examples/play_fixture.rs`,
`crates/whizbang/tests/it/play_page_dir.rs`, `scripts/release-absent.sh`,
`scripts/tests/test-release-absent.sh`, `justfile` (`smoke`), ADRs 0041 and 0043.

## B1b. The `ui-next/` skeleton (large)

**Goal.** A new tree that builds, type-checks, unit-tests and runs one Chrome case through the
guarded wrappers locally and in CI, with the tested non-visual modules carried over.

1. **The tree.** `ui-next/` with its own `package.json` and `package-lock.json`: the same
   runtime dependencies as `ui/` (`preact`, `marked`) at the same versions, and the same
   development ones; no chart or component library. `vite.config.ts` writes `ui-next/dist`
   with hashed asset names and an unhashed `index.html`; `ui-next/dist` is not committed
   before S (`.gitignore`). Layout as spec section 5: `src/shell/`, `src/components/`,
   `src/pages/`, `src/families/`, `src/api/`, `src/copy/`, `src/gallery/`.
2. **Tokens.** The Paper tokens exported to `ui-next/tokens/paper.json`;
   `ui-next/scripts/tokens.mjs` writes `src/tokens.css` from it (dark, with the light
   tokens kept); a test fails on a colour that is not a token.
3. **Copy.** `src/copy/glossary.ts` written once from `docs/plans/mU-glossary.md`; from then
   on the only source. ADR 0040's words checked against it and amended where the glossary
   adds a word.
4. **Fonts.** Inter, Bricolage Grotesque, Roboto Slab and Geist Mono, the Latin subset of
   the weights the frames use, as WOFF2 under `ui-next/public/fonts/`, with the font-source
   manifest and hashes in `ui-next/licences/` and `scripts/third-party-licences.sh` reading
   both trees. ADR 0043 amended ("Fonts").
5. **Carried modules**, copied and cleaned with their tests: the API client (bearer header,
   refusal sentences, request ids, retries, two uploads at once, poll cadence, abort,
   Retry-After, backoff, held picture addresses, file names), the launch token, the hash
   routes, the form preparer, the markup rule and `format`.
6. **The wrappers.** `scripts/ui.sh install|build|check [ui|next]` (the default the old
   tree, so `just ui-build` and `just ui-check` behave as today), install with install
   scripts off (ADR 0043), Vitest under `scripts/thread-guard.sh` for both trees, each
   tree's seconds apart, the 20 s hold on ui-next's unit seconds; `scripts/timing.sh`
   counting both; `scripts/e2e.sh` building `ui-next/dist`, starting the fixture host with
   `--page-dir`, running both trees with separate reports and one summed limit, and
   reading `scripts/e2e-retired.tsv`. `just check` runs `ui-check` for both trees. The npm
   scripts of `ui-next/package.json` call the wrappers.
7. **CI.** The existing `e2e (<runner>, shard <k>)` jobs run both trees (no new job);
   `scripts/tests/test-ci-jobs.sh`, `test-ui.sh` and `test-e2e.sh` updated.
8. **One Chrome case**: the page loads from the host with the token, strips it and shows
   the shell's empty frame (`home.spec.ts: loads with the token, strips it and shows Home`).

- [ ] Done when: `scripts/ui.sh check next` and `scripts/e2e.sh` pass locally and in CI;
  every carried test passes in `ui-next/src/api/*.test.ts`, `ui-next/src/token.test.ts`,
  `ui-next/src/routes.test.ts`, `ui-next/src/preparer.test.ts`, `markup.test.ts`,
  `format.test.ts`, `contrast.test.ts`, `tokens.test.ts`; `scripts/tests/test-ui.sh`,
  `test-e2e.sh` (summed limit, two reports, the retired list) and `test-ci-jobs.sh` pass;
  the pull request records both fast-tier parts on `check (macos-15)` and the Chrome tier's
  seconds by tree.

Rows retired: home · loads with the token; home · loads nothing from any origin but its
host; security · no-token cross-origin fetch; security · token + other origin; security ·
another host name resolving to loopback; connections · held pictures leave two connections
free. Unit groups carried: shell · the token, the routes, the client; client · artifact
fetches, addresses, a file's name; preparer; markup; format; contrast; tokens. O1-35, O1-67
(hashed names in the new tree).
Files likely touched: `ui-next/**`, `scripts/{ui,e2e,timing,third-party-licences}.sh`,
`scripts/e2e-retired.tsv`, `scripts/tests/test-{ui,e2e,ci-jobs}.sh`, `justfile`, `.gitignore`,
`.github/workflows/ci.yml`, ADRs 0040 and 0043.

## B1c. The shell and the gallery (large)

**Goal.** The page frame every screen sits in, and every v1.0 component in every state on the
gallery page (`#/components`, dev builds only), as the Components page lays them out.

1. **The shell.** Top bar (fixed widths, kit chip, the spend meter: counted, with charged
   and held under it, unresolved beside them, "at least" when inexact, as spec section 5,
   "Money"), side panels that collapse and drag, rails under about 1360, sideways scroll
   under 1280, keyboard (⌘K, ⌘↵, ⌘S, ⌘0–9), kit tone, D4.07 Not connected, D4 states
   (empty, loading, error with its action, lost connection).
2. **The components**, one file each in `src/components/` with fixture states, from C1.0:
   inputs, status (badges with the fixed words, answer bar, cost dock, step list), pictures
   (canvas mapping, zoom, draw, compare modes), navigation, the export menu.
3. **The gallery** at `#/components`, in dev builds only (the production build leaves it
   out: a test reads the built `index.html` and app for its route name).
4. **Screenshots.** The gallery and the shell, Ubuntu only, baselines committed.

- [ ] Done when: `shell.test.ts` (panel rules, rails at 1359 and 1360, keys),
  `money.test.ts` (a finished call's charge; a running reservation partly settled; charged
  4, outstanding 3, unresolved 7; a dead process's reservation held after reopen and
  outside the new allowance after the owner's reset; inexact shown as "at least"),
  `glossary.test.ts` (a tooltip whose term is not in the glossary fails),
  `gallery.test.ts: the production build holds no gallery`, each component's state test,
  and the Chrome cases `shell.spec.ts: the shell at 1280, 1440 and 1920 keeps its columns`,
  `home.spec.ts: a request without the token shows Not connected and says to run play again`,
  `shell.spec.ts: the top bar says spent of the allowance, again after a paid run`,
  `gallery.spec.ts` (screenshots, Ubuntu) pass; keyboard and contrast checks on every
  component.

Rows: home · request without the token; run · top bar says spent of the allowance. Unit
groups: shell · the keys; app · the shell (all but Quit); navigation · kitTone;
components/navigation (top bar, breadcrumb, kit switcher), components/inputs (gallery
states), components/status, components/pictures (gallery states). O1-08, O1-78.
Frames: C1.0, the top bar of every frame, D4 (all seven states).
Files likely touched: `ui-next/src/{shell,components,gallery,copy}/**`, `ui-next/e2e/`,
`scripts/e2e-retired.tsv`.

## B2a. The task form (large)

**Goal.** Any action's form, generated from its descriptor, with readiness and cost before Run, and
Run again into an independent draft. Frames 01, D1.9 (checking rules), D4.05, D4.06.

1. **Fields from the descriptor** for every artifact type, list ports with their counts,
   text and numbers with field errors that keep Run off (what runs is what is shown,
   O1-33), the tool's UNVERIFIED or EXPERIMENTAL mark, the task's intro.
2. **Checking's forms** (D1.9): the use case picked from a list, never tabs; the job built
   from pictures and the use case, never raw JSON; checkboxes by use case.
3. **The run dock**: readiness per choice (ready, no key, not installed with size, not
   approved with "Approve…" opening D3.5b once B8 lands, before then a link to Models),
   "checking" while preparing, the bound cost review (fits, over) for a paid run, "Stop
   before filling" (O1-63), Keep out collapsed and optional.
4. **Drafts**: one per task, said on Continue; Run again opens a draft that leaves the
   result; a sent draft's "from" line; drafts' storage never throws.

- [ ] Done when: `form.test.ts` (field sending, list against one identity, backend field,
  checking against not ready, why Run is off, needs), `preparer.test.ts` (carried, stale
  answers dropped), `drafts.test.ts`, `checking.test.ts` (each use case's inputs), and the
  Chrome cases `readiness.spec.ts: each choice says ready, no key, get with its size or not approved; a not-ready choice is pickable and Run says what is missing`,
  `readiness.spec.ts: a paid run shows each need and its bound`,
  `run.spec.ts: each of the five use cases runs from its form`,
  `run.spec.ts: a value the field refuses keeps Run off and what runs is what is shown`,
  `send.spec.ts: run again opens a draft that does not touch the result` pass.

Rows: P1 (typed inputs), P3, P4, P8 (draft), S2; old cases readiness ×2, run · five use
cases, run · a value the field refuses, send · run again. Unit groups: form · the form;
form · hello, review fixes; preparer; drafts; screens/workspace (prepare and Run gating,
stale refusals, history refresh). O1-06, 14, 17, 26, 27, 28, 32, 33, 38, 39, 40, 43 (form
intro), 63, 64 (form), 69 (form), 79; P-B (form half).
Files likely touched: `ui-next/src/pages/task/**`, `ui-next/src/components/` (no new
component), `ui-next/e2e/{readiness,run,send}.spec.ts`, `scripts/e2e-retired.tsv`.

## B2b. Picking inputs (large)

**Goal.** Every way an input is given: drawn, uploaded, picked from the library, bound from an
earlier run, sent from a result. Frames D1.3, D1.4 (queries), D1.2 (exclude drawn), D6.2.

1. **Drawing places** (D1.3): box, stroke by brush, shift-click straight, line; a box past
   the edge clipped and said (O1-76); segment's click and drag queries.
2. **Pictures**: empty, flat, 360° on upload (Flat / 360°), over 50 MP refused naming the
   limit, names never hashes.
3. **The library and the binding picker**: names, "in Original", used in another slot,
   earlier runs' outputs drawn and told apart, read fresh, of every artifact type
   (Mask, Location, Image, BandProfile, Series, Plan); a mask imported by a drop.
4. **List ports**: count, order, remove, short of its least.
5. **carry's crop**: the corner read from the run that cut it, else the crop's outline
   dragged into place; asked again when either picture changes (O1-59, form).

- [ ] Done when: `inputs.test.ts` (PictureField, ListField, DropTarget, BindingPicker
  states), `places.test.ts` (box clipped, long stroke thinned, drawn → location),
  `carry.test.ts: the draft sends the right corner either way and asks again when a picture changes`,
  and the Chrome cases `inputs.spec.ts: a list port takes, orders and removes within its count`,
  `inputs.spec.ts: an artifact port binds from the library and from a drop`,
  `inputs.spec.ts: box and stroke become the location; click and drag become segment's query`,
  `inputs.spec.ts: a picture changed on disk after sending leaves the run`,
  `inputs.spec.ts: a picture picked in search starts a task whose mask port lists the store`,
  `security.spec.ts: an upload over the pixel limit is refused naming the limit` pass.

Rows: P1 (lists, bindings), P2, R2 (form half), R3 (import), X2; old cases inputs ×5 and
security · upload over the limit. Unit groups: components/inputs; screens/workspace
(binding picker, uploads, mask ports, list ports, from a step). O1-07, 12, 13 (form), 19,
47, 52, 53, 59 (form), 60, 71, 73, 76, 86.
Files likely touched: `ui-next/src/pages/task/inputs/**`, `ui-next/e2e/{inputs,security}.spec.ts`.

## B3. The run page (large)

**Goal.** A run seen live from its step events, stopped, reconnected and resumed, ending in its
answer bar, with "Use it › In whizbang". Frames 02, 03, 03b, 04, 05a (Use it), D2.4
(attempts while running), D4.03, D4.04.

1. **Live states** from `step_ended` events (D-01): each step's start and end, its output as
   it ends, an attempt started, RUNNING, what stopping still charges.
2. **Stop** (CANCELLED, nothing committed), **reconnect** (a reloaded page follows the run;
   a closed tab's run ends completed and is found in Continue), **lost connection**.
3. **Resume from a failed step** (B0c): 03b's "stopped at fill" and a failed step offer
   Resume, whose draft shows the steps kept.
4. **Errors**: D4.03 with its action; STOPPED BEFORE SENDING for an egress refusal
   (O1-64); a prompt that matches nothing says so.
5. **Use it › In whizbang**: the popover, suggested first; send to check with the source,
   edit and words; back to the run; a mask sent binds as the receiving task's mask with the
   sender's output identity.

- [ ] Done when: `steps.test.ts` (step marks, attempt divider, gaps, failed step),
  `run.test.tsx` (steps, spend, stop; check tagged by verdict), `useit.test.ts` (suggested
  first), and the Chrome cases `run.spec.ts: a rascal task from a picture and words to a result`,
  `run.spec.ts: a squint task from two pictures and a brief to a verdict`,
  `run.spec.ts: progress shows each step start and end`,
  `run.spec.ts: the running step list shows an attempt started`,
  `run.spec.ts: stop ends cancelled and commits nothing`,
  `run.spec.ts: a prompt that matches nothing says so plainly`,
  `run.spec.ts: a fill refused by egress stops before sending and says so`,
  `resume.spec.ts: a run stopped at fill resumes from fill and runs only the rest`,
  `reconnect.spec.ts: a reloaded page follows the running run`,
  `reconnect.spec.ts: a run from a closed tab ends completed and a new tab finds it in Continue`,
  `send.spec.ts: send to check opens it with the source, the edit and the words`,
  `send.spec.ts: back to the run returns to the sender`,
  `send.spec.ts: a result's mask sent to another rascal task binds as its mask with the sender's identity`,
  `send.spec.ts: a removal sent to check carries the loop's job` pass.

Rows: P5, P6, P8 (Use it); old cases reconnect ×2, run ×6 (rascal, squint, progress,
attempt, stop, prompt), send ×4 (to check, back, mask, removal). Unit groups: form · the
step list; screens/run. O1-64 (result), 81, 90; P-B (run half), P-C.
Files likely touched: `ui-next/src/pages/run/**`, `ui-next/src/api/resume.ts`,
`ui-next/e2e/{run,resume,reconnect,send}.spec.ts`, fixture script words if a case needs
one (`fail-at-fill`), `scripts/e2e-retired.tsv`.

## B4a. Results I (large)

**Goal.** The result viewer and the results of the families that make pictures and masks. Frames
05a (viewer: Swipe default, Before, After, Mask, one view switcher, zoom with size, layer
key, Save picture), D1.1 and D1.1b (the mask view in every state), D1.2, D1.3 (a location
drawn), D1.4 and D1.4b (found, labels with unknown names), D1.5 (painting, checkerboard
for alpha), the answer bar on each.

1. **The viewer**: tall and wide pictures keep their shape at fit; two wide pictures side
   by side at one zoom; difference at one zoom; swipe at full height; hard pixels when
   enlarged.
2. **The mask view** (D1.1b): 30 % white veil and white edge inside, the rest dimmed; gold
   added, red taken away, cyan stripes kept out; the outline at the 0.5 boundary, drawn for
   display only; the blend view.
3. **The answer bars** of Places, Making masks (select's given and kept; tighten's stroke
   as its path and its areas), Shaping masks (area before and after), Finding things,
   Painting, each from the settled table.
4. **Export**: the export menu's Save picture and mask export.

- [ ] Done when: `maskview.test.ts` (each state's layers; the outline at 0.5),
  `answers.test.ts` (each family's bar from a fixture record), `viewer.test.ts` (fit, zoom
  stated, compare modes), screenshots of each family's result (Ubuntu), and the Chrome
  cases `canvas.spec.ts: tall and wide pictures keep their shape at fit`,
  `compare.spec.ts: side by side, swipe and difference at one zoom`,
  `compare.spec.ts: two wide pictures fit side by side at one zoom`,
  `results.spec.ts: a mask result shows the mask view and its area before and after`,
  `results.spec.ts: labels names the classes it does not know with the closest ones` pass.

Rows: P7, R2 (Mask, Location), R3 (export); old cases canvas, compare ×2. Unit groups:
components/pictures (Canvas, Compare), result (masks over their picture, every output
labelled, send, run again, copy). O1-30, 31, 34, 36, 44, 45, 46, 49, 50a, 51, 54, 66, 72,
85, 87 (layer key), 89; P-A (these families), P-G.
Files likely touched: `ui-next/src/families/{places,masks,finding,painting}/**`,
`ui-next/src/pages/result/**`, `ui-next/e2e/{canvas,compare,results}.spec.ts`.

## B4b. Results II (large)

**Goal.** The results of measuring, seam bands, geometry and views, checking, and the loop. Frames
07b (one chart, × its usual), D1.6 (change_map with frame and against, legend, limits
line, evidence), D1.7, D1.8, D1.9, D1.10, D2.1, D2.2, D2.3, D2.4, 06 and 06b.

1. **The measure chart**, hand-drawn SVG: each series against its own scale (the 95th
   percentile of absolute values over rows that have one; the largest when that is 0,
   said in the key; an all-zero series flat and said); signed values keep their sign in
   numbers, tooltip and worst spots; missing rows are gaps; legend filter; worst spots.
2. **Measuring** (D1.6): every input in order (P-H), no compare on a map, the evidence
   pictures (change_map, align, edge_similarity's two maps), measurements by glossary
   name, the known blind spot.
3. **Seam bands** (D1.7: band and its chart; ramp shows its tone step), **geometry and
   views** (D1.8: the part as a dashed outline on the whole; cut's canvas unstretched;
   D2.1 view on a panorama), **seam** (D2.2: the 360 viewer at the seam and its strip).
4. **Checking** (06, 06b): verdict with evidence, findings and places; per-subject
   comparison marked EXPERIMENTAL. **The loop** (D2.3 not checked, "1 of 3 · enough";
   D2.4 attempts with each share repainted and the answer bar's wording).

- [ ] Done when: `chart.test.ts` (an all-zero series, one spike among zeros, a negative
  series, missing rows, the key's words), `measuring.test.ts`, `checking.test.ts`
  (not checked said once; verdict wording), `attempts.test.ts`, screenshots of each
  family's result (Ubuntu), and the Chrome cases
  `results.spec.ts: a measure shows one chart and its worst spots`,
  `results.spec.ts: change_map shows frame, against, the map and its legend`,
  `results.spec.ts: a check shows its verdict, findings and places`,
  `results.spec.ts: remove and check shows its attempts and why they ended` pass.

Rows: R1, R2 (BandProfile, Series, Plan), R4, S1, S3, S5. Unit group: result (not checked
said once, verdict, measures). O1-02 (result), 03, 15, 16, 18, 24 (presentation), 37, 42,
50, 55, 57, 58, 59 (result), 61, 68, 69 (result), 74, 80, 87 (D1.6 legend), 88; P-A (the
rest), P-H.
Files likely touched: `ui-next/src/families/{measuring,bands,geometry,checking,edit}/**`,
`ui-next/src/components/chart/` (the one chart component of C1.0),
`ui-next/e2e/results.spec.ts`.

## B5a. D-03: structured tool results (medium)

**Goal.** The stdio MCP server and the engine API answer each call with the structured result ADR
0054 states, beside today's text.

- [ ] Done when: `serve::mcp_a_tool_result_carries_structured_content_by_result_1`,
  `serve::mcp_each_tool_lists_an_output_schema_from_its_descriptor`,
  `serve_http::a_runs_result_is_result_1_with_outputs_measurements_and_verdict`,
  `serve::no_structured_result_holds_a_path_or_key` pass; `docs/guides/serve.md` and
  `docs/guides/engine-api.md` show one result each.

Rows: spec section 2, item 9 (D-03). Files likely touched: `crates/whizbang-serve/src/{tools,server}.rs`,
`crates/whizbang-serve/src/engine/**`, a shared `result/1` maker in `crates/whizbang/src/`,
tests in `crates/whizbang/tests/it/`, the two guides.

## B5b. D-05 and "Use it › In your app" (medium)

**Goal.** For a run, its call sequence in five forms (CLI, Python, TypeScript, curl, MCP JSON), shown
in the popover's second tab (05b).

1. **The sequence**: the run's call and, where its inputs came from earlier runs by
   identity, those runs in order; `GET /api/runs/{id}/calls` gives each form's text, built
   by the host from the records (no path, no key: a token is a named variable).
2. **The tab**: forms as tabs, copy, the structured result's shape from ADR 0054.

- [ ] Done when: `play_calls::a_runs_sequence_includes_the_runs_its_inputs_came_from_in_order`,
  `play_calls::each_form_holds_no_path_key_or_token`,
  `play_calls::the_cli_form_makes_the_same_call_in_a_shell`, and the Chrome cases
  `command.spec.ts: a check sent from a removal carries its whole job`,
  `useit.spec.ts: in your app shows the call sequence in five forms and copies one` pass.

Rows: P12 (05b half); old case command · a check sent from a removal. O1-04; P-F (05b).
Files likely touched: `crates/whizbang/src/command_of.rs`, `crates/whizbang-serve/src/play/result.rs`,
`crates/whizbang/tests/it/play_calls.rs`, `ui-next/src/pages/run/useit/**`,
`ui-next/e2e/{command,useit}.spec.ts`, ADR 0041.

## B6. Home, kit pages and search (large)

**Goal.** Where a person starts. Frames D3.1, D3.2, D6.1, D4.01 (empty examples).

- [ ] Done when: `home.test.tsx` (a picture picked on Home lists the tasks that take it;
  replace draft only on yes; a missing picture), `library.test.ts` (a picture named by its
  given name, else its identity), `search.test.ts` (tools first, then tasks, examples and
  pictures, each its own lane), and the Chrome cases
  `home.spec.ts: a third kit shows on Home, the switcher and search`,
  `home.spec.ts: lists the pictures of a store filled from the command line`,
  `search.spec.ts: a picture picked in search starts a task` pass.

Rows: old cases home · a third kit, home · lists pictures, inputs · a picture picked in
search (search half). Unit groups: saved · the library; screens/home;
components/navigation (kit panel, Continue row, search palette). O1-01, 10, 13 (Home), 84;
P-D, P-E.
Files likely touched: `ui-next/src/pages/{home,kit}/**`, `ui-next/src/shell/search/**`,
`ui-next/e2e/{home,search}.spec.ts`.

## B7. History and Report (large)

**Goal.** Runs that survive a restart, their report in place and exported. Frames D3.3, D3.4.

1. **History**: rows with outcome, cost, time, named by task and what was asked; filters
   by kit, result and words; hover Copy command.
2. **Report**: steps, masks, cost, verdict, findings and places, the inputs the run kept,
   measurements (O1-02); the isolated renderer carried and cleaned (ADR 0043's markup
   restrictions, hostile text, links and image limits, the sandboxed frame).
3. **Export**: page file and run bundle; squint's as one offline document.

- [ ] Done when: `isolated.test.tsx` (the ten carried cases), `history.test.tsx`, and the
  Chrome cases `history.spec.ts: listed after a restart with result, cost and time`,
  `history.spec.ts: filters by kit, result and words`,
  `history.spec.ts: a finished run's evidence is the same after a restart`,
  `command.spec.ts: copy command makes the same call in a shell`,
  `report.spec.ts` (its six cases: a rascal result, a squint result, both after a restart,
  squint's export as one offline document, model and tool text with markup as text, the
  report frame cannot read the page) pass.

Rows: P10, P11, P12 (copy), P13, S4; old cases command · copy, history ×3, report ×6. Unit
groups: isolated; screens/history. O1-02 (Report), 05, 13 (History, Report), 23, 82, 91.
Files likely touched: `ui-next/src/pages/{history,report}/**`, `ui-next/src/isolated/**`,
`ui-next/e2e/{history,report,command}.spec.ts`.

## B8. Models and where pictures go (large)

**Goal.** Models installed, removed and their keys and allowance shown; recipients approved and
revoked from the interface. Frames D3.5, D3.5b (with the account and upstream lines the
build adds), D4.06, D6.3.

1. **Models**: get with progress in bytes of bytes (B0f), a second get attaches, cancel
   leaves the earlier install, remove of a model in use answers busy, no key shown for a
   keyless backend and never a key in the page, the allowance and its reset (amount and the
   word "reset").
2. **Where pictures go**: each recipient with origin, account cut, upstreams and classes;
   Approve… and Revoke through B0b's route with the reviewed confirmation; the dialog
   names the runs going and says a revoke cancels none; a refused confirmation asks for a
   fresh review. The task form's "Approve…" (B2a) opens it.

- [ ] Done when: `models.test.tsx` (models and keys, get, cancel, remove, allowance read
  and reset), `egress.test.tsx` (the dialog's three lines; a refused confirmation), and
  the Chrome cases `models.spec.ts` (its five old cases, the first now with bytes of bytes),
  `egress.spec.ts: approve makes the choice ready and revoke makes it not ready again`,
  `egress.spec.ts: a config changed while the dialog is open asks for a fresh review`,
  `egress.spec.ts: a run going keeps its approval after a revoke and the dialog names it`
  pass.

Rows: P9; old cases models ×5. Unit group: models. O1-64 (Approve…), 92.
Files likely touched: `ui-next/src/pages/models/**`, `ui-next/src/api/egress.ts`,
`ui-next/e2e/{models,egress}.spec.ts`.

## B9a. Bundles, replay of one run, chain replay (large)

**Goal.** Frames D3.6, D3.8, D3.9 (its mask view restyled to D1.1b), with the output-count guard.

1. **Bundles**: bundle this run (from 05a's side panel), a chain, import by a large drop
   target, the exact size after writing.
2. **Replay of one run** (D3.8), offline and live with its cost reviewed; a loop's offline
   replay now reproduces (B0e).
3. **Chain replay** (D3.9): one ordinary run a step, Continue, Stop. **The guard**:
   `play_bundles::bind` stops the chain whenever the recorded and replayed counts at a port
   differ (two recorded and three made; two recorded and one made), and the step says why;
   plan m7's carry-over row closed with that line.

- [ ] Done when: `play_bundles::a_link_whose_counts_differ_stops_the_chain_naming_both_counts`
  (two and three; two and one; one and two), `bundles.test.tsx` (size estimate then exact,
  chain links, step drafts), `replay.test.tsx` (outcome words, markup as text, live review,
  refused cost never starts), and the Chrome cases
  `chain.spec.ts: removal and check replay a step at a time and bind the new output`,
  `chain.spec.ts: stop leaves the chain and a reopened tab finds its runs`,
  `chain.spec.ts: a link whose output count changed stops the chain and says why`,
  `replay.spec.ts: reproduced, and a changed one shows where it differs`,
  `security.spec.ts: bundle words with markup show as text`,
  `send.spec.ts: bundle this run imports into another playground` pass.

Rows: P17, P18, R5; old cases chain ×3, replay, security · bundle words, send · bundle.
Unit groups: bundles · bundles and chains; bundles · a replay. O1-75 (exact size), 93.
Files likely touched: `crates/whizbang/src/play_bundles.rs`,
`crates/whizbang/tests/it/play_bundles.rs`, `ui-next/src/pages/{bundles,replay,chain}/**`,
`ui-next/e2e/{chain,replay,security,send}.spec.ts`, `docs/carry-over.md` (the m7 row).

## B9b. Compare, examples, tool pages, Quit (large)

**Goal.** Frames D3.7, D3b.1, D3b.2, D3b.3, D3b.3b.

- [ ] Done when: `compare.test.ts` (addressed by baseline and attempt; what differs; the
  pin kept), `examples.test.ts` (opens as a draft naming what fell back; a gone task not
  opened), `quit.test.tsx` (dialog keys and focus), and the Chrome cases
  `compare.spec.ts: a pinned baseline and an attempt side by side, the pin surviving a reload`,
  `examples.spec.ts: a saved example opens as a draft after a restart and after its run was deleted`,
  `examples.spec.ts: the replace-draft confirmation is on the card`,
  `records.spec.ts: a task's page reads as a person's page, not the developer file`,
  `quit.spec.ts: quit cancels the run, records cancelled, leaves no open reservation and frees the store`,
  `quit.spec.ts: a terminal interrupt does the same` pass.

Rows: P14, P15, P16, X1; old cases compare · pinned, examples, records, quit ×2. Unit
groups: saved · a comparison; saved · an example; app · the shell (Quit). O1-11, 22, 29,
43 (tool page); P-F (tool page).
Files likely touched: `ui-next/src/pages/{compare,examples,records,quit}/**`,
`ui-next/e2e/{compare,examples,records,quit}.spec.ts`.

## S. Switch-over (large)

**Goal.** In one pull request, `ui-next/` becomes `ui/`, the old tree and its tests go, `play`
embeds the new build, and the docs say so.

1. **The parity table** first: every appendix B row with its replacement and its result on
   the branch's CI run; every appendix C row closed or carried. The orchestrator runs
   `WHIZBANG_E2E_OLD=all scripts/e2e.sh` once more on the branch's base and records it.
2. **The move**: `git mv ui-next ui` after `git rm -r ui`; `ui/dist` committed as today;
   `scripts/ui.sh` and `scripts/e2e.sh` back to one tree, `scripts/e2e-retired.tsv` and the
   tree argument removed, `scripts/timing.sh` reading `target/ui` alone.
3. **Hashed names embedded**: `scripts/ui.sh build` writes `play/assets.rs`'s list from
   `ui/dist` (the build's hashed names), and `check` holds it; `index.html` served
   `no-cache`, hashed assets `immutable` (O1-35, O1-67); ADR 0043's build row amended.
4. **The Chrome tier** runs on the embedded build (no `--page-dir`); the page-dir switch
   stays for the dev loop, still debug-only.
5. **Docs** (spec section 9): `SPEC.md` section 7's "Where" column; ADR 0043 (fonts, build
   row, asset list); `docs/guides/playground.md` rewritten for the new screens, with
   screenshots taken from the fixture host; the README's screenshots.

- [ ] Done when: `just check`, `just e2e` and `just smoke` pass with one tree, inside 240 s
  of Chrome test time; the parity table has no row that is not green; the tag `mU` is made
  by the orchestrator on the merge.

Files likely touched: `ui/**` (the move), `crates/whizbang-serve/src/play/assets.rs`,
`scripts/{ui,e2e,timing}.sh`, `scripts/tests/`, `SPEC.md`, ADR 0043, `docs/guides/playground.md`,
`README.md`.

## N1. The note (small)

`docs/plans/mU-note.md` in milestone 7's shape: the acceptance table with its evidence (held
by `scripts/tests/test-notes.sh`), the timing report by suite and by job (both fast-tier
parts, the Chrome tier by tree until S and after), the spend (none), the carry-over rows
opened or closed, appendix C's five "—" rows closed with a line each (O1-20, 21, 56, 65,
70), and what a reader should not assume. The boxes of this plan ticked.

- [ ] Done when: the note is merged.

## Documentation that changes

| Document | Change | Task |
|---|---|---|
| `SPEC.md` section 16 (and 5) | Milestone U's row; the order 6 → 7 → E and U → 8 | B0d |
| `SPEC.md` section 7 | The "Where" column of the playground rows | S |
| `docs/adr/0054-structured-tool-results.md` | New (D-03) | B0d |
| ADR 0041, the playground host | Rows for prepare's `not_approved` (B0a), the egress routes (B0b), `resume` (B0c), `core_px` and the edge maps (B0f), the page-dir switch (B1a), `calls` (B5b) | each task |
| ADR 0043, the interface | The switch debug-only (B1a); fonts Inter, Bricolage Grotesque, Roboto Slab, Geist Mono with their manifest, hashes and licences (B1b); the build row's hashed names and the asset list (S) | B1a, B1b, S |
| ADR 0040, kits, tasks and tools | The loop's title (B0e); any word the glossary adds (B1b) | B0e, B1b |
| ADR 0033, recipes; ADR 0049, replay | `until` alone plans its stretch; a failed run's kept outputs (B0c, B0e); offline replay's handles (B0e) | B0c, B0e |
| `docs/guides/config.md` | Not approved at preparation; approving from the playground | B0a, B0b |
| `docs/guides/serve.md`, `engine-api.md` | Structured results | B5a |
| `docs/guides/playground.md`, `README.md` | The new screens and screenshots | S |
| `docs/reference/` | Regenerated (`just docs`): the title, select's and tighten's results | B0e, B0f |
| `docs/carry-over.md` | Appendix C's eight rows (B0d); plan m7's chain row closed (B9a); the note's rows (N1) | B0d, B9a, N1 |
| `docs/plans/mU-glossary.md` | Becomes `ui-next/src/copy/glossary.ts`; kept as the design record, not edited | B1b |

## Commit strategy

- **One task is one branch and one pull request**, made with `scripts/worktree.sh add
  <slug>` (slugs `mu-b0a`, …, `mu-s`), tests first, reviewed whole by a reviewer that did not
  write it, merged by the orchestrator with a merge commit once `ci` and both scans pass.
  A builder pushes once, after one full `just check` on the finished tree, and `just e2e`
  where it touches the playground (every B-task but B0d and B5a).
- **Messages** are `type(scope): summary`, as `git log` shows: `feat(core): …`,
  `feat(play): …`, `feat(ui-next): …`, `fix(rascal): …`, `docs(adr): …`, `test(e2e): …`,
  naming the finding or item where there is one (`(O1-64)`, `(D-02)`). No attribution line.
- An ADR is the first commit of the task that names it.
- Every state of `main` between tasks passes `just check` and `just e2e`; the old tree
  ships until S and keeps working.
- **Rollback checkpoints.** Tags by the orchestrator on the merge that completes each slice:
  `mU-b0` (B0a–B0f), `mU-b1` (B1c), `mU-b2` (B2b), `mU-b3`, `mU-b4` (B4b), `mU-b5` (B5b),
  `mU-b6`, `mU-b7`, `mU-b8`, `mU-b9` (B9a and B9b), and `mU` on S. A pushed tag is never
  moved.
- **If a task shows a decision here is wrong,** this file is changed first, in its own
  pull request; a change of scope or architecture gets review rounds; a design change gets
  its frame first. A test is never bent to fit.

| Tasks | To undo |
|---|---|
| B0a | Revert the merge: preparation stops reading the policy; the dispatch guard still refuses at send |
| B0b | Revert the merge: the routes go. A config the route wrote stays valid TOML of the same schema, read by any build |
| B0c | Revert the merge: no resume draft; a failed run's kept outputs (if added) stay names of that run, read and deleted as any |
| B0d | A document revert |
| B0e, B0f | Revert the merge and run `just docs`; the pack's version goes back, and `whizbang setup` installs the older pack |
| B1a | Revert the merge: no switch; the new tree cannot be served until it is back (revert the UI tasks with it) |
| B1b–B9b | Revert the merge: only `ui-next/` and its cases change, which nothing ships; retired old cases return to the per-PR run by reverting their lines in `scripts/e2e-retired.tsv` |
| S | Revert the merge: the old tree, its tests and its embedded list come back whole (one pull request, one revert); the tag `mU-b9` is the state before it |

## Spend

**Estimate: 0 dollars. Cap: 0 dollars without asking.** Every test runs against the fixture
host's fakes: a free segmenter, a filler and judges at `.example` addresses that nothing
contacts, scripted by `x-fixture-script` (pass, fail, hold), simulated paid actions with
their cost review, stale-handle refusal and spend accounting. The new script words this
plan adds (`touch-config`, `fail-at-fill`, a download held after a number of bytes) are
fakes too. No builder makes a provider call, loads a real model in a test, or deploys to a
host. A paid run in testing is asked of the owner first (spec section 8). The orchestrator's
pass by hand in N1 uses the fakes and, at most, the owner's local SAM 3, which spends nothing.

## Risks

| Risk | Mitigation |
|---|---|
| The Chrome tier's room: the old tree alone fills about 210 of the 240 s on macOS | Old cases retire as their rows turn green (`scripts/e2e-retired.tsv`), so the per-PR total stays near today's; screenshots on Ubuntu only; stop at 220 s (110 a shard) and review coverage before asking the owner |
| The fast tier: hosted macOS at up to 261 s of 300 | ui-next's unit tests held to 20 s; logic in Node; states as screenshots; each task reports both parts; at S the old unit tests go |
| The config writer damages a person's config | Edit one line or append one table; re-parse must give the old config with one recipient changed; atomic rename; refuse forms it cannot edit; the reviewer reads it first |
| The switch leaks into a release | `cfg(debug_assertions)`; `scripts/release-absent.sh` in every `release` job and `prerelease` |
| A retired old case would have caught a host change that breaks the shipped old tree | The full old run before every release candidate and before S; ui/ fixes only if it breaks |
| E changes descriptors or `description.json` under U | Forms are generated from descriptors; whoever lands second regenerates; experimental families last (B4b) |
| B0's engine items grow (resume's kept outputs, the pack's change) | Each is its own pull request with a named seam; B0c says first whether the runner must keep outputs |
| Screenshot flakes | Ubuntu only, fonts bundled, animations off, one viewport a case |
| Parity gaps at switch-over | The parity table is S's first item; S deletes nothing whose row is not green |

## Open questions

None for the owner now. Two can arise, each with its numbers and a recommendation:

- If the Chrome tier passes 220 s (110 a shard) after coverage review and retirements:
  "I need a yes or no: may the Chrome tier hold both trees to 300 s (150 a shard) until S,
  returning to 240 at S?"
- If B0b finds the config cannot be edited safely without it: "I need a yes or no: may
  the core depend on `toml_edit` to write the egress table?"

## What the owner is told, not asked

- **Twenty-three tasks**: six engine items (B0), fifteen that build the new interface and
  its host, S and the note. B0 and B1a can start at once.
- **The new tree is served by `whizbang play --page-dir <dir>` in a debug build only**; a
  release build has no such option, and a check in every release job proves it.
- **Old Chrome cases retire as their replacements pass**, and the whole old tree runs before
  every release candidate and before S, so the per-PR Chrome time stays near today's
  without raising a limit.
- **Approving a recipient in the playground writes the config file**, changing only that
  recipient's classes line, or appending its table; a revoke never stops a run going.
- **The pack changes once** (labels names the classes it does not know); `whizbang setup`
  installs it.
- **No paid run** is made in testing; the estimate is 0 dollars.
- **The tags** `mU-b0` to `mU-b9` and `mU` are made by the orchestrator as above.

## Review rounds
