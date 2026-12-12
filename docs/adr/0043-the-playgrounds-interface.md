# 0043. The playground's interface: Preact and Vite, built and committed

Status: accepted; amended by plan mU, task B1a (2026-12-08): the page read from one
directory, in a debug build alone ("How it ships"); and by plan mU, task B1b (2026-12-08):
the new tree beside the old one, its fonts, its token export, its hashed names and its
tests ("The new tree"); and by plan mU, task B1c-1 (2026-12-08): the colours at an alpha, the
pages that register themselves, the gallery's build test and the screenshot cases ("The
shell and the gallery").
Date: 2026-11-21
Spec: section 3 ("The playground"), section 10 ("Two HTTP surfaces"), section 12 (`ui/`),
section 13 (the fast tier's UI type checks and unit tests, the slow tier's Chrome end to
end), section 14 (`ci`); plan `docs/plans/archive/m5-the-playground.md`, "Choices this plan makes"
and task U1, which names this record ADR 0042. That number was taken by milestone E's
"Submission v2" before this one was written, so this record is 0043.

## Context

Milestone 5 gives whizbang its third door, the playground: a page in Chrome served by the
`whizbang` process over loopback (ADR 0041, the host). The page has seven screens and about
thirty components, drawn in the Paper file "whizbang playground" in light and dark. The
spec does not choose a front-end stack, say how an interface ships inside the one binary,
or where a Chrome tier runs inside the budgets of section 13. Whizbang's users install one
archive and need nothing else: no Node, no package manager, no network at run time. A user
of the page must load nothing from anywhere but the host, whose content security policy
says `default-src 'self'`.

## Decision

**The stack.**

| Need | Choice |
|---|---|
| Components a designer can move to Storybook later | Preact function components, each in its own file under `ui/src/components/`, taking props only: no request and no application state. Their styles are one sheet, `ui/src/components/components.css`, a section a component |
| Tokens | `ui/src/tokens.css`: CSS custom properties by the Paper file's names (`--color-panel`, `--text-md`, `--radius-md`), at its exact values; dark under `:root`, light under `[data-theme="light"]`. The page is dark only (`<html data-theme="dark">`); the light set is kept so light can return. The few colours the Paper components use as literal values (the ink on a filled tag, a mark's label, a shadow) are named tokens too, in both sets |
| Type checks and unit tests (fast tier) | `tsc --noEmit` and Vitest under `happy-dom`, comparing text and attributes, never pixels |
| Chrome end to end (slow tier) | Playwright's runner driving the Google Chrome installed on the machine (`channel: "chrome"`); no browser is downloaded |
| Build | Vite, to fixed names (`index.html`, `app.js`, `app.css`, `fonts/…`), no source maps, no hash in a name |
| Fonts | Geist, Geist Mono and Bricolage Grotesque (SIL Open Font License 1.1), the Latin subset of the weights used, as WOFF2 files under `ui/public/fonts/`, served by the host. Nothing is loaded from a font service |

The packages are those the owner approved and no other: `preact` (MIT), which ships in the
bundle; and, for development only, `vite`, `typescript`, `vitest`, `happy-dom`,
`@preact/preset-vite` and `@playwright/test`. `ui/package-lock.json` pins every package
and what each brings, all from npm's registry; `npm ci` installs them, with no install
script run and no browser downloaded. `marked`, also approved, is not added here: task W3
adds it, with the one wrapper that may turn a tool's record into markup, and a unit test
(`ui/src/markup.test.ts`) fails until that wrapper is allowed by name. Node is pinned in `scripts/tool-versions.txt` (26, the
long-term release current when this was written, by its exact version), checked by `just
setup`, and set up in CI by `actions/setup-node` pinned to a commit. Node's own types,
which the tests use to read the sources, come with Vitest's and happy-dom's dependencies
and are not a package of their own.

**How it ships.** `ui/dist/` is committed. `just ui-build` writes it; `just ui-check` (in
`just check`) builds it again into a scratch folder and fails when the two differ, and
fails when `crates/whizbang-serve/src/play/assets.rs`, which embeds each file with
`include_bytes!`, does not list exactly the files of `ui/dist/`. So `cargo build`, the
release build and the archive need no Node; the archive still holds five files; and the
bytes that ship are the bytes that were reviewed and scanned. The licences of what the
bundle holds, Preact's and the fonts', are committed under `ui/licences/` with a
list, `ui/licences/list.tsv`, that `scripts/third-party-licences.sh` writes into the
archive's `THIRD-PARTY-LICENSES.md` and holds to `ui/package.json`, `ui/package-lock.json`
and the font files; each font file's source (the npm package and version it was taken
from) is in the list, and its SHA-256 in `ui/licences/fonts.sha256`, which the script
checks.

**The page from a directory, in a debug build alone** (plan mU, task B1a, "The page-dir
switch, and its absence from release builds"). Until milestone U's switch-over, the new
interface (`ui-next/`) was not embedded; it was served by the host itself, same origin, so
the guard and the token's handoff were the ones that ship. The switch is still there (see the
switch-over amendment below). `whizbang play --page-dir <DIR>`
and the fixture host's `--page-dir` serve the page from one directory, named by its
absolute path, in place of the embedded list. The option, its code
(`crates/whizbang-serve/src/play/page_dir.rs`) and its one dependency, `rustix` (the owner's
choice of 2026-12-07: safe `openat`, `fstat` and open flags, so `unsafe_code` stays
forbidden), exist only in a build with the cargo feature `page-dir` and with
`debug_assertions`: the feature is off by default, the tests and `scripts/e2e.sh` turn it
on, and `scripts/release-build.sh` names no feature. The directory is opened once as a
handle; each request's path is refused before anything is opened when a part is empty,
`.` or `..` or it holds `\`, a NUL or `%`, and is then opened part by part from that
handle with `O_NOFOLLOW` (the last part also `O_NONBLOCK`), so no symbolic link is followed
at any depth; only a regular file of a listed extension, at most 16 MiB, is read, from its
handle. The answer carries the embedded page's headers. The binary that ships is held to
the switch's absence by `scripts/release-absent.sh` (its help does not name the option,
the option is refused as an unexpected argument, and its host refuses another site's
Origin and a call without the token), in `just smoke`, in `scripts/package.sh` before an
archive is written, and in the local leg of a release before anything is spent; and by
`scripts/check-features.sh`, which refuses a shipped binary built with `page-dir` or
linking `rustix`. The dev loop was `vite build --watch` into `ui-next/dist` beside a debug
`whizbang play --page-dir <absolute path of ui-next/dist>`; since the switch-over it is the
same on `ui/dist`.

**The token.** The page reads the launch token from `#k=`, keeps it in the tab's session
storage and takes it out of the address bar at once; it does the same for a `#k=` that a
hash change brings, and takes out of the bar any hash that begins with `#k=`, a token or
not. Session storage lasts for a reload of the same tab and ends with the tab: each tab
`whizbang play` opens carries its own `#k=`, and no other tab or later launch reads it. The
page acts on nothing else in its address: a route only chooses a screen.

**The brand.** The wordmark, the mark, the emblem and the crew illustration are the owner's
art and arrive with task W3 (plan m5, open question 3). Until then the components
`Wordmark` and `BrandArt` set the word in the display face and leave an empty frame; each
takes the art's address when it is committed under `ui/public/brand/`.

**The tests.** The unit tests hold every component in each of its states; that text a run
hands the page (`<img onerror>` in a reason) is shown as those characters; that the tokens
are the Paper file's values and that no source but `tokens.css` writes a colour (in CSS, a
style object or an SVG attribute); that no source writes markup (`innerHTML` and its
kin); and that each text and ground the components use is at least 4.5 to 1 in the dark
theme, with a test that fails when the styles give text a colour no checked pair covers. Their
seconds count under the fast tier's one limit of 300 (`scripts/timing.sh`). The Chrome
cases run in `ui/e2e/` against the fixture host (`crates/whizbang/examples/play_fixture.rs`),
one worker, no retry, 30 seconds a case, the whole run held to 180 seconds of test time by
`scripts/e2e.sh`, in the CI jobs `e2e (macos-15)` and `e2e (ubuntu-22.04)` beside the
others, so the fast tier's 300 seconds are untouched.

**Amended 2026-11-22, by the owner's decision at the end of milestone 5.** The Chrome tier
is held to 240 seconds of test time in all, raised from the 180 above. Since the live fixes
of milestone 5 (#282) CI runs it in two shards on each runner, the jobs
`e2e (<runner>, shard <k>)`, and each shard is held to 120 seconds of its own test time, half
of the 240 (until now 90, half of the 180): the macOS shard 1 had come to 88.9 seconds of its
90. A local `just e2e` runs every case, held to the 240.

**The new tree** (plan mU, task B1b; spec `docs/plans/archive/mU-playground-redesign.md`, section
5). Until milestone U's switch-over the new interface was built beside the old one, in
`ui-next/`, with the same packages at the same versions (its own `package.json` and
`package-lock.json`) and nothing of it embedded or shipped. This table and the two
paragraphs after it record the two trees as they were then; the switch-over amendment
below says what replaced them, and `ui-next/` and the old tree are gone.

| Need | Choice |
|---|---|
| Tokens | The design file's tokens, exported once as JSON to `ui-next/tokens/paper.json` (colours, sizes and font names; no path or link, and nothing else of the design file enters the repository). `ui-next/scripts/tokens.mjs` writes `ui-next/src/tokens.css` from it: each colour's dark value under `:root`, the light one under `[data-theme="light"]`, every other token once. `scripts/ui.sh check next` fails on a `tokens.css` that is not what the export gives, and a unit test fails on a colour written anywhere but the tokens |
| Fonts | Inter (400, 500, 600, 700), Geist Mono (400, 500) and Bricolage Grotesque (800), under the SIL Open Font License 1.1, and Roboto Slab (700, the wordmark), under Apache-2.0: the Latin subset of the weights the frames use, as WOFF2 files under `ui-next/public/fonts/`, each taken from its `@fontsource` package at 5.3.0. Their source, licence and files are in `ui-next/licences/list.tsv` and their SHA-256 in `ui-next/licences/fonts.sha256`, which `scripts/third-party-licences.sh` holds the files to as it does the old tree's; a font may be under the SIL Open Font License or a licence `deny.toml` allows. None of them shipped until the switch-over |
| Build | Vite to `ui-next/dist/`, not committed: every asset the build made had a hashed name, and `index.html` none (findings O1-35 and O1-67); fonts kept their names. The mode `gallery` wrote `target/ui-next-gallery/`, the only build that might hold the gallery, for the screenshot cases. The dev loop was `vite build --watch` beside a debug `whizbang play --page-dir` |
| Copy | `ui-next/src/copy/glossary.ts` (now `ui/src/copy/glossary.ts`), written once from `docs/plans/archive/mU-glossary.md`, was and is the only source of tooltip and label words; the Markdown stays as the design phase's record |
| Unit tests | Vitest under `scripts/thread-guard.sh`, forked, at most two workers; logic in Node's environment, a component's test in happy-dom. The new tree's tests together were held to 20 seconds by `scripts/ui.sh check next`, and counted in the fast tier's part `fast` with the old tree's, each tree once (`target/ui-check-ran`, `scripts/timing.sh`) |
| Chrome tier | `scripts/e2e.sh` ran the old tree's cases that no file of `scripts/e2e-retired/` retired, then the new tree's (`ui-next/e2e/`), whose two Playwright projects each started a fixture host with `--page-dir` on their build; the two trees' test time was summed and held to the tier's 240 seconds, 120 a shard. `scripts/e2e.sh --old-all` ran the old tree's every case alone, before a release candidate and before the switch-over; `scripts/ui.sh check ui --all` did the same for the old unit groups a retirement file left out |

The carried modules (the API client, the launch token, the hash routes, the form preparer
and the number formats) were copies of the old tree's, cleaned, with their tests. The old
unit groups they replaced were retired by `scripts/e2e-retired/b1b.tsv`, but the preparer's,
which task B2a retired; so were four old Chrome cases (the guard's three and the page's
origins), while the token's case waited for Home (B6). `scripts/e2e-retired/owners.tsv` said
which task might retire each old case and unit group. Both files went at the switch-over.

**The shell and the gallery** (plan mU, task B1c-1; written of `ui-next/`, whose paths are
`ui/` since the switch-over, and of `scripts/ui.sh check next`, now `scripts/ui.sh check`). The
colours the frames draw as a token at an alpha of its own (a badge's wash, a card's hairline
edge) are listed in
`ui-next/tokens/derived.json`, each a token of the export and two hexadecimal digits of alpha;
`ui-next/scripts/tokens.mjs` writes them in both themes beside the export's, the tokens test
holds each to its token, and the contrast test lays each over the ground it sits on. A page
registers itself: each `ui-next/src/pages/<page>/route.ts` exports its entry (the routes it
takes, its link, its view in one column or three), gathered by `import.meta.glob`, so no task
edits a shared list. The gallery (`#/components`) is loaded only when `__GALLERY__` is set,
in the gallery build; `scripts/ui.sh check next` builds the production tree before its unit
tests and names it to them (`WHIZBANG_UI_NEXT_DIST`), and a test fails when that build holds
the gallery's route, module or words (`WHIZBANG_UI_DIST` since the switch-over). The shell's
Chrome cases read the gallery build's page of three columns (`#/components/shell`); the
screenshot cases (`ui-next/e2e/gallery*.spec.ts`) run on Linux alone, where their baselines are made, and their baselines are committed with
the change they show.

**The switch-over** (plan mU, task S, 2026-12-10). The new interface replaced the old one in
one pull request: `ui-next/` became `ui/`, the old tree and its tests went (the Chrome cases
that held each old case are listed in that pull request), and with them `scripts/e2e-retired/`,
`--old-all` and the two-tree check. Where this table says otherwise, it replaces the tables
above and the new tree's.

| Need | Choice |
|---|---|
| Fonts | Inter, Geist Mono, Bricolage Grotesque and Roboto Slab, as the new tree's row above says, now under `ui/public/fonts/` and listed in `ui/licences/`; they ship. Geist went with the old tree |
| Build | Vite to `ui/dist/`, committed again, since the binary embeds it: every asset the build makes is named by a hash of its bytes (`assets/<name>-<hash>.js`, `.css`), `index.html` and the fonts and brand files keep their names. `scripts/ui.sh build` writes `ui/dist/` and the host's list of what it embeds, `crates/whizbang-serve/src/play/assets.rs`, between its two marks, each file with its type; `scripts/ui.sh check` fails when either is not what a fresh build writes, or when the list names a file `ui/dist/` does not hold or misses one it does. The gallery build goes to `target/ui-gallery/`, never to `ui/dist/` |
| Cache | The host serves `index.html` with `Cache-Control: no-cache`, so a page always asks for the build it is part of, and a file under `assets/` with `public, max-age=31536000, immutable`, since its name changes with its bytes; every other answer, and every file a debug build serves from `--page-dir`, `no-store` as before (`assets::cache_control`) |
| Page folder | `--page-dir` stays, in a debug build compiled with the feature `page-dir` alone, for the dev loop and the screenshot cases; a release never has it |
| Unit tests | Held to 20 seconds by `scripts/ui.sh check`, counted once in the fast tier's part `fast` |
| Chrome tier | `scripts/e2e.sh` builds the fixture host and the gallery build, and runs `ui/e2e/` in two Playwright projects: `page`, against the page the fixture host embeds, and `gallery`, the shell's cases and the screenshot cases (Linux alone), against the gallery build by `--page-dir`. Held to 240 seconds, 120 a shard, on both runners again; a run past the limit fails |

## Consequences

- Every machine that runs `just check` needs the pinned Node, and npm's registry is an
  origin that CI and developers fetch from. A user of the binary needs neither.
- A change under `ui/` is not done until `ui/dist/` is built again and committed with it;
  the check says so.
- The bundle may trip the clean-room scan by chance, being minified; then the offending
  package is replaced or the word kept out by the build, and the owner is told.
- The light theme's tokens, as the Paper file holds them, leave fourteen pairs of text and
  ground under 4.5 to 1 (pass and volt on white among them). The contrast test records
  each by name, fails on a new one, and fails when one is fixed and left on the list; the
  design settles them before light is shown.
- Reversing this is reverting the pull request of task U1: `ui/` and the `e2e` jobs go,
  and `just check` loses `ui-check`. Reversing the switch-over is reverting its pull
  request, which brings the old tree back whole.

## Alternatives

- **TypeScript with no framework.** Seven screens and thirty stateful components would
  grow a framework of their own.
- **React.** About ten times Preact's size, for nothing this needs.
- **Svelte or Lit.** A compiler or custom elements are one more thing to learn and to move
  to Storybook.
- **A CSS framework.** The tokens already are the system.
- **Building the bundle in `cargo build`** (a build script calling npm). Every build, the
  release's among them, would need Node and the network.
- **WebKit or Firefox in the Chrome tier.** Chrome is the only supported browser (section 3).
- **Fonts from a font service.** The page's policy allows its own host only.
