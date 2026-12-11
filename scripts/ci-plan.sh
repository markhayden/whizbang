#!/usr/bin/env bash
# Which of CI's jobs run, and on which runners (.github/workflows/ci.yml, its first job
# `changes`; plan mU, task C1, the owner's decisions of 2026-12-09, decided again by task S,
# the switch-over, on 2026-12-10: the macOS script tests and release archive on main only,
# and the path skips, are kept; the Chrome tier runs on both runners again, now that there
# is one interface: docs/carry-over.md).
#
#   scripts/ci-plan.sh push|workflow_dispatch
#                    everything, on both runners: a push to main is never lightened
#   scripts/ci-plan.sh pull_request <base> <head>
#                    the paths the pull request changes (base...head, with no rename
#                    detection, so a file moved from crates/ into docs/ counts as a change
#                    to both places), then the plan below
#   scripts/ci-plan.sh --paths
#                    the same plan for the paths on standard input, one a line
#                    (scripts/tests/test-ci-plan.sh)
#
# It prints one line a job, `<job>=<JSON list of runners>`, for $GITHUB_OUTPUT: `[]` is a job
# that does not run, and the aggregate `ci` passes it only when it was skipped. What it
# decided and why goes to standard error.
#
# On a pull request each changed path is one of three kinds:
# - docs: a path under docs/, or a Markdown file at the top of the repo, that nothing the
#   lightened jobs run can read: not under docs/reference/, docs/results/, docs/baseline/ or
#   docs/guides/ (which the crates' tests read by folder), and not named, as written, in any
#   tracked file under crates/, pack/, ui/, tools/, fixtures/, gates/, labs/,
#   evalsets/, .config/, the justfile or a script under scripts/ but its tests. A name in a
#   comment counts too: when in doubt, it runs.
# - ui: a path under ui/ but its dist/, which the binary embeds, and its package.json,
#   package-lock.json, licences/ and public/ (the fonts, which the release archive's licence
#   check reads, scripts/package.sh, and the files the build copies into dist/ as they
#   are), and its e2e/ (the Chrome cases, whose files the crates' tests read by name: the
#   playground guide's test, crates/whizbang/tests/it/guides.rs, opens each case it
#   names). A change to the sources changes the build's hashed names, and so dist/ and
#   the host's list of them in crates/, both other paths; a change of a source alone, with
#   dist/ not built again, is one `ui` job's check refuses (`scripts/ui.sh check`). No read
#   check here: the read check above is for docs paths only, and a ui path always gets the
#   script tests on Linux, because some of them hold ui/ (test-e2e its Playwright
#   configuration, test-ui its checks).
# - anything else.
# A pull request with one path of the third kind, or with no path at all, or whose paths
# cannot be listed, runs everything as before, but the script tests and the release archive
# on Linux alone: `check`, `sweeps` and `e2e` on both runners, `scripts` and `release` on
# ubuntu-22.04. Otherwise nothing of the Rust check, the sweeps or the release runs:
# `scripts` on Linux when a docs or a ui path changed (the script tests read docs/, the
# rules and parts of ui/), and the light job `ui` (its type check, tokens, unit tests and
# build against the committed dist/) on Linux and `e2e` on both runners when a ui path
# changed.
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ci plan: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C

usage() {
  echo "usage: scripts/ci-plan.sh push | workflow_dispatch | pull_request <base> <head> | --paths" >&2
  exit 2
}
say() { echo "ci plan: $*" >&2; }

both='["macos-15","ubuntu-22.04"]'
linux='["ubuntu-22.04"]'
none='[]'

# plan <check> <sweeps> <release> <scripts> <e2e> <ui>
plan() {
  echo "check=$1"
  echo "sweeps=$2"
  echo "release=$3"
  echo "scripts=$4"
  echo "e2e=$5"
  echo "ui=$6"
}
everything_on_a_pull_request() {
  say "$1: everything, the script tests and the release archive on Linux alone"
  plan "$both" "$both" "$linux" "$linux" "$both" "$none"
}

# read_by_a_skipped_job <path>: 0 when a file the lightened jobs run names the path, or when
# that cannot be told.
read_by_a_skipped_job() {
  local status=0
  git -c grep.threads=1 grep -q -F -e "$1" -- crates pack ui tools fixtures gates labs evalsets .config justfile scripts ':(exclude)scripts/tests' || status=$?
  [ "$status" != 1 ]
}
kind_of() {
  case "$1" in
    ui/dist/* | ui/package.json | ui/package-lock.json | ui/licences/* | ui/public/* | ui/e2e/*) echo other ;;
    ui/*) echo ui ;;
    docs/reference/* | docs/results/* | docs/baseline/* | docs/guides/*) echo other ;;
    docs/* | [!/]*.md)
      # A Markdown file below the top that is not under docs/ is some other tree's.
      case "$1" in
        docs/*) ;;
        */*) echo other; return ;;
      esac
      if read_by_a_skipped_job "$1"; then echo other; else echo docs; fi ;;
    *) echo other ;;
  esac
}

[ $# -ge 1 ] || usage
case "$1" in
  push | workflow_dispatch)
    [ $# -eq 1 ] || usage
    say "a $1 runs everything, on both runners"
    plan "$both" "$both" "$both" "$both" "$both" "$none"
    exit 0 ;;
  pull_request)
    [ $# -eq 3 ] || usage
    cd "$(git rev-parse --show-toplevel)"
    if ! paths=$(git diff --no-renames --name-only "$2...$3" --); then
      everything_on_a_pull_request "the changed paths cannot be listed"
      exit 0
    fi ;;
  --paths)
    [ $# -eq 1 ] || usage
    cd "$(git rev-parse --show-toplevel)"
    paths=$(cat) ;;
  *) usage ;;
esac

docs=0
ui=0
other=""
count=0
while IFS= read -r path; do
  [ -n "$path" ] || continue
  count=$((count + 1))
  case "$(kind_of "$path")" in
    docs) docs=$((docs + 1)) ;;
    ui) ui=$((ui + 1)) ;;
    *) [ -n "$other" ] || other=$path ;;
  esac
done <<<"$paths"

if [ "$count" = 0 ]; then
  everything_on_a_pull_request "no changed path"
elif [ -n "$other" ]; then
  everything_on_a_pull_request "$count changed paths, $other among them, is neither docs nor ui alone"
else
  say "$count changed paths: $docs of docs, $ui of ui; no Rust check, sweeps or release"
  scripts=$none
  e2e=$none
  light=$none
  { [ "$docs" = 0 ] && [ "$ui" = 0 ]; } || scripts=$linux
  if [ "$ui" != 0 ]; then
    e2e=$both
    light=$linux
  fi
  plan "$none" "$none" "$none" "$scripts" "$e2e" "$light"
fi
}
main "$@"; exit
