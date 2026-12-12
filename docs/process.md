# How the work is run: the detail behind AGENTS.md

`AGENTS.md` holds the rules every agent needs. This file holds the detail that only some
tasks need. Do not read it whole: `AGENTS.md`, "Read more, when", names the section a task
needs, and a brief may name one.

## Commands in full

Read this when you run a command that the short table in `AGENTS.md` does not explain, or
when you change the justfile, CI or a script that a command runs.

| Command | When |
|---|---|
| `just setup` | On a fresh clone (`AGENTS.md`): checks the pinned tools (`scripts/tool-versions.txt`), naming the install command for any that is missing. Node is one of them: `just check` builds and tests the playground's interface (`ui/`) with it, and installs that interface's packages from npm's registry with `npm ci`. Google Chrome is needed for `just e2e`. A user of the binary needs neither. `.claude/settings.local.json` is ignored by git, and `just check` fails on a tracked one |
| `scripts/worktree.sh add <slug>` | At the start of a task: fetches `origin/main` and makes the worktree `../whizbang-<slug>` on a new branch `<slug>`. `remove <slug>` takes both away once the branch is merged into `origin/main`, and refuses otherwise; `list` shows the worktrees |
| `just test-only <which tests>` | One crate's tests or one test, as in `just test-only -p whizbang-core watch::`: the only way to run some of the tests. It runs them under `scripts/thread-guard.sh`, and takes `-p <crate>` or `--package <crate>`, `--lib`, `--test <name>`, `-E <filter>`, `--no-capture`, `--no-fail-fast` and filter words; anything else is refused before anything runs (`scripts/test-only.sh`). Heavy |
| `just scan` | Before every push: the secrets scan and the clean-room scan, over the working tree |
| `just scan-range <base> <head>` | Before a merge: the same two scans and the attribution check over every commit in `base..head`: the files each added or changed, its paths and its message |
| `scripts/heavy.sh <label> <command...>` | Around any heavy command: one runs at a time on a machine, the next waits. The command runs under `scripts/thread-guard.sh` |
| `just check` | By hand, when the whole of the local check is wanted on this machine (CI runs its parts on every pull request): format check, lint, the crate graph, licences and sources, the syntax of every script under `scripts/`, the script tests this branch's change can reach, the generated reference against a fresh copy, the fast tests in CI's two parts with seconds per suite (`just timing-fast`, then `just timing-sweeps`), then the pack's Python tests. The script tests run all when the branch (its commits since the merge-base with `origin/main`, and the working tree) changes a path one of them reads: `scripts/`, the `justfile`, `.github/`, `.config/`, any `.claude/` or `.mcp.json`, `clippy.toml`, `deny.toml`, `AGENTS.md`, `CLAUDE.md`, `SPEC.md`, the workspace's or a crate's `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`, a crate's `build.rs`, `.gitignore`, `pack/`, `deploy/`, `docs/`, `tools/` or `ui/`. Any other change (a crate's sources) runs only the ten that read the crates' sources or every tracked file; no change runs none. One line says which ran and why; `WHIZBANG_SCRIPT_TESTS=1 just check` runs them all (`scripts/script-tests-local.sh`). CI runs every script test on every push (`just ci` runs `check-full`, which is `check` with all of them). The fast tests' limits: one test 30 seconds (`.config/nextest.toml`); each of the two parts 300 seconds of test time, here and on every CI runner, the owner's decisions of 2026-11-17 (the hosted macOS runner), 2026-11-19 (everywhere else, until then 180) and 2026-11-24 (here in CI's two parts, until then the whole at once) (`scripts/timing.sh`, `SPEC.md` section 13) |
| `just test-pack` | The pack's Python tests (`pack/tests/`) alone: with the Python `pack/.python-version` pins, found by `uv` offline, through `scripts/thread-guard.sh`; the runner ends itself at 60 seconds (`scripts/test-pack.sh`). Where that Python is missing it fails and names the one command that installs it, from GitHub's releases only |
| `just docs` | After changing what `whizbang describe` reports (the description type, an action, the version): rewrites `docs/reference/`; commit the result, because `just check` fails on a stale copy |
| `scripts/tool-record.sh view` | After changing what `view` gives: writes the record's example images and measurements again (`docs/reference/tools/view.md`), and keeps its times unless one moved by more than a third or something else between the marks changed; commit the result, because the fast tests fail on stale images or measurements. A change in the times alone on a busy machine is discarded and the script run again. Heavy |
| `scripts/tool-record.sh grow` | After changing what `grow` gives: the same for its record (`docs/reference/tools/grow.md`), whose images and measurements the fast tests of `whizbang-rascal` hold. Heavy |
| `just ui-build` | After changing anything under `ui/` but `ui/e2e/`: writes the playground's built interface, `ui/dist/`, whose files the build names by a hash of their bytes, and the host's list of them (`crates/whizbang-serve/src/play/assets.rs`), with the Node that `scripts/tool-versions.txt` pins and the packages `ui/package-lock.json` pins (`npm ci` installs them when missing); commit both with the sources, because the binary embeds them and `just check` fails on a stale copy (`scripts/ui.sh`, ADR 0043) |
| `just ui-check` | Part of `just check`: the interface's type check, its `tokens.css` against the token export, its unit tests (at most 20 seconds), `ui/dist/` against a fresh build, and the host's list of the files it embeds against `ui/dist/`, as `just ui-build` writes it. The unit tests' seconds count in the fast tests' part `fast`, once, under its limit (`scripts/timing.sh`) |
| `just e2e` | By hand when a change to `ui/` or the playground's host needs the Chrome cases before CI runs them: builds the fixture host (`crates/whizbang/examples/play_fixture.rs`) and the gallery build, and runs the Chrome cases of `ui/e2e/` against the page the fixture host embeds (the screenshot cases against the gallery build, through a debug build's `--page-dir`), in the Google Chrome installed on the machine, one worker, no retry, held to 240 seconds of test time (`scripts/e2e.sh`; the owner's limit, raised from 180 on 2026-11-22). CI runs it in two shards on each runner, the jobs `e2e (<runner>, shard <k>)`, each shard held to 120 seconds, half of the 240, so the whole tier stays within it; the screenshot cases run on Linux alone, where their baselines are made. Heavy |
| `just ui-baselines --from-ci [<pr or run id>]` | After a change that moves the interface's screenshots, the usual way: push, and CI's Linux e2e fails on each picture that moved or is new and keeps what it drew as the artifact `ui-baselines-<runner>-shard-<k>`. This downloads the pictures of the newest run of the checkout's commit (or of the pull request, whose head must be that commit, or of the run named by its id), from the jobs that failed in its latest attempt, writes them into `ui/e2e/*-snapshots/` and lists each, new or changed. Look at each before you commit it; it commits nothing, and CI accepts nothing by itself (`scripts/ui-baselines/ci.sh`). Not heavy |
| `just ui-baselines [--changed]` | The fallback, with no CI run: writes `ui/e2e/*-snapshots/*.png` as CI's Ubuntu runner draws them, in Docker on x86-64, in the image of `scripts/ui-baselines/Dockerfile` (Ubuntu 22.04 with its DejaVu fonts, the Google Chrome CI's Ubuntu runner reported, the pinned Node, Playwright and toolchain), from the working tree's files, byte for byte what CI draws; commit what it changed with the change, and CI compares against it in the same run, with no second run for the pictures. `--changed` writes only those that no longer match; `--check` writes nothing and compares as CI does. Its build in the Docker volume (the target folder `/cache/target-hashed`) dates each copied file by its hash against the tree it last built in full, under a lock, and keeps no record after a build that failed, so a changed source is rebuilt and no `touch` is needed (`scripts/ui-baselines/mtimes.sh`). When CI's runner moves to another Chrome (its log says `e2e: Google Chrome <version>`), the Dockerfile's version moves with it (`scripts/ui-baselines.sh`). Heavy |
| `just scan-range-secrets <base> <head>` | The range scan without the clean-room scan: what CI runs over the commits of a pull request (with the base branch's copy of the scan), and of a push to `main` |
| `just ci` | What a push to `main` runs, on both runners: `check-full` (`check` with every script test, whatever changed), advisories, a smoke of the release binary, the example that must not compile, the secrets scan, and the release archive made and installed (`just package`, `just install-check`) |
| `just ci-without-scripts`, `just ci-release`, `just ci-scripts`, `just timing-sweeps` | Never by hand: four of the five parts of `just ci` as CI runs them, in jobs side by side on each runner, because the script tests alone take a runner five to twelve minutes, the release build took the macOS job past its limit, and with every fast test in it that job's test time came to 225 to 271 seconds of its 300. `check (macos-15)` and `check (ubuntu-22.04)` run the first, everything but the script tests, the release build and the sweeps (`just timing-fast`, the first part of the fast tests); `release (macos-15)` and `release (ubuntu-22.04)` run the second, the smoke of the release binary, the example that must not compile, the secrets scan of the tree, and then the release archive of that runner made and installed (`just package`, `just install-check`); `scripts (macos-15, shard 1)`, `scripts (macos-15, shard 2)`, `scripts (ubuntu-22.04, shard 1)` and `scripts (ubuntu-22.04, shard 2)` run the third, the script tests, in two shards on each runner (`WHIZBANG_SCRIPT_SHARD`; `just test-scripts` here runs them all); `e2e (macos-15, shard 1)`, `e2e (macos-15, shard 2)`, `e2e (ubuntu-22.04, shard 1)` and `e2e (ubuntu-22.04, shard 2)` run the fourth, `just e2e`, the Chrome tier, in two shards on each runner (`WHIZBANG_E2E_SHARD`), the macOS shards the old tree's cases alone; `sweeps (macos-15)` and `sweeps (ubuntu-22.04)` run the fifth, `just timing-sweeps`, the rest of the fast tests (the test group `crash-sweeps` and squint's check of every use case, named once in `scripts/timing.sh`), under the same 300 seconds. The job `secrets` runs the secrets scan and the attribution check over every commit, on the Linux runner, beside them. The first job, `changes`, plans which of the others run and where (`scripts/ci-plan.sh`, the owner's decisions of 2026-12-09, kept by the switch-over, task S, on 2026-12-10): a push to `main`, or a run by hand, runs all fifteen; a pull request runs the script tests and the release archive on `ubuntu-22.04` alone, and when it changes nothing but docs (under `docs/` or a top-level Markdown file that nothing those jobs run names) it runs no `check`, `sweeps`, `release` or `e2e`, and when it changes nothing but the interface's sources (under `ui/` but its `dist/`, packages, licences and `public/`) it runs none of those but `e2e` on both runners and `scripts` on Linux, and the job `ui`, the interface's own checks (`scripts/ui.sh check`), in place of `check`. When in doubt it runs everything. The aggregate `ci`, which needs every job and is the one check the protection of `main` requires, passes when `changes` and `secrets` succeeded and every other job succeeded where the plan gave it runners and did not run where it gave none. `just check` runs both parts of the fast tests, one after the other; `just timing` runs every fast test at once, by hand. `scripts/tests/test-ci-jobs.sh` holds the parts to `just ci`, and `scripts/tests/test-ci-plan.sh` the plan |
| `just package` | Never needed before a commit; CI's `release` job runs it on each runner, and the `prerelease` workflow builds a candidate with it: the release archive of this machine's target, `whizbang-<version>-<target>.tar.gz`, and its line of `SHA256SUMS`, in `target/package`. The archive holds five files: the binary, `LICENSE`, `THIRD-PARTY-LICENSES.md`, `COPYRIGHT-library.html` and `README.md`, which is the install guide. The binary is built by `scripts/release-build.sh`, as `just smoke` builds it, with the builder's folders written under fixed names; the script refuses a checkout with tracked changes, a binary of another version or commit, a binary that holds a path of the machine that built it, and on Linux one that needs more than Ubuntu 22.04 has (`scripts/package.sh`). Heavy |
| `just install-check` | After `just package`: the bootstrap of what a user must have (the pinned `uv` and the pinned Python, which is downloaded from GitHub's releases) into a fresh folder, then the archive installed as the install guide says and shown to run, in an empty home with a cleared environment and no Rust toolchain on its path; it contacts nothing (`scripts/install-prereqs.sh`, `scripts/install-check.sh`). CI's `release` job runs it on each runner, and the `prerelease` workflow on a candidate's archive |
| `scripts/tag-version.sh <tag>` | To read a release tag: a candidate tag `v<version>-rc.<n>` or a version tag `v<version>`. The base version is what a binary says of itself; the candidate number is kept apart and is in no binary. The two release workflows, the local leg and the release gate all read a tag through it |
| `scripts/prerelease-local.sh [--no-attach] <candidate tag> <folder>` | The orchestrator only, on the owner's Mac, never in CI, once the `prerelease` workflow has made a candidate: the local leg. From a new clean checkout of the tag it runs the model tests, after `setup`; with the candidate's own downloaded archive, in a new store with the decision cache off, it runs `setup` with the extra, a mask on SAM 3, one fill, one check by a judge of each provider and the loop with its check required. `setup` comes first and replaces the pack in the models directory with the one the candidate carries, so the model tests and every later check load a model with the candidate's pack. It writes the receipt `prerelease-receipt/1` and attaches it to the candidate when every check passed; `--no-attach` as its first argument attaches nothing, and a candidate that holds a receipt already stops the leg before anything is spent. It needs `WHIZBANG_ENV_FILE` and `WHIZBANG_MODELS_DIR`, and spends well under one US dollar. Heavy |
| `scripts/release-gate.sh <version tag> <folder>` | Never by hand: the `release` workflow runs it on a version tag before anything is published. It refuses unless the tag's commit has a candidate that is the latest of its version, whose `prerelease` run succeeded, and whose receipt is read whole by its schema with every required check passed and every digest that of the candidate's bytes (`scripts/receipt-check.sh`, `scripts/prerelease-receipt.jq`). `scripts/release-publish.sh` then publishes the candidate's own files; nothing is built again |
| `just compile-fail` | After changing `Ledger`, `MadeName` or the example on `Ledger` that must not compile: the example is compiled against the core, must fail with the one error it is there for and no other, and must compile without the line that causes it (`scripts/compile-fail.sh`). Heavy |
| `just test-scripts-slow` | After changing `.config/nextest.toml` or `scripts/timing.sh`: about 40 seconds; a 31-second test really fails by timeout (CI runs that part as `just test-timeout`) |
| `just search-canary` | When a scan test fails once and passes on a rerun: 30 seconds of the scan's search against its known output (CI runs it on macOS) |
| `scripts/thread-guard.sh <command...>` | Around anything else that runs tests: it kills the command when one process holds more than 300 threads, or when it can no longer count them |
| `just test-models` | The model tier, on a machine with the model installed, never in CI: SAM 3 answering a phrase on the Mac's GPU through the binary's wiring (`crates/whizbang/tests/it/model_tier.rs`). It refuses unless `WHIZBANG_MODELS_DIR` names the models directory that holds `sam3` and the pack `whizbang setup --extra torch` installed, and its tests need `tiny` and `eomt-ade20k` installed there too; it runs under the heavy lock, the thread guard at 200 and `scripts/memory-watch.sh` (`scripts/test-models.sh`). `WHIZBANG_THREAD_LIMIT=200 scripts/heavy.sh model-evidence scripts/model-evidence.sh` runs it three times and writes `docs/results/m1c-local-pack.md` and its numbers; the fast tests fail on a record that is not of the tree's adapter, lock and fixture. When a change moves the sources a record names, `--candidate` as the first argument of either script measures the staged tree instead, exported from the index (`scripts/candidate.sh`): the record names that tree and is committed with exactly those sources. Heavy |
| `scripts/test-models.sh parity-remote` | The orchestrator's, in plan m6's live round (task L1), never in CI: SAM 3's parity fixtures asked three times of a GPU host through the kind `remote` (`crates/whizbang/tests/it/remote_parity.rs`), each answer held to ADR 0027's tolerance and to `cuda`. It refuses unless `WHIZBANG_REMOTE_CONFIG` names, by an absolute path, a config whose segment is of the kind `remote` (`WHIZBANG_REMOTE_ENV_FILE` the env file of its token); no other selection names it, a release's local leg among them (`scripts/tests/test-models-selection.sh`). It spends. Heavy |
| `scripts/gpu-host.sh deploy\|weights\|probe\|down\|lock` | The orchestrator's alone, on the owner's Mac, never a builder's and never in CI; it asks first. Modal's deployment of SAM 3 (`deploy/modal/sam3_host.py`, `docs/guides/gpu-host.md`): `deploy` from a clean checkout of a named commit, only when the app is stopped with no container left or was never deployed, and only when the deployment's limits of one attempt add up to the config's `host_limit_s`; `weights` copies SAM 3's verified installation into the host's volume; `probe` is `whizbang backends status --probe`; `down` stops the app and waits until no container of it is left; `lock` writes the host's lock again from pypi.org. It reads no env file and never Modal's token file. Held with Modal faked by `scripts/tests/test-gpu-host.sh`. `deploy`, `weights` and a call through the host spend |
| `scripts/memory-watch.sh <command...>` | Around anything that loads a real model, beside the thread guard: it kills the command when it and everything it started hold more than 24 GiB resident, and reports the peaks it saw and any process the command left running |

## Heavy commands and tests

Read this when you run a command and are not sure it is heavy, or write a test that starts
threads, processes or the real binary.

These are heavy: `just check`, `just ci`, `just ci-without-scripts`, `just ci-release`, `just e2e`, `just ui-baselines` (but `--from-ci`), `just test`, `just test-only`, `just test-models`, `just timing`, `just timing-fast`, `just timing-sweeps`,
`just clippy`, `just docs`, `just docs-check`, `just smoke`, `just package`, `just compile-fail`,
`just test-scripts-slow`, `scripts/tool-record.sh`, `scripts/prerelease-local.sh`, and
any `cargo` command that builds or tests. When another agent may be building on the machine,
each goes through the lock, as in `scripts/heavy.sh check just check`. The scans,
`just test-scripts` and one script test alone are not heavy.

Tests are never run by a bare `cargo test` or `cargo nextest run`: only by `just check`,
`just test`, `just test-only`, or a command through `scripts/heavy.sh` or
`scripts/thread-guard.sh`. The guard catches a process whose threads grow over about a third
of a second; it cannot stop a loop that makes them faster than that, which is what the rule
on threads below is for.

- **Threads and processes.** A test that made threads until the system refused one took a
  machine down, twice. A test makes a thread only through `whizbang_testkit::threads`, which
  holds a process to 64 of them (`just check` refuses any other way), and no test, probe or
  script holds more than 200 live threads in one process. Every loop that starts a thread, a
  run or a process has a number written in it and waits for each child. Nothing is ever run
  to find out how many a system allows. A thread that cannot be made is shown with
  `Engine::with_spawn`, never by using them up.
- **Starting the real binary in a test.** Only as
  `whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"))`, written whole: it
  gives the binary a cleared environment and a temporary home, removed with the command,
  so no test reads or writes a real home. Add arguments, variables of the test's own and
  input to what it returns; ask it for the home (`home()`); keep it until the binary has
  been waited for; never clear or remove a variable of it. `just check` refuses any other
  way, and a test beside it that reads the environment it runs in or takes from the
  command's (`scripts/check-binary-start.sh`, whose top says what it cannot catch).
- **The committed bundle is read by every later build.** `fixtures/bundle/remove-then-check.tar`
  was written once by plan m7's task B1, and `runs_bundle::the_committed_fixture_reads` holds
  each build to read it: a change of the bundle's format or of the run record keeps reading
  it. The file is never written again to make a test pass.

## Rules for scripts, script tests and the reference

Read this when you add or change a script, a script test, an action's name or purpose, or a
file under `docs/reference/`.

An action's name and purpose are printed in the reference as they are, so `just docs` refuses
any that could be read as markup. A name is a lower-case letter, then lower-case letters,
digits, `_` or `-`, 64 characters at most. A purpose is one line of at most 200 characters
that starts with a letter, does not end with a space, and holds only ASCII letters, digits,
spaces and `. , ; : ' " ( ) / % + -`, with no `://` and no `www.`. No two actions share a name.
The rule is at the top of `scripts/docs.sh`, and is held a second time in
`crates/whizbang-core/src/contract/text.rs`, where an action's descriptor is made, so an
action that breaks it cannot be registered; one table of cases
(`scripts/tests/fixtures/names-and-purposes.tsv`) is run against both. `docs/reference/` holds the two generated files
and `tools/` only; `just check` fails on any other file there that git does not ignore.

Every script test file (`scripts/tests/test-*.sh`, and each part under `scripts/tests/scan/`)
ends with the line `finished`. The bash that ships with macOS can exit 0 from a script that
stopped half-way, so a test passes only when that line ran. A script that sets an `EXIT` trap
copies the first lines and the trap of `scripts/scan.sh`; `scripts/tests/test-syntax.sh` holds
it to that.

## Permissions and the tests on the rules

Read this when you change `.claude/settings.json`, a file under `.claude/`, the justfile, a
script an allowed command runs, `AGENTS.md`, this file, or a test that holds them.

`.claude/settings.json` lists commands an agent may run without a prompt: the local `just`
recipes and a few scripts by their exact text, and some read-only `git` and `gh` commands.
These rules reduce prompts. They are not the boundary. The boundary is branch protection on
`main`, the pre-push hook and CI. Anyone who can edit the justfile or a script changes what
an allowed command runs, so a change to either is reviewed as code. A `gh` command that
names another repository by `-R`, `--repo` or an address asks first, but one that hides the
flag in a bundle of short flags, such as `-cR`, is not caught. The list is repeated in
`scripts/tests/test-rules.sh`, and `just check` fails when the two differ. The same test holds
each subagent file to the keys `name`, `description` and `tools`, with its exact list of
tools, and each skill to one `SKILL.md` whose frontmatter is `name` and `description` only: a
skill grants nothing. It refuses any other file in a folder named `.claude`, at any depth: no
commands, no hooks, no settings further down. `scripts/worktree.sh` is not on the list, so it
asks first. So does one script test (`bash scripts/tests/<name>.sh`), and any allowed
command with something in front of it, such as an `export` and `&&`: a rule matches the
exact text. One crate's tests, or one test, run without a prompt as
`just test-only -p <crate>`. That rule ends in a `*`, so what the recipe takes is a closed
set, held in `scripts/test-only.sh`. Any other argument is refused before anything runs,
because nextest's own arguments can name a program to run (a config with a runner in it, a
manifest elsewhere). That is why
`WHIZBANG_WORDLIST` is set where it lasts (`AGENTS.md`, "On a fresh clone"), not at the front of each
command. The local settings file that may hold it is never committed.

The tests on `AGENTS.md`, this file, the subagent files and the skills are a tripwire, not a proof. They
hold some phrases. They also hold to exact lists every line in which one of a set of words
and command forms appears: those for a forced push, for the git hooks and ways past them,
for the owner's private list and its variable, and for merging through the API. The set
is at the top of that part of `scripts/tests/test-skills.sh`. A sentence on those
subjects that uses none of the words, and any sentence on another subject, passes
unseen. Lines that say who merges are held the same way.
Three more things are held: everything between the heading **Never** under "Boundaries"
in `AGENTS.md` and the next heading, line for line; the review rule for plans under
"Plans, the spec and decisions" here, as running words; and two sentences of the `kickoff`
skill, the one about a refused push to the end of its step. When a line trips the exact lists, the message names the word and says what to
do. Every change to these files is read in full by the reviewer and by the orchestrator.

## Plans, the spec and decisions

Read this when you write or review a plan, a brief, an ADR, a change to `SPEC.md`, a task
that deletes old code, or a new gate.

**Reviewing plans and the spec.**

- A new milestone plan, or a change to the spec that changes what will be built (scope,
  architecture, what a milestone holds), is reviewed before building starts: at least two
  rounds by the independent reviewing model, with every blocker and major finding fixed
  and the outcome of each round recorded in the plan. After that, building starts without
  waiting for the owner, who is told what was decided. The owner gave this rule on
  2026-11-11; until then each plan waited for the owner's approval.
- The independent reviewing model is a model from a different provider than the one that
  wrote the text, chosen by the owner, and run through its command-line tool in a
  read-only mode.
- That rule replaces nothing in `SPEC.md` section 15. What section 15 keeps for the owner,
  what it says to ask first, and what it says never to do all stand as written, whatever
  the reviews said. A change to section 15 itself is the owner's.
- An edit to the spec that changes no scope, architecture, boundary or milestone content,
  a matter of wording or accuracy that brings the spec in line with what a reviewed pull
  request did, is reviewed with that pull request. Any other change to the spec gets the
  two rounds first.

**ADRs.** An ADR (`docs/adr/`) is written only for a decision that is expensive to reverse:
a stored format, the public API, egress or the network, cost and money, security. UI
layout, wording and test mechanics are recorded in the pull request's description, not in
an ADR.

**Plans.** A plan for work that touches only the interface is a task list of at most about
3,000 words. A plan for work that touches egress, cost or a stored format keeps whatever
detail it needs.

**Briefs.** The orchestrator gives each task a brief of one page. The brief links the
owner's decisions that apply to the task (the plan's section, the ADR, the carry-over row,
by path and heading) rather than paraphrasing them, and names any section of this file or
any archived plan the task needs.

**Tasks side by side.** Two tasks run at the same time only when they touch different
files. Tasks that share a component run one after the other. `gh pr diff <n> --name-only`
lists the files an open pull request changes.

**Deleting old code.** A task that deletes old code first lists every feature the old code
had and where each one lives in the new code, or that it was dropped and by whose
decision. That inventory goes in the pull request.

**New gates.** A new gate (a limit, a check, a ledger, a scan) lands with a note, in the
pull request and beside the gate in the code or the script, saying what failure it catches.
A gate of speed or process that has caught nothing real after one milestone is removed or
made a warning, unless it is exempt. Exempt gates are never quarantined, and never removed
or weakened by this rule:

- Safety gates: secrets, the clean-room scan, egress, cost, cancellation and attribution.
- Gates an owner decision set, which change only with the owner: the fast tests' and the
  Chrome tier's time limits (the owner's decisions; warnings since the owner's decision of
  2026-12-10), the thread guard and its caps, the heavy lock, the checks of sealed sets,
  the isolation of the binary started in a test, and the git hooks.

A flaky test that guards an exempt gate is fixed, not quarantined.

## Working with the owner

Read this when you are the orchestrator, or when a brief tells you to ask the owner
something.

- Short status lines: what is running, what finished, what needs them.
- One question at a time, with a recommendation. Explain mechanism, cost and trade-offs
  once, then recommend.
- When blocked on something only the owner can do, give the exact command.

Checking a claim about a provider or a model, and not inventing work, apply to every agent:
they are in `AGENTS.md`, "Roles and flow".

## Gotchas in scripts, setup and releases

Read this when you write a shell script, change what `just setup` installs, change a
release workflow, or a push is refused.

- **macOS ships bash 3.2.** There is no `mapfile` and no associative array; scripts here run
  under it. With an `EXIT` trap set, a script that has a syntax error prints the error and
  exits 0, so check a changed script with `bash -n`.
- **`pipefail` and `grep`.** A `grep` that finds nothing exits 1 and fails the pipeline.
  Where no match is a valid answer, end that pipeline with `|| true`.
- **`pipefail` and `grep -q`.** After a pipe, `grep -q` stops at its first match; the
  command before it can be killed while still writing, and the pipeline then fails though
  there was a match. It happened on the Linux runner only. Send the output to `/dev/null`
  instead.
- **The pre-push hook fails closed.** Without `WHIZBANG_WORDLIST` set in the shell you push
  from, the push is refused. That is intended; set the variable, do not bypass the hook.
- **A refused push.** The secrets scan names what it found as `<commit>:<path>:<line>`;
  the clean-room scan prints a count and names nothing. The commits that hold the material
  come off the branch before the next push: those the secrets scan named, or, after a
  clean-room refusal, every commit not yet on origin. They stay in the local repository
  until git collects them and are never brought back. A real key is reported to the owner
  at once and rotated. `kickoff` step 9 has the commands.
- **A version bump needs `just docs`.** The description carries the crate version, so the
  committed reference goes stale and `just check` fails until it is regenerated.
- **The two release workflows run on tags only.** `prerelease` runs on a candidate tag
  and `release` on a version tag (`.github/workflows/`); neither runs on a branch or a
  pull request, so a change to either is seen to work only when the orchestrator tags a
  candidate. Their shape is held by `scripts/tests/test-release-workflows.sh`. What
  may not reach a hosted runner is in `AGENTS.md`, "Secrets and private data".
- **The scan and a missing `.env`.** Every mode of the scan but the check of one commit
  message refuses when a `.env` is there and cannot be read, and when it is run outside a
  repository.
- **Text already on a pull request is seen by no scan.** The builder, the reviewer and the
  orchestrator each read a title and body against the rules before opening or editing one.
- **CI cannot run the clean-room scan,** because the word list never leaves the owner's
  machine. A green CI says nothing about it; only the local scans do.
- **A worktree on a branch cut before a change to the hooks** runs that branch's older hook.
- **`just setup` is run only from a working tree that has `scripts/hook-dispatch.sh`,** and
  again after any change to that file: `scripts/worktree.sh add` refuses while the installed
  copies differ from it. The setup of a branch cut before that file puts the old setting
  back for every worktree of the clone, and a push from another folder then runs no hook.
  Setup replaces whatever is at `pre-commit`, `commit-msg` and `pre-push` in the
  repository's hooks folder, a hook of your own included, and says so.
- **Linux CI catches timing races that macOS misses.** Tests wait on events, never on sleeps.
