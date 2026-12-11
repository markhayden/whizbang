#!/usr/bin/env bash
# Runs the fast tests and prints seconds per test suite (SPEC.md section 13).
#
#   scripts/timing.sh [--limit SECONDS] [--junit FILE] [--part fast|sweeps]
#
# Fails when a test fails, and warns when test time exceeds the limit (the owner's decision of
# 2026-12-10, after milestone U's switch-over, until the process review that follows it). The
# limit is --limit, else WHIZBANG_TIMING_LIMIT, else 360 seconds everywhere: on GitHub's hosted runners, on a
# self-hosted runner, and on any machine outside CI, the owner's Mac among them (SPEC.md
# section 13). The owner set 300 seconds on the hosted macOS runner on 2026-11-17, whose
# test time varies about two-fold on unchanged code, and everywhere else on 2026-11-19
# (until then 180), answering "raise local (and Linux) from 180 to 300 seconds?" with
# "that is ok also i think", and to 360 on 2026-12-10, after the hosted macOS runner took
# 309 seconds on unchanged tests ("its ok to raise for now and we can address later"). The line with the total names the limit that applied and
# why. Raising a limit needs the owner.
#
# Compilation is not counted. Test time is the elapsed time nextest reports for the run,
# which starts after everything is built; a suite's seconds are the sum of its tests'
# durations, so with tests running in parallel the rows can add up to more than the total.
#
# The tests run through scripts/thread-guard.sh, which kills them, and fails, when one test
# process holds more threads than its limit.
#
# --junit FILE prints the table for a saved result file and runs nothing; it exists for
# scripts/tests/test-timing.sh.
#
# The playground interface's unit tests are counted too, under the same limit (plan m5,
# "Fast-tier cost"; plan mU, "How new tests stay inside the budgets"): `just ui-check`, which
# `just check` runs just before the part fast, leaves their seconds and results in
# target/ui/, unit-seconds and unit-junit.xml, and names the tree it ran in
# target/ui-check-ran (`ui`). When the marker names it, it is counted exactly once: its
# suites are rows of the table, its seconds join the total, and its two files and the
# marker are removed, so a later run without `ui-check` does not count them again. It fails
# when the marker names the tree and its files are missing or unreadable, or names anything
# else, and when the files are there and the marker does not name them (left by a run that
# was never counted). --ui DIR reads the marker and the folder from DIR instead of target/
# (scripts/tests/test-timing.sh).
#
# --part fast|sweeps runs one of two parts of the fast tests, each under the same limit;
# without it every fast test runs in one run, by hand (`just timing`) or by
# scripts/tests/test-timing.sh. CI runs the two parts in jobs of their own on each runner
# (`check` and `sweeps`, .github/workflows/ci.yml), because the hosted macOS runner's test
# time for the whole came to 225 to 271 seconds of the 300 in November 2026, most of it
# the sweeps two at a time. `just check` runs the same two parts, one after the other,
# each held to the limit: the owner's decision of 2026-11-24, since the whole on the
# owner's Mac came near the 300 too. `sweeps` is the tests
# that $SWEEPS below names: the test group `crash-sweeps` of .config/nextest.toml (a test
# joins it by its name), squint's check of every use case through its recipe, and the
# steady slow modules ($STEADY); `fast`
# is every other test, `not` the same expression, so the two parts are the whole by
# construction. The interface's unit tests are counted in `fast` and in the whole, never
# in `sweeps`. The line with the total names the part.
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
main() {
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

limit=360
# No apostrophes in this line: scripts/tests/test-syntax.sh reads one as quoting.
why="the default, on every runner and machine (the decisions of the owner, 2026-11-17 for the hosted macOS runner and 2026-11-19 everywhere else, raised to 360 on 2026-12-10)"
if [ -n "${WHIZBANG_TIMING_LIMIT:-}" ]; then
  limit=$WHIZBANG_TIMING_LIMIT
  why="from WHIZBANG_TIMING_LIMIT"
fi
junit=""
ui=""
part=""
while [ $# -gt 0 ]; do
  case "$1" in
    --limit) limit=$2; why="from --limit"; shift 2 ;;
    --junit) junit=$2; shift 2 ;;
    --ui) ui=$2; shift 2 ;;
    --part) part=$2; shift 2 ;;
    *) echo "timing: unknown argument: $1" >&2; exit 2 ;;
  esac
done
# The one place the split is named. `group()` is not allowed in a profile's default
# filter, so the expression is given to nextest here, with -E.
#
# $STEADY is the third member of the sweeps (plan mU, task T1): slow end-to-end modules of
# finished tools that had not changed since 2026-11-20, moved out of the part fast when the
# hosted macOS runner's part fast had grown to 244 to 295 seconds of its 300 (December
# 2026). The part sweeps there left one of its three cores idle beside the crash sweeps'
# two, so they run in time that was spare. Nothing is dropped: both parts run in every
# `just check` and on every pull request. By binary and module, summed seconds on the
# hosted macOS runner: whizbang's `located` (about 19), `table` (10), `baseline` (9) and
# `select` (7); the test kit's `spend`, generated histories (14);
# rascal's `tool_records` (8); squint's `replay` (8) and `align` (6). None starts the
# pack's worker: the job `sweeps` installs no Python (whizbang's `models` does, and stays).
STEADY='(binary_id(whizbang::it) & test(/^(located|table|baseline|select)::/))'
STEADY+=' | (binary_id(whizbang-testkit::it) & test(/^spend::/))'
STEADY+=' | (binary_id(whizbang-rascal::it) & test(/^tool_records::/))'
STEADY+=' | (binary_id(whizbang-squint::it) & test(/^(replay|align)::/))'
SWEEPS="group(crash-sweeps) | (package(whizbang-squint) & test(/^check::each_use_case_/)) | $STEADY"
# The mark (plan mU, task T1): past it a part still passes, and says that it is near its
# limit, so that the next task looks at coverage before it adds tests.
mark=250
case "$part" in
  "") filter=(); what="every fast test" ;;
  fast) filter=(-E "not ($SWEEPS)"); what="the part fast, every fast test but the sweeps" ;;
  sweeps) filter=(-E "$SWEEPS"); what="the part sweeps: $SWEEPS" ;;
  *) echo "timing: the part must be fast or sweeps: $part" >&2; exit 2 ;;
esac
# The interface's seconds are read from target/ui on a real run, and with a saved result
# file only from the folder --ui names; never in the part sweeps.
[ -n "$junit" ] || [ -n "$ui" ] || ui=target
[ "$part" != sweeps ] || ui=""
# A plain number of seconds: digits, with an optional fraction. Anything else (NaN, 1e3,
# 1.5.2) would be compared as text and could pass by accident.
is_seconds() { echo "$1" | grep -E '^[0-9]+(\.[0-9]+)?$' >/dev/null; }
if ! is_seconds "$limit"; then
  echo "timing: the limit must be a number of seconds: $limit" >&2
  exit 2
fi
command -v jq >/dev/null || { echo "timing: jq is not installed" >&2; exit 2; }

test_status=0
if [ -z "$junit" ]; then
  target=$(cargo metadata --format-version 1 --no-deps | jq -r .target_directory)
  junit="$target/nextest/default/junit.xml"
  rm -f "$junit"
  scripts/thread-guard.sh cargo nextest run --workspace --profile default ${filter[@]+"${filter[@]}"} || test_status=$?
fi

if [ ! -r "$junit" ]; then
  echo "timing: no result file at $junit" >&2
  exit 1
fi

# nextest writes one element per line: <testsuites ... time="total">, <testsuite name="...">,
# <testcase ... time="seconds">.
attr() { sed -n "s/.* $1=\"\\([^\"]*\\)\".*/\\1/p"; }
total=$({ grep '<testsuites ' "$junit" || true; } | attr time | sed -n '1p')
if ! grep -q '<testsuites .* time="' "$junit"; then
  echo "timing: no total in $junit" >&2
  exit 1
fi
if ! is_seconds "$total"; then
  echo "timing: the total in $junit is not a number of seconds: $total" >&2
  exit 1
fi

echo
printf '%-44s %6s %9s\n' "suite" "tests" "seconds"
awk '
  function attr(name,    m) {
    if (match($0, " " name "=\"[^\"]*\"")) {
      m = substr($0, RSTART, RLENGTH)
      sub(/^[^"]*"/, "", m); sub(/"$/, "", m)
      return m
    }
    return ""
  }
  /<testsuite / { suite = attr("name"); if (!(suite in tests)) order[++n] = suite; tests[suite] += 0 }
  /<testcase /  { tests[suite] += 1; secs[suite] += attr("time") }
  END { for (i = 1; i <= n; i++) printf "%-44s %6d %9.3f\n", order[i], tests[order[i]], secs[order[i]] }
' "$junit"
# The interface's unit tests, when `just ui-check` ran them, counted once: their rows, and
# their seconds added to the total.
if [ -n "$ui" ]; then
  marker="$ui/ui-check-ran"
  named=""
  if [ -e "$marker" ]; then
    [ -r "$marker" ] || { echo "timing: $marker cannot be read" >&2; exit 1; }
    named=$(cat "$marker")
    for tree in $named; do
      case "$tree" in ui) ;; *) echo "timing: $marker names a tree that is not ui: $tree" >&2; exit 1 ;; esac
    done
  fi
  for tree in ui; do
    dir="$ui/ui"
    ran=0
    for one in $named; do [ "$one" != "$tree" ] || ran=1; done
    if [ "$ran" = 0 ]; then
      if [ -e "$dir/unit-seconds" ] || [ -e "$dir/unit-junit.xml" ]; then
        echo "timing: $dir holds unit test results that $marker does not name: left by a run that was not counted; run just ui-check again" >&2
        exit 1
      fi
      continue
    fi
    [ -r "$dir/unit-seconds" ] && [ -r "$dir/unit-junit.xml" ] ||
      { echo "timing: $marker names $tree, and its results in $dir are missing or unreadable" >&2; exit 1; }
    ui_seconds=$(sed -n '1p' "$dir/unit-seconds")
    is_seconds "$ui_seconds" || { echo "timing: the seconds in $dir/unit-seconds are not a number: $ui_seconds" >&2; exit 1; }
    label=ui
    awk -v label="$label" '
      function attr(name,    m) {
        if (match($0, " " name "=\"[^\"]*\"")) {
          m = substr($0, RSTART, RLENGTH)
          sub(/^[^"]*"/, "", m); sub(/"$/, "", m)
          return m
        }
        return ""
      }
      /<testsuite / { printf "%-44s %6d %9.3f\n", label ": " attr("name"), attr("tests"), attr("time") }
    ' "$dir/unit-junit.xml"
    echo "${label} unit tests ${ui_seconds}s, as the clock saw the whole run of them"
    total=$(awk -v a="$total" -v b="$ui_seconds" 'BEGIN { printf "%.3f", a + b }')
    rm -f "$dir/unit-seconds" "$dir/unit-junit.xml"
  done
  rm -f "$marker"
fi
echo "tests run: ${what}"
echo "test time ${total}s, limit ${limit}s: ${why} (compilation not counted)"
if awk -v t="$total" -v m="$mark" 'BEGIN { exit !(t + 0 > m + 0) }'; then
  echo "timing: test time ${total}s is past the mark of ${mark}s: look at coverage before adding tests (plan mU, task T1)"
  [ "${GITHUB_ACTIONS:-}" != true ] || echo "::warning title=Test time past ${mark}s::${what}: test time ${total}s of ${limit}s"
fi

if [ "$test_status" -ne 0 ]; then
  echo "timing: a test failed" >&2
  exit "$test_status"
fi
if awk -v t="$total" -v l="$limit" 'BEGIN { exit !(t + 0 > l + 0) }'; then
  # A warning, not a failure (the owner's decision of 2026-12-10, after milestone U's
  # switch-over, until the process review that follows it; docs/carry-over.md).
  echo "timing: warning: test time ${total}s exceeds the limit of ${limit}s" >&2
  echo "timing: review coverage first, then speed a test up or move it to another tier (SPEC.md section 13)" >&2
  [ "${GITHUB_ACTIONS:-}" != true ] || echo "::warning title=Test time past its limit::${what}: test time ${total}s of ${limit}s"
fi
}
main "$@"; exit
