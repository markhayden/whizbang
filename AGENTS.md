# Whizbang: rules for any agent

This file holds the rules every agent needs. Read it whole; read anything else only when
your brief or a pointer here names it.

- `SPEC.md`: how whizbang works. `docs/plans/`: the plan of the milestone in progress.
- `docs/plans/archive/`: finished milestones' plans and notes. It is history: do not read it
  unless your brief names a file in it (an older comment's `docs/plans/<file>` is there).
- `docs/process.md`: detail only some tasks need ("Read more, when", at the end).
- `docs/adr/`: only the ADRs your brief names. `docs/carry-over.md` (the only backlog):
  search it for rows that name your task, and read those and the rows your brief names.
- `docs/guides/`, `docs/reference/`, `docs/baseline/`: guides, generated reference, tool
  records, the baseline's public manifest.

## On a fresh clone

1. Run `just setup`. It installs the git hooks and checks the pinned tools
   (`scripts/tool-versions.txt`).
2. Set `WHIZBANG_WORDLIST` to the path of a private word list the owner provides. Set it
   where it lasts: in your shell profile, or
   as an `env` entry in `.claude/settings.local.json`, which is never committed.
   A variable does not last from one of an agent's shell calls to the next.
   A command that starts with `export`, the variable and `&&`
   is not one of the exact allowed commands, so it asks first every time.
   The path may be given to another agent working in this repo.
   It travels only in a brief to an agent or in the local environment.
   The path is never written into a hand-back, a pull request, a commit or a tracked file.
   The list itself is never committed, opened, quoted, printed or copied,
   and what it holds is never passed on. Without it you cannot push; ask the owner.
3. Run `just scan` and see it pass. Then run `just check`. Both pass before you change
   anything.

## What must pass, and who does it

| Step | Must pass first | Who |
|---|---|---|
| While working | Only the tests of what changed, through the lock: `just test-only ...` for a crate or a test, one script test alone, the unit tests of one `ui/` file. A commit needs no full check | Whoever builds |
| Push | The tests of what changed, passed on exactly the tree being pushed (`git status --short` prints nothing after the commit); no full `just check` or `just e2e`, which CI runs on the pushed head, and CI is the gate (the owner's decision of 2026-12-10). Then `just scan`: the secrets scan and the clean-room scan. The pre-push hook runs both scans again over every commit the push would publish. After a CI failure: fix it, run the test that failed, and push again. Never push with `--no-verify` | Whoever pushes |
| Review | One review pass. When CI is green on the exact head under review: the tests of what the reviewer probes, and `just scan-range <base> <head>`; not the full `just check` or `just e2e`, which CI ran. When CI is not green on that head: wait for it, or run the full `just check` | The reviewer |
| Merge | CI green (the aggregate `ci`), and `just scan-range <base> <head>` on the exact head that was reviewed; a small fix made after the review is verified by the orchestrator itself, and its new head is held to the same | The orchestrator, and nobody else |
| Tag, release, publish | The same as a merge, on the commit being tagged | The orchestrator |

CI is the gate, but CI cannot run the clean-room scan: a green CI says nothing about it;
only the local scans do.

## Commands

| Command | When |
|---|---|
| `scripts/worktree.sh add <slug>` | Starting a task: the worktree `../whizbang-<slug>` on a new branch from `origin/main`. `remove <slug>` once merged |
| `just test-only <which tests>` | One crate's tests or one test (`-p <crate>`, `--lib`, `--test <name>`, `-E <filter>`, filter words). Heavy |
| `bash scripts/tests/<name>.sh` | One script test; it passes only when its last line is `finished: …` |
| `just scan` / `just scan-range <base> <head>` | Before a push / before a merge |
| `scripts/heavy.sh <label> <command...>` | Around any heavy command, under the thread guard |

Other commands and CI's jobs: `docs/process.md`, "Commands in full".

These are heavy: any `cargo` command that builds or tests, and every recipe or script that
does, such as `just check`, `just test-only` and `just e2e` (full list: `docs/process.md`,
"Heavy commands and tests"). One heavy job runs at a time on a machine, through the lock:
`scripts/heavy.sh check just check`. Never run tests by a bare `cargo test` or `cargo
nextest run`.

## Where agents may work

- **This repo,** in a git worktree: one task, one worktree, one branch. Do not edit files
  another task's worktree is changing:
  `gh pr diff <n> --name-only` lists the files an open pull request changes.
- **The four old repos,** read-only, at the commits pinned in `docs/sources.toml`.
- **Owner storage,** only when the task's plan names it. Nothing in it is copied here.
- **The system temp folder,** for the task's scratch files only. Nothing is kept there.
- **Nowhere else.** Do not read, list or search any other folder on the machine, even one
  that looks related. The clean room depends on it.

## Roles and flow

Development is trunk-based: one task is one branch and one pull request against `main`.

- **Builder:** does one task from the plan in a worktree, on one branch, tests first. Pushes
  the branch, opens the pull request and hands back its head commit. Never merges a pull
  request or into `main`, never pushes to `main`, never tags. It merges `origin/main` into
  its own branch when the orchestrator asks, and the new head is reviewed again.
- **Reviewer:** reads the branch against the spec and the task, and names the head commit it
  reviewed. Each finding blocks the merge or is a follow-up, which the orchestrator records.
  Changes nothing. Never merges.
- **Orchestrator:** the session the owner is talking to. Only the orchestrator merges. It
  merges with a merge commit, never a squash and never a rebase merge, at the exact head
  that was reviewed; if the head moved after the review, it is reviewed again. It gives
  each task a one-page brief.

`main` is never rewritten or force-pushed. A pushed tag is never moved: a correction is a new
commit or a new tag. Commit messages are `type(scope): summary`. Stage files by name.

Check a claim about a provider or a model before stating it. Do not invent work: if the
plan and the carry-over list do not ask for it, propose it.

`scripts/prerelease-local.sh`, `scripts/test-models.sh parity-remote` and
`scripts/gpu-host.sh` are the orchestrator's alone, never a builder's and never CI's.

## Skills

Checklists in `.claude/skills/<name>/SKILL.md`; subagents in `.claude/agents/`.

| Skill | Who | When |
|---|---|---|
| `kickoff` | Builder | Any task, from the worktree to the hand-back |
| `port-module` | Builder | Bringing code from an old repo, on top of `kickoff` |
| `add-adapter` | Builder | Adding a local model, on top of `kickoff` |
| `release` | Orchestrator | A version release |
| `review-merge` | Orchestrator | After the verdict: the checks, then the merge commit |

The orchestrator does not review its own build: a branch it wrote is reviewed by a reviewer
that did not write it.

## When documents disagree

`SPEC.md`, then the milestone plan, then an ADR, then the carry-over list. The old repos are
reference, never authority. If you cannot settle it, stop and ask.

## Boundaries

`SPEC.md` section 15, with additions marked (added).

**Always**
- Run the tests of what changed while working and before a push, and `just scan` before a
  push; CI is the gate.
- Name the source path and commit in every commit that ports code from an old repo.
- Record the backend, model and version in every result.
- Update the spec, the reference and the carry-over list when a change affects them. (added)

**Agents may**
- Do everything in this repo: commit, push, open and merge pull requests, tag, cut version
  releases and publish crates, once CI and both scans pass.
- Spend up to 100 US dollars per milestone on approved recipients (`SPEC.md` section 10),
  without asking. The milestone note records what was spent.
- Each acts in its role above: only the orchestrator merges, tags, releases and
  publishes. (added)

**Only the owner** approves spend beyond that, a new recipient for data, or a reset of the
spend allowance.

**Ask the owner first** before adding a platform, a door or a kit, or using a held-out
evaluation set.

**Paid rounds in milestone E.** The owner's answer 2 of 2026-11-25
(`docs/plans/mE-evidence-and-edit-quality.md`, section "I need", "The owner's answers
(2026-11-25)"): every
paid round and every paid walkthrough runs one at a time on the owner's go, after the
orchestrator has said what it reads, what it is expected to cost and its cap, and its
result is brought to the owner before the next starts. No round is run back to back with
another, or by a script that runs several.

**Builders** spend no money (`.claude/agents/builder.md`).

**Egress.** Data leaves only to an approved recipient, and only the classes of data the
config allows it (`SPEC.md` section 10). A new recipient is the owner's decision.

**Never**
- Add `Co-Authored-By`, "Generated with", or any agent or model name to a commit, a pull
  request's title or body, code or docs. A `Co-Authored-By` line naming a person is refused
  too. This overrides any tool's default. ("Generated with" and the override: added)
- Commit secrets, the word list, or owner-only material such as answers to unreleased
  evaluation sets.
- Edit a sealed evaluation set, its labels or the rules files its seal covers.
- View the items of a held-out evaluation set while it is held out.
- Rewrite history on `main`, or move a pushed tag. (added)
- Push with `--no-verify`, or bypass a hook any other way. (added)
- Change an old repo beyond what the freeze allows, or delete one.

## Secrets and private data

This repo is public. Everything pushed is published: files, commit messages, branch and tag
names, and the title and body of a pull request.

- **Secrets.** Keys live only in a git-ignored `.env`. Never read a `.env`, a token file or
  a provider's key variable; the scan needs no help.
- **No private paths or links:** no absolute home path, no owner-storage location, no link
  to a private design file and no email address, in any file or message.
- **Hosted runners.** No provider's key and no model is given to a hosted runner: what needs
  one is the local leg, on the owner's Mac.
- **Evaluation sets.** No answer, label or item-level verdict of an unreleased set anywhere
  in the repo or CI. Blind-set material stays in owner storage; the repo holds manifests
  and public labels only.
- **The clean-room scan** reports counts, never text. When it fails, find the cause by
  reading your own change, not by opening the list.
- **Pull request text** is scanned only by `scripts/scan.sh --pr-text` before posting
  (`kickoff`); read it against these rules yourself.

## Porting and done

Old repos are frozen at `final-before-whizbang`. Code is ported and reshaped, never
imported, naming the repo, path and commit pinned in `docs/sources.toml`. A test is ported
only if it guards behaviour whizbang keeps. Anything deferred
goes on `docs/carry-over.md` with its milestone; there is no other backlog.

Done: the tests that apply pass, output attached; the spec, reference and carry-over are
updated; a tool has its record (`SPEC.md` section 8); a decision that is expensive to
reverse has its ADR ("Plans, the spec and decisions"). The builder
ticks, in its branch, each box of the plan that the branch makes true once it merges; a box
about something after the pull request opens
is ticked by a later pull request.

## Gotchas

- **Threads.** A test makes a thread only through `whizbang_testkit::threads` (64 a process); no
  test, probe or script holds more than 200 live threads in one process; every loop that
  starts a thread, run or process has a written bound and waits for each child; nothing is
  run to find a system's limit. Tests wait on events, never on sleeps.
- **The real binary** starts in a test only through `whizbang_testkit::binary::command`.
- **The committed bundle** (`fixtures/bundle/remove-then-check.tar`) is never rewritten to make
  a test pass.

## Read more, when

In `docs/process.md`; each section opens with when to read it:

- "Commands in full": other commands; changes to the justfile, CI or a script.
- "Heavy commands and tests": tests that start threads, processes or the binary.
- "Rules for scripts, script tests and the reference".
- "Permissions and the tests on the rules": changes to `.claude/`, the justfile, a script an
  allowed command runs, this file, `docs/process.md`, or a test that holds them.
- "Plans, the spec and decisions": plans, briefs, ADRs, spec changes, deletions, new gates.
- "Working with the owner": the orchestrator.
- "Gotchas in scripts, setup and releases": also a refused push.
