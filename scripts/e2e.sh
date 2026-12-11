#!/usr/bin/env bash
# The Chrome tier (plan m5, "Where the Chrome tier runs"; plan mU, "How new tests stay
# inside the budgets"; ADR 0043): `just e2e`. Heavy.
#
#   scripts/e2e.sh [--limit SECONDS]
#                    the old tree's cases that are not retired, then the new tree's
#   scripts/e2e.sh --old-all [--limit SECONDS]
#                    the old tree's every case alone, retired or not, and no case of the new
#                    tree: what the orchestrator runs before a release candidate and before
#                    the switch-over, while the old tree still ships
#   scripts/e2e.sh --report FILE [--report FILE] [--limit SECONDS]
#                    print the table of each saved Playwright JSON report, a tree's each, and
#                    hold their sum to the limit; run nothing (scripts/tests/test-e2e.sh)
#
# It says which Google Chrome it found, builds the fixture host (`cargo build -p whizbang
# --example play_fixture --features page-dir`: a debug build that takes `--page-dir`, plan
# mU, task B1a), then runs, against that one build, in the Google Chrome installed on the
# machine, one worker, no retry, 30 seconds a case, under scripts/thread-guard.sh:
# - the old tree's cases (ui/e2e/), on the page the fixture host embeds, but those a
#   retirement file names (scripts/e2e-retired/<task>.tsv, a line whose old file is under
#   ui/e2e/: that file's case of that title), whose report it keeps in
#   target/e2e/ui/report.json;
# - then the new tree's (ui-next/e2e/), after `scripts/ui.sh build next` and its gallery
#   build, each of its two projects starting its own fixture host with `--page-dir` on its
#   build (ui-next/playwright.config.ts), report in target/e2e/ui-next/report.json.
# It reads each report once, prints each tree's seconds by file, and fails when a case
# failed, when a tree it ran wrote no report or one with no case, or when the sum of both
# trees' test time is over the limit: 240 seconds, or --limit, or WHIZBANG_E2E_LIMIT. The
# limit is the Chrome tier's own, apart from the fast tier's 300 (SPEC.md section 13); it is
# not raised without the owner, who raised it from 180 to 240 on 2026-11-22.
#
# WHIZBANG_E2E_SHARD=<k>/<n> runs only the k-th of n shards of each tree's cases, as CI's
# jobs `e2e (<runner>, shard <k>)` do. The cases are dealt round robin, not cut in blocks
# (Playwright's own --shard gives each shard a run of cases in a row, which put every
# screenshot case, the slowest, in the last shard): each tree's cases are listed
# (`playwright test --list`), sorted by file and line, and the i-th, from 0, goes to shard
# (i mod n) + 1; the shard's cases are then run by their file and line. So every case runs
# in exactly one shard, a file's cases are spread over the shards, and a new case moves
# the cases after it by one place, each shard taking every n-th of them, so the shards stay
# within a case's seconds of each other as cases are added. `scripts/e2e.sh --shard-of
# FILE` prints the locations a shard takes from a saved list (scripts/tests/test-e2e.sh).
# A shard's own test time, both trees summed, is
# then held to 120 seconds, the limit of one shard: half of the owner's 240 for the whole
# tier, so two shards together stay within it. Unset, as `just e2e` runs locally, every
# case runs and all of them are held to the 240.
#
# WHIZBANG_E2E_TREES=ui runs the old tree's cases alone, as CI's macOS jobs do until milestone
# U's switch-over (plan mU, task C1: the new tree's cases run on Linux alone, where its
# screenshot baselines are made; task S decides it again); unset or `both`, both trees run.
#
# The packages are installed as scripts/ui.sh installs them. The reports are kept in
# target/e2e/ (and html/ for a person), where CI keeps them when a case fails.
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "chrome tier: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
cd "$(git rev-parse --show-toplevel)"

die() {
  echo "e2e: $*" >&2
  exit 1
}
usage() {
  echo "usage: scripts/e2e.sh [--old-all] [--limit SECONDS] | --report FILE [--report FILE] [--limit SECONDS] | --shard-of FILE" >&2
  exit 2
}
limit=240
why="the Chrome tier's limit (plan m5)"
shard=${WHIZBANG_E2E_SHARD:-}
if [ -n "$shard" ]; then
  echo "$shard" | grep -E '^[1-9][0-9]*/[1-9][0-9]*$' >/dev/null ||
    die "WHIZBANG_E2E_SHARD must be <k>/<n>, as 1/2: $shard"
  [ "${shard%/*}" -le "${shard#*/}" ] || die "WHIZBANG_E2E_SHARD names a shard past the last: $shard"
  # Half of the owner's 240 for the whole tier, which is not raised by sharding it.
  limit=120
  why="the Chrome tier's limit for one shard (plan m5), shard $shard"
fi
trees=${WHIZBANG_E2E_TREES:-both}
case "$trees" in
  both | ui) ;;
  *) die "WHIZBANG_E2E_TREES must be both or ui: $trees" ;;
esac
if [ -n "${WHIZBANG_E2E_LIMIT:-}" ]; then
  limit=$WHIZBANG_E2E_LIMIT
  why="from WHIZBANG_E2E_LIMIT${shard:+, shard $shard}"
fi
# located <list>: from a tree's cases as `playwright test --list --reporter=json` lists
# them, the locations of those of shard $shard, one a line, as Playwright takes them on its
# command line: the spec file's whole path as an anchored pattern, a colon and the case's
# line. Every case of every group, sorted by file and line; the i-th, from 0, to shard
# (i mod n) + 1. A shard runs a file's cases in their order, as the whole tier does; no
# case reads what another case of its file left (each shard's run shows it).
located() {
  jq -r --argjson k "${shard%/*}" --argjson n "${shard#*/}" '
    .config.rootDir as $root
    | [.. | objects | select(has("specs")) | .specs[] | select((.tests | length) > 0) | {file, line}]
    | unique_by([.file, .line]) | sort_by([.file, .line])
    | to_entries[] | select(.key % $n == $k - 1) | .value
    | "^" + (($root + "/" + .file) | gsub("(?<c>[.*+?^$(){}|\\[\\]\\\\])"; "\\\(.c)")) + "$:" + (.line | tostring)' "$1"
}
reports=()
old_all=0
shard_of=
while [ $# -gt 0 ]; do
  case "$1" in
    --shard-of) [ $# -ge 2 ] || die "--shard-of needs a file"; shard_of=$2; shift 2 ;;
    --limit) [ $# -ge 2 ] || die "--limit needs a number of seconds"; limit=$2; why="from --limit"; shift 2 ;;
    --report) [ $# -ge 2 ] || die "--report needs a file"; reports+=("$2"); shift 2 ;;
    --old-all) old_all=1; shift ;;
    *) usage ;;
  esac
done
[ "$old_all" = 0 ] || [ ${#reports[@]} -eq 0 ] || usage
echo "$limit" | grep -E '^[0-9]+(\.[0-9]+)?$' >/dev/null || die "the limit must be a number of seconds: $limit"
command -v jq >/dev/null || die "jq is not installed"
if [ -n "$shard_of" ]; then
  [ -n "$shard" ] || die "--shard-of needs WHIZBANG_E2E_SHARD"
  located "$shard_of" || die "the list at $shard_of cannot be read"
  exit 0
fi

status=0
if [ ${#reports[@]} -eq 0 ]; then
  rm -rf target/e2e
  mkdir -p target/e2e/ui
  # The packages and Node. The old tree's page is the committed ui/dist/, which the fixture
  # host embeds as the binary does; whether it is what the sources build is `just ui-check`'s.
  scripts/ui.sh install ui
  [ "$old_all" = 1 ] || [ "$trees" = ui ] || scripts/ui.sh install next
  [ "$trees" = both ] || echo "e2e: the old tree's cases alone (WHIZBANG_E2E_TREES=ui); the new tree's run on Linux"
  # The Chrome the cases run in, said in the log: Playwright drives the one installed here.
  case "$(uname -s)" in
    Darwin) chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ;;
    *) chrome=$(command -v google-chrome || command -v google-chrome-stable || true) ;;
  esac
  [ -n "$chrome" ] && [ -x "$chrome" ] || die "Google Chrome is not installed where Playwright looks for it; the Chrome tier needs it"
  echo "e2e: $("$chrome" --version 2>/dev/null || echo "Google Chrome, version unknown")"
  cargo build --quiet -p whizbang --example play_fixture --features page-dir || die "the fixture host did not build"
  fixture=$(cargo metadata --format-version 1 --no-deps | jq -r .target_directory)/debug/examples/play_fixture
  [ -x "$fixture" ] || die "no fixture host at $fixture"
  # in_shard <tree> <arguments…>: the arguments Playwright runs this shard's cases of the
  # tree with, one a line: every location the shard takes (located, above), or none when
  # nothing is sharded. A shard that takes no case of a tree prints `none`.
  in_shard() {
    local tree=$1
    shift
    [ -n "$shard" ] || return 0
    (cd "$tree" && WHIZBANG_PLAY_FIXTURE="$fixture" node_modules/.bin/playwright test --list --reporter=json "$@") >"target/e2e/$tree-list.json" ||
      die "the cases of $tree/ could not be listed"
    local taken
    taken=$(located "target/e2e/$tree-list.json") || die "the list of $tree/'s cases cannot be read"
    [ -n "$taken" ] || { echo none; return 0; }
    printf '%s\n' "$taken"
  }

  # The old tree, but its retired cases: each title, escaped, at the end of a full title.
  left_out=()
  if [ "$old_all" = 0 ]; then
    titles=$(for file in scripts/e2e-retired/*.tsv; do
      [ -e "$file" ] || continue
      [ "$(basename "$file")" != owners.tsv ] || continue
      awk -F '\t' '/^#/ || NF == 0 { next } $1 ~ /^ui\/e2e\// { print $2 }' "$file"
    done | sed 's/[][\.*^$+?(){}|/]/\\&/g' | sort -u | paste -s -d '|' -)
    if [ -n "$titles" ]; then
      left_out=("--grep-invert" "(^| )(?:$titles)\$")
      echo "e2e: the old tree's cases but the $(printf '%s\n' "$titles" | tr '|' '\n' | wc -l | tr -d ' ') that scripts/e2e-retired/ retires"
    fi
  fi
  in_shard ui ${left_out[@]+"${left_out[@]}"} >target/e2e/ui-shard.txt || exit 1
  sharded=()
  while IFS= read -r one; do sharded+=("$one"); done <target/e2e/ui-shard.txt
  if [ "${sharded[*]-}" = none ]; then
    echo "e2e: shard $shard takes no case of the old tree"
  else
    (cd ui && WHIZBANG_PLAY_FIXTURE="$fixture" "$OLDPWD/scripts/thread-guard.sh" node_modules/.bin/playwright test ${sharded[@]+"${sharded[@]}"} ${left_out[@]+"${left_out[@]}"}) || status=$?
    # The old tree's configuration writes its report to target/e2e/report.json: kept as its tree's.
    [ ! -e target/e2e/report.json ] || mv target/e2e/report.json target/e2e/ui/report.json
    reports=(target/e2e/ui/report.json)
  fi

  if [ "$old_all" = 0 ] && [ "$trees" = both ]; then
    scripts/ui.sh build next
    scripts/ui.sh build next --gallery
    in_shard ui-next >target/e2e/ui-next-shard.txt || exit 1
    sharded=()
    while IFS= read -r one; do sharded+=("$one"); done <target/e2e/ui-next-shard.txt
    if [ "${sharded[*]-}" = none ]; then
      echo "e2e: shard $shard takes no case of the new tree"
    else
      (cd ui-next && WHIZBANG_PLAY_FIXTURE="$fixture" "$OLDPWD/scripts/thread-guard.sh" node_modules/.bin/playwright test ${sharded[@]+"${sharded[@]}"}) || status=$?
      reports+=(target/e2e/ui-next/report.json)
    fi
  fi
fi

[ ${#reports[@]} -gt 0 ] || die "no tree ran a case"
total=0
cases=0
passed=0
for report in "${reports[@]}"; do
  [ -r "$report" ] || die "no report at $report"
  # Each spec file's cases: its count, how many passed, and their seconds.
  jq -r '
    def cases: [.. | objects | select(has("tests")) | .tests[]];
    .suites[] | [.file, (cases | length), ([cases[] | select(.status == "expected")] | length),
      ([cases[] | .results[]? | .duration] | add // 0)] | @tsv' "$report" >"${report}.rows" ||
    die "the report at $report cannot be read"
  printf '\n%s\n%-28s %6s %7s %9s\n' "$report" "file" "cases" "passed" "seconds"
  awk -F '\t' '{ printf "%-28s %6d %7d %9.3f\n", $1, $2, $3, $4 / 1000 }' "${report}.rows"
  seconds=$(awk -F '\t' '{ ms += $4 } END { printf "%.3f", ms / 1000 }' "${report}.rows")
  these=$(awk -F '\t' '{ n += $2 } END { print n + 0 }' "${report}.rows")
  good=$(awk -F '\t' '{ n += $3 } END { print n + 0 }' "${report}.rows")
  rm -f "${report}.rows"
  echo "${seconds}s over ${these} cases"
  [ "$these" -gt 0 ] || die "the report at $report holds no case"
  total=$(awk -v a="$total" -v b="$seconds" 'BEGIN { printf "%.3f", a + b }')
  cases=$((cases + these))
  passed=$((passed + good))
done
echo "test time ${total}s over ${cases} cases, limit ${limit}s: ${why}"

if [ "$status" -ne 0 ] || [ "$passed" -ne "$cases" ]; then
  echo "e2e: a case failed ($passed of $cases passed); the reports are in target/e2e/" >&2
  exit 1
fi
if awk -v t="$total" -v l="$limit" 'BEGIN { exit !(t + 0 > l + 0) }'; then
  # A warning, not a failure, until milestone U's switch-over (the owner's decision of
  # 2026-12-10; task S turns it back into a failure: docs/carry-over.md).
  echo "e2e: warning: test time ${total}s exceeds the limit of ${limit}s; merge or move cases before anything is raised (plan m5, Risks)" >&2
  [ "${GITHUB_ACTIONS:-}" != true ] || echo "::warning title=Chrome tier past its limit::test time ${total}s of ${limit}s"
fi
}
main "$@"; exit
