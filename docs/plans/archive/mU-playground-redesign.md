# Spec: milestone U, the playground redesign

Draft 6, 2026-12-07. Drafts 1–5 went through outside review rounds 1 (eleven findings), 2 (four), 3 (two) and 4 (one), all taken. Draft 6 went through rounds 5 (four majors), 6 (four), 7 (two), 8 (two) and 9 (one), all taken. Draft 6 records phase D as done: every frame approved by the owner and the design frozen on 2026-12-07 (owner), with the capability map (D6) and the O1 finding map (D7) as appendices B and C. Owner decisions are marked (owner).

## 1. Objective

Rebuild the playground's interface on the design system made in Paper (Components v1.0,
the page template, the glossary in `docs/plans/archive/mU-glossary.md`), so every screen says its answer in plain words, shows the
evidence beside each number, keeps one layout from form to result, and uses only the
approved components. It closes milestone E's UI findings (O1-01 to O1-93 and patterns P-A to P-H) by pointing
each one at the frame and slice that fixes it (appendix C). The design file's overview
groups the same findings under themes A–G; appendix C maps every finding by number, so the
themes need no rows of their own.

Who it serves: a person trying whizbang's kits in Chrome on a desktop, and a developer
deciding how to call an action from their own app ("Use it › In your app").

Done when: the new interface replaces `ui/` in one pull request, every kept playground item
of `SPEC.md` section 7 passes its Chrome case on it, and every O1 finding is closed or moved
to a named carry-over row.

## 2. Decisions (owner, 2026-12-07)

1. **A new app beside the old.** `ui-next/` is built from scratch; `ui/` is frozen (fixes
   only if it breaks) and is not served beside it. At switch-over `ui-next/` replaces `ui/`
   in one pull request; releases carry the old interface until then.
2. **All design first.** Nothing is built until its frames are approved in Paper.
3. **Every action is designed, by family.** The 49 actions (14 tasks, 35 tools) are sorted
   into families by what goes in and what comes out; each family gets one frame on a real
   example, and an action that does not fit gets its own.
4. **Every screen is designed.** Home, kit pages, History, Report, Models and where pictures
   go, Bundles, Compare and chain replay each get frames, then a build slice.
5. **Its own milestone, U, beside E.** Order: 6 → 7 → E and U → 8. E's O1 UI findings close
   by pointing to U.
6. **Same stack, fresh code.** Preact, Vite, TypeScript, plain CSS on the Paper tokens; no
   chart or component library; charts are hand-drawn SVG. Only the tested non-visual modules
   are carried over (API client, launch token, routes, form preparer), copied and cleaned.
7. **The component library is a gallery page** in `ui-next` (`#/components`, dev builds
   only): every component in every state from fixture objects, laid out like the Paper
   Components page.
8. **Tests in three layers;** screenshot comparison on Ubuntu only.
9. **U owns D-03 and D-05** (structured tool results; each run's call sequence in five
   forms), built with the "In your app" slice; D-03's shape gets an ADR first.
10. **Windows 1280 wide and up.** Designed at 1440; below about 1360 the side panels start
    as rails; under 1280 the page scrolls sideways. No tablet or phone layouts.

Already decided before this spec, and binding: the hybrid style, dark only (light tokens
kept), the three-column page that never moves during a run, collapsible and draggable side
panels, "Use it ▾" as a popover with two tabs, statuses held / not sure / failed, measures
never a verdict (cyan MEASURED), the one overlaid measure chart, the glossary as the only
source of tooltip copy, and "whizbang" always lowercase.

## 3. Phases

### Phase D: design (Paper, the owner and the orchestrator)

| Task | What | Done when |
|---|---|---|
| D0 | The family list (section 4) reviewed by the owner | Owner approves the list and each action's family |
| D1 | One frame per family, on a real example, with its form, running and result states | Owner approves each frame |
| D2 | Frames for actions that don't fit their family | Owner approves each |
| D3 | Screens: Home and kits; History and Report; Models and where pictures go; Bundles, Compare and chain replay | Owner approves each |
| D3b | Screens the first list missed: Quit (cancelling and accounting for running work), saved examples, tool records, and Compare between saved runs (distinct from before/after on one result) | Owner approves each |
| D4 | Cross-cutting states on every page type: empty, loading, error with its action, offline host, a paid run's cost review, not ready (model not installed) | Owner approves the state sheet |
| D5 | Components v1.0: everything D1–D4 added, frozen; the glossary extended with every new term | Components page says v1.0; glossary has no open items |
| D6 | The capability map: every kept item of `SPEC.md` section 7 and every behaviour the old `ui/` tests cover (list inputs, artifact bindings, independent drafts, input snapshots, restart persistence, reconnect, egress, security of rendered reports) → its frame and its slice | Every row has a frame and a slice |
| D7 | The O1 finding map: each finding → the frame that fixes it, or a carry-over row | Every O1-xx has a target |

Design freeze (D0–D7 done) ends phase D and is the gate of B1. A change after it is a design change: frame first, then code.

**Status: phase D done, design frozen 2026-12-07 (owner).** What it produced is in section 12. The frames live in the design file, outside the repository; builders read them with the design tool and never copy exports into the repository (the exports show local store paths).

### Phase B: build (builders in worktrees, one pull request per slice unless noted)

| Slice | What | Needs |
|---|---|---|
| B0 | Engine prerequisites: D-02 resume from a failed step as a playground API contract (retained outputs, the new run's provenance, what a changed input invalidates, fresh readiness and cost); the D-03 ADR; the engine items of section 12 (counts, the rename, the egress write route, the replay refusal) | D7 |
| B1 | `ui-next/` skeleton: Vite, tokens, the shell (top bar, panels, rails, drag, keyboard), the gallery with every v1.0 component, the dev loop against `play`, the fixture host serving `ui-next/dist` (section 5), the three test layers wired into guarded local and CI commands | Design freeze |
| B2 | The task form: generated from an action's descriptor; drawing places; pictures, masks and keep-out pickers; readiness and cost; run and run again | B1, B0 (preparation reads the dispatch policy, O1-64) |
| B3 | The run page: live states from step events (D-01), stop, reconnect, resume from a failed step (D-02, from B0), the answer bar, "Use it › In whizbang" | B2, B0 |
| B4 | Results by family: check, measure (chart, legend-filter, worst spots), masks, pictures, geometry; each family's frame built | B3 |
| B5 | "Use it › In your app": D-03 (MCP and engine API structured results, per B0's ADR), D-05 (the call sequence as CLI, Python, TypeScript, curl, MCP JSON) | B3, B0 |
| B6 | Home and kit pages | B1 |
| B7 | History and Report (including export) | B4 |
| B8 | Models and where pictures go | B1, B0 (the egress write route, download progress) |
| B9 | Bundles, Compare between saved runs, chain replay (with the carry-over row on a link's output count: the host stops the chain whenever the recorded and replayed counts at a port differ, and the interface says why), saved examples, tool records, Quit | B4 |
| S | Switch-over: `ui-next/` becomes `ui/`, the old tree and its tests are deleted, `play` embeds the new build, the Chrome tier runs on the embedded build, docs updated | B1–B9, the D6 map all green |

B6 can run beside B2–B4 once B1's shell and API client are merged; B8 too, once B0's egress route and download progress are merged; the rest follow the table.

## 4. The family list (D0; corrected after review round 1)

Checked against `docs/reference/description.json`: 49 actions, 35 primitives (tools), 13
recipes and 1 loop (tasks). Draft 1 named five that are not actions (per_subject, outline,
regions and classes are segmenter methods and optional tool files; tiles is a choice of
details) and missed Squint's five use-case tasks.

| Family | Actions | Shape | Example for the frame |
|---|---|---|---|
| Edit tasks | remove, remove_prompt, repair_area, repair, seam, remove_checked | picture + place or phrase → edited picture, steps, cost | remove (frames 01–05). Own frames: seam, remove_checked |
| Checking | check, source-fidelity, reference-consistency, reality-checks, brief-compliance, product-fidelity | pictures (+ reference or brief) under a use case → verdict with evidence | check (frame 06); each use case's inputs in the frame's notes |
| Places | rect, stroke, line | picture + drawn input → a location | stroke on a scratch |
| Making masks | rasterize, mask_rect, protect, invert, subtract, select, tighten | the picture with a location (rasterize, tighten, mask_rect) or a mask (protect, invert), a mask with an optional second mask or location (subtract), or masks (select) → one mask | rasterize a box |
| Shaping masks | grow, shrink, close, plug, feather | mask → mask | grow (frame D1.1) |
| Finding things | segment, labels | picture + phrase, point, box or classes → one mask each; the method (sam3, eomt, the optional tool files) is a choice | segment "bicycle" |
| Painting | fill, paste, apply, render | picture + mask → picture and mask (fill, apply); paste takes a second picture; render can run on a mask alone | fill (paid; cost review) |
| Measuring | measure, edge_similarity, change_map, details, inspect, align | inputs → measurements, plus output pictures or series where the action has them (change_map, details, inspect, align, measure); edge_similarity has no output port and shows its kept evidence picture (a diagnostic) | measure (frame 07b) |
| Seam bands | fan, profile, ramp | fan: picture + line → band profile; profile: band profile → mask; ramp: picture + mask → mask with a tone ramp | fan on courtyard-360 |
| Geometry and views | cut, put, window, unwindow, carry, view, resize | picture → crop, canvas or view, and back: cut → canvas + plan; window: picture + mask → crop + mask; put: panorama + canvas + plan + mask → panorama; unwindow: picture + crop + mask → picture; carry: 1–64 masks on a crop → the same on the whole picture; view → one or two pictures + measurements | cut and put on courtyard-360 |

Every output an action hands back is shown and can be sent on, and the artifact types
`BandProfile`, `Plan` and `Series` are bindings B2's form must offer. The appendix lists every action's exact inputs, outputs and results, generated from
`docs/reference/description.json`; where the table above and the appendix differ, the
appendix wins, and the plan regenerates it from the build it is written against.

## 5. Architecture

- **Where.** `ui-next/` at the repo root, its own `package.json`; built to `ui-next/dist`,
  not embedded until S. At S it moves to `ui/` and `ui/dist` stays committed as today.
- **Dev loop and tests before S.** The guard checks the exact host and port, the bearer
  token, the API Origin and `Sec-Fetch-Site`, and requires Origin on every non-GET call
  (`play/guard.rs`); the token lives in the host origin's session storage. So the new
  interface is served by the host itself, not by Vite: a debug-only way for `play` and the
  fixture host to serve `ui-next/dist` in place of the embedded `ui/dist` (absent from release
  builds, tested to be absent), with `vite build --watch` for the dev loop. Static files
  need no token, so the switch must be an explicit opt-in naming one directory; reads are
  confined to it, refuse `..` and symlinks that leave it, and keep the embedded assets' CSP
  and security headers; negative tests run with the switch on. Same origin, so
  the guard and the token handoff are unchanged and the Chrome tier tests the real path.
  `scripts/e2e.sh` runs both trees with separate reports until S.
- **Layout.** `src/shell/` (top bar, panels, rails, keyboard), `src/components/` (one file
  per v1.0 component, plus its fixture states), `src/pages/` (one folder per page type),
  `src/families/` (one result view per family), `src/api/` (carried client), `src/copy/`
  (the glossary as data), `src/gallery/`.
- **Tokens.** `tokens.css` is generated from the Paper tokens exported to a JSON file in
  the repo; a test fails if a component uses a colour that is not a token.
- **Copy.** Tooltip and label text come from `src/copy/glossary.ts`. B1 writes it once from
  `docs/plans/archive/mU-glossary.md`; from then on the `.ts` file is the only source and the
  Markdown glossary is kept as the design-phase record, not edited. A test fails on a
  tooltip whose term isn't in it.
- **Data.** Only the playground API (ADR 0041). Any new route a design needs (series data
  for charts, per-step outputs) is listed per slice and added to the host with its negative
  tests.
- **Charts.** Hand-written SVG. The measure chart draws each series as its size against
  its own scale: the 95th percentile of the absolute values over the rows that have one.
  When that is 0 (a flat series, or a single spike among zeros) the scale is the largest
  absolute value, and the key says "scaled to its largest"; a series of only zeros is drawn
  flat at 0 and says so. Signed measures (tone step) keep their sign in the raw numbers,
  the tooltip and the worst-spots list; rows with no value are gaps, never 0. 1× is the
  chosen reference percentile, not a claim that a value is normal. Unit tests: an all-zero
  series, one spike among zeros, a negative series, missing rows.
- **Money.** The allowance shows counted, with charged and held under it (counted =
  charged + held, as `spend::fold` computes them). Unresolved is shown beside them as an
  overlapping amount, never a third addend: the requests with no answer, both those still
  outstanding at their bound and those settled at their bound (`spend::reading`), so it
  can be larger than charged. ADR 0016's terms, glossary "Money". Unit tests: a finished
  call's charge; a running reservation partly settled; the existing case of charged 4,
  outstanding 3, unresolved 7; a reservation a dead process left, still held unchanged
  after the store is reopened, and outside the new allowance after the owner's reset
  (SPEC section 6 "After a crash": only the owner's reset clears it; nothing closes it);
  a balance the engine can only bound (`counted.exactly` false) shown as "at least".

## 6. Commands

B1 extends the guarded wrappers rather than adding bare npm calls: `scripts/ui.sh` gains
the `ui-next` tree (install with install scripts off, as ADR 0043 requires; typecheck;
Vitest under the thread guard, which the wrapper must add, since today it runs Vitest
without one; build), and `scripts/e2e.sh` gains the `ui-next` Chrome cases and the
screenshot cases. The npm scripts in `ui-next/package.json` delegate to these wrappers.
The dev loop is `vite build --watch` beside `play` with the debug switch (section 5).

## 7. Testing

Budgets are the Chrome tier's today, shared by both trees and the screenshot cases (one total per runner and shard, not one each), with both unit suites counted in the fast tier: one worker, no retries, 30 s a case, 240 s a run,
120 s a CI shard, and UI unit time counts toward the fast tier; the plan assigns each case
one viewport (1440 by default, 1280 and 1920 only for layout cases) and states any budget
change for the owner. Every command runs through the repository's guarded wrappers
(`scripts/ui.sh`, `scripts/e2e.sh`).

1. **Vitest:** logic and component states (form building, chart scaling, × its usual,
   panel rules, copy lookups).
2. **Playwright:** end-to-end against the fixture host (`scripts/e2e.sh`, fake segmenter,
   scripted fill and judge). No live provider call and no real spend; simulated paid actions
   keep their cost review, stale-handle refusal and spend accounting cases.
3. **Screenshots:** the gallery and each page type, Ubuntu only, baselines updated in the
   same pull request as the visual change.
4. **Keyboard and contrast** checks on every component; the existing contrast test is
   carried over.
5. **Parity and security:** the D6 map lists every old browser case and every old unit and
   security test (ADR 0043's markup restrictions, hostile text, the isolated report and
   record renderer with its link and image limits and sandboxed frame) with its replacement.
   S deletes nothing whose row is not green.

## 8. Boundaries

- Always: build only from approved frames and v1.0 components; plain words from the
  glossary; every slice lands with its tests; doc changes in the same pull request.
- Ask first: a new runtime dependency; a new API route that sends pictures anywhere; any
  change to the host's guard; a paid run in testing.
- Never: invent a component in code; change `ui/` except to fix a breakage; weaken the guard
  for the dev loop; put private paths, design-file links or secrets in the repo.

## 9. Documentation that changes

`SPEC.md` (sections 5 and 16: milestone U; section 7's "Where" column at S), ADR 0043
(fonts: Inter, Bricolage Grotesque, Roboto Slab, Geist Mono, with the font-source manifest,
hashes, `scripts/third-party-licences.sh` and the embedded asset list), ADR 0040's
words if the glossary adds any, a new ADR for D-03, `docs/guides/` for the playground,
ADR 0043's build row (fixed file names become hashed asset names, O1-35 and O1-67), the README's screenshots at S, `docs/carry-over.md` for any O1 finding not fixed (appendix C lists eight). The glossary (`docs/plans/archive/mU-glossary.md`) becomes `ui-next/src/copy/glossary.ts` in B1 and is kept as data from then on.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Design-first makes the first build slice start late | D0 first, then D1 in the order the slices need |
| The dev loop and the guard | Settle in the plan; test that a release build refuses a foreign Origin |
| Screenshot flakes | Ubuntu only, fonts bundled, animations off in tests |
| E changes descriptors under U | Forms are generated from descriptors; experimental families designed last |
| Parity gaps at switch-over | The parity table is a gate of S |

## 11. Open questions for the plan (not the owner)

- The exact debug switch that serves `ui-next/dist`, and its absence test in release builds.
- Each family's counts the engine must add for its answers (collected from D1's notes into B0).

## 12. What phase D produced (frozen 2026-12-07)

The design file holds these frames; each slice builds the ones named against it in
appendix B. Names are the frames' names in the design file.

| Area | Frames | Slice |
|---|---|---|
| The pattern (Remove at a place) | 01 form · 02 and 03 running · 03b stopped at fill · 04 done · 05a Use it › In whizbang · 05b Use it › In your app | B2, B3, B5 |
| Checking and measuring patterns | 06 and 06b check result · 07b measure a seam, one chart | B4 |
| Families (D1) | D1.1 Shaping masks (grow) · D1.1b the mask view, every state · D1.2 Making masks (select) · D1.3 Places (rect) · D1.4 and D1.4b Finding things (segment, labels) · D1.5 Painting (fill) · D1.6 Measuring (change_map) · D1.7 Seam bands (profile) · D1.8 Geometry and views (window) · D1.9 Checking and D1.10 Edit tasks (rules boards); each family has a rules board with one row per action | B2, B4 |
| Exceptions (D2) | D2.1 view on a panorama · D2.2 seam · D2.3 Remove and check, not checked · D2.4 Remove and check, checked (real paid runs) | B4 |
| Screens (D3, D3b) | D3.1 Home · D3.2 Kit · D3.3 History · D3.4 Report · D3.5 Models and where pictures go · D3.5b approving a recipient · D3.6 Bundles · D3.7 Compare two saved runs · D3.8 Replay of one run · D3.9 Chain replay · D3b.1 Saved examples · D3b.2 Tool page · D3b.3 and D3b.3b Quit | B6–B9 |
| States (D4) | Empty · loading · error with its action · lost connection · a paid run's cost review · not ready · not connected | every slice |
| Components (D5) | Components · dark · v1.0, frozen: every component above in its states; the gallery route copies it | B1 |
| Gaps found by D6 | D6.1 Search open · D6.2 Picking inputs, every state · D6.3 Models: remove, no key, allowance | B6, B2, B8 |

Decisions taken during phase D (owner, 2026-12-07):

- **Where pictures go is approved and revoked in the interface** (D3.5, D3.5b), saved to
  the config. This needs a host write route for the egress approval, with its negative
  tests (section 8 "ask first" is answered by this decision for this route only).
  A change takes effect for runs admitted after it is saved. A run already going keeps
  the policy it was admitted under, with every run it calls, as the engine's config
  snapshot does today (ADR 0015, "One snapshot of the config"); a revoke never cancels
  it. The approve/revoke dialog says so and names the runs going, if any. Tests: a
  preparation made before a revoke is prepared again and refused at Run; a run admitted
  before the revoke finishes under its own snapshot; a run admitted after it is refused
  before anything is sent.
  A recipient is its origin, its account and its upstreams together (SPEC section 10
  "Egress"; `egress::policy`): the same endpoint under another account, or forwarding to one
  more origin, is another recipient. The Approve… dialog shows all three, the account cut
  as the engine prints it, with the classes asked for. Its confirmation carries what was
  reviewed (the recipient, the classes and the config's digest); the route refuses a
  confirmation whose recipient, classes or config changed since, and the dialog asks for a
  fresh review. Negative tests (B0's route contract, B8's acceptance): two accounts at one
  origin, an upstream added after review, the config changed while the dialog is open.
  D3.5b's dialog gains the account and upstream lines in the build.
- **The loop task is titled "Remove and check".** The engine's title "Remove, checked" is
  renamed in `docs/reference/description.json`, the kit metadata, and the docs and tests
  that quote it; the action name `remove_checked` does not change.
- **The mask view** is one language on every mask page (D1.1b): a 30 % white veil and white
  edge inside, the rest dimmed; gold for added, red for taken away, cyan stripes for kept
  out; the outline traced at the mask's 0.5 boundary and drawn for display only.
- **Badge words** are fixed: DONE (tools), MEASURED (measures), HELD / NOT SURE / FAILED
  (checks), NOT CHECKED, ERROR, STOPPED BEFORE SENDING, RUNNING, CANCELLED, plus the
  UNVERIFIED and EXPERIMENTAL marks.

Engine items the frames need, for B0 (each found on a real run while designing):

| Item | Frame |
|---|---|
| Offline replay of a `remove_checked` run refuses ("needs judge … holds no backend that declares that model"), though offline replay reads no config | D3.8 |
| `remove_checked`'s step line says "nothing changed" when its fill changed 3.9 % of the picture | D2.4 |
| The heal-a-seam recipe stopped after `ramp` refuses to start without a filler it will never reach; a run should need only what it will run | D1.7 |
| `edge_similarity`'s two edge maps, already diagnostics (083b5e77), served to D1.6's evidence view through the diagnostics route; as output ports they stay gated (carry-over, O1-24) | D1.6 |
| `labels`: an unknown class name fails the whole run; report the unknown names and the closest known ones instead | D4 (error), D1.4b |
| Model downloads report progress (bytes of bytes) for the interface | D4 (not ready) |
| The counts a family's answer quotes and the engine doesn't print yet (select: found vs kept; tighten: the stroke's area against the mask's) | D1.2 |
| The rename "Remove, checked" → "Remove and check" | D2.3, D2.4 |
| A host route that approves and revokes an egress recipient | D3.5b |
| Preparation reads the dispatch policy: a backend that is installed and keyed but whose recipient or data class isn't approved is reported as not ready ("not approved to receive …"), per choice, before Run (O1-64). Tests: shown unavailable before Run; ready after Approve…, not ready again after a revoke; nothing passes the dispatch guard either way | D4 (not ready), D3.5b |


## Appendix A: every action's shape (generated)

`name:type`, `?` optional, `[min–max]` a list; results are what the run reports beside its
outputs. Recipes' `from_<step>` inputs and `until_<step>` outputs are its steps' resume and
stop points.

| action | kind | inputs | outputs | results |
|---|---|---|---|---|
| align | primitive | image:image, against:image | aligned:image? | measurements |
| apply | primitive | image:image, mask:mask | image:image, mask:mask |  |
| brief-compliance | recipe | images:image[1–None], from_details_images:image[0–32] | until_details_images:image[0–32] | verdict, findings |
| carry | primitive | mask:mask[1–64], crop:image, image:image | mask:mask[1–64] |  |
| change_map | primitive | frame:image, against:image | map:image | measurements |
| check | recipe | images:image[1–10], measured_images:image[0–32] |  | verdict, findings |
| close | primitive | mask:mask | mask:mask |  |
| cut | primitive | image:image | image:image, plan:plan |  |
| details | primitive | images:image[1–10] | images:image[0–32] | measurements |
| edge_similarity | primitive | frame:image, against:image |  | measurements |
| fan | primitive | image:image, line:location | band:band_profile |  |
| feather | primitive | mask:mask | mask:mask |  |
| fill | primitive | image:image, mask:mask | image:image, mask:mask |  |
| grow | primitive | mask:mask | mask:mask |  |
| inspect | primitive | mask:mask, image:image | overlay:image, widths:series | measurements |
| invert | primitive | mask:mask, image:image, crop:image? | mask:mask |  |
| labels | primitive | image:image | mask:mask[0–255] | measurements |
| line | primitive | image:image | location:location |  |
| mask_rect | recipe | image:image, from_rect_location:location? | mask:mask, until_rect_location:location? |  |
| measure | primitive | after:image, before:image?, mask:mask, line:location? | continuity:series?, tone_step_dl:series?, tone_step_dchroma:series?, tone_step_dhue:series?, transition:series?, texture_match:series? | measurements |
| paste | primitive | image:image, fill:image, mask:mask | image:image |  |
| plug | primitive | mask:mask | mask:mask |  |
| product-fidelity | recipe | images:image[1–None], from_details_images:image[0–32] | until_details_images:image[0–32] | verdict, findings |
| profile | primitive | band:band_profile | mask:mask |  |
| protect | recipe | image:image, mask:mask | mask:mask |  |
| put | primitive | image:image, canvas:image, plan:plan, mask:mask | image:image |  |
| ramp | primitive | image:image, mask:mask | mask:mask |  |
| rasterize | primitive | location:location, image:image | mask:mask |  |
| reality-checks | recipe | images:image[1–None], from_details_images:image[0–32] | until_details_images:image[0–32] | verdict, findings |
| rect | primitive | image:image | location:location |  |
| reference-consistency | recipe | images:image[1–None], from_details_images:image[0–32] | until_details_images:image[0–32] | verdict, findings |
| remove | recipe | image:image, location:location, protect:mask?, from_rasterize_mask:mask?, from_grow_mask:mask?, from_close_mask:mask?, from_plug_mask:mask?, from_subtract_mask:mask?, from_feather_mask:mask? | image:image, mask:mask, until_rasterize_mask:mask?, until_grow_mask:mask?, until_close_mask:mask?, until_plug_mask:mask?, until_subtract_mask:mask?, until_feather_mask:mask? |  |
| remove_checked | loop | image:image, protect:mask? | image:image, mask:mask | verdict, measurements, findings |
| remove_prompt | recipe | image:image, protect:mask?, from_segment_mask:mask[0–64], from_select_mask:mask?, from_grow_mask:mask?, from_close_mask:mask?, from_plug_mask:mask?, from_subtract_mask:mask?, from_feather_mask:mask? | image:image, mask:mask, until_segment_mask:mask[0–64], until_select_mask:mask?, until_grow_mask:mask?, until_close_mask:mask?, until_plug_mask:mask?, until_subtract_mask:mask?, until_feather_mask:mask? |  |
| render | primitive | mask:mask, image:image? | image:image |  |
| repair | recipe | image:image, stroke:location, from_tighten_mask:mask?, from_feather_mask:mask? | image:image, mask:mask, until_tighten_mask:mask?, until_feather_mask:mask? |  |
| repair_area | recipe | image:image, location:location, from_rasterize_mask:mask?, from_feather_mask:mask? | image:image, mask:mask, until_rasterize_mask:mask?, until_feather_mask:mask? |  |
| resize | primitive | image:image | resized:image |  |
| seam | recipe | image:image, from_cut_image:image?, from_cut_plan:plan?, from_line_location:location?, from_fan_band:band_profile?, from_band_mask:mask?, from_ramp_mask:mask?, from_apply_image:image?, from_apply_mask:mask?, from_fill_image:image?, from_fill_mask:mask? | image:image, mask:mask, until_cut_image:image?, until_cut_plan:plan?, until_line_location:location?, until_fan_band:band_profile?, until_band_mask:mask?, until_ramp_mask:mask?, until_apply_image:image?, until_apply_mask:mask?, until_fill_image:image?, until_fill_mask:mask? |  |
| segment | primitive | image:image | mask:mask[0–64] |  |
| select | primitive | mask:mask[1–64] | mask:mask | measurements |
| shrink | primitive | mask:mask | mask:mask |  |
| source-fidelity | recipe | images:image[1–None], from_details_images:image[0–32] | until_details_images:image[0–32] | verdict, findings |
| stroke | primitive | image:image | location:location |  |
| subtract | primitive | mask:mask, subtract:mask?, location:location? | mask:mask |  |
| tighten | primitive | stroke:location, image:image | mask:mask | measurements |
| unwindow | primitive | image:image, crop:image, mask:mask | image:image |  |
| view | primitive | image:image, also:image? | crops:image[1–2] | measurements |
| window | primitive | image:image, mask:mask | image:image, mask:mask |  |

## Appendix B: the capability map (D6)

Every kept playground promise of `SPEC.md` section 7, and every behaviour the old `ui/`
tests cover, mapped to the frame that designs it and the build slice that builds it.
S deletes nothing whose row is not green (spec section 7, item 5).

Frames are named as in the design file (section 12).
Short names: **01–05** = the Remove at a place flow (01 form, 02/03 running, 03b stopped at
fill, 04 done, 05a Use it · In whizbang, 05b Use it · In your app); **06** = check result;
**07b** = measure a seam, one chart; **D1.x / D2.x / D3.x / D3b.x / D4** as named in Paper;
**C1.0** = Components · dark · v1.0 (page Components).
**D6.1–D6.3** and **D4.07** = the frames drawn for the gaps this map found (this appendix, subsection 5).

### 1. SPEC.md section 7 · Playground

| # | Kept item | Frame | Slice |
|---|---|---|---|
| P1 | Run both tools: typed inputs incl. lists and artifact bindings | 01; D1.2 (list of masks); D1.9 (check inputs); D6.2 (list port, binding picker) | B2 |
| P2 | Drawing a location | D1.3 (box, stroke by brush, shift-click straight); 01 | B2 |
| P3 | Readiness per choice | D4.06 not ready; 01 filler field; D6.1 (needs setup in search) | B2 |
| P4 | Reviewing the bound cost before a paid run | D4.05 (fits / over); 01 run dock; D2.4 plan line | B2 |
| P5 | Progress, stop and reconnect | 02, 03 (Stop, what stopping still charges); D4.04 lost connection | B3 |
| P6 | Closing the tab doesn't cancel; reopening reconnects | D3.1 Continue; 02 | B3 |
| P7 | Before and after of a source and its result | 05a Swipe / Before / After / Mask; D1.1b; D1.6 | B4 |
| P8 | Send a result to another action; rerun into an independent draft; hand one tool's output to the other | 05a Use it popover (suggested first); D6.2 (the sent draft's "from" line) | B3 (Use it), B2 (draft) |
| P9 | Model installation from the interface | D3.5; D4.06 (download with progress, cancel); D6.3 (remove, busy) | B8 |
| P10 | History that survives a restart; evidence that survives a reopen | D3.3; D3.4; D1.6 (evidence pictures) | B7 |
| P11 | Reports shown in place, readable after restart; Squint's exported as a document | D3.4 (Export: page file / run bundle); C1.0 export menu | B7 |
| P12 | A saved run gives a usable command | D3.3 hover Copy command; 05b In your app | B7, B5 |
| P13 | Saved history owns a snapshot of its inputs | no visual: D3.4 shows the inputs the run kept | B7 |
| P14 | Quit and terminal shutdown cancel, account, release the store | D3b.3, D3b.3b | B9 |
| P15 | Comparisons between saved runs | D3.7 | B9 |
| P16 | Saved examples | D3b.1 (incl. replace-draft confirm) | B9 |
| P17 | Invocation bundles | D3.6 | B9 |
| P18 | Guided chain replay | D3.9 (mask view to restyle at build to D1.1b) | B9 |

### 2. SPEC.md section 7 · Rascal and Squint items the playground shows

| # | Item | Frame | Slice |
|---|---|---|---|
| R1 | The 7 Rascal tasks and 25 operations, segment, carry | D1.1–D1.10, D2.1–D2.4 by family (spec section 4) | B2, B4 |
| R2 | Artifact types Mask, Location, Image, BandProfile, Series, Plan | D1.1b (Mask); D1.3 (Location); D1.7 (BandProfile, Series chart); D1.8 (Plan); D6.2 binding picker offers each | B2, B4 |
| R3 | Mask export and import | C1.0 export menu; D6.2 (import a mask = drop on a mask field) | B4, B2 |
| R4 | Bounded check and retry, remove_checked | D2.3, D2.4 (attempts panel) | B4 |
| R5 | Replay from a journal; bundles | D3.8, D3.6, D3.9 | B9 |
| S1 | The judge: verdict, findings | 06; D2.4; D3.4 findings | B4 |
| S2 | The five use cases | D1.9 rules (each use case's inputs) | B2 |
| S3 | view, resize, align, change_map, edge_similarity | D1.6 rules + frame; D2.1 (view on a panorama) | B4 |
| S4 | Report viewer and export | D3.4 | B7 |
| S5 | Per-subject comparison, experimental | D1.9 rules; EXPERIMENTAL mark (C1.0) | B4 |
| X1 | Tool records (designed tool page) | D3b.2 | B9 |
| X2 | Panorama pictures (2:1 equirectangular) as inputs | D2.1, D2.2; D6.2 (Flat / 360° on upload) | B2 |

### 3. Old browser cases (`ui/e2e`, 62 cases) → replacement

One row per case. S deletes the old tree only when each row's replacement check keeps the
old case's assertions, not only its frame.

| Old case (file · title, shortened) | Frame | Slice |
|---|---|---|
| canvas · tall and wide pictures keep their shape at fit | 05a (size stated), D1.1b | B4 |
| chain · removal + check replays a step at a time, binds the new output | D3.9 | B9 |
| chain · stop leaves the chain; a reopened tab finds its runs | D3.9 (Stop the chain); D3.1 Continue | B9 |
| chain · (new) a link whose output count changed stops the chain: two recorded, three made; two recorded, one made; the refusal named on the step | D3.9; D4.03 | B9 |
| command · copy command makes the same call in a shell | D3.3 Copy command; 05b | B7 |
| command · a check sent from a removal carries its whole job | 05b; 05a send | B5 |
| compare · side by side, swipe, difference at one zoom | 05a view switcher | B4 |
| compare · two wide pictures fit side by side at one zoom | 05a; D1.6 | B4 |
| compare · pinned baseline vs attempt, pin survives reload | D3.7 (pin in the address) | B9 |
| connections · held pictures leave two connections free | none: transport rule | B1 |
| examples · saved example opens as a draft, after restart and after its run was deleted | D3b.1 | B9 |
| history · listed after a restart with result, cost, time | D3.3 | B7 |
| history · filters by kit, result and words | D3.3 | B7 |
| history · a finished run's evidence (steps, findings, places, picture sources) is the same after a restart | D3.4 report (persisted evidence) | B7 |
| home · a third kit shows on Home, the switcher and search | D3.1; D6.1 | B6 |
| home · lists pictures of a store filled from the command line | D3.1 Pictures | B6 |
| home · loads with the token, strips it, shows Home | none: shell rule | B1 |
| home · request without the token is refused, page says to run play again | D4.07 | B1 |
| home · loads nothing from any origin but its host | none: CSP | B1 |
| inputs · variadic port takes, orders, removes within its count | D6.2 list port | B2 |
| inputs · artifact port binds from the library and a drop | D6.2 | B2 |
| inputs · box and stroke become the location; click and drag become segment's query | D1.3; D1.4 | B2 |
| inputs · picture changed on disk after sending leaves the run | none: snapshot (P13) | B2 |
| inputs · a picture picked in search starts a task; its mask port lists the store | D6.1, D6.2 | B6, B2 |
| models · get with progress; a second get attaches | D4.06 download; D6.3 | B8 |
| models · cancel leaves the earlier install | D4.06 Cancel download | B8 |
| models · remove of a model in use answers busy | D6.3 | B8 |
| models · no key shown for a keyless backend, never a key in the page | D3.5 (keys never shown); D6.3 no-key row | B8 |
| models · reset needs the amount and the word reset | D6.3 allowance dialog | B8 |
| quit · cancels the run, record says cancelled, no open reservation, store free | D3b.3, D3b.3b | B9 |
| quit · a terminal interrupt does the same | D3b.3b | B9 |
| readiness · each choice: ready, no key, get with size; not-ready choice pickable, Run says what's missing | D4.06; 01 filler | B2 |
| readiness · a paid run shows each need | D4.05; 01 run dock | B2 |
| reconnect · reloaded page follows the running run | 02; D4.04 | B3 |
| reconnect · run from a closed tab ends completed; new tab finds it in Continue | D3.1 Continue | B3 |
| records · a task (record page) | D3b.2 | B9 |
| replay · reproduced; a changed one shows where it differs | D3.8 | B9 |
| report · a rascal result: steps, masks and cost in place, pictures decoded, styles applied | D3.4 | B7 |
| report · a squint result: verdict, findings and places on the picture | D3.4; D2.4 | B7 |
| report · both read the same after a restart | D3.4 | B7 |
| report · squint export is one offline document with its pictures | D3.4 Export menu | B7 |
| report · model and tool text with markup shows as text | none: security | B7 |
| report · the report frame cannot read the page | none: sandbox | B7 |
| run · rascal task from a picture and words to a result | 01–04 | B3 |
| run · squint task from two pictures and a brief to a verdict | 06; D1.9 | B3 |
| run · progress shows each step start and end | 02, 03 | B3 |
| run · running step list shows an attempt started | D2.4 attempts panel | B3 |
| run · each of the five use cases runs from its form | D1.9 rules | B2 |
| run · a value the field refuses keeps Run off; what runs is what's shown (O1-33) | 01 field error state (C1.0) | B2 |
| run · stop ends cancelled, nothing committed | 02/03 Stop; CANCELLED badge | B3 |
| run · a prompt that matches nothing says so plainly | D4.03 error with action | B3 |
| run · top bar says spent of the allowance, again after a paid run | top bar spend meter (all frames) | B1 |
| security · no-token cross-origin fetch refused | none: guard | B1 |
| security · token + other origin refused, page can't read it | none: guard | B1 |
| security · another host name resolving to loopback refused | none: guard | B1 |
| security · upload over the pixel limit refused, naming the limit | D6.2 (refusal on the picture field) | B2 |
| security · bundle words with markup show as text | D3.6 | B9 |
| send · send to squint opens check with source, edit and words | 05a Use it › Check this edit; D6.2 sent draft | B3 |
| send · back to the run returns to the sender | D6.2 sent draft's "from" line | B3 |
| send · run again opens a draft that doesn't touch the result | 05a Run again; D6.2 | B2 |
| send · a result's mask sent to another Rascal task binds as its mask, and that run's mask input has the sender's output identity | 05a Use it popover; D6.2 sent draft; 01 | B3 (runs the receiving task) |
| send · removal sent to check carries the loop's job | 05a; D2.4 | B3 |
| send · bundle this run imports into another playground | 05a side panel (Bundle this run); D3.6 | B9 |

### 4. Old unit tests (`ui/src`, by group) → replacement

Carried modules (spec decision 6: client, token, routes, preparer) keep their tests,
copied and cleaned in B1/B2. Everything else is rewritten against the v1.0 component.

| Old group (file) | What it guards | Frame | Slice |
|---|---|---|---|
| shell · the token (7) | token read, kept, stripped from the address | none | B1 (carried) |
| shell · the routes (3) | hash routes | none | B1 (carried) |
| shell · the keys (2) | ⌘K, ⌘↵, ⌘S, ⌘0–9 | top bar; 05a ⌘↵ | B1 |
| shell · the client, a run, uploads, the poll (17) | bearer header, refusal sentences, request ids, retries, two uploads at once, poll cadence | D4.03/.04 wording | B1 (carried) |
| markup (2) | no source writes raw markup | none | B1 |
| saved · a comparison (3) | addressed by baseline/attempt, what differs, pin kept | D3.7 | B9 |
| saved · the library (1) | picture named by its given name, else identity | D3.1 Pictures; D6.2 | B6 |
| saved · an example (2) | opens as a draft naming what fell back; gone task not opened | D3b.1 | B9 |
| app · the shell (14) | Home from hello, allowance freshness, empty states, token refused, Quit dialog keys and focus, address following | D3.1; D4.01; D4.07; D3b.3 | B1, B9 |
| bundles · bundles and chains (8) | size estimate then exact, chain links, step drafts | D3.6; D3.9 | B9 |
| bundles · a replay, the dialog (6) | outcome words, markup as text, live replay review, refused cost never starts | D3.8; D4.05 | B9 |
| format (6) | dollars, sizes, time, ids | glossary; C1.0 | B1 |
| contrast (6) | WCAG 4.5:1 on the dark theme | tokens | B1 (carried) |
| tokens (6) | every colour is a Paper token | tokens | B1 |
| form · the form (8) | field sending, list vs one identity, backend field, checking vs not ready, why Run is off, needs, drawn → location | 01; D1.2; D1.3; D4.06 | B2 |
| form · the step list (2) | step marks, attempt divider, gaps, failed step | 02; D2.4 | B3 |
| form · hello, review fixes (4) | kits from hello, long stroke thinned, seeded choices, resolved backend named | 01; D1.3 | B2 |
| preparer (4) | debounced prepare, stale answers dropped (O1-33) | none | B2 (carried) |
| client · artifact fetches, busy host, uploads, followed run | two at once, abort, Retry-After, backoff, poll cadence | none | B1 (carried) |
| client · the addresses a mounted picture holds | a picture's address held on screen is not revoked when the cache is full, until it is let go | none | B1 (carried) |
| client · a file's name as sent | the upload keeps the file's own name | D6.2 library names | B1 (carried) |
| navigation · kitTone | each kit's colour (Rascal copper, Squint volt) | top bar kit chip; D3.1 | B1 |
| isolated · markdown wrapper, isolated frame (10) | hostile text, links, pictures, sandbox | D3.4 (report) | B7 |
| drafts (2) | one draft per task; bad storage never throws | D3b.1 confirm; 05a | B2 |
| screens/home (7) | picture picked on Home lists tasks that take it; replace draft only on yes; missing picture | D3.1; D3b.1 confirm; D6.2 | B6 |
| screens/run (2) | steps, spend, stop; check tagged by verdict | 02; 06 | B3 |
| screens/workspace (27) | the outputs a binding picker offers (each named by what its run was asked), inputs from the task, prepare/Run gating, stale refusals, uploads, mask ports, history refresh, list ports, from-a-step | 01; D1.2; D6.2; D4.03 | B2 |
| screens/history (3) | runs with what was asked; bundle chain saved; report in the isolated frame | D3.3; D3.4 | B7 |
| components/navigation (15) | kit panel, Continue row, breadcrumb, kit switcher ⌘1–9, send menu, sent-from banner, search palette, top bar | D3.1; D3.2; 05a; D6.1; D6.2 | B1, B6 |
| components/inputs (25) | Button, TextField, NumberField, PictureField, ListField, DropTarget, ChoiceList, Segmented, BindingPicker | C1.0; 01; D6.2 | B1 (gallery), B2 |
| components/status (13) | Tag, StatusBar, VerdictCard, spend/allowance bars, CostTable, PlanBlock, StepList | C1.0 badges, cost dock, answer bars | B1 |
| components/pictures (12) | Canvas mapping/zoom/draw, Compare modes, HistoryRow, ModelRow | 05a; D1.3; D3.3; D3.5 | B1, B4 |
| result (14) | not-checked said once, verdict, measures, masks over their picture, every output labelled, send/run again/copy | D2.3; 06; D1.6; D1.1b; 05a | B4 |
| models (6) | models + keys, get/cancel/remove, allowance read-only and reset | D3.5; D4.06; D6.3 | B8 |

### 5. Gaps this map found, now drawn (2026-12-07)

| Gap | Frame | Covers |
|---|---|---|
| G1 | D6.1 Search open: tools first, then tasks, examples and pictures, each group its own lane | O1-10; home/search cases; navigation · SearchPalette |
| G2 | D6.2 Picking inputs, every state: picture field (empty, flat, 360°), import (panorama question, over 50 MP refused), library picker (names, "in Original"), a list field (count, order, remove, short of its least), an earlier run's output (drawn, told apart, read fresh), a draft from Send or Run again ("From … · Back to the run", "from the run" tags) | O1-07, 12, 13, 17, 19, 40, 52, 60, 73, 86; inputs and send cases |
| G3 | D6.3 Models: Remove refused while in use, a backend with no key, Change the allowance (amount + type "reset") | models cases |
| G4 | D4 state 07, Not connected: says to open the page from `whizbang play`'s link | home/app token cases |

Also fixed while drawing G2: Home (D3.1, and its copies in D3b.3 and D6.1) named an unnamed result by its hash; it now reads "brick-house-original, edited" (O1-13).

Rows marked "none" have no visual: they are rules tested in code (transport, guard, CSP,
sandbox, snapshots). Every row has a slice.

## Appendix C: the O1 finding map (D7)

Each O1 finding (from the mE follow-ups, 2026-11-30 to 12-06) → the frame that fixes it and
its slice, or a carry-over row. Frame short names as in the D6 map (appendix B).
**Fixed** = already fixed in the engine or old `ui/` and merged; the new app keeps the fix
(its test moves over per D6). **Carry** = not a UI problem; goes to `docs/carry-over.md`
with its owner milestone.

### Patterns

| Pattern | Fixed by | Slice |
|---|---|---|
| P-A Result doesn't show the tool's answer | answer bar on every family frame (D1.1–D1.10, 06, 07b) | B4 |
| P-B Errors look like results; forms don't catch what they could | D4.03 error with its action; field errors (C1.0) | B2, B3 |
| P-C Nothing visibly happens during a run | 02, 03 running states; D4.02 loading | B3 |
| P-D Navigation and starting points unclear | D3.1 Home, D3.2 kit, top bar, Continue | B6 |
| P-E Search: tools first, kinds distinct | D6.1 | B6 |
| P-F Developer material shown to users | D3b.2 tool page; 05b keeps code in "In your app" | B9, B5 |
| P-G Mask results not shown | D1.1b mask view, every state | B4 |
| P-H Result shows every input in order | D1.6 (frame + against); 06; D3.7 | B4 |

### Findings

| O1 | Finding (short) | Target | Slice |
|---|---|---|---|
| 01 | Home redesign | D3.1, D3.2 | B6 |
| 02 | No tool measurements on result or Report | D1.6; 07b; D3.4 | B4, B7 |
| 03 | Compare takes the first input as Before; measures need their own view | D1.6 | B4 |
| 04 | Every tool gets a command | Fixed (0900560a); 05b, D3.3 Copy command | B5 |
| 05 | History rows have no Copy command | D3.3 hover row | B7 |
| 06 | Form doesn't catch a known-bad input; failure looks like a result | D4.03; field error (C1.0) | B2 |
| 07 | Run again labels every slot "<run> · its picture" | D6.2 sent / run-again draft | B2 |
| 08 | Breadcrumb files align under Rascal | top bar kit chip (D1.6 under Squint) | B1 |
| 09 | Recipe purpose with "_" refused, blames the config | Carry: engine wording (E) | — |
| 10 | Search palette kinds look alike | D6.1 | B6 |
| 11 | Tool record page is the developer file | D3b.2 | B9 |
| 12 | Two-picture form: one large, one thumbnail | D1.6 form; D6.2 | B2 |
| 13 | Picture names show raw hashes | names everywhere (D3.3, D3.4); D6.2 library | B2, B7 |
| 14 | Plan box "held while running … free" unclear, price twice | 01 run dock; D4.05 | B2 |
| 15 | change_map shown alone, no number, no legend | D1.6 | B4 |
| 16 | Compare remembers its mode; diffs a picture against a map | D1.6 (no compare on a map); 05a | B4 |
| 17 | Canvas shows the previous run's result after Run again | 05a "Change anything above to run it again"; D6.2 | B2 |
| 18 | Known blind spot not shown with the result | D1.6 limits line; D3b.2 | B4 |
| 19 | Library picker: unnamed thumbnails; no "used in another slot" | D6.2 | B2 |
| 20 | edge_similarity can't run from a recipe file | Resolved through a direct CLI command (0900560a); running it from a recipe stays a limit (mE plan) | — |
| 21 | `whizbang try` prints a literal "\n", exits 0 on refusal | Fixed (0900560a) | — |
| 22 | Replace-draft confirm off-screen | D3b.1 inline confirm on the card | B9 |
| 23 | Runs named after their first input | D3.3 (named by task + what was asked) | B7 |
| 24 | Every measure returns a picture to confirm its number | Partly fixed (083b5e77: edge_similarity, change_map, align); the rest of the engine work is the existing carry-over row "Evidence pictures beyond their first pull request" (E). U builds the presentation: D1.6 evidence, Evidence and Measurements' final look | B4 |
| 25 | details has no record of its own | Carry: tool record (E) | — |
| 26 | details/check ask for raw job JSON | D1.9 rules (job built from pictures + use case) | B2 |
| 27 | Use-case tabs letter-wrap | D1.9 rule 6 (use case chosen from a list, never tabs in the form column) | B2 |
| 28 | details' defaults measure nothing; Detail free text | D1.9 rules (checkboxes by use case) | B2 |
| 29 | details' examples can't run without JSON | D3b.1 (examples open as complete drafts) | B9 |
| 30 | Several output pictures: only the first, unlabelled | Fixed (ca62019c); D1.6, 06 output strip | B4 |
| 31 | Mask results not shown | Fixed (ca62019c); D1.1b | B4 |
| 32 | No form shows the tool's mark | C1.0 UNVERIFIED / EXPERIMENTAL on forms; D3b.2 | B2 |
| 33 | Form runs the last good preparation | Fixed (11bc0951, 8a294adb); test carried (D6) | B2 |
| 34 | Results at fit stretch small ones; size never stated | 05a zoom + "1024 × 1024" | B4 |
| 35 | Browser keeps the old page after a rebuild | Build rule: hashed asset names (Vite) | B1 |
| 36 | Small masks smoothed when enlarged | D1.1b (hard pixels when enlarged, outline traced) | B4 |
| 37 | details' result shows nothing it measured | D1.6; 06 evidence | B4 |
| 38 | view offers yaw/pitch/fov for a flat photo | D1.8 view row ("a box, or yaw/pitch/field for a panorama"); D2.1 | B2 |
| 39 | Run disabled while preparing, nothing shows busy | 01 run dock "checking"; D4.02 | B2 |
| 40 | Forms keep last visit's pictures unannounced | drafts say so (D3.1 Continue · draft; D3b.1) | B2 |
| 41 | close at radius 6 makes a blob | Carry: value note in close's record | — |
| 42 | Result shows only the first input | P-H: D1.6, 06, D3.4 | B4 |
| 43 | Where is the description of the tool | D3b.2; form task intro (01) | B9, B2 |
| 44 | Feather blend hard edge and bands | Fixed (777f3974); D1.1b blend view | B4 |
| 45 | Before/after should open on Swipe; two tab rows | 05a (Swipe default, one row) | B4 |
| 46 | invert's core paints the photo white | D1.1b (30% veil, never opaque) | B4 |
| 47 | select sent one mask where it takes a list | Fixed (6ef8bcac); D1.2 | B2 |
| 48 | Feather width that adapts like fan | Carry: idea (owner, "later"), milestone 8 | — |
| 49 | Cut-out on black: transparency unclear | D1.5 rules (checkerboard for alpha) | B4 |
| 50 | inspect: only the overlay shown | D1.6 rule 2 (series as the 07b chart; counts in the facts) | B4 |
| 50a | inspect's look as the default mask view | D1.1b | B4 |
| 51 | A location result isn't drawn | D1.3 | B4 |
| 52 | Earlier-locations list loaded once a session | D6.2 binding picker (reads fresh) | B2 |
| 53 | Points typed as pixels; select's Exclude typed | D1.3 (draw); D1.2 (exclude drawn) | B2 |
| 54 | tighten's page doesn't show its stroke | D1.2 rule 2 ("a stroke as its path") | B4 |
| 55 | fan's band_profile drawn by nothing | D1.7 (band + chart) | B4 |
| 56 | profile works | No action (positive) | — |
| 57 | ramp looks identical to profile | D1.7 rules (ramp shows its tone step) | B4 |
| 58 | measure: 6 series + 40 numbers unreadable | 07b one chart, × its usual | B4 |
| 59 | carry: crop place not drawn; typed left/top | Result: D1.8 rule 1 (the part as a dashed outline on the whole picture), B4. Form: left/top are never typed. When the crop is bound from an earlier run that records where it was cut, the corner is read from that run and shown; otherwise the person drags the crop's outline into place on the whole picture (D1.3 handles) and the form sends left/top from it. Tests: the draft sends the right corner either way, and asks again when either picture changes, B2 | B2, B4 |
| 60 | No way to say a picture is a 360° panorama | D6.2 (Flat / 360° on upload) | B2 |
| 61 | cut canvas stretched | Fixed (74540640); test carried | B4 |
| 62 | No recipe removes "the thing I clicked" | Carry: new recipe (E); D1.4 click query is ready for it | — |
| 63 | No filler: Run greyed; no "stop before fill" | 01 "Stop before filling" checkbox; 03b | B2 |
| 64 | Egress-refused fill shown as "fal local · free"; readiness ignores egress | Readiness: B0's preparation item (section 12), shown in the form as not ready with Approve… (D4 not ready; D3.5b), B2. Result: D4.03 STOPPED BEFORE SENDING, B3 | B0, B2, B3, B8 |
| 65 | Bria on fal: connection failed, undiagnosable | Fixed (fc114aca; key replaced) | — |
| 66 | Swipe doesn't fill the canvas height | 05a swipe full height | B4 |
| 67 | Assets cached across builds | Build rule (as O1-35) | B1 |
| 68 | seam result: whole panorama, seam split at the edges | D2.2 (360 viewer at the seam + strip) | B4 |
| 69 | seam form says "Model"; masks on black | D2.2 ("Fill with"); D1.1b | B2, B4 |
| 70 | unwindow failed on an existing output | Fixed (fa66a2b0) | — |
| 71 | mask_rect Box is a bare text field | D1.3 (drawn box) | B2 |
| 72 | protect's core paints a white sheet | D1.1b | B4 |
| 73 | Stroke/Where shown as a hash | D1.3; D6.2 (earlier places as drawings) | B2 |
| 74 | remove_checked "Attempts 3" with no judge | D2.3 ("1 of 3 · enough"; not checked) | B4 |
| 75 | Bundle estimate 28.5 MB, writes 7.1 MB | D3.6 (exact size after); Carry: engine estimate | B9 |
| 76 | Box past the picture accepted silently | D1.3 rule 6 (a box past the edge is clipped to the picture, and the field says so) | B2 |
| 77 | Eval sets check doesn't hash pictures | Carry: eval tooling (E) | — |
| 78 | Top bar wraps at 1440 | top bar on every frame (fixed widths) | B1 |
| 79 | Keep out lists every mask, pushes the required field down | 01 Keep out collapsed, "optional" | B2 |
| 80 | Measurements: code names and raw floats | glossary names; 07b; D1.6 | B4 |
| 81 | Send to: 15 destinations interleaved | 05a Use it popover (Suggested first) | B3 |
| 82 | Report: cropped pictures, thin Asked, two Exports | D3.4 | B7 |
| 83 | Judge's place box far from the lantern | Carry: judge evidence placement (E) | — |
| 84 | Kit panel stretched; Squint has no examples | D3.1, D3.2; D4.01 empty examples | B6 |
| 85 | Layer chip floats apart; Compare opens a second tab row | 05a layer key + one view switcher | B4 |
| 86 | Earlier-locations list: broken thumbnails | D6.2 | B2 |
| 87 | Legends as grey prose or burned into images | D1.6 legend; 05a layer key | B4 |
| 88 | Verdict wording reads backwards | D2.4 answer bar; glossary (attempt) | B4 |
| 89 | Save picture disabled while a picture is on screen | 05a Save picture; C1.0 export menu | B4 |
| 90 | Errors: red jargon, no action | D4.03 | B3 |
| 91 | History rows: no outcome; thumbnails are inputs; crowded | D3.3 | B7 |
| 92 | Models: download "needs a sign-in" while READY; egress not shown | D3.5, D3.5b | B8 |
| 93 | Bundles: tiny drop target | D3.6 | B9 |

### Carry-over rows (for `docs/carry-over.md`)

| O1 | What | Owner |
|---|---|---|
| 09 | Refusal wording for a recipe purpose with "_" | E |
| 25 | A tool record for details (align + comparisons) | E |
| 41 | close's record: value note on radius vs outlines | E |
| 48 | Adaptive feather width (owner idea, later) | 8 |
| 62 | Remove what you click: segment(point) → shape → fill | E |
| 75 | Bundle size estimate (engine side) | 7 follow-up |
| 77 | Eval sets check hashes picture bytes; unsealed-set message | E |
| 83 | Judge's place box lands on the wrong region | E |

### Rule lines added (2026-12-07)

D1.3 Places rule 6: a box past the picture's edge is cut to it, and the field says so (O1-76).
D1.9 Checking rule 6: the use case is picked from a list, never tabs (O1-27).
O1-54 needed no new line: D1.2 rule 2 already draws "a stroke as its path".

Every O1-xx has a target.
