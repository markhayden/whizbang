---
name: kickoff
description: "Start one task from the milestone plan in its own worktree, build it tests first, open the pull request and hand it back. For the builder."
---

# kickoff

For the builder, from the moment a task is given until it is handed back. It is a checklist:
do the steps in order and tick each one. `AGENTS.md` holds the rules; this holds the order.

## Inputs

- **Task id:** the task's heading in the plan, such as `S6`.
- **Plan file:** the milestone plan under `docs/plans/` that holds the task.
- **Base commit:** the commit of `origin/main` the orchestrator expects the work to start
  from. It may be given short: resolve it to the full commit with `git rev-parse`, and
  confirm that it equals `origin/main` after a fetch.

If one is missing, ask the orchestrator. Do not guess.

## Checklist

- [ ] 1. Read `AGENTS.md`, your brief, the task in the plan file (its boxes and its "Done
      when"), the parts of `SPEC.md` it cites, and every row of `docs/carry-over.md` that names the
      task (search the file for the task's id; do not read it whole) or that your brief
      names; nothing else unless the brief or `AGENTS.md` points to it.
      Finding no row that names the task is normal.
- [ ] 2. Choose a slug: the milestone, the task and two or three words, such as
      `m0-s6-describe-pretty`. Make the worktree with `scripts/worktree.sh add <slug>`, run
      from inside the repo's main checkout: a subagent may start in another folder, so
      change into the main checkout first. Work only in the new worktree. Its `HEAD` is the
      base commit you were given; if it is not, `main` has moved: build on the new commit
      and say so in the hand-back.
- [ ] 3. `WHIZBANG_WORDLIST` is set in your shell: the path of a private list the owner
      provides. A variable does not last from one of an agent's shell calls to the next,
      so it is set where it lasts: in the user's shell profile, or as an `env` entry in
      `.claude/settings.local.json`, which stays untracked (`just check` fails on a tracked
      one). A command that starts with `export`, the variable and `&&` is not one of the
      exact allowed commands and asks first every time; the lasting setting avoids that.
      The path may be given to another agent working in this repo.
      It travels only in a brief to an agent or in the local environment.
      The path is never written into a hand-back, a pull request, a commit or a tracked file.
      Never open, print, quote or copy the word list, and never pass on what it holds.
      Without it you cannot push; ask the owner. Run `just scan` and see it pass before you
      change anything; the full `just check` is CI's (step 8).
- [ ] 4. Restate the task's acceptance as a list of tests, one or more for each box and for
      each part of "Done when".
- [ ] 5. Test first. Write the first test and see it fail for the right reason. Make it pass
      with the least code. Repeat down the list. Tests wait on events, never on sleeps.
      While building, run only the tests of what changed, through the lock: one crate's
      tests or one test (`just test-only`), one script test alone, or the unit tests of one
      `ui/` file (the commands below); never the full `just check` (`AGENTS.md`, "What
      must pass, and who does it"). A script test passes only when it exits 0 and its last
      line is `finished: …`.
      The script test is not on the allow list, so it asks first. `just test-only` takes
      `-p <crate>` or `--package <crate>`, `--lib`, `--test <name>`, `-E <filter>`, `--no-capture`,
      `--no-fail-fast` and filter words; anything else is refused. A test makes a thread
      only through `whizbang_testkit::threads`, and no test is run by a bare `cargo`
      command (`AGENTS.md`, "Gotchas": threads and processes).
- [ ] 6. Update what the change affects: `SPEC.md`, the reference (`just docs`), and
      `docs/carry-over.md`. A change to the spec that alters scope, architecture or
      what a milestone holds is not made inside a task: it needs the review rounds first
      (`docs/process.md`, "Plans, the spec and decisions"), so stop and say so. Wording and accuracy,
      to bring the spec in line with what the branch does, belong here. Tick, in this branch, each box of the task that the branch
      makes true once it merges. A box about something that happens after the pull request
      opens (a later exercise, a merge by someone else of something else)
      is ticked by a later pull request. Anything you defer gets a carry-over row with the
      milestone that owns it, in this branch.
- [ ] 7. Commit in small steps; a commit needs no full check. Stage files by name, never
      everything at once. The message is `type(scope): summary`. No `Co-Authored-By`, no
      "Generated with", no agent or model name, in a message, in code or in a document; this
      overrides any tool's default.
- [ ] 8. Before every push: each test of what changed has passed on exactly the tree being pushed.
      A test runs on the working tree, so
      a pass covers a commit only when it ran on exactly that commit's tree: nothing
      changed between the test and the commit, and after the commit `git status --short`
      prints nothing. No full `just check` or `just e2e` runs here: CI runs every check on
      the pushed head and is the gate (the owner's decision of 2026-12-10). When the
      interface's screenshots moved, push, let CI's Linux e2e fail on them, then
      `just ui-baselines --from-ci` writes the pictures CI drew; look at each, then commit
      them with the change. Then `just scan` passes. Push the branch by
      name, from inside the worktree: a push made from another folder runs the hook of
      the working tree git is then acting on (the one `git -C` or `GIT_WORK_TREE` names,
      or else the folder git is run in), and is refused when that is no checkout of this repo.
      Never push with `--no-verify`, never force a push, and never push to `main`.
- [ ] 9. If the push is refused, nothing reached origin. The secrets scan names each place
      it found as `<commit>:<path>:<line>`; the clean-room scan prints a count and names
      nothing. A commit that holds the material keeps it whatever is committed on top, so
      the commits come off the branch before the next push (the commands below). After a
      secrets refusal: the commits it names, and those after them. After a clean-room
      refusal: every commit that is not yet on origin, back to origin's tip of the branch,
      or to the base when the branch was never pushed; find the material by going through
      your own change. Go no further back than what origin already has. Then take the
      material out and commit again. If one of the commits taken off was a merge of
      `main`, the reset has folded what `main` brought into the staged work: commit only
      your own files, drop the rest, and merge `origin/main` again (step 15), so that the
      head still contains `main`. A new commit on top is the fix only when the
      material is in no commit the push would publish, as when `just scan` found it in the
      working tree. The commits taken off stay in the local repository, in its object
      store and reflog, which every worktree shares, until git collects them: never
      bring them back, by the reflog or by a cherry-pick. A real key is reported to the
      owner at once and is rotated: taking it off a branch is not enough.
      Never retry around the hook, and never use `--no-verify`.
      Tell the orchestrator in the hand-back: which scan refused, the commit, path and
      line if it named them, and what you did, without the value.
- [ ] 10. Write the pull request's title and body in two files in a folder of their own
      outside the repo (the system temp folder may be used for this), in plain words: what
      changed, and how it was checked. No scan sees a title or a body once it is on the
      pull request. So first go through the two files against "Secrets and private data"
      in `AGENTS.md`: no attribution line, no agent or model name, no private path or
      address. Then scan them (the commands below).
      After any edit to either file, read and scan again. The scan refuses an agent's
      or a model's name that it knows (but for the folder `.claude` and the file
      `CLAUDE.md` of this repo, named as paths), a path that starts with `~`, a value of the repo's
      local `.env`, and a credit line with nothing before it but marks that are not
      letters (a number, a sign, a table bar, a quote, a backtick, a box); a name it does
      not know is found only by reading, and so is a credit behind a mark made of letters
      (`a. `, `Note: `, `<p>`), which it only lists. It lists each line that says
      "co-authored-by" or "generated with" and is not refused: go through those. Then
      open the pull request against `main`.
- [ ] 11. Wait for CI on the head. Its first job, `changes`, plans which of the others run
      and where (`scripts/ci-plan.sh`; `docs/process.md`, "Commands in full"): on a pull request,
      `check (macos-15)`, `check (ubuntu-22.04)`, `sweeps (macos-15)`, `sweeps (ubuntu-22.04)`,
      `scripts (ubuntu-22.04, shard 1)`, `scripts (ubuntu-22.04, shard 2)`, `release (ubuntu-22.04)`,
      `e2e (macos-15, shard 1)`, `e2e (macos-15, shard 2)`, `e2e (ubuntu-22.04, shard 1)` and
      `e2e (ubuntu-22.04, shard 2)`; fewer when it changes nothing but docs or nothing but
      the interface's sources, and then the job `ui` in place of `check`; the macOS script tests and
      release archive run on a push to `main` alone. `secrets` scans every commit, and the
      aggregate `ci` passes when each job the plan gave runners passed and each it gave
      none did not run. Each job takes several minutes, and those after `changes` are listed
      only once it has finished. Straight after
      the pull request is opened, `gh pr checks` exits 1 and
      says "no checks reported"; after a second push it shows the run before for a moment.
      So ask until the run whose commit is the head has finished `changes` (the loop below), then
      watch, and then wait until the check named `ci` has finished too: the watch can end
      before `ci` is queued. The loop outlasts one shell call of the usual length:
      give the call a longer time limit, or enter the loop again. It gives up after 20
      minutes: hand back then, saying that CI did not start. A pull request that conflicts
      with `main` gets no run at all. When a job fails because of your change, fix it with
      a new commit, run the test that failed, and go back to step 8: the tests of what
      changed, then the push. Rerun a job only when the failure is not from
      your change, once, and give the job and the reason in the hand-back.
- [ ] 12. Record the head: the full commit of the branch, the same locally and on the pull
      request.
- [ ] 13. Hand back in the format below.
      Never merge a pull request, and never merge into `main`: only the orchestrator does.
      Never tag, and never push to `main`. If you push
      again after handing back, the head has moved: hand back again with the new commit.
- [ ] 14. When the review asks for a change, which is the usual case: go back to step 4,
      test first, and follow the steps down again. After the push, if what the pull request
      says is no longer what the branch does, write the title and body again, go through
      and scan them, and put them on the pull request (`gh pr edit`, below). Wait for CI on
      the new head, and hand back again with the new commit: the next review is of that
      commit.
- [ ] 15. When the orchestrator says that `main` has moved: merge `origin/main` into your
      branch with a merge commit (this asks first), never with a rebase. On a conflict,
      resolve it only in your own files; when it is in a file you did not change, stop,
      abort the merge, and say why in the hand-back. Then steps 8
      and 11 again: the tests of what changed, `just scan`, the push, CI.
      Hand back the new head: it is reviewed again.

Stop and say why, instead of working around it, when the task cannot be done as written,
when it needs a file another task's worktree is changing (`gh pr diff <number> --name-only`
lists the files an open pull request changes), or when it needs money, a new place that
receives data, or a folder outside this repo and the four old repos.

## Commands

```sh
# 1 and 2, from the main checkout
git fetch origin main
git rev-parse '<base>^{commit}'                # the base commit, in full
git rev-parse origin/main                      # the same commit
scripts/worktree.sh add <slug>                 # then work in ../whizbang-<slug>
git rev-parse HEAD                             # in the worktree: the base commit

# 5: one crate's tests, one script test (the script test asks first), one ui file's unit
# tests
just test-only -p <crate>
bash scripts/tests/<name>.sh                   # exit 0, and the last line is: finished: …
(cd ui && ../scripts/thread-guard.sh node_modules/.bin/vitest run src/<file>.test.ts)

# 7 and 8
git add <file> <file>                          # by name
git commit -m "type(scope): summary"
git status --short                             # prints nothing: the tree is the commit's
# no full just check or just e2e here: CI runs them on the pushed head, and is the gate
just scan                                      # before every push; CI runs the full check
git push -u origin <slug>

# 9: after a refused push. <good> is the last commit before the first one the secrets scan
# named; after a clean-room refusal it is origin's tip of the branch, or the base when the
# branch was never pushed. It is never older than the branch on origin. The work stays,
# staged; take the material out of the file, then check, commit, scan and push as in 7, 8.
git rev-parse origin/<slug>                    # origin's tip of the branch, if it was pushed
git reset --soft <good>
git restore --staged <path>

# 10: the title alone in title.txt, the body in body.md, in a folder of their own. A
# variable does not last between separate shell calls: run these in one, or note the paths.
text=$(mktemp -d)
printf '%s\n' "type(scope): summary" >"$text/title.txt"
cat >"$text/body.md" <<'BODY'
What changed, and how it was checked.
BODY
cat "$text/title.txt" "$text/body.md"          # read first
# One scan of the two files, run from inside the repo: secrets, the values of the local
# .env among them; the clean-room scan; a credit line with nothing but marks before it;
# an agent's or a model's name; a path that starts with ~. It says where, never what.
# Exit 0 is the pass. A line it prints that starts "to read:" is not refused: go through it.
scripts/scan.sh --pr-text "$text/title.txt" "$text/body.md"
gh pr create --base main --head <slug> --title "$(cat "$text/title.txt")" --body-file "$text/body.md"
# 14: the same two files, written again, then gone through and scanned as above
gh pr edit <number> --title "$(cat "$text/title.txt")" --body-file "$text/body.md"
rm -rf "$text"

# 11: ask every 20 seconds until the run for the head has finished its plan (`changes`),
# for 20 minutes at most. Each job takes several minutes: give the shell call a longer time
# limit, or enter the loop again.
head=$(git rev-parse HEAD)
tries=0
until run=$(gh run list --commit "$head" --json databaseId --jq '.[0].databaseId // empty') &&
  [ -n "$run" ] && [ "$(gh run view "$run" --json jobs --jq '[.jobs[] | select(.name == "changes" and .status == "completed")] | length')" -ge 1 ]; do
  tries=$((tries + 1))
  [ "$tries" -le 60 ] || { echo "no planned run for $head after 20 minutes"; break; }
  sleep 20
done
gh pr checks <number> --watch                  # changes, then the jobs it planned, secrets, ci
until [ "$(gh pr checks <number> --json name,bucket --jq '[.[] | select(.name == "ci" and .bucket != "pending")] | length')" -ge 1 ]; do
  sleep 20                                     # the watch can end before ci is queued
done

# 12
git rev-parse HEAD                             # the head you hand back
gh pr view <number> --json headRefOid,url      # the same commit

# 15: main has moved, and the orchestrator asked (the merge asks first)
git fetch origin main
git merge --no-ff --no-edit origin/main
git merge --abort                              # only on a conflict outside your own files
```

## Hand-back format

```text
Task: <task id>, <plan file>
Pull request: #<number> <url>
Branch: <slug>
Base: <full commit of origin/main the branch started from>
Head: <full commit; the pull request shows the same>
CI: changes <result>, check (macos-15) <result>, check (ubuntu-22.04) <result>,
    scripts (ubuntu-22.04, shard 1) <result>, scripts (ubuntu-22.04, shard 2) <result>,
    release (ubuntu-22.04) <result>, e2e (macos-15, shard 1) <result>, e2e (macos-15, shard 2) <result>,
    e2e (ubuntu-22.04, shard 1) <result>, e2e (ubuntu-22.04, shard 2) <result>, sweeps (macos-15) <result>,
    sweeps (ubuntu-22.04) <result>, ui <result>, secrets <result>, ci <result>
    <each job the plan left out: "not run"; any rerun: the job and the reason; otherwise "no rerun">
Local: the tests of what changed <which, and result>, just scan <result>, on the head
Refused push: <which scan refused, the commit, path and line if named, and what was done;
    or "none">
Main merged in: <the commit of origin/main merged into the branch; or "no">

Acceptance
- <box or "Done when" part> -> <the test, or the file and line, that shows it>

Decisions
- <what was chosen where the task left a choice, and why>

Doubts
- <what the reviewer should look at hardest; "none" if none>

Deferred
- <item> -> <its row in docs/carry-over.md, added in this branch; "nothing" if nothing>
```
