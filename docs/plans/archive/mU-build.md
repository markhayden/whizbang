# Plan: milestone U, the build

Draft 6, 2026-12-07, written from `main` at a334ac7c (the merge of #343, the spec of milestone
U), after outside review rounds 1 (one blocker, eleven majors, four minors), 2 (one
blocker, seven majors, four minors), 3 (three majors, four minors), 4 (two majors, two
minors) and 5 (one major), all taken ("Review rounds", at the end). The spec is `docs/plans/archive/mU-playground-redesign.md` (draft 6, design
frozen on 2026-12-07); it is binding, and where this plan and the spec differ the spec wins
until this plan is amended through its review rounds. This plan turns the spec's phase B
(slices B0 to B9 and S) into tasks a builder finishes in one pull request each, settles the
two questions the spec's section 11 leaves to it, and says how the work is split, tested,
tagged and rolled back.

Milestone U runs beside E (the owner's decision of 2026-12-07, spec section 2, item 5): the
order is 6 → 7 → E and U → 8. Nothing here takes E's work: no tool climbs the ladder, no
model is added, no gate is run.

**Words.** *The old tree* is `ui/`, frozen; *the new tree* is `ui-next/`. *A frame* is a
frame of the design file, named as spec section 12 names it (01, 05a, D1.1b, D3.5b, D4.06,
D6.2); builders read frames with the design tool, and nothing exported from the design file
enters the repository but one thing: the design tokens, exported as JSON to
`ui-next/tokens/paper.json` (B1b), which hold colours, sizes and font names and no path or
link (spec section 5, "Tokens"). *A row* is a row of the spec's appendix B (P1–P18, R1–R5,
S1–S5, X1–X2, the 62 old browser cases, the old unit groups) or appendix C (O1-01 to O1-93,
P-A to P-H); a row is *green* when its replacement check passes on the new tree and keeps
every assertion of the old case, not only its frame. *The fixture host* is
`crates/whizbang/examples/play_fixture.rs`, the host over the test kit's fakes with
scripted fill and judge (`x-fixture-script`).

## What the owner decided

Spec section 2 (decisions 1–10) and section 12 (the design frozen on 2026-12-07; where
pictures go approved and revoked in the interface and saved to the config, which answers
section 8's "ask first" for that one route; the loop titled "Remove and check"; the mask
view; the badge words). A plan is approved by two or more outside review rounds
(`AGENTS.md`, "Working with the owner"); building starts once they are recorded.

Decided by the owner during review (2026-12-07):

- **`rustix` for the page-dir switch.** The owner first answered yes to `libc` as a direct
  dependency of `whizbang-serve`; review round 2 showed that calling it needs `unsafe`,
  which the workspace forbids. The owner then chose `rustix` (safe `openat`, `fstat`,
  `O_NOFOLLOW`, and a nonblocking open of the final file) as a direct, optional dependency
  of `whizbang-serve`, used only by the debug page-dir code, with `unsafe_code = "forbid"`
  kept. There is no weaker fallback.
- **The config writer** must not promise what it cannot deliver against a program that
  does not take its lock: it moves the current file aside atomically, compares what it
  moved with what it checked, publishes without overwriting, and keeps and names any edit
  it finds instead of losing it (B0b, item 3a, says exactly what is guaranteed).

## The two questions the spec left to this plan

### The page-dir switch, and its absence from release builds

**Settled.** A command-line option, `--page-dir <DIR>`, on `whizbang play` and on the
fixture host, built only with the cargo feature `page-dir` and only under
`cfg(debug_assertions)` (task B1a):

- **Where it lives.** `play::Args` (`crates/whizbang/src/play.rs`) gains the field, and the
  host's settings (`crates/whizbang-serve/src/play/mod.rs`, `Settings`) a page source that
  is either the embedded list (`play/assets.rs`, as today) or one directory
  (`play/page_dir.rs`, new). Both are behind `#[cfg(all(debug_assertions, feature =
  "page-dir"))]`. The feature `page-dir` (on `whizbang-serve`, forwarded by `whizbang`) is
  off by default; `scripts/release-build.sh` names no feature, so a release build has
  neither the option, nor the code, nor the dependency below. The tests turn it on through
  `whizbang`'s existing dev-dependency on itself (as `fakes` is); `scripts/e2e.sh` builds
  the fixture host with it; the dev loop runs `cargo run -p whizbang --features page-dir --
  play --page-dir …`.
- **The dependency (owner, 2026-12-07).** `rustix`, a direct, optional dependency of
  `whizbang-serve`, turned on by `page-dir` alone, with `default-features = false` and the
  features `std` and `fs`: safe `openat`, `fstat` and open flags, so the workspace's
  `unsafe_code = "forbid"` (`Cargo.toml`, `[workspace.lints.rust]`) stays as it is and no
  `unsafe` is written. Its licence is "Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT",
  allowed by `deny.toml`; what it brings (`bitflags`, and per target `linux-raw-sys` or
  `libc` with `errno`) carries licences the list allows too, and `libc` is in the lock
  already. B1a updates: the workspace's `[workspace.dependencies]` (an exact version, as
  the others are pinned), `crates/whizbang-serve/Cargo.toml` and `crates/whizbang/Cargo.toml`
  (the feature), `Cargo.lock`, `scripts/check-features.sh` (it fails when the shipped
  binary's `cargo tree` holds the feature `page-dir` or `rustix`, as it does for `fakes`),
  and `scripts/tests/test-third-party-licences.sh` (the release list holds no `rustix`);
  `just deny` (all features) must pass unchanged, and `deny.toml` is not edited. The owner
  first answered yes to `libc`; review round 2 showed that calling it needs `unsafe`, which
  the workspace forbids, so the owner chose `rustix` instead.
- **What it accepts.** One absolute directory, given explicitly; no environment variable
  turns it on. At start the host opens it once as a directory handle (`O_DIRECTORY |
  O_NOFOLLOW | O_CLOEXEC`) and keeps that handle for its life. `index.html` is then opened
  through the handle exactly as a request's file is (below); if that fails the host refuses
  to start, naming the option. The host prints one line on start saying the page comes from
  a directory, in a debug build. Nothing is loaded into memory ahead of a request.
- **What it reads, confined by the handle, not by a path.** The request path is split on
  `/`; an empty, `.` or `..` part, a `\`, a NUL or any `%` is refused 404 before anything
  is opened. Each directory part is opened relative to the handle of the part before it
  with `O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC`; the last part with `O_RDONLY | O_NOFOLLOW |
  O_NONBLOCK | O_CLOEXEC`, so a FIFO or a device cannot block the open; so no symlink is
  followed at any depth and no path is resolved from the root. The file's type and size are
  read from its handle (`fstat`): only a regular file of a listed extension (`html`, `js`,
  `css`, `woff2`, `svg`, `webp`, `png`), up to 16 MiB, is read, from that handle; anything
  else is 404. If `rustix` cannot be used, B1a stops: there is no weaker fallback.
- **What it keeps.** The same response as the embedded page: `Content-Security-Policy`
  (`PAGE_POLICY`) and `X-Frame-Options: DENY` on HTML, every header `http.rs` adds to all
  responses, and `Cache-Control: no-store`. The guard (`play/guard.rs`) is not touched: API
  routes check host, port, token, Origin and `Sec-Fetch-Site` as before; static files need
  no token, as before. The dev loop is `vite build --watch` into `ui-next/dist` beside
  `whizbang play --page-dir <absolute path of ui-next/dist>` from a debug build.
- **Its tests, with the switch on** (fast tier, a debug build):
  `play_page_dir::serves_index_and_assets_with_the_embedded_pages_headers`,
  `play_page_dir::refuses_dot_dot_encoded_backslash_and_absolute_paths`,
  `play_page_dir::refuses_a_symlink_at_any_depth_inside_or_leaving_the_directory`,
  `play_page_dir::a_directory_swapped_for_a_symlink_between_requests_is_never_followed`
  (the test replaces a subdirectory with a symlink to a directory outside, holding a test
  clock between the split and the open through a test hook, and asserts 404 and that the
  outside file's bytes are never served),
  `play_page_dir::a_directory_swapped_for_a_symlink_while_the_host_starts_is_never_followed`
  (the same hook, between opening the directory and opening `index.html`),
  `play_page_dir::a_fifo_a_directory_or_a_file_over_16_mib_is_refused_by_its_handle` (a
  FIFO with no writer answered 404 within 2 seconds, held by the test's own timeout),
  `play_page_dir::refuses_to_start_without_index_html_or_with_a_relative_directory`,
  `play_page_dir::a_foreign_origin_and_an_api_call_without_the_token_are_still_refused`.
- **Its absence, checked on the binary that ships.** `scripts/release-absent.sh <binary>`:
  `<binary> play --help` does not name `page-dir`; `<binary> play --page-dir /tmp` exits 2
  with clap's unexpected-argument refusal and starts nothing; and `<binary> play --no-open
  --stdin-quit --port 0`, in a temporary home and store, prints its address with the
  launch token, from which the script reads the token and sends: an API request with the
  token and a foreign Origin (403), the same without the token (401), and `GET /` (200,
  the embedded page with its CSP). It runs in three places: `scripts/package.sh`, on the
  binary it packages, before the archive is written (so CI's `release (<runner>)` jobs and
  the `prerelease` workflow, which runs `just package`, both run it on the candidate's own
  binary); `scripts/prerelease-local.sh`, on the binary of the downloaded candidate archive,
  before anything is spent; and `just smoke`. Held by `scripts/tests/test-release-absent.sh`
  (a fake binary for each failure: the option listed, the option accepted, 200 or 401 to a
  foreign Origin with the token), and by `scripts/tests/test-release-workflows.sh` and
  `scripts/tests/test-prerelease-local.sh`, which assert the call is there.

### The counts each family's answer quotes

**Settled.** The spec's section 12 collected D1's notes into two engine items (select: found
against kept; tighten: the stroke's area against the mask's). This plan checked every
family's answer bar against what the record route (`GET /api/runs/{id}/record`, ADR 0041)
and the artifact routes give, and settles the list as:

| Family | Numbers its answer quotes | Where they come from |
|---|---|---|
| Edit tasks | share repainted, steps, cost | `painted_share` (D-04, merged), the record's steps and cost |
| Checking | verdict, findings, places | the record's verdict and findings |
| Places | a box's size, a stroke's or line's length | the location's JSON (artifact route, today) |
| Making masks | **select: masks given, masks kept, core pixels; tighten: stroke area, mask area, samples tightened** | **new measurements, kept as `select.json` and `tighten.json` diagnostics (B0f)** |
| Shaping masks | the mask's area before and after | **new: `core_px` and `share` on each mask input and output of the record (B0f)** |
| Finding things | masks found; labels' classes found, **names not known with the closest known** | the record's outputs; labels' typed `labels.json` diagnostic, read by the record route (B0f) |
| Painting | share repainted | `painted_share` |
| Measuring | each measurement, the evidence picture | the record's `measurements` and `evidence`; edge_similarity's two edge maps, new diagnostics (B0f) |
| Seam bands | the band's rows, the ramp's tone step | the BandProfile data route, and the ramp mask's `ToneRamp` series through the mask-data route (**new, H1**) |
| Geometry and views | crop size and place, view's measurements | the Plan data route (**new, H1**) and the record's `measurements` |

`core_px` is computed by the host while it reads masks for `on` (one read per file, as the
record route already does), in the mask's own pixels; `share` is `core_px` over the mask's
pixels. No answer quotes a number the page computes from pixels. If a builder of B4a or
B4b finds an answer bar that quotes a number this table does not back, it stops and the
number is added here, in its own pull request, before the frame is built.

## What the code says today, checked for this plan

Each B0 item, and each finding of review round 1, was read in the code at a334ac7c.

| Item | What the code does now | Where |
|---|---|---|
| Egress | The policy is a value made from `[egress.recipients.<name>]` (`origin`, `account`, `upstreams`, `classes`, `probe`); the config is re-read on each ask and a run keeps its snapshot. Nothing writes a config; the workspace has `toml` and no `toml_edit` | `egress/policy.rs`; `config/read.rs`, `recipient()` |
| An account as shown | Its first four characters and `...`; two accounts can show alike | `egress/recipient.rs`, lines 262–268 |
| The config's digest | Of the settings, not the bytes; models, cache, tool and recipe paths are outside it | `config/mod.rs`, lines 153–169, 311–326 |
| Classes a call sends | Classes are relative to the call: `SourceImages` is the pixels the call was given, as they are; anything else derived (`egress/classes.rs`, lines 12–20). No declaration holds classes. fal sends the picture as `SourceImages` and its mask as `DerivedImages`; the remote segmenter always sends its conversation envelope as `Prompts`, with or without a phrase | `capability/declare.rs`, lines 47–52; `whizbang-backends/src/fal/wire.rs`, lines 103–114; `whizbang-backends/src/remote/mod.rs`, lines 757–767 |
| One recipient a name | Two tables with the same origin and account are refused, so a recipient whose upstreams changed cannot be appended beside the old one | `config/read.rs`, lines 741–750 |
| ramp's tone step | Embedded in the output mask's `ToneRamp` prescription as a `Series`; ramp hands back the mask alone. A BandProfile holds one half-width a row | `whizbang-rascal/src/ramp.rs`, lines 183–201; `artifact/mask.rs`, lines 45–52; `artifact/band.rs`, lines 33–35 |
| A continuation's inputs | A run from a step records what it was given for the skipped steps in `Started.given` (step, port, type, artifact); it made none of those itself | `contract/sixth.rs`, lines 36–55; `recipe/runner.rs`, lines 683–696 |
| Preparation | No kind for a recipient not approved; preparation never asks the policy | `contract/prepare.rs`, lines 58–73 |
| Resume (D-02) | `from` and `from_<step>_<port>` exist; a run with `until` ends well and hands back that step's outputs; a stretch that skips a step whose measurement a later step takes is refused; no resume draft, no record of a resume | `recipe/runner.rs`, lines 590–598, 874–893 |
| Identity is not provenance | Recording one more step in a mask's origin keeps its identity; `Given` names step, port, type and artifact, no run | `artifact/mask.rs`, lines 375–378; `contract/sixth.rs`, lines 36–55 |
| Artifact routes | Pictures as PNG, masks as their core's PNG, locations as JSON; every other type 415. A mask holds `core`, `blend` and `protect` planes | `whizbang/src/play_kept.rs`, lines 231–256; `artifact/mask.rs`, lines 193–205 |
| The title | "Remove, checked" set once, quoted by the reference, ADR 0040 and two tests | `whizbang-rascal/src/checked.rs`, line 811 |
| "Nothing changed" | `runs show`'s attempt line: `changed` is what a retry changed, `None` on a first attempt; the host gives `null` | `whizbang/src/runs.rs`, lines 862–863; `play_result.rs`, lines 723–724 |
| A loop's offline replay | Admission asks `Snapshot::handed` even offline; the nested judge finds no configured backend | `contract/snapshot.rs`, lines 375–413; `contract/engine.rs`, line 1685 |
| The seam until `ramp` | `until` drops only the last step's needs, and `plan` plans nothing without `from`; the fill is step 7 of 8 | `recipe/runner.rs`, lines 296–297, 332–336, 624–627 |
| labels | The adapter refuses the whole batch for any phrase not a class; an empty answer already means a known class absent; the worker cleans and cuts what it says; no class list on the Rust side | `pack/src/whizbang_pack/eomt_ade20k.py`, line 162; `labels.rs`, lines 205–216; `pack/src/whizbang_pack/worker.py`, lines 403–410 |
| Downloads | `files_done` only | `model_commands.rs`, lines 1156–1158 |
| select, tighten | No measurements; select's line calls the masks given "kept" | `select.rs`, line 403; `tighten.rs`, line 802 |
| edge_similarity | One combined evidence picture drawn from both maps, and its report `edge_similarity.json`, both served by the diagnostics route; the two maps are not kept apart | `whizbang-squint/src/compare.rs`, lines 219–226; `evidence_pictures.rs`, line 18 |
| A chain's link | Stops only for one recorded and more made; two recorded and one made binds by place | `whizbang/src/play_bundles.rs`, lines 162–174 |
| Release builds | `prerelease` runs `just package`, not `smoke`; the guard checks the token before the Origin (401 before 403) | `.github/workflows/prerelease.yml`, lines 52–53; `play/guard.rs`, lines 147–164 |
| Fast tier | 300 s a part; UI unit seconds read from `target/ui` in the part `fast` only, and the files removed once counted; hosted macOS has run that part in 196–261 s | `scripts/timing.sh`, lines 80–83, 136–152 |
| Chrome tier | 240 s a run, 120 a shard; the old tree's 62 cases take about 99–110 s of each macOS shard | `scripts/e2e.sh`; `docs/plans/archive/m7-note.md` |

## How new tests stay inside the budgets

The limits do not change: each fast-tier part 300 s, the Chrome tier 240 s a run and 120 s a
shard. A change to any of them is the owner's ("Open questions").

**The fast tier.**

- `scripts/ui.sh check` takes a tree (`ui` or `next`); `just ui-check` runs both, each
  Vitest run under `scripts/thread-guard.sh` with a fixed pool (`forks`, at most 2 workers).
  Each writes its own seconds and JUnit file (`target/ui/…`, `target/ui-next/…`) and a
  marker, `target/ui-check-ran`, naming the trees it ran.
- `scripts/timing.sh --part fast` counts each tree's files exactly once, as two rows, and
  removes them; it fails when the marker names a tree whose files are missing or unreadable,
  and when a tree's files are present without the marker. The part `sweeps` never reads them
  (as today). Held by `scripts/tests/test-timing.sh` (two trees counted once; a missing
  file; a stale file without the marker).
- **Allocations:** the table "Test time by task" below. ui-next's unit tests together at
  most 20 s on the hosted macOS runner (the wrapper says its seconds and fails past 20,
  `scripts/tests/test-ui.sh`); logic tests in Node's environment, only component tests in
  happy-dom, a component's visual states as screenshots, not one Vitest each.
- Every task reports its new tests' seconds against its allocation, and both parts as CI
  ran them: the part `fast` from `check (macos-15)` and `check (ubuntu-22.04)`, the part
  `sweeps` from `sweeps (macos-15)` and `sweeps (ubuntu-22.04)`, and both parts on the
  owner's Mac. When either part passes 270 s anywhere, the task reviews coverage first (`SPEC.md` section 13: speed up, merge,
  or remove a test whose behaviour is covered elsewhere) and stops before merging; if it
  cannot get under 270 without testing less, the owner is asked with the numbers. At S the
  old tree's unit tests go.
- **The mark of 250 s** (task T1): `scripts/timing.sh` says when a part passes 250 s, and
  in CI it is a warning on the run. A task whose `check (macos-15)` shows it looks at
  coverage before it adds tests. T1 found the part `fast` at 244 and 260 s on main's last
  runs (and 259 to 295 s on one unchanged pull request), most of the growth host tests, and
  moved the steady slow modules that `$STEADY` in `scripts/timing.sh` names into the part
  `sweeps`, whose macOS runs left one of three cores idle beside the crash sweeps. The job
  `sweeps` installs no Python, so a module that starts the pack's worker stays in `fast`.

**The Chrome tier.**

- `scripts/e2e.sh` (per pull request) runs, against one fixture host build: the old tree's
  cases not retired, then the new tree's cases. Each tree writes its own Playwright report
  (`target/e2e/ui/report.json`, `target/e2e/ui-next/report.json`); the script reads each
  once, fails when a tree it ran wrote no report or one with no case, prints both tables,
  and holds the **sum** to 240 s (120 s under `WHIZBANG_E2E_SHARD`). Each tree is sharded
  `k/n` on its own, so each shard holds a share of both.
- **An old case retires when every assertion it makes is in green cases.** Each task's
  retirements are its own file, `scripts/e2e-retired/<task>.tsv` (one line: old file, old
  title, replacement file, replacement title), so no two tasks share it. A case whose
  assertions span two tasks retires in the second of them to land, which names both
  replacements. Which task may retire which old case or unit group is one table,
  `scripts/e2e-retired/owners.tsv`, written once by B1b from appendix B and the
  reassignments this plan makes (each task's "Rows retired" paragraph: for example readiness
  · a paid run and inputs · box and stroke to B3, connections to B4a, the cases spanning two
  tasks to both), and changed after that only by a change to this plan.
  `scripts/tests/test-e2e.sh` holds every line of every task's file: the old case exists,
  each replacement exists in `ui-next/e2e/`, and `owners.tsv` gives the case to that task;
  and every old case is in `owners.tsv` exactly once.
- **The whole old tree** runs as `scripts/e2e.sh --old-all`: the 62 old cases alone, no
  new case, one report, held to 240 s as today (about 210 s on macOS). It is not summed
  with the new tree. The orchestrator runs it on the owner's Mac before every release
  candidate and before S, while the old tree still ships, and records its seconds in the
  candidate's notes and in S's pull request.
- **Allocations:** the table below. Retiring a case frees its seconds for its replacement,
  held to its old case's seconds plus 20 %. Screenshots run on `ubuntu-22.04` only, inside
  its shards. Each task states its new cases' seconds by tree from `e2e (macos-15, shard
  1)`, `e2e (macos-15, shard 2)` and the two Ubuntu shards; past 220 s of the run, or 110 of
  a shard, it reviews coverage first (cases that share a setup merged, one store per file)
  and asks the owner only with the numbers.
- **Viewports.** Every case runs at 1440 × 900, but the layout cases B1c-1 names at 1280 and
  1920. Screenshots: fonts bundled, animations off, one viewport a case.

**Test time by task.** New seconds each task may add, measured on the hosted macOS runner
(Rust and Vitest in the part `fast`; Chrome as the sum over both macOS shards; screenshots
on Ubuntu). A Chrome figure is for cases with no old twin; replacements are held to their
old case plus 20 %. A task over its line reviews coverage before it merges.

| Task | Rust (s) | Vitest (s) | Chrome, new cases (s) | Screenshots, Ubuntu (s) |
|---|---|---|---|---|
| B1a | 1.5 | — | — | — |
| B0d | — | — | — | — |
| B0a | 1.5 | — | — | — |
| B0b | 2.5 | — | — | — |
| B0c | 2.5 | — | — | — |
| B0e | 1.5 | — | — | — |
| B0f | 1.5 | — | — | — |
| B0g | 0 (reworked tests, no new runs) | — | — | — |
| H1 | 1 | — | — | — |
| H2 | 1 | — | — | — |
| B5a | 1 | — | — | — |
| B1b | — | 3 | 0 (replacements only) | — |
| B1c-1 | — | 1.5 | 4 (layout at three widths) | 2 |
| B1c-2 | — | 1 | 0 | 2 |
| B1c-3 | — | 0.5 | 0 | 2 |
| B2a | — | 2 | 2 (form cases) | 3 |
| B2b | — | 2 | 2 | 3 |
| B3 | — | 2 | 6 (continue ×2, egress stop) | 3 |
| B4a | — | 2 | 3 (mask view, labels) | 5 |
| B4b | — | 2 | 4 (band and plan, ramp) | 5 |
| B5b | 0.5 | 0.5 | 2 (Use it) | 2 |
| B6 | — | 1 | 2 (search) | 3 |
| B7 | — | 1 | 0 | 3 |
| B8 | — | 0.5 | 6 (egress ×4) | 3 |
| B9a | 0.5 | 0.5 | 2 (chain count) | 3 |
| B9b | — | 0.5 | 0 | 3 |
| **Total** | **15** | **20** | **33** | **42** |

**What these totals mean.** The part `fast` has run 196–261 s on the hosted macOS runner;
the worst of those plus every allocation (35 s) is 296 s: under the 300 s limit, past the
270 s mark where review starts. So the plan makes the room before it is needed, as it does
for the Chrome tier: **an old unit group retires when its row in appendix B is green**,
listed in the task's `scripts/e2e-retired/<task>.tsv` with its replacement test, and left
out of the per-pull-request `scripts/ui.sh check ui`; `scripts/ui.sh check ui --all` runs
the old tree's every unit test, with `scripts/e2e.sh --old-all`, before every release
candidate and before S.

Retirement does not by itself make room: replacements of about 210 s at their 20 % margin,
plus 33 s of new cases, would come to about 285 s. So room is **measured, not assumed**:
each task that retires cases puts in its pull request the old cases' seconds and their
replacements' seconds from the same CI run's macOS shards, and the sum of both trees'
per-run time on that run; it may not merge while that sum is over 220 s or a shard over
110 s, whatever its allocation says. A task over its line makes the room in its own pull
request (a replacement faster than its old case, cases that share a setup merged) or
stops and the owner is asked with the numbers. The 20 % is a ceiling a case may use, not a
margin the plan counts on.

## Acceptance for the milestone

| Clause (spec section 1) | Task | Shown by |
|---|---|---|
| The new interface replaces `ui/` in one pull request | S | `ui/` is the new tree; `play` embeds its build; `scripts/ui.sh check` and `scripts/e2e.sh` run one tree |
| Every kept playground item of `SPEC.md` section 7 passes its Chrome case on it | B1b–B9b, S | appendix B, subsections 1 and 2: each row's case green on the embedded build in S's run |
| Every old browser case and unit group has its replacement | B1b–B9b | appendix B, subsections 3 and 4: every row green; `scripts/e2e-retired/` lists all 62 old cases before S |
| Every O1 finding closed or carried | B0d, B1–B9, N1 | appendix C: each finding closed by its task's named test, or a row in `docs/carry-over.md` (the eight, B0d); the five marked "—" closed by a line in the note |
| The engine items the frames need | B0a–B0f, H1, H2, B5a, B9a | each item's tests below |
| Appendix A matches the build | B0f, S | `scripts/tests/test-action-shapes.sh` |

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
| B1a | The page-dir switch and its absence from release builds | M | `main` |
| B0d | The D-03 ADR, the spec's milestone row and the eight carry-over rows | S | `main` |
| B0a | Preparation reads the dispatch policy, with the classes a call sends | M | B1a |
| B1b | `ui-next/` skeleton: Vite, tokens, glossary, carried modules, wrappers, CI, the security cases | L | B1a |
| B0b | The egress approve and revoke route, with a serialized config writer | L | B0a |
| B0b-fix | The fixes of B0b's review findings (pull request #351) to the config writer and the egress routes; lands before B8 | S | B0b |
| B0g | Engine admission asks the dispatch policy as preparation does: a run that would be refused at a send is refused before a step runs or anything is reserved, in preparation's words, which become plain (the origin, the account cut, the classes in the glossary's words); the guard at the send stays (added by the owner, 2026-12-08) | S | B0b |
| B1c-1 | The shell, its D4 states, and the gallery with their components and its build test | L | B1b |
| B1c-2 | The gallery: the v1.0 board's sections 2–5 and 7 | L | B1c-1 |
| B1c-3 | The gallery: section 8's components kept by reference (the v0.3 board, D1.1b, D1.2, D1.3, D2.1, 05a/05b) | L | B1c-1 |
| T1 | The macOS part `fast` back under budget: overlapping `play_resume` and B5a's `serve` tests merged, steady slow modules moved to the part `sweeps`, a warning past 250 s | S | B0c, B5a |
| B0c | Resume from a stop, a failure or a cancel (D-02), with its provenance in the record | L | B0b |
| B5a | D-03: structured tool results on MCP and the engine API | M | B0d |
| B0e | Engine wording and the seam: the rename, the attempt line, the loop's offline replay, a run needs only what it runs | M | B0c |
| B0f | What the answers quote: labels' unknown names, select's and tighten's counts, mask areas, the two edge maps, download bytes | M | B0e |
| H1 | The artifact data routes: BandProfile, Series, Plan, the mask's three planes | M | B0f |
| H2 | Pictures with their projection, and a mask imported onto a stored picture | M | H1 |
| B2a | The task form: fields, a picture by upload, readiness, cost, drafts | L | B1c-2, B0a |
| B6 | Home, kit pages and search | L | B1c-2 |
| B8 | Models and where pictures go | L | B1c-2, B2a, B0b, B0f |
| B2b | Picking inputs: places, the library, bindings, lists, 360°, carry's crop | L | B2a, H1, H2, B1c-3 |
| B3 | The run page: live states, stop, reconnect, resume, Use it › In whizbang; the first full runs | L | B2b, B0c, B1c-3 |
| B4a | Results I: the viewer, the mask view, places, masks, finding, painting | L | B3, H1, B1c-3 |
| B5b | D-05 and "Use it › In your app" | M | B3, B5a |
| B4b | Results II: measuring, seam bands, geometry and views, checking, the loop | L | B4a, B0e |
| B7 | History and Report, with export | L | B4b |
| B9a | Bundles, replay of one run, chain replay with the output-count guard | L | B4b |
| B9b | Compare two saved runs, saved examples, tool pages, Quit | L | B4b |
| C1 | Lighter checks during initial development (the owner's decisions of 2026-12-09): the tests of what changed while working and one full `just check` before a push; reviewers rely on a green CI; CI's macOS script tests and release archive on a push to `main` only; docs-only and ui-next-only pull requests skip the jobs they cannot affect (`scripts/ci-plan.sh`); ui-next's Chrome cases on Linux alone; `just ui-baselines` for the screenshot baselines without a second CI run. S decides each again (`docs/carry-over.md`) | M | `main` |
| S | Switch-over | L | every task above; appendix B all green |
| N1 | The note | S | S |

**One task, one worktree, and no two open tasks change one file** (`AGENTS.md`, "Where
agents may work"). Before a task starts, the orchestrator compares its "Files likely
touched" with each open pull request's `gh pr diff <n> --name-only`; on any overlap the
later task waits. The plan removes the overlaps it can see by giving shared things their
own files:

- **ADRs.** A task that adds routes writes its rows into a file of its own under
  `docs/adr/0041/` (`0041/<task>.md`), which ADR 0041's table includes by a line B1a adds
  ("Routes added by milestone U"); S folds them into the ADR. ADR 0043 is changed by B1a,
  then B1b, then B1c-1, then S, never two at once.
- **Retirements**, `scripts/e2e-retired/<task>.tsv`, one file a task.
- **The new tree's pages register themselves**: `ui-next/src/pages/*/route.ts`, gathered by
  `import.meta.glob` (B1c-1), so no task edits a shared list of routes. Each task owns its
  page folders, its `ui-next/src/api/<name>.ts` and its spec files; each spec file named
  in this plan is made and owned by one task, and a later task always adds a file of its
  own (as `send-bundle.spec.ts`, `not-connected.spec.ts`, `security-upload.spec.ts`),
  never edits another's.
- **`play_result.rs`.** B0c, B0e and B0f all change it, so they run in that order, not side
  by side; so do B0a, B0b and B0c, which share `play/routes.rs` and the fixture host.

**Waves.** Each task branches from `main` once what it needs has landed, and only beside
tasks whose files it does not touch.

1. **B1a** and **B0d** (the switch's Rust and scripts; documents only).
2. **B0a** and **B1b** (core and the prepare route; `ui-next/` and the UI wrappers).
3. **B0b** and **B1c-1** (config, egress routes and the fixture host; `ui-next/` only); then
   **B1c-2** and **B1c-3**, beside the waves after it (`ui-next/src/components/` and the gallery).
4. **B0c** and **B5a** (runner, record and result; the MCP and engine API servers). B5a
   could start after B0d; it waits for this wave so that it never shares a wave with
   B0a's or B0b's changes to `whizbang/src/`.
5. **B0e**, and beside it **B2a** and **B6** (engine; `ui-next/` pages, disjoint folders).
6. **B0f**, beside **B2a**, **B6** continuing; **B8** once B0f lands.
7. **H1**, then **H2** (both change `play_kept.rs` and the routes), then **B2b**; tag `mU-b0`
   when B0a–B0f, H1 and H2 have landed.
8. **B3**; then **B4a** and **B5b** side by side; then **B4b**.
9. **B7**, **B9a** and **B9b** side by side (B9a's Rust is `play_bundles.rs` alone).
10. **S**, then **N1**.

**Review rule.** Every pull request is reviewed whole by a reviewer that did not write it,
and merged by the orchestrator with a merge commit on green CI and `just scan-range` over
`base..head` (`AGENTS.md`). What each reviewer reads hardest: B0b, that a confirmation can
only change the recipient the server bound to its review, that a stale writer leaves a
newer file untouched, and that every other byte of the config stays; B1a, that the switch
cannot exist in a release build and cannot read outside its directory; B0c, that a resume
never runs a step with an input it was not given; B0e, that an offline replay still reaches
no backend; H1, that every data route is bounded and escaped; every UI task, that model and
person text is shown as text, that the page uses only v1.0 components and glossary copy,
and that each retired row's assertions are all kept.

**Live runs.** None is planned. Every case runs against the fixture host's fakes; see
"Spend".

## B1a. The page-dir switch and its absence from release builds (medium)

**Goal.** The new tree is served by the host itself, same origin, in a debug build only; a
release build cannot have it. Exactly as settled in "The page-dir switch" above.

- [x] Done when: the eight `play_page_dir::*` tests, `scripts/tests/test-release-absent.sh`,
  `test-release-workflows.sh` and `test-prerelease-local.sh` pass; `scripts/package.sh`,
  `scripts/prerelease-local.sh` and `just smoke` run `scripts/release-absent.sh` on their
  binary; ADR 0041 ("Who may call", and the line that includes `docs/adr/0041/`) and ADR
  0043 ("How it ships") say the switch exists only in a debug build. The guard's file is
  unchanged.

Rows: spec section 5 ("Dev loop and tests before S"); spec section 10's risk "test that a
release build refuses a foreign Origin".
Files likely touched: `crates/whizbang/src/play.rs`, `crates/whizbang-serve/src/play/{mod,routes,page_dir}.rs`,
`crates/whizbang/examples/play_fixture.rs`, `crates/whizbang/tests/it/play_page_dir.rs`,
`scripts/{release-absent,package,prerelease-local,check-features}.sh`,
`scripts/tests/test-{release-absent,release-workflows,prerelease-local,third-party-licences}.sh`,
`Cargo.toml` (`[workspace.dependencies]`), `crates/whizbang-serve/Cargo.toml`,
`crates/whizbang/Cargo.toml` (the feature `page-dir`), `Cargo.lock`, `scripts/e2e.sh` (the
fixture built with `--features page-dir`), `justfile` (`smoke`), ADRs 0041 and 0043.

## B0d. The D-03 ADR, the spec's milestone row and the eight carry-over rows (small)

**Goal.** The decisions B5 builds on are written before code, and the findings U does not
fix have their owners.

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

- [x] Done when: ADR 0054 is accepted in review, `docs/adr/README.md` lists it, `SPEC.md`
  has the row, the eight rows are in the carry-over list, and `scripts/tests/test-docs.sh`
  passes.

Rows: O1-09, 25, 41, 48, 62, 75 (engine half), 77, 83 (carried).
Files likely touched: `docs/adr/0054-structured-tool-results.md`, `docs/adr/README.md`,
`SPEC.md`, `docs/carry-over.md`.

## B0a. Preparation reads the dispatch policy (medium)

**Goal.** A backend that is installed and keyed but whose recipient, or one of the data
classes the call would send it, is not approved is reported as not ready before Run, per
choice (O1-64), and nothing passes the dispatch guard either way.

1. **Where the classes come from: each backend's own sending contract.** Classes are
   relative to the call (`egress/classes.rs`): the pixels the call was given are
   `SourceImages` whatever made them (an upload or an earlier run's output alike); a mask,
   crop, composite or support plane the backend is sent is `DerivedImages`; words are
   `Prompts`, protocol text included; tool results to a judge are `Evidence`. Store
   provenance plays no part. Each kind that sends declares, beside its serializer, a
   function `sends(capability, shape) -> Classes`, where `shape` says what the request
   will hold (a prompt or not, a mask or not, tool turns or not, for a judge the number of
   pictures): fal (`fal/wire.rs`: the picture `SourceImages`, its mask `DerivedImages`, the
   JSON around them `DerivedImages`; fal declares no prompt feature, so a fill with a
   prompt is refused before anything is sent and fal never sends `Prompts`), the remote
   segmenter
   (`remote/mod.rs`: its conversation envelope always `Prompts`, the picture
   `SourceImages`, even for a point or box query with no phrase), and the three judges
   (`anthropic/wire.rs`, `google/wire.rs`, `openai/wire.rs`, through `service/body.rs`),
   classed by the part of the request each piece is, exactly as their serializers class it
   today, which this task does not change: the opening pictures (`Part::Image`)
   `SourceImages`; the conversation and protocol text, details given in the opening turn
   among them, `Prompts`; a tool result's text **and its pictures** (crops a tool
   returned) `Evidence` (`anthropic/wire.rs`, lines 184–202; `google/wire.rs`, lines
   336–341; `openai/wire.rs`, lines 235–252; `Piece::prepared` keeps the class it is given,
   `egress/prepared.rs`, lines 60–94). The declaration carries it
   (`capability/declare.rs`, a `sends` beside `recipient`); a kind that sends and declares
   no `sends` fails to register. A recipe's or a loop's classes for a backend are the union
   over the steps that will run (under its plan), so a nested judge's are its check's. A
   piece whose class the gate does not know is refused today (`egress/checked.rs`) and
   stays refused.
2. **A new kind.** `MissingKind::NotApproved` (`contract/prepare.rs`), word `not_approved`,
   with the sentence "not approved to receive <classes>" and the recipient as the engine
   prints it.
3. **Preparation asks the policy.** `Engine::prepare` takes the snapshot's `DispatchPolicy`
   and, for each resolved need of a backend that declares a recipient, asks
   `DispatchPolicy::why_not` with that recipient and the backend's `sends` for this call's
   shape; a refusal adds a
   `Missing` of the new kind. A local backend has no recipient and is not asked. A
   preparation for an offline replay asks nothing, since it sends nothing.
4. **The host says so.** The prepare route's readiness per choice (`play/routes.rs`) gives
   `kind: "not_approved"` with the sentence, the classes and a recipient key, so the form
   offers "Approve…". The key and the list it indexes are made here: `egress::recipients`
   (new) lists, in a fixed order, each recipient the config names and each one a
   configured backend declares, and the key is that recipient's place in the list, valid
   for the config revision it was made from; B0b's routes use the same list. The same `sends` feeds B0b's list.

- [x] Done when `egress::recipients::the_key_names_one_recipient_in_full_for_one_config_revision`
  passes, and, each run offline on the real serializers (no network; the bytes go to a
  recording sender): `fal::wire::sends_states_exactly_the_classes_the_request_pieces_carry`
  (a picture that was an earlier run's output is still `SourceImages`),
  `fal::a_fill_with_a_prompt_is_refused_unsent_and_fals_sends_never_states_prompts`, `remote::sends_states_prompts_for_a_point_only_query_as_its_envelope_does`,
  `anthropic::wire::`, `google::wire::` and
  `openai::wire::sends_states_exactly_the_classes_of_a_judge_request_with_crops_and_tool_results`
  (each judge's three asserted apart against the pieces its serializer emits: opening
  pictures `SourceImages`; a tool result's returned crop `Evidence`; details in the
  opening conversation `Prompts`),
  `capability::declare::a_sending_kind_without_sends_does_not_register`,
  `egress::sends::a_loops_nested_judge_needs_its_checks_classes`,
  `contract::prepare::a_keyed_backend_whose_recipient_is_not_approved_is_not_ready_naming_the_classes`,
  `contract::prepare::a_remote_segmenter_not_approved_for_source_images_is_not_ready`,
  `contract::prepare::a_recipient_approved_for_other_classes_is_not_ready_for_these`,
  `contract::prepare::a_local_backend_and_an_offline_replay_ask_nothing`,
  `play::prepare_shows_a_choice_not_approved_and_nothing_passes_the_dispatch_guard`
  pass; `docs/adr/0041/b0a.md` and `docs/guides/config.md` ("Who may receive data") say it.

Rows: O1-64 (readiness, engine half). Frames: D4 not ready; D3.5b.
Files likely touched: `crates/whizbang-core/src/egress/{mod,sends,recipients}.rs`,
`crates/whizbang-core/src/capability/declare.rs`,
`crates/whizbang-backends/src/{fal/wire,remote/mod,anthropic/wire,google/wire,openai/wire,service/body}.rs`
and their tests, `crates/whizbang-core/src/contract/{prepare,engine}.rs`, `crates/whizbang-serve/src/play/routes.rs`,
tests in `crates/whizbang-core/tests/it/{egress,contract}/` and `crates/whizbang/tests/it/play.rs`,
`docs/adr/0041/b0a.md`, `docs/guides/config.md`.

## B0b. The egress approve and revoke route (large)

**Goal.** The person approves and revokes a recipient from the interface; the config file
is changed by exactly that, safely, and a change takes effect for runs admitted after it
is saved (spec section 12, "Where pictures go").

1. **A review the server holds.** `GET /api/egress` lists each recipient the config names
   and each one a configured backend would need: its origin, its account as the engine
   prints it (display only), its upstreams, the classes it may receive, the classes each
   backend would send it (B0a's `sends`), whether it may be probed, and the runs going.
   `POST /api/egress/review` with a recipient key from that list (an opaque index into the
   host's own list, never text the page could forge into another account) makes a
   **review**: the host keeps, under a random 128-bit id that lives ten minutes and serves
   once, the **desired** recipient in full (origin, the whole account, upstreams, as the
   backend declares it), the classes shown, the config file's **revision** (below), and the
   **existing entry** it would change, if any: the table's name and its full recipient as
   the file holds it. An existing entry is the file's table with the same origin and the
   same whole account (the config allows one, `config/read.rs`, lines 741–750). It answers
   the id and what to show: the desired recipient, and when its upstreams differ from the
   existing entry's, both lists ("forwards to one more origin").
2. **Approve and revoke.** `POST /api/egress/approve` and `POST /api/egress/revoke` take
   the review id alone (and, for approve, nothing else: the classes are the review's). The
   host finds the review, and refuses 409, asking for a fresh review, when the id is
   unknown, used or expired, when the file's revision is another, when the table the review
   bound no longer holds the full old recipient, or when the backend's declared recipient
   is no longer the desired one (an upstream added since). Selection is always by the full
   recipient; the account is never compared as shown.
3. **The edit.** `config::edit` (new, `crates/whizbang-core/src/config/edit.rs`) makes the
   new bytes from the old: approve with no existing entry appends one table; approve with
   one changes that table's `classes` line and, when the reviewed upstreams differ, its
   `upstreams` line (a reviewed replacement, never a second table); revoke writes
   `classes = []` in the bound table. The result is parsed with `Config::parse` and must
   give the old config with that one recipient changed, else nothing is written. A table it
   cannot edit line by line (an inline table, a key split over lines) is refused with words
   that say to edit the config by hand. If this cannot be made safe without a TOML editing
   crate, the builder stops and asks the owner ("Open questions").
3a. **Publication: what is guaranteed, and how.** The **revision** is the SHA-256 of the
   file's bytes (not `Config::digest`, which leaves models, cache and paths out). Writers
   that cooperate take one lock: an in-process mutex keyed by the file's canonical path and
   an exclusive `File::lock` (the standard library's, as the store uses) on a sibling
   `<config>.lock`; the host's own config reads take it shared. Under the lock:
   1. Read the bytes; refuse 409 if their revision is not the review's.
   2. Write the new bytes to `<config>.new-<id>` beside it, with the old file's
      permissions, and sync it.
   3. **Move the current file aside, for good:** rename `<config>` to a recovery name,
      `<config>.replaced-<UTC time>-<first 8 of the review id>`. This takes exactly the
      file that was at the path at that instant, whoever wrote it. **The writer never
      deletes a recovery file**, in any outcome; it is the person's to remove.
   4. Read the recovery file's bytes. If their revision is not the checked one (another
      program saved after step 1), put it back with `hard_link(recovery, config)`, remove
      the new file, and answer 409, nothing saved, naming the recovery file. If that link
      fails because something now exists at the path (`AlreadyExists`: a program created
      the config in the instant since step 3), nothing is overwritten and nothing more is
      removed: the other program's file stays at the path, the recovery file stays, and the
      answer is 409 naming both.
   5. **Publish without overwriting:** `hard_link(new, config)`, which fails if anything
      now exists at the path. On that failure the other program's file stays at the path,
      the recovery and new files stay, and the answer is 409 naming all three. On success
      the writer removes only its own `new` name, syncs the directory and releases the
      lock.
   6. The answer of a saved approval or revoke names the recovery file ("the config as it
      was is kept as …"), and the ADR and the guide say so.

   **Guaranteed, and nothing more:** writers that take the lock never lose each other's
   updates; and the writer never deletes or overwrites a file that was at the config path:
   every such file is, afterwards, either at the path or under a recovery name the answer
   gives. A program that writes into the old file through a descriptor it opened earlier
   writes into the recovery file, which is kept. **Not guaranteed, and said in the guide:**
   that such an edit becomes the config (it stays in the recovery file, named); and that
   another process reading the config between steps 3 and 5 (two system calls) finds it —
   it finds no config and refuses its call ("no config"), never allowing more.
4. **Runs going.** A revoke never cancels a run; the answer names the runs going, which
   finish under their own snapshot. The next preparation reads the new config (B0a).
5. **The fixture host** writes a config with a fake remote filler whose recipient is not
   approved, and two recipients at one origin whose accounts share their first four
   characters (`acct-alpha-1`, `acct-alpha-2`), all at `.example` addresses; and a script
   word that changes the config's bytes under an open review (`touch-config`).

- [x] Done when: `play_egress::approve_writes_only_the_reviewed_recipients_classes_and_keeps_every_other_byte`,
  `play_egress::approving_a_recipient_with_new_upstreams_replaces_its_entry_and_shows_both_lists`,
  `play_egress::two_accounts_sharing_their_first_four_characters_are_approved_and_revoked_apart`,
  `play_egress::a_review_id_is_served_once_expires_and_cannot_be_made_from_page_text`,
  `play_egress::revoke_writes_an_empty_class_list_and_a_preparation_made_before_it_is_refused_at_run`,
  `play_egress::a_run_admitted_before_a_revoke_finishes_under_its_own_snapshot`,
  `play_egress::a_run_admitted_after_a_revoke_is_refused_before_anything_is_sent`,
  `play_egress::an_upstream_added_after_review_is_refused_409_and_a_fresh_review_replaces_the_entrys_upstreams`,
  `play_egress::a_config_changed_while_the_dialog_is_open_is_refused_409`,
  `play_egress::without_the_token_or_from_another_origin_nothing_is_written`,
  `config::edit::two_writers_at_once_one_approve_one_revoke_both_land_or_one_is_refused_and_none_is_lost`,
  `config::edit::a_save_before_the_check_is_refused_and_left_as_saved`,
  `config::edit::a_save_in_place_after_the_check_is_found_in_the_recovery_file_and_put_back`,
  `config::edit::a_restore_that_finds_the_path_taken_keeps_both_and_names_both`,
  `config::edit::a_file_created_at_the_path_after_the_move_is_never_overwritten_and_all_three_are_named`,
  `config::edit::a_write_through_an_open_descriptor_after_the_last_read_is_in_the_kept_recovery_file`,
  `config::edit::no_outcome_deletes_a_recovery_file` (each a deterministic test: a hook in
  `config::edit` runs the competing write at that exact step),
  `config::edit::a_table_it_cannot_edit_is_refused_and_the_file_is_unchanged`,
  `config::edit::a_failed_write_leaves_the_old_file_whole` pass; `docs/adr/0041/b0b.md`
  ("Routes", "Who may call": the first route that writes the config; the guard unchanged)
  and `docs/guides/config.md` ("Approving from the playground").

Rows: D3.5b's route (spec section 12); O1-64 and O1-92 (engine half). Frames: D3.5, D3.5b.
Seam if it grows: `config::edit` and its tests first, the routes second.
Files likely touched: `crates/whizbang-core/src/config/{mod,edit}.rs`,
`crates/whizbang-serve/src/play/{egress,mod}.rs`, `crates/whizbang/src/{play,playing}.rs`,
`crates/whizbang/examples/play_fixture.rs`, `crates/whizbang-testkit/src/playkit.rs`,
`crates/whizbang/tests/it/play_egress.rs`, `crates/whizbang-core/tests/it/config/`,
`docs/adr/0041/b0b.md`, `docs/guides/config.md`.

## B0c. Resume from a stop, a failure or a cancel (D-02) (large)

**Goal.** A recipe run that stopped where it was asked to, failed at a step, or was
cancelled at a step can be continued from there as a new run, with a contract the
interface can rely on, and the new run records durably what it continued.

1. **Three cases, one draft.** The record route gives a recipe run a `continue` draft in
   each of these cases, and none otherwise:
   - **Stopped on purpose** (`until` given; the run ended well, 03b "stopped at fill"):
     `from` is the step after `until`, `until` is removed (or kept, if the person's own
     `until` lay further on: never here, since the run stopped at it).
   - **Failed at step k** (k not the first): `from` is k; the original `until`, if any, kept.
   - **Cancelled at step k** (k not the first): as failed.
   - **Failed or cancelled at the first step**: no `continue` draft; Run again is offered.
   - **Measured dependencies.** If a step from `from` on takes what a step before it
     measured (`Param::Measured`, refused by the runner today, `runner.rs`, lines 590–598),
     `from` moves back to the earliest such measuring step, so it runs again; the draft says
     which steps run again and why. The runner's refusal stays as it is.
2. **What crosses the boundary, from where.** For every output of every step before `from`
   that a step from `from` on, or an output of the recipe, takes, the draft binds
   `from_<step>_<port>` to the identity the source run had for it: what its own completed
   child step made, or, for a step it skipped because it was itself a continuation, what
   it was given there, as its `Started.given` records (`contract/sixth.rs`). So stop before
   fill → continue → fail at fill → continue binds feather's mask from the first run's
   step, through the second run's `given`. Every other input and `set` as the run had
   them. Provenance names the immediate source run only.
3. **What a stopped run keeps.** The builder first shows whether a failed or cancelled
   recipe run's completed steps' outputs, and the artifacts it was given in `Started.given`,
   stay readable until the run is deleted (a run with `until` keeps that step's outputs
   already, `runner.rs`, lines 874–893). Those that cross the boundary and are not kept
   become names of the failed run, held until it is deleted, as `until`'s are; once the
   source run is deleted, its record offers no `continue` draft; ADR 0033 amended ("A run from a step": "What a stopped run
   keeps").
4. **The start, checked.** `POST /api/runs` takes an optional `continues: {run, step}`;
   the host checks that the run named is a recipe run in one of the three cases at that
   step, that `from` is the step item 1 gives, and that each `from_*` input is the identity
   item 2 resolves from that run (its child step's output or its `Started.given`); it
   refuses 409 otherwise. It is part of the request's fingerprint.
5. **Provenance, durable.** The run record gains `continued: {run, step, case}` (`case`
   one of `stopped`, `failed`, `cancelled`) set from the checked object at admission, as
   `replayed` was added in `run/7`: the record version becomes `run/9` (ADR 0005, "run/9";
   `crates/whizbang-core/schemas/run-9.json`), and older records read as before. The record route answers it,
   with `gone: true` once that run is deleted. Nothing is read back from artifact
   identities.
5a. **A check's job source, durable, in the same `run/9`.** Today the host consumes a
   draft's `job_of` to read the job and builds a call without the link
   (`whizbang/src/playing.rs`, lines 359–381; `play_form.rs`, lines 486–512), and the
   record has no field for it. `run/9` also gains `job_of`, one of the three sources the
   host reads a job from today (`play_result::JobOf`, `play_result.rs`, line 261): `{run}`,
   `{example}` (a saved example's draft, `play_saved.rs`, line 645) or `{bundle, step}`;
   the source the host validated (the run exists and ended, the store holds that example,
   or the bundle holds that step, and the job read from it is the call's), set at
   admission and part of the request's fingerprint, as `continued` is. A `run/8` or older
   record has none, and B5b treats its job as given. Once the source (run, example or
   bundle) is deleted the record route answers it with `gone: true`; the check's own job,
   held in its call, is unchanged.
6. **Invalidation, normalized.** A changed picture or input that a step before `from` used
   drops `continues`, `from`, every `from_*` input and the `until` the draft added (the
   person's own `until` stays); the draft is then an ordinary run of the whole recipe. A
   change used only from `from` on keeps the draft as a continue.
7. **Readiness and cost** come from an ordinary preparation of the draft: the plan of the
   stretch reserves only the steps that run.

- [x] Done when: `recipe::a_recipe_that_fails_at_fill_keeps_the_outputs_that_cross_the_boundary_until_it_is_deleted`,
  `play_resume::a_run_stopped_with_until_continues_from_the_next_step_without_until`,
  `play_resume::a_run_failed_at_fill_continues_from_fill_with_every_crossing_output_bound`,
  `play_resume::a_cancelled_run_continues_as_a_failed_one`,
  `play_resume::a_run_failed_at_its_first_step_offers_run_again_and_no_continue`,
  `play_resume::a_continue_past_a_measuring_step_starts_at_the_measuring_step`,
  `play_resume::a_continue_runs_only_the_steps_from_there_and_reserves_only_for_them`,
  `play_resume::a_continue_whose_inputs_are_not_what_the_run_made_is_refused_409`,
  `play_resume::a_changed_picture_before_from_drops_from_its_inputs_and_the_added_until`,
  `play_resume::two_runs_that_made_identical_artifacts_are_told_apart_by_the_record`,
  `play_resume::provenance_survives_a_reopen_and_says_gone_once_the_source_is_deleted`,
  `play_resume::stop_continue_fail_continue_binds_the_skipped_steps_outputs_from_the_middle_runs_given`,
  `play_resume::stop_continue_cancel_continue_after_a_reopen_names_only_the_immediate_source`,
  `play_resume::a_continuation_whose_source_was_deleted_offers_no_continue`,
  `record::run_9_reads_and_writes_continued_and_job_of_and_run_8_still_reads`,
  `play_resume::a_checks_job_of_is_recorded_and_part_of_its_fingerprint`,
  `play_resume::two_removals_with_identical_outputs_after_a_reopen_the_check_names_the_one_it_was_sent_from`,
  `play_resume::a_checks_job_source_deleted_reads_gone_and_its_job_unchanged`,
  `play_resume::a_saved_check_run_after_its_original_run_is_deleted_records_job_of_its_example_and_keeps_its_job_once_it_is_deleted`
  (the two example tests merged by task T1) pass;
  `docs/adr/0041/b0c.md`, ADR 0005 ("run/9") and ADR 0033 amended.

Rows: P5 (resume half). Frames: 03b, 04, D4 error with its action.
Seam if it grows: items 3 and 5 (the runner's keeping and `run/9`) first, the draft and the
route second.
Files likely touched: `crates/whizbang-core/src/recipe/runner.rs`,
`crates/whizbang-core/src/contract/{record,request}.rs`, `crates/whizbang-core/src/contract/ninth.rs` (new),
`crates/whizbang-core/schemas/run-9.json`, `crates/whizbang/src/play_result.rs`, `crates/whizbang-serve/src/play/routes.rs`,
`crates/whizbang/tests/it/play_resume.rs`, `crates/whizbang-core/tests/it/{recipe,contract}/`,
ADRs 0005 and 0033, `docs/adr/0041/b0c.md`.

## B0e. Engine wording and the seam (medium)

**Goal.** Four engine items the frames need, each small, in one pull request.

1. **The rename.** "Remove, checked" → "Remove and check" in `checked.rs`'s title, then
   `just docs`; `describe.rs` and `play.rs` tests, `docs/reference/actions.md` (generated)
   and ADR 0040's words. `remove_checked` does not change; no recipe file, bundle or record
   names the title.
2. **The attempt line.** `runs show` (`runs.rs`) says what a retry changed only for a retry:
   a first attempt reads "first attempt", and every attempt gains the share its fill
   repainted ("repainted 3.9 %"), from the attempt's fill run's `fill.json`. The host's
   attempts (`play_result.rs`) gain `painted_share`.
3. **The loop's offline replay.** Admission under an offline replay does not ask
   `Snapshot::handed` for config backends: its handles are the recorded ones (ADR 0049). A
   live replay and every ordinary run still do. ADR 0049 amended with the line.
4. **A run needs only what it runs.** `RecipeAction::plan` plans a call with `until` alone
   as the stretch from the first step to `until`, so a capability no step of the stretch
   needs is not needed, not resolved and not reserved; a seam until `ramp` needs no filler.
   ADR 0033 amended (the line on `until` in "Its own arguments").

- [x] Done when: `describe::remove_checked_is_titled_remove_and_check`,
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

**Goal.** Every number an answer bar quotes is printed by the engine or the host (the
settled table above), the Models page can show an install's progress in bytes, and
appendix A matches the build.

1. **labels' unknown names, by a class catalogue, not by what the adapter says.** The
   catalogue's entry of a fixed-class model gains `classes`, the list of names it labels
   (`crates/whizbang/src/catalogue.json`, `eomt-ade20k`'s 150), held equal to the pack's
   `CLASSES` by a pack test. The wiring hands it to the segment backend's declaration as
   its class list (`capability/declare.rs`, an optional `classes`, at most 1,024 names).
   `labels` then splits the call's names before sending: known names are asked as today
   (an empty answer still means a known class is absent, and is reported with 0 pixels);
   unknown names are never sent. Each unknown name is reported with its three closest
   known names (edit distance, ties in the catalogue's order), in the order the call named
   them, at most 255 entries. **Where it is kept, durably:** the run record holds no
   measurements (`contract/record.rs`, lines 1502–1530; `Produced::with_measurements` is
   the transient answer of the call, `registry.rs`, lines 100–109), and the page reads a
   run's numbers from its `<action>.json` diagnostic (`play_result.rs`, lines 848–873). So
   labels writes a typed diagnostic, `labels.json`, on success and on failure alike:
   `{"version": 1, "measurements": [{name, value, unit}…], "known": [{name, pixels,
   score}…], "unknown": [{name, closest: [three names]}…]}`, at most 64 KiB, listed in the
   record (beside today's `labels.txt`). When no name is known the run fails ("none of the
   names is a class this segmenter labels") and still keeps `labels.json` with `known`
   empty. The record route gains `labels`, that diagnostic's `known` and `unknown` read and
   escaped, for a labels run. A backend whose
   declaration has no class list (a tool file's segmenter) is asked as today, and a
   `rejected` fault fails the run as today. No protocol change; the pack's adapter is
   unchanged.
2. **select and tighten.** Both declare measurements and, so that the page can read them
   after the call and after a restart, write them as their report diagnostic in the form
   the record route already reads (`select.json`, `tighten.json`: `{"measurements": [{name,
   value, unit}…]}`): select `masks_given`, `masks_kept` (after `exclude` and the use
   case), `core_px`; tighten `stroke_area_px`, `mask_area_px`, `samples`,
   `samples_tightened`. select's progress line says given and kept. `just docs`; their tool
   records updated.
3. **Mask areas.** The record route gives each mask input and output `core_px` and `share`,
   computed in the one read it already makes for `on`.
4. **The two edge maps.** edge_similarity keeps today one combined evidence picture and its
   report. It gains two more diagnostics, `edge_similarity-frame-edges.png` and
   `edge_similarity-against-edges.png`, listed in the record and served by the existing
   diagnostics route; the evidence picture stays. As output ports they stay gated
   (carry-over, O1-24).
5. **Download bytes.** The install's status gains `bytes_done` beside `files_done`
   (`whizbang-backends/src/models/status.rs`, written as each piece is taken in
   `stage.rs`), and the Models route gives it; the fixture's fake download holds after a
   known number of bytes.
6. **Appendix A.** `scripts/action-shapes.sh` prints the spec's appendix A from `whizbang
   describe --json`; this task runs it after its own description changes and B0e's, and
   writes the result into the spec's appendix A (a generated table; the spec's words are
   not changed). `scripts/tests/test-action-shapes.sh`, part of `just check`, fails when
   the appendix differs from the build, so a later description change (E's too) carries
   its appendix with it.

- [x] Done when: `labels::unknown_names_are_measured_with_their_closest_classes_and_known_ones_still_label`,
  `labels::a_known_class_absent_is_zero_pixels_not_unknown`,
  `labels::a_call_with_no_known_name_fails_and_keeps_the_unknown_list_as_a_diagnostic`,
  `labels::a_segmenter_without_a_class_list_is_asked_as_before`,
  `catalogue::eomt_ade20k_lists_150_classes`,
  `pack/tests/test_eomt.py: test_the_catalogue_classes_are_the_adapters`,
  `select::measures_masks_given_and_kept_and_its_core`,
  `tighten::measures_the_strokes_area_against_the_masks`,
  `play_result::each_mask_input_and_output_gives_its_core_and_share`,
  `play_result::select_and_tighten_counts_read_through_the_record_after_a_reopen` (the host
  runs each through the fixture, reopens the store, and reads the exact counts from
  `GET /api/runs/{id}/record`),
  `play_result::labels_known_and_unknown_with_closest_read_through_the_record_after_a_reopen`
  (a mixed call and an all-unknown failed call, each read through the record route and the
  `labels.json` diagnostic route after a reopen),
  `play_result::edge_similarity_keeps_both_edge_maps_as_diagnostics_served_by_name`,
  `models::an_install_reports_bytes_done_of_bytes`,
  `play_models::the_models_route_gives_bytes_done_while_an_install_runs` and
  `scripts/tests/test-action-shapes.sh` pass.

Rows: O1-24 (engine half), O1-50, O1-54 (counts), O1-92 (progress); frames D1.2, D1.4b,
D1.6, D4 error, D4 not ready.
Files likely touched: `crates/whizbang/src/catalogue.json`, `crates/whizbang/src/wiring.rs`,
`crates/whizbang-core/src/capability/declare.rs`, `crates/whizbang-rascal/src/{labels,select,tighten}.rs`,
`crates/whizbang-squint/src/{compare,evidence_pictures}.rs`,
`crates/whizbang/src/{play_result,play_models,model_commands}.rs`,
`crates/whizbang-backends/src/models/{status,stage}.rs`, `pack/tests/test_eomt.py`,
`scripts/action-shapes.sh`, `scripts/tests/test-action-shapes.sh`, `docs/reference/`,
`docs/plans/archive/mU-playground-redesign.md` (appendix A only).

## H1. The artifact data routes (medium)

**Goal.** The page can read every artifact type a result or a binding shows, bounded and
escaped: today only pictures, masks' cores and locations (`play_kept.rs`, lines 231–256).

1. **`GET /api/artifacts/{id}/data`**: a BandProfile, a Series or a Plan as JSON, made from
   the artifact's own reader (`artifact/{band,series,plan}.rs`): numbers as numbers, names
   escaped, every list bounded: a Series' rows at most the image height it was made on and
   at most 65,536, each row at most its channel count (at most 4) of values; a
   BandProfile's half-widths, one a row, likewise at most the image height and 65,536,
   with its column, least half-width, line and constants; a Plan's fields as its reader
   holds them; 415 for any other type; 404 for none; the bytes at most 4 MiB, else 413
   with the bound named.
2. **`GET /api/artifacts/{id}/plane/{core|blend|protect}`**: one plane of a mask as an 8-bit
   grey PNG, with `edge` as the thumbnail route has it; the mask view (D1.1b) draws its
   veil, blend and kept-out stripes from them. Only those three names; 404 otherwise.
3. **`GET /api/artifacts/{id}/mask-data`**: what a mask carries beside its planes, as
   JSON: its use case, its support box, its band profile when it has one (as item 1's
   BandProfile), and its prescriptions, of which today `ToneRamp` (`artifact/mask.rs`,
   lines 45–52): its version, its share and its step Series (three channels, one entry a
   row, bounded as item 1). ramp hands back only the mask with its tone step inside
   (`ramp.rs`, lines 183–201), so this is where D1.7's ramp chart and answer read it (O1-57).
   An unknown prescription kind is named and its data left out.
4. All three through the guard and the existing `making` place like the thumbnail route, GET
   only, `X-Content-Type-Options` and the diagnostic CSP on each answer.
5. The fixture host makes real artifacts of each type through the fake kit (fan, profile,
   ramp, measure, cut, a feathered and protected mask), and the tests read them from it.

- [x] Done when: `play_data::a_band_profile_a_series_and_a_plan_read_as_bounded_json`,
  `play_data::another_type_is_415_and_an_unknown_id_404`,
  `play_data::a_series_over_its_bound_is_refused_413_naming_it`,
  `play_data::names_in_an_artifact_are_escaped`,
  `play_data::a_masks_three_planes_read_as_png_and_another_name_is_404`,
  `play_data::a_real_ramp_results_mask_data_holds_its_profile_and_its_tone_step_series`,
  `play_data::a_mask_without_prescriptions_reads_an_empty_list`,
  `play_data::without_the_token_or_from_another_origin_nothing_is_read` pass;
  `docs/adr/0041/h1.md` names the three routes.

Rows: R2 (BandProfile, Series, Plan, a mask's planes and prescriptions), D1.1b's data,
O1-57 (data half). Frames D1.1b, D1.7, D1.8.
Files likely touched: `crates/whizbang/src/play_kept.rs`, `crates/whizbang-serve/src/play/data.rs` (new),
`crates/whizbang/examples/play_fixture.rs`, `crates/whizbang/tests/it/play_data.rs`,
`docs/adr/0041/h1.md`.

## H2. Pictures with their projection, and a mask imported onto a stored picture (medium)

**Goal.** The host can store an uploaded picture as a 360° panorama and take a dropped mask
as a Mask bound to a stored picture, so B2b's Flat / 360° choice and its mask drop are real
(X2, R3, O1-60). Today `POST /api/pictures` takes only `name` (`play/routes.rs`, lines
100–105) and stores every picture as flat (`play_kept.rs`, line 96); a mask is imported
only by the command line, onto a named image (`whizbang/src/import.rs`, lines 393–440).

1. **Projection on upload.** `POST /api/pictures` takes `projection=flat|equirectangular`
   beside `name`; without it the picture's projection is decided as the command line's
   `import_picture` decides it (the file's own word, else flat, saying so). It goes through
   the same import (`import::image_of_identified`) with the projection given, so the
   stored image's space records its projection and that its left and right edges meet;
   one the import refuses as a panorama (not two to one) is refused 422 with the import's
   words. The answer says the projection stored.
2. **A mask onto a stored picture.** `POST /api/masks?onto=<image id>&name=<words>` with a
   picture body (`Body::Picture`, so it takes one of the two upload places as a picture
   does): the same validation as `whizbang store import --mask --onto` (`import_mask`: the
   image must be one the store holds, the mask its size, its values a mask's), through the
   host's existing store writer; the answer is the Mask's identity, bound to that image.
   Refused: an unknown or malformed `onto` (404 / 400), a size that is not the image's
   (422 naming both sizes), a body over the picture limit (413), a body that is not a
   picture this build reads (400).
3. **Not "ask first".** Both are routes that receive a picture from the page and store it;
   neither sends anything anywhere, so neither is the spec's "a new API route that sends
   pictures anywhere" (section 8). They pass the guard as `POST /api/pictures` does today:
   the token, the Origin, `Sec-Fetch-Site`, the body limits; the guard is unchanged.

- [x] Done when: `play_pictures::a_picture_uploaded_as_equirectangular_is_stored_with_its_projection_and_wrapping_edges_after_a_reopen`,
  `play_pictures::without_a_projection_the_upload_decides_as_the_command_line_does`,
  `play_pictures::a_picture_not_two_to_one_is_refused_as_a_panorama_naming_why`,
  `play_masks::a_mask_dropped_onto_a_stored_picture_is_a_mask_bound_to_it_and_binds_in_a_draft`,
  `play_masks::a_mask_of_another_size_an_unknown_onto_and_a_body_that_is_not_a_picture_are_refused`,
  `play_masks::a_mask_upload_takes_an_upload_place_and_a_third_is_refused_429`,
  `play_pictures::without_the_token_or_from_another_origin_neither_route_stores_anything`
  pass; `docs/adr/0041/h2.md` gives both rows ("Routes", "Who may call": receives,
  stores, sends nothing).

Rows: X2, R3 (import), O1-60 (host half). Frames D6.2.
Files likely touched: `crates/whizbang-serve/src/play/{routes,guard}.rs` (the route table
and its body kind only, no check changed), `crates/whizbang/src/{play_kept,import}.rs`,
`crates/whizbang/tests/it/{play_pictures,play_masks}.rs`, `docs/adr/0041/h2.md`.

## B1b. The `ui-next/` skeleton (large)

**Goal.** A new tree that builds, type-checks, unit-tests and runs its Chrome cases through
the guarded wrappers locally and in CI, with the tested non-visual modules carried over and
the guard's browser cases replaced.

1. **The tree.** `ui-next/` with its own `package.json` and `package-lock.json`: the same
   runtime dependencies as `ui/` (`preact`, `marked`) at the same versions, and the same
   development ones; no chart or component library. `vite.config.ts` writes `ui-next/dist`
   with hashed asset names and an unhashed `index.html`; `ui-next/dist` is not committed
   before S (`.gitignore`). Layout as spec section 5.
2. **Tokens.** The Paper tokens exported to `ui-next/tokens/paper.json` (the one design
   export the repository holds: colours, sizes and font names, no path or link);
   `ui-next/scripts/tokens.mjs` writes `src/tokens.css` from it (dark, light kept); a test
   fails on a colour that is not a token.
3. **Copy.** `src/copy/glossary.ts` written once from `docs/plans/archive/mU-glossary.md`; from then
   on the only source. ADR 0040's words checked against it and amended where it adds one.
4. **Fonts.** Inter, Bricolage Grotesque, Roboto Slab and Geist Mono, the Latin subset of
   the weights the frames use, as WOFF2 under `ui-next/public/fonts/`, with the font-source
   manifest and hashes in `ui-next/licences/` and `scripts/third-party-licences.sh` reading
   both trees. ADR 0043 amended ("Fonts").
5. **Carried modules**, copied and cleaned with their tests: the API client, the launch
   token, the hash routes, the form preparer, the markup rule and `format`.
6. **The wrappers and the accounting** of "How new tests stay inside the budgets":
   `scripts/ui.sh install|build|check <ui|next>`; `scripts/timing.sh` counting each tree
   exactly once; `scripts/e2e.sh` with two reports, the summed limit, `--old-all` and
   `scripts/e2e-retired/`; `scripts/ui.sh check ui` leaving out the old unit groups the
   retirement files name, and `scripts/ui.sh check ui --all` running them all; `just
   check` runs `ui-check` for both. The npm scripts of
   `ui-next/package.json` call the wrappers.
7. **Two builds of the new tree.** `scripts/ui.sh build next` writes the production build
   (`ui-next/dist`, no gallery); `scripts/ui.sh build next --gallery` writes
   `target/ui-next-gallery/` (Vite mode `gallery`, which adds the gallery's route), used only
   by the screenshot cases. Playwright has two projects, each starting its own fixture host
   with `--page-dir` on its build.
8. **CI.** The existing `e2e (<runner>, shard <k>)` jobs run both trees (no new job);
   `scripts/tests/test-ci-jobs.sh`, `test-ui.sh`, `test-timing.sh` and `test-e2e.sh`
   updated.
9. **The guard's browser cases on the new tree**, each a copy of the old case's
   assertions against the new page: `home.spec.ts: the page loads with the token, removes it from the address and shows the shell`,
   `home.spec.ts: the page loads nothing from any origin but its host` (every request of the
   page load to the host's origin; the CSP header present),
   `security.spec.ts: a fetch of the api without the token from another origin is refused`,
   `security.spec.ts: a fetch with the token from another origin is refused and the page cannot read the answer`,
   `security.spec.ts: a request to the host under another name that resolves to loopback is refused`.

- [x] Done when: `scripts/ui.sh check next` and `scripts/e2e.sh` pass locally and in CI;
  every carried test passes (`ui-next/src/api/*.test.ts`, `token.test.ts`,
  `routes.test.ts`, `preparer.test.ts`, `markup.test.ts`, `format.test.ts`,
  `contrast.test.ts`, `tokens.test.ts`); the five Chrome cases of item 9 pass;
  `scripts/tests/test-{ui,timing,e2e,ci-jobs}.sh` pass; the pull request records both
  fast-tier parts on `check (macos-15)` and the Chrome tier's seconds by tree.

Rows retired (`scripts/e2e-retired/b1b.tsv`): home · loads with the token; home · loads
nothing from any origin but its host; security · no-token cross-origin fetch; security ·
token + other origin; security · another host name resolving to loopback. (connections ·
held pictures retires in B4a, which shows pictures.) Unit groups carried: shell · the
token, the routes, the client; client · artifact fetches, addresses, a file's name;
preparer; markup; format; contrast; tokens. O1-35, O1-67 (hashed names in the new tree).
Files likely touched: `ui-next/**`, `scripts/{ui,e2e,timing,third-party-licences}.sh`,
`scripts/e2e-retired/b1b.tsv`, `scripts/tests/test-{ui,timing,e2e,ci-jobs}.sh`, `justfile`,
`.gitignore`, `.github/workflows/ci.yml`, ADRs 0040 and 0043.

## B1c. The shell and the gallery (large)

**Split (2026-12-08):** at the seam of the Components page: B1c-1 the shell, its D4 states
and their gallery (measured +2,553 / −86 lines; the whole task about 6,000), B1c-2 the v1.0
board's sections 2–5 and 7, B1c-3 its section 8, kept by reference.

**Goal.** The page frame every screen sits in, and every v1.0 component in every state on
the gallery page (`#/components`, in the gallery build only), laid out as the Components
page.

1. **The shell.** Top bar (fixed widths, kit chip, the spend meter: counted, with charged
   and held under it, unresolved beside them, "at least" when inexact, spec section 5,
   "Money"), side panels that collapse and drag, rails under about 1360, sideways scroll
   under 1280, keyboard (⌘K, ⌘↵, ⌘S, ⌘0–9), kit tone, D4.07 Not connected, D4 states
   (empty, loading, error with its action, lost connection). The page registry
   (`src/pages/*/route.ts`, gathered by `import.meta.glob`).
2. **The components**, one file each in `src/components/` with fixture states, from C1.0.
3. **The gallery** in the gallery build only; the production build is tested to hold none
   of it (a test reads `ui-next/dist`'s files for the gallery's route and module names).
4. **Screenshots** (Ubuntu, from the gallery build): the gallery at 1440; the shell at
   1280, 1440 and 1920.

- [x] Done when: `shell.test.ts` (panel rules, rails at 1359 and 1360, keys),
  `money.test.ts` (a finished call's charge; a running reservation partly settled; charged
  4, outstanding 3, unresolved 7; a dead process's reservation held after reopen and
  outside the new allowance after the owner's reset; inexact shown as "at least"),
  `glossary.test.ts` (a tooltip whose term is not in the glossary fails),
  `gallery.test.ts: the production build holds no gallery`, each component's state test,
  and the Chrome cases `shell.spec.ts: the shell at 1280, 1440 and 1920 keeps its columns`,
  `not-connected.spec.ts: a request without the token shows Not connected and says to run play again`,
  `shell.spec.ts: the top bar says spent of the allowance from the host's books`,
  `gallery.spec.ts` (screenshots) pass; keyboard and contrast checks on every component.

Rows retired (`b1c.tsv`): home · request without the token. (run · top bar says spent
after a paid run retires in B3, which runs one.) Unit groups: shell · the keys; app · the
shell (all but Quit); navigation · kitTone; components/navigation (top bar, breadcrumb,
kit switcher), components/inputs and status (gallery states), components/pictures (gallery
states). O1-08, O1-78.
Of these, B1c-1 retired (`b1c.tsv`) home · request without the token, shell · the keys and
navigation · kitTone. The rest of `owners.tsv`'s `b1c` rows go thus, each in a file of its own
task (`b1c-2.tsv`, `b1c-3.tsv`), which renames its rows' owner from `b1c` in `owners.tsv`
and adds its name to `scripts/tests/test-e2e.sh`'s list of tasks: B1c-2 retires status ·
Tag, StatusBar and VerdictCard, and pictures · HistoryRow; B1c-3 retires navigation ·
Breadcrumb, KitSwitcher and TopBar/Wordmark/BrandArt. Four groups go to the tasks whose
frames hold their assertions, which no section of the board draws (changed 2026-12-08, after
B1c-2 found it): status · PlanBlock to B2a (frame 01's run dock: the plan by need, a stale
plan, a need not ready and why, attempts asked against allowed); status ·
ProgressBar/SpendMeter/AllowanceBar/CostTable to B3 and B8 (frame 03's "So far", spent of up
to, and the cost by need; D3.5's allowance row), retired by the later of the two naming
both replacements; pictures · ModelRow to B8 (a model to get and one installing, D3.5 and
D6.3); and status · StepList to B3 (the run panel's steps, frames 02 and 03: done, failed,
running and waiting, an attempt's divider, messages not kept; the board's step chain, which
B1c-3 draws, has none of the last four). A row `owners.tsv` gives to `b1c` and a
later task retires in the later one, naming both replacements: app · the shell in B9b,
inputs in B2b, pictures · Canvas and Compare in B4a, navigation · SendToMenu and
SentFromBanner in B6.
Frames: C1.0, the top bar of every frame, D4 (all seven states).
Files likely touched: `ui-next/src/{shell,components,gallery}/**`, `ui-next/src/pages/route-registry.ts`,
`ui-next/e2e/{shell,not-connected,gallery}.spec.ts`, `scripts/e2e-retired/b1c.tsv`.

## B2a. The task form (large)

**Goal.** Any action's form, generated from its descriptor, with a picture given by upload,
readiness and cost before Run, and drafts. Frames 01, D1.9 (checking rules), D4.05, D4.06.
It runs nothing to its end: the run page is B3's.

1. **Fields from the descriptor** for every artifact type, list ports with their counts,
   text and numbers with field errors that keep Run off (what runs is what is shown,
   O1-33), the tool's UNVERIFIED or EXPERIMENTAL mark, the task's intro; a picture field
   that takes a file by upload (the library, bindings and 360° are B2b's).
2. **Checking's forms** (D1.9): the use case picked from a list, never tabs; the job built
   from pictures and the use case, never raw JSON; checkboxes by use case.
3. **The run dock**: readiness per choice (ready, no key, not installed with size, not
   approved with "Approve…", a link to Models until B8 lands), "checking" while preparing,
   the bound cost review (fits, over) for a paid run, "Stop before filling" (O1-63), Keep
   out collapsed and optional.
4. **Drafts**: one per task, said on Continue; storage never throws.

- [x] Done when: `form.test.ts` (field sending, list against one identity, backend field,
  checking against not ready, why Run is off, needs), `preparer.test.ts` (carried, stale
  answers dropped), `drafts.test.ts`, `checking.test.ts` (each use case's job), screenshots
  of the form (Ubuntu, 1440: empty, ready, not ready, cost over), and the Chrome cases
  `readiness.spec.ts: each choice says ready, no key, get with its size or not approved; a not-ready choice is pickable and Run says what is missing`,
  `readiness.spec.ts: a paid run shows each need's bound and the total before Run`,
  `form.spec.ts: a value the field refuses keeps Run off and the prepared call is what is shown`,
  `form.spec.ts: each of the five use cases builds its job from pictures and prepares ready`
  pass.

Rows retired (`b2a.tsv`): readiness · each choice (its assertions end before Run). Not
here, since their old cases go on to run: readiness · a paid run (a stale preparation's
start refused 409, prepared again, then DONE), run · five use cases, run · a value the
field refuses and send · run again; B2a carries their preparation assertions, and B3 their
start, recovery and completion, and retires them. Unit groups: form · the form; form · hello,
review fixes; preparer; drafts; screens/workspace (prepare and Run gating, stale refusals).
Unit group status · PlanBlock (from B1c, 2026-12-08): the run dock's plan by need.
O1-06, 14, 26, 27, 28, 32, 33, 38, 39, 40, 43 (form intro), 63, 64 (form), 69 (form), 79;
P-B (form half).
Files likely touched: `ui-next/src/pages/task/**`, `ui-next/e2e/{readiness,form}.spec.ts`,
`scripts/e2e-retired/b2a.tsv`.

## B2b. Picking inputs (large)

**Goal.** Every other way an input is given: drawn, picked from the library, bound from an
earlier run, sent from a result, a panorama. Frames D1.3, D1.4 (queries), D1.2 (exclude
drawn), D6.2.

1. **Drawing places** (D1.3): box, stroke by brush, shift-click straight, line; a box past
   the edge clipped and said (O1-76); segment's click and drag queries.
2. **Pictures**: flat or 360° on upload (H2's `projection`), over 50 MP refused naming
   the limit, names never hashes.
3. **The library and the binding picker**: names, "in Original", used in another slot,
   earlier runs' outputs drawn (H1's data and planes) and told apart, read fresh, of every
   artifact type; a mask imported by a drop onto the picture the field shows (H2's
   `POST /api/masks`).
4. **List ports**: count, order, remove, short of its least.
5. **carry's crop**: the corner read from the run that cut it, else the crop's outline
   dragged into place; asked again when either picture changes (O1-59, form).

- [x] Done when: `inputs.test.tsx` (PictureField, ListField, DropTarget, BindingPicker
  states), `places.test.ts` (box clipped, long stroke thinned, drawn → location),
  `carry.test.ts: the draft sends the right corner either way and asks again when a picture changes`,
  screenshots of D6.2's states (Ubuntu, 1440), and the Chrome cases
  `inputs.spec.ts: a list port takes, orders and removes within its count`,
  `inputs.spec.ts: an artifact port binds from the library and from a drop, each type read from the host`,
  `inputs.spec.ts: box and stroke become the location the prepared call holds; click and drag become segment's query`,
  `inputs.spec.ts: a picture picked in search fills the task's field and its mask port lists the store`,
  `inputs.spec.ts: a field's library is Home's library`,
  `security-upload.spec.ts: an upload over the pixel limit is refused naming the limit` pass.

Rows retired (`b2b.tsv`): inputs · variadic, inputs · artifact port, security · upload over
the limit; home · lists pictures (with B6's case) in whichever of B2b and B6 lands second.
Not here, since their old cases run to DONE and read the result or reopen it: inputs · box
and stroke, inputs · changed on disk (B3), and inputs · a picture picked in search (the
last of B3 and B6 to land); B2b carries their preparation assertions. Unit groups:
components/inputs; screens/workspace (binding picker, uploads, mask ports, list ports, from
a step). O1-07, 12, 13 (form), 19, 47, 52, 53, 59 (form), 60, 71, 73, 76, 86.
Files likely touched: `ui-next/src/pages/task/inputs/**`, `ui-next/src/api/data.ts`,
`ui-next/e2e/{inputs,security-upload}.spec.ts`, `scripts/e2e-retired/b2b.tsv`.

## B3. The run page (large)

**Goal.** A run seen live from its step events, stopped, reconnected and continued, ending
in its answer bar, with "Use it › In whizbang"; the first task that runs a form to its end,
so the run cases of the old tree retire here. Frames 02, 03, 03b, 04, 05a (Use it), D2.4
(attempts while running), D4.03, D4.04.

1. **Live states** from `step_ended` events (D-01): each step's start and end, its output as
   it ends, an attempt started, RUNNING, what stopping still charges.
2. **Stop** (CANCELLED, nothing committed), **reconnect** (a reloaded page follows the run;
   a closed tab's run ends completed and is found in Continue), **lost connection**.
3. **Continue** (B0c): "stopped at fill", a failed step and a cancelled run offer Continue,
   whose draft shows the steps kept and the steps that run again; a first-step failure
   offers Run again.
4. **Errors**: D4.03 with its action; STOPPED BEFORE SENDING for an egress refusal
   (O1-64); a prompt that matches nothing says so.
5. **Use it › In whizbang**: the popover, suggested first; Run again into a draft that does
   not touch the result; send to check with the source, edit and words; back to the run; a
   mask sent binds as the receiving task's mask with the sender's output identity.

- [x] Done when: `steps.test.ts` (step marks, attempt divider, gaps, failed step),
  `run.test.tsx` (steps, spend, stop; check tagged by verdict), `useit.test.ts` (suggested
  first), screenshots of 02, 03, 03b and 04 (Ubuntu, 1440), and the Chrome cases
  `run.spec.ts: a rascal task from a picture and words to a result`,
  `run.spec.ts: a squint task from two pictures and a brief to a verdict`,
  `run.spec.ts: each of the five use cases runs from its form`,
  `run.spec.ts: a value the field refuses keeps Run off and what runs is what is shown`,
  `run.spec.ts: progress shows each step start and end`,
  `run.spec.ts: the running step list shows an attempt started`,
  `run.spec.ts: stop ends cancelled and commits nothing`,
  `run.spec.ts: a prompt that matches nothing says so plainly`,
  `run.spec.ts: a fill refused by egress stops before sending and says so`,
  `run.spec.ts: the top bar says spent of the allowance, again after a paid run`,
  `run.spec.ts: a stale preparation's start is refused 409, prepared again, and the paid run then ends DONE`,
  `run.spec.ts: a drawn box and stroke run to a result whose location is the one drawn`,
  `run.spec.ts: a picture changed on disk after sending leaves the run's input and result, after a reload too`,
  `run.spec.ts: a picture picked in search runs, and the task then lists the run and its mask after a reload`,
  `resume.spec.ts: a run stopped at fill continues from fill and runs only the rest`,
  `resume.spec.ts: a run failed at fill continues and its result names what it continued`,
  `reconnect.spec.ts: a reloaded page follows the running run`,
  `reconnect.spec.ts: a run from a closed tab ends completed and a new tab finds it in Continue`,
  `send.spec.ts: run again opens a draft that does not touch the result`,
  `send.spec.ts: send to check opens it with the source, the edit and the words`,
  `send.spec.ts: back to the run returns to the sender`,
  `send.spec.ts: a result's mask sent to another rascal task binds as its mask with the sender's identity`,
  `send.spec.ts: a removal sent to check carries the loop's job` pass.

Rows retired (`b3.tsv`): reconnect ×2; run ×9 (rascal, squint, five use cases, a value
refused, progress, attempt, stop, prompt, top bar after a paid run); send ×5 (run again, to
check, back, mask, removal); readiness · a paid run; inputs · box and stroke; inputs ·
changed on disk; inputs · a picture picked in search, if B6 has landed (else B6 retires
it). Unit groups: form · the step list; screens/run; status · StepList, and status ·
ProgressBar/SpendMeter/AllowanceBar/CostTable with B8 (from B1c, 2026-12-08). O1-17, 64
(result), 81, 90; P-B (run half), P-C.
Files likely touched: `ui-next/src/pages/run/**`, `ui-next/src/api/resume.ts`,
`ui-next/e2e/{run,resume,reconnect,send}.spec.ts`, the fixture host's script words if a
case needs one (`fail-at-fill`), `scripts/e2e-retired/b3.tsv`.

## B4a. Results I (large)

**Goal.** The result viewer and the results of the families that make pictures and masks.
Frames 05a (viewer: Swipe default, Before, After, Mask, one view switcher, zoom with size,
layer key, Save picture), D1.1 and D1.1b (the mask view in every state, from H1's planes),
D1.2, D1.3 (a location drawn), D1.4 and D1.4b (found; labels with unknown names), D1.5
(painting, checkerboard for alpha), the answer bar on each.

1. **The viewer**: tall and wide pictures keep their shape at fit; two wide pictures side
   by side at one zoom; difference at one zoom; swipe at full height; hard pixels when
   enlarged; pictures held open take at most two connections a tab.
2. **The mask view** (D1.1b): 30 % white veil and white edge inside, the rest dimmed; gold
   added, red taken away, cyan stripes kept out; the outline at the 0.5 boundary, drawn for
   display only; the blend view.
3. **The answer bars** of Places, Making masks, Shaping masks, Finding things and
   Painting, each from the settled table.
4. **Export**: Save picture and mask export.

- [x] Done when: `maskview.test.ts` (each state's layers; the outline at 0.5),
  `answers.test.ts` (each family's bar from a fixture record), `viewer.test.tsx` (fit, zoom
  stated, compare modes), screenshots of each family's result (Ubuntu, 1440), and the
  Chrome cases `canvas.spec.ts: tall and wide pictures keep their shape at fit`,
  `compare.spec.ts: side by side, swipe and difference at one zoom`,
  `compare.spec.ts: two wide pictures fit side by side at one zoom`,
  `connections.spec.ts: pictures held open take two connections a tab and leave the two that polls, stop and quit need`,
  `results.spec.ts: a mask result shows the mask view from its planes and its area before and after`,
  `results.spec.ts: labels names the classes it does not know with the closest ones` pass,
  each on artifacts the fixture host made.

Rows retired (`b4a.tsv`): canvas, compare ×2, connections. Unit groups:
components/pictures (Canvas, Compare). The result screen's two groups span B4a and B4b and
retire in B4b, the later to land: B4a carries their masks over their picture (`viewer.test.tsx`,
`results.spec.ts`), and B3 their send, run again and copy; every output labelled (O1-30) is
not carried by B4a, and B4b carries it before it retires them. O1-30 (to B4b), 31, 34, 36, 44, 45, 46, 49, 50a, 51, 54, 66, 72,
85, 87 (layer key), 89; P-A (these families), P-G.
Files likely touched: `ui-next/src/families/{places,masks,finding,painting}/**`,
`ui-next/src/pages/result/**`, `ui-next/e2e/{canvas,compare,connections,results}.spec.ts`,
`scripts/e2e-retired/b4a.tsv`.

## B4b. Results II (large)

**Goal.** The results of measuring, seam bands, geometry and views, checking, and the loop.
Frames 07b (one chart, × its usual), D1.6, D1.7, D1.8, D1.9, D1.10, D2.1, D2.2, D2.3, D2.4,
06 and 06b.

1. **The measure chart**, hand-drawn SVG, from H1's Series data: each series against its
   own scale (the 95th percentile of absolute values over rows that have one; the largest
   when that is 0, said in the key; an all-zero series flat and said); signed values keep
   their sign; missing rows are gaps; legend filter; worst spots.
2. **Measuring** (D1.6): every input in order (P-H), no compare on a map, the evidence
   pictures (change_map, align, edge_similarity's two maps), measurements by glossary name,
   the known blind spot.
3. **Seam bands** (D1.7: band and its chart, from H1's data; ramp's tone step from its
   mask's `mask-data`), **geometry and views**
   (D1.8: the part as a dashed outline on the whole, from the Plan's data; cut's canvas
   unstretched; D2.1 view on a panorama), **seam** (D2.2: the 360 viewer at the seam and its
   strip).
4. **Checking** (06, 06b): verdict with evidence, findings and places; per-subject
   comparison marked EXPERIMENTAL. **The loop** (D2.3 not checked, "1 of 3 · enough"; D2.4
   attempts with each share repainted).

- [x] Done when: `chart.test.ts` (an all-zero series, one spike among zeros, a negative
  series, missing rows, the key's words), `measuring.test.ts`, `checking.test.ts` (not
  checked said once; verdict wording), `attempts.test.ts`, screenshots of each family's
  result (Ubuntu, 1440), and the Chrome cases
  `results-measure.spec.ts: a measure shows one chart from its series and its worst spots`,
  `results-measure.spec.ts: change_map shows frame, against, the map and its legend`,
  `results-measure.spec.ts: a band and a plan are drawn from the host's data`,
  `results-measure.spec.ts: a ramp result shows its tone step chart from its mask, unlike profile's`,
  `results-check.spec.ts: a check shows its verdict, findings and places`,
  `results-check.spec.ts: remove and check shows its attempts and why they ended` pass,
  each on artifacts the fixture host made.

Rows: R1, R2 (BandProfile, Series, Plan), R4, S1, S3, S5. Unit group: result (not checked
said once, verdict, measures). O1-02 (result), 03, 15, 16, 18, 24 (presentation), 37, 42,
50, 55, 57, 58, 59 (result), 61, 68, 69 (result), 74, 80, 87 (D1.6 legend), 88; P-A (the
rest), P-H.
Files likely touched: `ui-next/src/families/{measuring,bands,geometry,checking,edit}/**`,
`ui-next/src/components/chart/`, `ui-next/e2e/{results-measure,results-check}.spec.ts`.

## B5a. D-03: structured tool results (medium)

**Goal.** The stdio MCP server and the engine API answer each call with the structured
result ADR 0054 states, beside today's text.

- [x] Done when: `serve::mcp_a_tool_result_carries_structured_content_by_result_1`,
  `serve::mcp_each_tool_lists_an_output_schema_from_its_descriptor`,
  `serve_http::a_runs_result_is_result_1_with_outputs_measurements_and_verdict`
  pass (task T1 folded `serve::no_structured_result_holds_a_path_or_key` and
  `serve::a_client_reading_text_reads_what_it_read_before` into the first); `docs/guides/serve.md`
  and `docs/guides/engine-api.md` show one result each.

Rows: spec section 2, item 9 (D-03). Files likely touched: `crates/whizbang-serve/src/{tools,server}.rs`,
`crates/whizbang-serve/src/engine/**`, `crates/whizbang/src/result_one.rs` (new),
`crates/whizbang/tests/it/{serve,serve_http}.rs`, the two guides.

## B5b. D-05 and "Use it › In your app" (medium)

**Goal.** For a run, its call sequence in five forms (CLI, Python, TypeScript, curl, MCP
JSON), shown in the popover's second tab (05b).

1. **The sequence, from recorded links only.** The run's call, and before it each run it
   is linked to by its record: `continued` and a check's `job_of` (both `run/9`, B0c), and
   `replayed` (`run/7`); a `run/8` record's check has no `job_of`, and its job is shown as
   given. A check whose `job_of` is an example has no preceding run in its sequence: none is
   invented, and the sequence starts at the check with the example's job given in full. An input given by identity alone is linked to an earlier run only when exactly
   one ended run in the store made that identity at an output; when none or several did,
   the input is shown as given ("a file you give") and the form names it a placeholder; the
   page says "this input could come from more than one run" when several did. No guess,
   and the same answer each time for the same store. `GET /api/runs/{id}/calls` gives each
   form's text, built by the host from the records (no path, no key: a token is a named
   variable).
2. **The tab**: forms as tabs, copy, the structured result's shape from ADR 0054.

- [x] Done when: `play_calls::a_runs_sequence_follows_its_recorded_links_in_order`,
  `play_calls::an_identity_made_by_two_runs_is_a_placeholder_not_a_guess`,
  `play_calls::a_check_from_one_of_two_identical_removals_follows_its_recorded_job_of_after_a_reopen`,
  `play_calls::a_check_from_an_example_starts_its_sequence_at_the_check_with_the_job_given`,
  `play_calls::each_form_holds_no_path_key_or_token_and_the_cli_form_makes_the_same_call_in_a_shell`
  (the two cases of one start of `whizbang play`, by the review of B5b's pull request), screenshots of 05b (Ubuntu,
  1440), and the Chrome cases `command.spec.ts: a check sent from a removal carries its whole job`,
  `useit.spec.ts: in your app shows the call sequence in five forms and copies one` pass.

Rows retired (`b5b.tsv`): command · a check sent from a removal. P12 (05b half). O1-04;
P-F (05b).
Files likely touched: `crates/whizbang/src/command_of.rs`, `crates/whizbang-serve/src/play/calls.rs` (new),
`crates/whizbang/tests/it/play_calls.rs`, `ui-next/src/pages/run/useit/**`,
`ui-next/e2e/{command,useit}.spec.ts`, `docs/adr/0041/b5b.md`, `scripts/e2e-retired/b5b.tsv`.

## B6. Home, kit pages and search (large)

**Goal.** Where a person starts. Frames D3.1, D3.2, D6.1, D4.01 (empty examples).

- [x] Done when: `home.test.tsx` (a picture picked on Home lists the tasks that take it;
  replace draft only on yes; a missing picture), `library.test.ts` (a picture named by its
  given name, else its identity), `search.test.ts` (tools first, then tasks, examples and
  pictures, each its own lane), screenshots of Home, a kit page and search open (Ubuntu,
  1440), and the Chrome cases
  `home-kits.spec.ts: a third kit shows on Home, the switcher and search`,
  `home-kits.spec.ts: lists the pictures of a store filled from the command line, with their first use`,
  `search.spec.ts: a picture picked in search opens a task with it` pass.

Rows retired (`b6.tsv`): home · a third kit; home · lists pictures, if B2b has landed;
inputs · a picture picked in search, if B3 has landed. Unit groups: saved · the library; screens/home; components/navigation (kit panel,
Continue row, search palette). O1-01, 10, 13 (Home), 84; P-D, P-E.
Files likely touched: `ui-next/src/pages/{home,kit}/**`, `ui-next/src/pages/search/**`,
`ui-next/e2e/{home-kits,search}.spec.ts`, `scripts/e2e-retired/b6.tsv`.

## B7. History and Report (large)

**Goal.** Runs that survive a restart, their report in place and exported. Frames D3.3,
D3.4.

1. **History**: rows with outcome, cost, time, named by task and what was asked; filters
   by kit, result and words; hover Copy command.
2. **Report**: steps, masks, cost, verdict, findings and places, the inputs the run kept,
   measurements (O1-02), what a run continued; the isolated renderer carried and cleaned
   (ADR 0043's markup restrictions, hostile text, links and image limits, the sandboxed
   frame).
3. **Export**: page file and run bundle; squint's as one offline document.

- [x] Done when: `isolated.test.tsx` (the ten carried cases), `history.test.tsx`,
  screenshots of History and a Report of each kit (Ubuntu, 1440), and the Chrome cases
  `history.spec.ts: listed after a restart with result, cost and time`,
  `history.spec.ts: filters by kit, result and words`,
  `history.spec.ts: a finished run's evidence is the same after a restart`,
  `command-copy.spec.ts: copy command makes the same call in a shell`,
  `report.spec.ts` (its six cases: a rascal result, a squint result, both after a restart,
  squint's export as one offline document, model and tool text with markup as text, the
  report frame cannot read the page) pass.

Rows retired (`b7.tsv`): command · copy, history ×3, report ×6. P10, P11, P12 (copy), P13,
S4. Unit groups: isolated; screens/history. O1-02 (Report), 05, 13 (History, Report), 23,
82, 91.
Files likely touched: `ui-next/src/pages/{history,report}/**`, `ui-next/src/isolated/**`,
`ui-next/e2e/{history,report,command-copy}.spec.ts`, `scripts/e2e-retired/b7.tsv`.

## B8. Models and where pictures go (large)

**Goal.** Models installed, removed, with their keys and the allowance shown; recipients
approved and revoked from the interface. Frames D3.5, D3.5b (with the account and upstream
lines the build adds), D4.06, D6.3.

1. **Models**: get with progress in bytes of bytes (B0f), a second get attaches, cancel
   leaves the earlier install, remove of a model in use answers busy, no key shown for a
   keyless backend and never a key in the page, the allowance and its reset (amount and the
   word "reset").
2. **Where pictures go**: each recipient with origin, account as printed, upstreams and
   classes; Approve… and Revoke through B0b's review id; the dialog names the runs going
   and says a revoke cancels none; a refused confirmation asks for a fresh review. The task
   form's "Approve…" (B2a) opens it.

- [x] Done when: `models.test.tsx` (models and keys, get, cancel, remove, allowance read
  and reset), `egress.test.tsx` (the dialog's three lines; a refused confirmation),
  screenshots of Models, Where pictures go and D3.5b (Ubuntu, 1440), and the Chrome cases
  `models.spec.ts` (its five old cases, the first now with bytes of bytes),
  `egress.spec.ts: approve makes the choice ready and revoke makes it not ready again`,
  `egress.spec.ts: two accounts that show alike are approved apart`,
  `egress.spec.ts: a config changed while the dialog is open asks for a fresh review`,
  `egress.spec.ts: a run going keeps its approval after a revoke and the dialog names it`
  pass.

Rows retired (`b8.tsv`): models ×5. P9. Unit groups: models; pictures · ModelRow, and
status · ProgressBar/SpendMeter/AllowanceBar/CostTable with B3 (from B1c, 2026-12-08). O1-64
(Approve…), 92.
Files likely touched: `ui-next/src/pages/models/**`, `ui-next/src/api/egress.ts`,
`ui-next/e2e/{models,egress}.spec.ts`, `scripts/e2e-retired/b8.tsv`.

## B9a. Bundles, replay of one run, chain replay (large)

**Goal.** Frames D3.6, D3.8, D3.9 (its mask view restyled to D1.1b), with the output-count
guard.

1. **Bundles**: bundle this run (from 05a's side panel), a chain, import by a large drop
   target, the exact size after writing.
2. **Replay of one run** (D3.8), offline and live with its cost reviewed; a loop's offline
   replay now reproduces (B0e).
3. **Chain replay** (D3.9): one ordinary run a step, Continue, Stop. **The guard**:
   `play_bundles::bind` stops the chain whenever the recorded and replayed counts at a port
   differ (two recorded and three made; two recorded and one made), and the step says why;
   plan m7's carry-over row closed with that line.

- [x] Done when: `play_bundles::a_link_whose_counts_differ_stops_the_chain_naming_both_counts`
  (two and three; two and one; one and two), `bundles.test.tsx` (size estimate then exact,
  chain links, step drafts), `replay.test.tsx` (outcome words, markup as text, live review,
  refused cost never starts), screenshots of Bundles, Replay and Chain replay (Ubuntu,
  1440), and the Chrome cases
  `chain.spec.ts: removal and check replay a step at a time and bind the new output`,
  `chain.spec.ts: stop leaves the chain and a reopened tab finds its runs`,
  `chain.spec.ts: a link whose output count changed stops the chain and says why`,
  `replay.spec.ts: reproduced, and a changed one shows where it differs`,
  `security-bundles.spec.ts: bundle words with markup show as text`,
  `send-bundle.spec.ts: bundle this run imports into another playground` pass.

Rows retired (`b9a.tsv`): chain ×2 (plus the new chain row), replay, security · bundle
words, send · bundle. P17, P18, R5. Unit groups: bundles · bundles and chains; bundles · a
replay. O1-75 (exact size), 93.
Files likely touched: `crates/whizbang/src/play_bundles.rs`, `crates/whizbang/tests/it/play_bundles.rs`,
`ui-next/src/pages/{bundles,replay,chain}/**`,
`ui-next/e2e/{chain,replay,security-bundles,send-bundle}.spec.ts`, `docs/carry-over.md`
(the m7 row), `scripts/e2e-retired/b9a.tsv`.

## B9b. Compare, examples, tool pages, Quit (large)

**Goal.** Frames D3.7, D3b.1, D3b.2, D3b.3, D3b.3b.

- [x] Done when: `compare.test.ts` (addressed by baseline and attempt; what differs; the
  pin kept), `examples.test.ts` (opens as a draft naming what fell back; a gone task not
  opened), `quit.test.tsx` (dialog keys and focus), screenshots of Compare, Saved examples,
  a tool page and Quit (Ubuntu, 1440), and the Chrome cases
  `compare-saved.spec.ts: a pinned baseline and an attempt side by side, the pin surviving a reload`,
  `examples.spec.ts: a saved example opens as a draft after a restart and after its run was deleted`,
  `examples.spec.ts: the replace-draft confirmation is on the card`,
  `records.spec.ts: a task's page reads as a person's page, not the developer file`,
  `quit.spec.ts: quit cancels the run, records cancelled, leaves no open reservation and frees the store`,
  `quit.spec.ts: a terminal interrupt does the same` pass.

Rows retired (`b9b.tsv`): compare · pinned, examples, records, quit ×2. P14, P15, P16, X1.
Unit groups: saved · a comparison; saved · an example; app · the shell (Quit). O1-11, 22,
29, 43 (tool page); P-F (tool page).
Files likely touched: `ui-next/src/pages/{compare,examples,records,quit}/**`,
`ui-next/e2e/{compare-saved,examples,records,quit}.spec.ts`, `scripts/e2e-retired/b9b.tsv`.

## S. Switch-over (large)

**Goal.** In one pull request, `ui-next/` becomes `ui/`, the old tree and its tests go,
`play` embeds the new build, and the docs say so.

1. **The parity table** first: every appendix B row with its replacement and its result on
   the branch's CI run; every appendix C row closed or carried; `scripts/e2e-retired/`
   naming all 62 old cases. The orchestrator runs `scripts/e2e.sh --old-all` once more on
   the branch's base and records it.
2. **The move**: `git rm -r ui`, then `git mv ui-next ui`; `ui/dist` committed as today;
   `scripts/ui.sh`, `scripts/timing.sh` and `scripts/e2e.sh` back to one tree, with
   `--old-all`, `scripts/e2e-retired/` and the tree argument removed.
3. **Hashed names embedded**: `scripts/ui.sh build` writes `play/assets.rs`'s list from
   `ui/dist` (the build's hashed names), and `check` holds it; `index.html` served
   `no-cache`, hashed assets `immutable` (O1-35, O1-67); ADR 0043's build row amended.
4. **The Chrome tier** runs on the embedded build (no `--page-dir`); the gallery build stays
   for the screenshot project; the page-dir switch stays for the dev loop, debug-only.
5. **Docs** (spec section 9): `SPEC.md` section 7's "Where" column; ADR 0041 with
   `docs/adr/0041/*` folded in; ADR 0043 (fonts, build row, asset list);
   `docs/guides/playground.md` rewritten for the new screens, with screenshots taken from
   the fixture host; the README's screenshots.

- [x] Done when: `just check`, `just e2e` and `just smoke` pass with one tree, inside 240 s
  of Chrome test time; the parity table has no row that is not green; the tag `mU` is made
  by the orchestrator on the merge. Ticked by N1: merged as #376 (075c1139). Its own run
  passed inside the limits; the first run on `main` after it did not, on time alone, and
  the owner raised the limits (#378; `docs/plans/archive/mU-note.md`, "Timing").

**Decided by the owner on 2026-12-10**, in place of item 1 and beside the rest: the parity
table is a section of the pull request's description, each old Chrome spec file with the new
cases that hold it, and each appendix C row closed or carried in one line; it does not gate
the merge, `scripts/e2e-retired/` is not rebuilt and `--old-all` is not run. Of the four
lightened checks (`docs/carry-over.md`), the macOS Chrome cases come back and the other
three stay; the time limits fail again; and a live replay's kept preparation handle is tied
to its run (ADR 0041, the replay route).

Files likely touched: `ui/**` (the move), `crates/whizbang-serve/src/play/assets.rs`,
`scripts/{ui,e2e,timing}.sh`, `scripts/e2e-retired/`, `scripts/tests/`, `SPEC.md`, ADRs
0041 and 0043, `docs/guides/playground.md`, `README.md`.

## N1. The note (small)

`docs/plans/archive/mU-note.md` in milestone 7's shape: the acceptance table with its evidence (held
by `scripts/tests/test-notes.sh`), the timing report by suite and by job (both fast-tier
parts, the Chrome tier by tree until S and after), the spend (none), the carry-over rows
opened or closed, appendix C's five "—" rows closed with a line each (O1-20, 21, 56, 65,
70), and what a reader should not assume. The boxes of this plan ticked.

- [ ] Done when: the note is merged.

## Documentation that changes

| Document | Change | Task |
|---|---|---|
| `SPEC.md` sections 5 and 16 | Milestone U's row; the order 6 → 7 → E and U → 8 | B0d |
| `SPEC.md` section 7 | The "Where" column of the playground rows | S |
| The spec's appendix A | Regenerated from the build, then held to it | B0f |
| `docs/adr/0054-structured-tool-results.md` | New (D-03) | B0d |
| ADR 0041, the playground host | The line that includes `docs/adr/0041/` (B1a); one file a task for its routes: prepare's `not_approved` (B0a), the egress routes (B0b), `continues` (B0c), the data routes (H1), the projection and mask import (H2), `calls` (B5b); folded in at S | B1a, each task, S |
| ADR 0043, the interface | The switch debug-only (B1a); fonts Inter, Bricolage Grotesque, Roboto Slab, Geist Mono with their manifest, hashes and licences, and the token export (B1b); the build row's hashed names and the asset list (S) | B1a, B1b, S |
| ADR 0040, kits, tasks and tools | The loop's title (B0e); any word the glossary adds (B1b) | B0e, B1b |
| ADR 0005, the run record | `run/9`: `continued` and `job_of` | B0c |
| ADR 0033, recipes; ADR 0049, replay | What a stopped run keeps (B0c); `until` alone plans its stretch, offline replay's handles (B0e) | B0c, B0e |
| `docs/guides/config.md` | Not approved at preparation; approving from the playground | B0a, B0b |
| `docs/guides/serve.md`, `engine-api.md` | Structured results | B5a |
| `docs/guides/playground.md`, `README.md` | The new screens and screenshots | S |
| `docs/reference/` | Regenerated (`just docs`): the title, select's and tighten's results | B0e, B0f |
| `docs/carry-over.md` | Appendix C's eight rows (B0d); plan m7's chain row closed (B9a); the note's rows (N1) | B0d, B9a, N1 |
| `docs/plans/archive/mU-glossary.md` | Becomes `ui-next/src/copy/glossary.ts`; kept as the design record, not edited | B1b |

## Commit strategy

- **One task is one branch and one pull request**, made with `scripts/worktree.sh add
  <slug>` (slugs `mu-b0a`, …, `mu-s`), tests first, reviewed whole by a reviewer that did not
  write it, merged by the orchestrator with a merge commit once `ci` and both scans pass. A
  builder pushes once, after one full `just check` on the finished tree, and `just e2e`
  where it touches the playground (every task but B0d, B0e and B5a).
- **Messages** are `type(scope): summary`, as `git log` shows: `feat(core): …`,
  `feat(play): …`, `feat(ui-next): …`, `fix(rascal): …`, `docs(adr): …`, `test(e2e): …`,
  naming the finding or item where there is one (`(O1-64)`, `(D-02)`). No attribution line.
- An ADR is the first commit of the task that names it.
- Every state of `main` between tasks passes `just check` and `just e2e`; the old tree
  ships until S and keeps working.
- **Rollback checkpoints.** Tags by the orchestrator on the merge that completes each slice:
  `mU-b0` (B0a–B0f, H1 and H2), `mU-b1` (B1c-3, with B1c-1 and B1c-2 landed), `mU-b2` (B2b), `mU-b3`, `mU-b4` (B4b), `mU-b5`
  (B5b), `mU-b6`, `mU-b7`, `mU-b8`, `mU-b9` (B9a and B9b), and `mU` on S. A pushed tag is
  never moved.
- **If a task shows a decision here is wrong,** this file is changed first, in its own pull
  request; a change of scope or architecture gets review rounds; a design change gets its
  frame first. A test is never bent to fit.

| Tasks | To undo |
|---|---|
| B0a | Revert the merge: preparation stops reading the policy; the dispatch guard still refuses at send |
| B0b | Revert the merge: the routes go. A config the route wrote stays valid TOML of the same schema, read by any build; the lock file beside it is left and ignored |
| B0c | Revert with care: a store may hold `run/9` records, which a build before B0c refuses by version; ADR 0005 says so, and the revert keeps the reader and drops the writer and the routes |
| B0d | A document revert |
| B0e, B0f | Revert the merge and run `just docs` and `scripts/action-shapes.sh`; the catalogue's class list goes, and labels asks every name again |
| H1 | Revert the merge after B2b and B4 are reverted, or the new tree's views of those types go blank |
| H2 | Revert the merge after B2b: uploads are flat again and masks are imported from the command line only; pictures stored as panoramas and masks imported stay, read as any |
| B1a | Revert the merge: no switch and no `rustix`; the new tree cannot be served until it is back (revert the UI tasks with it) |
| B5a | Revert the merge: MCP and engine API results go back to text alone; this is shipped behaviour, so the release notes say so |
| B5b, B9a | Revert the merge: the new tree's pages go, and the host's `calls` route (B5b) or the chain's stricter count guard (B9a) with them; the guard's revert is shipped behaviour, said in the release notes |
| B1b–B4b, B6–B8, B9b | Revert the merge: only `ui-next/` and its cases change, which nothing ships; retired old cases return to the per-pull-request run with their `scripts/e2e-retired/<task>.tsv` |
| S | Revert the merge: the old tree, its tests and its embedded list come back whole (one pull request, one revert); the tag `mU-b9` is the state before it |

## Spend

**Estimate: 0 dollars. Cap: 0 dollars without asking.** Every test runs against the fixture
host's fakes: a free segmenter, a filler and judges at `.example` addresses that nothing
contacts, scripted by `x-fixture-script` (pass, fail, hold), simulated paid actions with
their cost review, stale-handle refusal and spend accounting. The new script words this
plan adds (`touch-config`, `fail-at-fill`, a download held after a number of bytes) are
fakes too. No builder makes a provider call, loads a real model in a test, or deploys to a
host. A paid run in testing is asked of the owner first (spec section 8). The orchestrator's
pass by hand in N1 uses the fakes and, at most, the owner's local SAM 3, which spends
nothing.

## Risks

| Risk | Mitigation |
|---|---|
| The Chrome tier's room: the old tree alone fills about 210 of the 240 s on macOS | Old cases retire as their rows turn green, replacements held to their seconds plus 20 %; screenshots on Ubuntu only; allocations above; stop at 220 s (110 a shard), review coverage, then ask the owner |
| The fast tier: hosted macOS at up to 261 s of 300 | ui-next's unit tests held to 20 s, new Rust tests to 15 s; stop at 270 s and review coverage; at S the old unit tests go |
| The config writer loses or damages a person's config | One lock for writers that cooperate; a byte revision; the current file moved aside atomically and compared; publication by a link that never overwrites; any other program's save kept and named; one line or one table changed; re-parse; refuse what it cannot edit. The brief absence of the path during publication makes another process's read refuse, never allow more |
| A confirmation reaches the wrong account | The server holds the full recipient under an opaque one-time review id; the account as shown is display only |
| The switch leaks into a release or reads outside its directory | `cfg(debug_assertions)`; `scripts/release-absent.sh` on the packaged and the candidate binary; handle-relative, non-following opens |
| A retired old case would have caught a host change that breaks the shipped old tree | `scripts/e2e.sh --old-all` before every release candidate and before S |
| E changes descriptors or `description.json` under U | Forms are generated from descriptors; appendix A is held to the build; whoever lands second regenerates |
| B0's engine items grow (`run/9`, the class catalogue) | Each is its own pull request with a named seam |
| Screenshot flakes | Ubuntu only, fonts bundled, animations off, one viewport a case |
| Parity gaps at switch-over | The parity table is S's first item; S deletes nothing whose row is not green |

## Open questions

None now: the owner chose `rustix` for B1a (2026-12-07, "What the owner decided"). Three can
arise later, each asked with its numbers and a recommendation:

- If the Chrome tier passes 220 s (110 a shard) after coverage review and retirements:
  "I need a yes or no: may the Chrome tier hold both trees to 300 s (150 a shard) until S,
  returning to 240 at S?"
- If the fast tier's part `fast` cannot be kept under 270 s without testing less: "I need a
  yes or no: may ui-next's unit tests run in a job of their own, held to 60 s, until S?"
- If B0b finds the config cannot be edited safely without it: "I need a yes or no: may the
  core depend on `toml_edit` to write the egress table?"

## What the owner is told, not asked

- **Twenty-five tasks**: eight engine and host items (B0a–B0f, H1, H2), fifteen that build the
  new interface and its host, S and the note. B1a and B0d start first.
- **The new tree is served by `whizbang play --page-dir <dir>` in a debug build with the
  feature `page-dir` only**, through `rustix` (the owner's choice); a release build has no
  such option, code or dependency, and the packaged binary and every release candidate are
  checked for it.
- **Old Chrome cases retire as their replacements pass**, and the whole old tree runs
  before every release candidate and before S; no limit is raised.
- **Approving a recipient in the playground writes the config file**, changing only that
  recipient's classes (and, when reviewed, upstreams) lines, or appending its table; an edit
  made by another program at the same time is refused or kept beside the config and named,
  never lost; a revoke never stops a run going.
- **The run record becomes `run/9`** (what a run continued, and the run a check took its
  job from); older builds refuse it by
  version.
- **The catalogue lists the classes a fixed-class model labels**, so labels names the ones
  it does not know before sending anything.
- **No paid run** is made in testing; the estimate is 0 dollars.
- **The tags** `mU-b0` to `mU-b9` and `mU` are made by the orchestrator as above.

## Review rounds

### Review round 1

Outside review of draft 1 (7604b9d2), 2026-12-07: one blocker, eleven majors, four minors.
Each was checked against the code; all were found right and all were taken in draft 2.

- **Blocker, the account in a confirmation.** `Account::shown` prints four characters, so
  the confirmation now carries only an opaque, one-time review id the server binds to the
  full recipient, the classes and the file's revision; tests with two accounts sharing
  their first four characters (B0b, B8).
- **1, lost updates in the writer.** A per-file lock across processes, a byte-level
  revision (not `Config::digest`) checked before the edit and again before the rename;
  tests of concurrent approve and revoke and of an edit between read and rename (B0b).
- **2, confinement by path.** Opens are relative to a held directory handle, never
  following a symlink at any depth, with type and size read from the handle; a swap test
  (page-dir switch, B1a). Draft 2 proposed `libc` and a std-only fallback; both were
  replaced in round 2.
- **3, the release check's reach.** It runs in `scripts/package.sh` (so in `prerelease`,
  which runs `just package`) and `scripts/prerelease-local.sh` on the candidate's binary,
  with workflow tests; the foreign-Origin case sends a valid token (403) and a missing one
  (401) (B1a).
- **4, the classes a call sends** (its contract replaced in round 2 by each backend's
  `sends`). One contract, `egress::sends::classes_of`, from the
  inputs' store kinds and the call's text, a recipe's or loop's union over the steps that
  run, nothing for an offline replay; a test holds every fake send inside it; B0b's list
  uses it (B0a).
- **5, the resume cases.** Stopped with `until`, failed and cancelled handled apart;
  `from` and `until` normalized when made and when dropped; every crossing output bound;
  a measured dependency moves the start back; a first-step failure offers Run again (B0c).
- **6, provenance.** Persisted in the record as `continued` (`run/9`), never read from
  identities; tests of identical artifacts, a reopen and a deleted source; B5b's sequence
  follows recorded links and makes an ambiguous identity a placeholder (B0c, B5b).
- **7, artifact data.** New task H1: bounded data routes for BandProfile, Series and Plan,
  and a mask's three planes, with negative tests and ADR rows; B2b and B4a depend on it,
  and their cases use the fixture host's real artifacts.
- **8, labels' unknown names.** A class list in the catalogue, handed to the backend's
  declaration; labels splits names before sending and reports unknown ones in its
  measurements or a bounded diagnostic; mixed, absent-but-known, all-unknown and
  no-catalogue cases tested; the adapter and protocol unchanged (B0f).
- **9, order and shared files.** Acceptance that needs a later UI moved: the paid run's top
  bar and every case that runs a form to its end to B3; B2a takes upload so its cases stand
  alone; rows spanning two tasks retire in the second to land. Shared files removed or
  serialized: one retirement file and one ADR 0041 file a task, self-registering pages,
  B0a → B0b → B0c → B0e → B0f → H1 in order, waves only of disjoint files.
- **10, security parity and screenshots.** B1b names a replacement for each retired guard
  case; the connections case retires in B4a, which shows pictures; screenshots assigned to
  every page type with task and viewport; the gallery is a separate build for the
  screenshot project, and the production build is tested to hold none of it.
- **11, the budget fallback.** The move to `sweeps` is gone; report ownership, exactly-once
  counting and missing-report failures are specified and tested; `--old-all` is the old
  tree alone under its own 240 s; allocations for new Rust, unit, Chrome and screenshot
  time; the 300 s and 240/120 s limits stand unless the owner says otherwise.
- **Minors.** The rollback table separates B5a, B5b and B9a, which change shipped
  behaviour; the token JSON is named the one permitted design export; the edge-map baseline
  says one combined picture today; appendix A's regeneration and its check are B0f's.

### Review round 2

Outside review of draft 2 (f162e5f6), 2026-12-07: one blocker, seven majors, four minors.
Each was checked against the code; all were right and all were taken in draft 3, two of
them with the owner's decisions recorded in "What the owner decided".

- **Blocker, `libc` needs `unsafe`.** The workspace forbids `unsafe_code`
  (`Cargo.toml`, `[workspace.lints.rust]`). The owner chose `rustix`, safe, as an optional
  dependency behind the feature `page-dir`; its licence and what it brings are allowed by
  `deny.toml`, which is not edited; B1a names the files it updates, and
  `scripts/check-features.sh` keeps the feature and the crate out of the shipped binary.
- **1, the fallback.** Removed: no startup load, no weaker confinement; a swap while the
  host starts is tested as well as between requests.
- **2, the config writer after its final check.** Replaced by moving the file aside
  atomically, comparing what was moved, publishing by a link that never overwrites, and
  keeping and naming any other save; exactly what is guaranteed is stated, with four
  deterministic tests that write at each step.
- **3, classes.** Taken from each backend's own sending contract beside its serializer
  (relative to the call, not to the store), tested offline on fal's, the remote
  segmenter's and the three judges' real serializers, an earlier run's picture and a
  point-only query among them.
- **4, changed upstreams.** A review binds the existing origin-and-account entry and the
  desired recipient; approval replaces that entry's upstreams and classes; a stale review is
  refused and a fresh one then succeeds.
- **5, ramp's tone step.** H1 gains `mask-data` with the mask's profile and `ToneRamp`
  series; tested on a real ramp result, and B4b draws ramp from it (O1-57).
- **6, retirements before completion.** B2a and B2b keep only preparation assertions and
  retire only cases that end before Run; the stale start's recovery and every case that
  runs to DONE retire in B3 (or the later of B3 and B6).
- **7, continuing a continuation.** Crossing artifacts resolve from the source run's child
  steps and its `Started.given`; provenance names the immediate source; stop → continue →
  fail or cancel → continue is tested with a reopen and a deleted source.
- **Minors.** The final file is opened nonblocking and a FIFO test is time-bounded; a test
  time table by task sums to the fast part's and the Chrome tier's room, with old unit
  groups retiring as rows turn green; BandProfile's bound is by row; both macOS jobs,
  `check (macos-15)` and `sweeps (macos-15)`, are named.

### Review round 3

Outside review of draft 3 (eb879a12), 2026-12-07: no blocker, three majors, four minors.
Each was checked against the code; all were right and all were taken in draft 4.

- **1, the writer's cleanup.** It no longer deletes the file it moved aside: the old config
  is always kept as `<config>.replaced-<time>-<id>`, named in the answer, the ADR and the
  guide, and never deleted, also after a failed restore. A restore that finds the path
  taken keeps both and names both (409). The guarantee is stated narrowly; new
  deterministic tests cover a write through an open descriptor after the last read and a
  restore that meets `AlreadyExists`.
- **2, panorama upload and mask import.** New task H2, before B2b: `projection` on
  `POST /api/pictures` through the existing import, and `POST /api/masks` onto a stored
  picture with the command line's validation; ADR rows; tests of persistence after a
  reopen, binding, refusals and the unchanged guard. It receives and stores pictures and
  sends nothing, so it is not the spec's "ask first" case.
- **3, durable counts.** The record holds no measurements and the page reads `<action>.json`
  diagnostics, so select and tighten write their counts there, and labels writes a typed,
  bounded `labels.json` (known, unknown with closest) on success and failure, read by the
  record route; host tests run, reopen the store and read them through the page's API.
- **Minors.** fal's case is a refusal before sending (it declares no prompt); B8 depends on
  B2a; retirements are checked against `scripts/e2e-retired/owners.tsv`, which carries this
  plan's reassignments; room in the Chrome tier is measured on each pull request instead of
  assumed, and the Rust allocation reads 15 s everywhere (H2 added 1 s).

### Review round 4

Outside review of draft 4 (a103fef7), 2026-12-07: no blocker, two majors, two minors. Each
was checked against the code; all were right and all were taken in draft 5.

- **1, judge evidence pictures.** B0a now classes each judge piece by the part of the
  request it is, as the serializers already do and unchanged: opening pictures
  `SourceImages`, a tool result's text and pictures `Evidence`, conversation and protocol
  text `Prompts`; each tested apart against the emitted pieces.
- **2, `job_of` not recorded.** B0c's `run/9` also records the validated job source
  (`job_of`), set at admission and in the fingerprint; older records have none and their
  job is shown as given; a deleted source reads `gone`; a reopen test with two identical
  removals shows the check follows the one it was sent from, and B5b follows it.
- **Minors.** The recipient key and list are made in B0a (`egress::recipients`) and used by
  B0b; spec files are never shared: later tasks add their own (`not-connected.spec.ts`,
  `security-upload.spec.ts`).

### Review round 5

Outside review of draft 5 (f80dceab), 2026-12-07: no blocker, one major, no minor; checked
against the code and taken in draft 6.

- **1, a third job source.** `play_result::JobOf` has `Example` beside a run and a bundle's
  step, sent by a saved example's draft (`play_saved.rs`, line 645) even after the
  example's original run is deleted. B0c's `run/9` `job_of` now takes `{example}` too, in
  admission's check and the fingerprint; B5b starts such a check's sequence at the check,
  with the example's job given and no invented run; tests cover running a saved check
  after its original run is deleted and the check's job kept after the example is deleted.
