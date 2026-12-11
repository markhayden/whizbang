#!/usr/bin/env bash
# The Chrome tier (plan m5, "Where the Chrome tier runs"; plan mU, "How new tests stay
# inside the budgets" and task S; ADR 0043): `just e2e`. Heavy.
#
#   scripts/e2e.sh [--limit SECONDS]
#                    every case of ui/e2e/
#   scripts/e2e.sh --report FILE [--limit SECONDS]
#                    print the table of a saved Playwright JSON report and hold it to the
#                    limit; run nothing (scripts/tests/test-e2e.sh)
#
# It says which Google Chrome it found, builds the fixture host (`cargo build -p whizbang
# --example play_fixture --features page-dir`: a debug build that also takes `--page-dir`,
# plan mU, task B1a) and the gallery build (`scripts/ui.sh build --gallery`), then runs the
# cases of ui/e2e/ against that one fixture host, in the Google Chrome installed on the
# machine, one worker, no retry, 30 seconds a case, under scripts/thread-guard.sh. Of its
# two projects (ui/playwright.config.ts), `page` runs on the page the fixture host embeds,
# the committed ui/dist/ as the binary ships it, and `gallery` on the gallery build through
# `--page-dir`. It reads the report (target/e2e/report.json) once, prints the seconds by
# file, and fails when a case failed, when no report was written or it holds no case, or
# warns when the test time is over the limit: 300 seconds, or --limit, or WHIZBANG_E2E_LIMIT.
# The limit is the Chrome tier's own, apart from the fast tier's 360 (SPEC.md section 13); it
# is not raised without the owner, who raised it from 180 to 240 on 2026-11-22 and to 300 on
# 2026-12-10, a warning rather than a failure, after hosted runners passed 120 a shard by
# 1-3 s on unchanged tests ("its ok to raise for now and we can address later").
#
# WHIZBANG_E2E_SHARD=<k>/<n> runs only the k-th of n shards of the cases, as CI's jobs
# `e2e (<runner>, shard <k>)` do. The cases are dealt round robin, not cut in blocks
# (Playwright's own --shard gives each shard a run of cases in a row, which put every
# screenshot case, the slowest, in the last shard): the cases are listed
# (`playwright test --list`), sorted by file and line, and the i-th, from 0, goes to shard
# (i mod n) + 1; the shard's cases are then run by their file and line. So every case runs
# in exactly one shard, a file's cases are spread over the shards, and a new case moves
# the cases after it by one place, each shard taking every n-th of them, so the shards stay
# within a case's seconds of each other as cases are added. `scripts/e2e.sh --shard-of
# FILE` prints the locations a shard takes from a saved list (scripts/tests/test-e2e.sh).
# A shard's own test time is then held to 150 seconds, the limit of one shard: half of the
# owner's 300 for the whole tier, so two shards together stay within it. Unset, as
# `just e2e` runs locally, every case runs and all of them are held to the 300.
#
# The packages are installed as scripts/ui.sh installs them. The report is kept in
# target/e2e/ (and html/ for a person), where CI keeps it when a case fails.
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
  echo "usage: scripts/e2e.sh [--limit SECONDS] | --report FILE [--limit SECONDS] | --shard-of FILE" >&2
  exit 2
}
limit=300
why="the Chrome tier's limit (plan m5)"
shard=${WHIZBANG_E2E_SHARD:-}
if [ -n "$shard" ]; then
  echo "$shard" | grep -E '^[1-9][0-9]*/[1-9][0-9]*$' >/dev/null ||
    die "WHIZBANG_E2E_SHARD must be <k>/<n>, as 1/2: $shard"
  [ "${shard%/*}" -le "${shard#*/}" ] || die "WHIZBANG_E2E_SHARD names a shard past the last: $shard"
  # Half of the owner's 300 for the whole tier, which is not raised by sharding it.
  limit=150
  why="the Chrome tier's limit for one shard (plan m5), shard $shard"
fi
if [ -n "${WHIZBANG_E2E_LIMIT:-}" ]; then
  limit=$WHIZBANG_E2E_LIMIT
  why="from WHIZBANG_E2E_LIMIT${shard:+, shard $shard}"
fi
# located <list>: from the cases as `playwright test --list --reporter=json` lists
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
report=
shard_of=
while [ $# -gt 0 ]; do
  case "$1" in
    --shard-of) [ $# -ge 2 ] || die "--shard-of needs a file"; shard_of=$2; shift 2 ;;
    --limit) [ $# -ge 2 ] || die "--limit needs a number of seconds"; limit=$2; why="from --limit"; shift 2 ;;
    --report) [ $# -ge 2 ] && [ -z "$report" ] || usage; report=$2; shift 2 ;;
    *) usage ;;
  esac
done
echo "$limit" | grep -E '^[0-9]+(\.[0-9]+)?$' >/dev/null || die "the limit must be a number of seconds: $limit"
command -v jq >/dev/null || die "jq is not installed"
if [ -n "$shard_of" ]; then
  [ -n "$shard" ] || die "--shard-of needs WHIZBANG_E2E_SHARD"
  located "$shard_of" || die "the list at $shard_of cannot be read"
  exit 0
fi

status=0
if [ -z "$report" ]; then
  rm -rf target/e2e
  mkdir -p target/e2e
  # The packages and Node. The page is the committed ui/dist/, which the fixture host embeds
  # as the binary does; whether it is what the sources build is `just ui-check`'s.
  scripts/ui.sh install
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
  scripts/ui.sh build --gallery
  # The locations this shard takes (located, above), one a line, or none when nothing is
  # sharded. A shard that takes no case says so and runs none.
  sharded=()
  if [ -n "$shard" ]; then
    (cd ui && WHIZBANG_PLAY_FIXTURE="$fixture" node_modules/.bin/playwright test --list --reporter=json) >target/e2e/list.json ||
      die "the cases of ui/ could not be listed"
    located target/e2e/list.json >target/e2e/shard.txt || die "the list of the cases cannot be read"
    while IFS= read -r one; do sharded+=("$one"); done <target/e2e/shard.txt
    [ ${#sharded[@]} -gt 0 ] || die "shard $shard takes no case"
  fi
  (cd ui && WHIZBANG_PLAY_FIXTURE="$fixture" "$OLDPWD/scripts/thread-guard.sh" node_modules/.bin/playwright test ${sharded[@]+"${sharded[@]}"}) || status=$?
  report=target/e2e/report.json
fi

[ -r "$report" ] || die "no report at $report"
# Each spec file's cases: its count, how many passed, and their seconds.
jq -r '
  def cases: [.. | objects | select(has("tests")) | .tests[]];
  .suites[] | [.file, (cases | length), ([cases[] | select(.status == "expected")] | length),
    ([cases[] | .results[]? | .duration] | add // 0)] | @tsv' "$report" >"${report}.rows" ||
  die "the report at $report cannot be read"
printf '\n%s\n%-28s %6s %7s %9s\n' "$report" "file" "cases" "passed" "seconds"
awk -F '\t' '{ printf "%-28s %6d %7d %9.3f\n", $1, $2, $3, $4 / 1000 }' "${report}.rows"
total=$(awk -F '\t' '{ ms += $4 } END { printf "%.3f", ms / 1000 }' "${report}.rows")
cases=$(awk -F '\t' '{ n += $2 } END { print n + 0 }' "${report}.rows")
passed=$(awk -F '\t' '{ n += $3 } END { print n + 0 }' "${report}.rows")
rm -f "${report}.rows"
[ "$cases" -gt 0 ] || die "the report at $report holds no case"
echo "test time ${total}s over ${cases} cases, limit ${limit}s: ${why}"

if [ "$status" -ne 0 ] || [ "$passed" -ne "$cases" ]; then
  echo "e2e: a case failed ($passed of $cases passed); the report is in target/e2e/" >&2
  exit 1
fi
if awk -v t="$total" -v l="$limit" 'BEGIN { exit !(t + 0 > l + 0) }'; then
  # A warning, not a failure (the owner's decision of 2026-12-10, after milestone U's
  # switch-over, until the process review that follows it; docs/carry-over.md).
  echo "e2e: warning: test time ${total}s exceeds the limit of ${limit}s; merge or move cases before anything is raised (plan m5, Risks)" >&2
  [ "${GITHUB_ACTIONS:-}" != true ] || echo "::warning title=Chrome tier past its limit::test time ${total}s of ${limit}s"
fi
}
main "$@"; exit
