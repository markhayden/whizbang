#!/usr/bin/env bash
# The timing table and its limit, against a recorded nextest result file, so no test is run.
source "$(dirname "$0")/lib.sh"

timing=scripts/timing.sh
cat >"$tmp/junit.xml" <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="nextest-run" tests="3" skipped="0" failures="0" errors="0" time="2.500">
    <testsuite name="whizbang::it" tests="2" skipped="0" errors="0" failures="0">
        <testcase name="a" classname="whizbang::it" time="1.250"/>
        <testcase name="b" classname="whizbang::it" time="2.000"/>
    </testsuite>
    <testsuite name="whizbang-core" tests="1" skipped="0" errors="0" failures="0">
        <testcase name="c" classname="whizbang-core" time="0.500">
        </testcase>
    </testsuite>
</testsuites>
XML

# The default limit is the same wherever the run is, which these tests plant: each case
# starts with none of the runner's variables, since the script tests themselves run in CI.
here() { env -u GITHUB_ACTIONS -u RUNNER_OS -u RUNNER_ENVIRONMENT -u WHIZBANG_TIMING_LIMIT "$@"; }
mac_ci() { here GITHUB_ACTIONS=true RUNNER_OS=macOS RUNNER_ENVIRONMENT=github-hosted "$@"; }
linux_ci() { here GITHUB_ACTIONS=true RUNNER_OS=Linux RUNNER_ENVIRONMENT=github-hosted "$@"; }

expect_pass "under the default limit" here "$timing" --junit "$tmp/junit.xml"
grep -q -E '^whizbang::it +2 +3\.250$' "$tmp/out" || { cat "$tmp/out"; fail "a row per suite: tests and summed seconds"; }
grep -q -E '^whizbang-core +1 +0\.500$' "$tmp/out" || { cat "$tmp/out"; fail "the second suite's row"; }
grep -q -F 'test time 2.500s, limit 300s' "$tmp/out" || { cat "$tmp/out"; fail "the total and the default limit"; }
grep -q -F 'limit 300s: the default, on every runner and machine' "$tmp/out" || { cat "$tmp/out"; fail "why the limit is 300 s"; }
grep -q -F "2026-11-17 for the hosted macOS runner and 2026-11-19 everywhere else" "$tmp/out" || { cat "$tmp/out"; fail "the limit names the decisions"; }

# 300 s everywhere, the owner's decisions of 2026-11-17 (the hosted macOS runner) and
# 2026-11-19 (the Linux runner, a self-hosted one and a Mac outside CI, the owner's own
# `just check` among them; until then 180 s): SPEC.md section 13. A run of 181 s, over the
# old limit, passes on each; one of 301 s fails on each.
at() { sed "s/time=\"2.500\">/time=\"$1\">/" "$tmp/junit.xml" >"$tmp/at-$1.xml"; echo "$tmp/at-$1.xml"; }
for where in mac_ci linux_ci "here RUNNER_OS=macOS" here \
  "here GITHUB_ACTIONS=true RUNNER_OS=macOS RUNNER_ENVIRONMENT=self-hosted" \
  "here RUNNER_OS=macOS RUNNER_ENVIRONMENT=github-hosted"; do
  # shellcheck disable=SC2086 # the words of $where are the command and its variables
  expect_pass "$where at 181 s" $where "$timing" --junit "$(at 181.000)"
  # shellcheck disable=SC2086
  expect_pass "$where at 300 s" $where "$timing" --junit "$(at 300.000)"
  # shellcheck disable=SC2086
  expect_pass "$where at 301 s" $where "$timing" --junit "$(at 301.000)"
  grep -q -F "warning: test time 301.000s exceeds the limit of 300s" "$tmp/out" || { cat "$tmp/out"; fail "$where at 301 s: warned, not failed"; }
done
# The mark of 250 s (plan mU, task T1): past it a run passes and says so, in CI as a
# warning too; at it, nothing is said.
mark_said='is past the mark of 250s'
expect_pass "at the mark" here "$timing" --junit "$(at 250.000)"
! grep -q -F "$mark_said" "$tmp/out" || { cat "$tmp/out"; fail "nothing is said at the mark"; }
expect_pass "past the mark" here "$timing" --junit "$(at 250.500)"
grep -q -F "test time 250.500s $mark_said" "$tmp/out" || { cat "$tmp/out"; fail "past the mark is said"; }
! grep -q -F '::warning' "$tmp/out" || { cat "$tmp/out"; fail "no CI warning outside CI"; }
expect_pass "past the mark in CI" mac_ci "$timing" --junit "$(at 260.000)"
grep -q -F '::warning title=Test time past 250s::every fast test: test time 260.000s of 300s' "$tmp/out" ||
  { cat "$tmp/out"; fail "past the mark in CI is a warning"; }

# A limit that is asked for wins on every runner, and says where it came from.
expect_pass "the environment's limit on the hosted macOS runner" mac_ci WHIZBANG_TIMING_LIMIT=200 "$timing" --junit "$(at 250.000)"
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 200s" "$tmp/out" || { cat "$tmp/out"; fail "the environment's limit on the hosted macOS runner: warned, not failed"; }
grep -q -F 'limit 200s: from WHIZBANG_TIMING_LIMIT' "$tmp/out" || { cat "$tmp/out"; fail "the environment's limit says so"; }
expect_pass "--limit on the hosted macOS runner" mac_ci "$timing" --junit "$(at 250.000)" --limit 200
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 200s" "$tmp/out" || { cat "$tmp/out"; fail "--limit on the hosted macOS runner: warned, not failed"; }
grep -q -F 'limit 200s: from --limit' "$tmp/out" || { cat "$tmp/out"; fail "--limit says so"; }

expect_pass "a limit above the measured time" "$timing" --junit "$tmp/junit.xml" --limit 3
expect_pass "a limit below the measured time" "$timing" --junit "$tmp/junit.xml" --limit 2
grep -q -F "warning: test time 2.500s exceeds the limit of 2s" "$tmp/out" || { cat "$tmp/out"; fail "a limit below the measured time: warned, not failed"; }
expect_pass "the limit from the environment" env WHIZBANG_TIMING_LIMIT=1 "$timing" --junit "$tmp/junit.xml"
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 1s" "$tmp/out" || { cat "$tmp/out"; fail "the limit from the environment: warned, not failed"; }

# A total or a limit that is not a plain number of seconds cannot pass.
for bad in NaN 1.5.2 1e3 -1 "" .5; do
  sed "s/<testsuites \(.*\) time=\"2.500\"/<testsuites \1 time=\"$bad\"/" "$tmp/junit.xml" >"$tmp/bad.xml"
  expect_fail "a total of '$bad'" "is not a number of seconds" "$timing" --junit "$tmp/bad.xml"
done
for bad in NaN 1.5.2 1e3 -1 .5; do
  expect_fail "a limit of '$bad'" "limit must be a number of seconds" \
    "$timing" --junit "$tmp/junit.xml" --limit "$bad"
done
# Numbers are compared as numbers: 10 is more than 9, and 2.5 is not more than 2.50.
sed 's/time="2.500">/time="10.000">/' "$tmp/junit.xml" >"$tmp/ten.xml"
expect_pass "ten seconds against a limit of nine" "$timing" --junit "$tmp/ten.xml" --limit 9
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 9s" "$tmp/out" || { cat "$tmp/out"; fail "ten seconds against a limit of nine: warned, not failed"; }
expect_pass "a limit equal to the measured time" "$timing" --junit "$tmp/junit.xml" --limit 2.50

# jq is needed to find the result file; without it the script says so.
mkdir "$tmp/nojq"
for tool in git bash sed grep awk cat rm head dirname env; do
  ln -s "$(command -v "$tool")" "$tmp/nojq/$tool"
done
expect_fail "jq is not installed" "jq is not installed" env PATH="$tmp/nojq" "$root/$timing" --junit "$tmp/junit.xml"

# A result file without a total cannot pass.
grep -v '<testsuites' "$tmp/junit.xml" >"$tmp/broken.xml"
expect_fail "no total in the result file" "no total" "$timing" --junit "$tmp/broken.xml"
expect_fail "a missing result file" "no result file" "$timing" --junit "$tmp/absent.xml"

# The interfaces' unit tests (plan m5, "Fast-tier cost"; plan mU, task B1b): when `just
# ui-check` left a tree's seconds and results and named the tree in its marker, each suite
# is a row, the seconds join the total under the one limit, and the files and the marker
# are removed so that each tree is counted once. --ui names the folder that holds ui/,
# ui-next/ and the marker, as target/ does.
mkdir -p "$tmp/t/ui" "$tmp/t/ui-next"
put_tree() { # <folder> <seconds> <suite>
  printf '%s\n' "$2" >"$tmp/t/$1/unit-seconds"
  cat >"$tmp/t/$1/unit-junit.xml" <<XML
<?xml version="1.0" encoding="UTF-8" ?>
<testsuites name="vitest tests" tests="3" failures="0" errors="0" time="0.110">
    <testsuite name="src/app.test.tsx" timestamp="2026-11-21T15:37:14.042Z" tests="2" failures="0" errors="0" skipped="0" time="0.030">
    </testsuite>
    <testsuite name="$3" timestamp="2026-11-21T15:37:14.042Z" tests="1" failures="0" errors="0" skipped="0" time="0.080">
    </testsuite>
</testsuites>
XML
}
put_ui() { # <seconds>: the old tree alone, named by the marker
  put_tree ui "$1" src/shell.test.ts
  printf 'ui\n' >"$tmp/t/ui-check-ran"
}
put_ui 1.250
expect_pass "the interface's unit tests counted" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
grep -q -E '^ui: src/app.test.tsx +2 +0\.030$' "$tmp/out" || { cat "$tmp/out"; fail "a row per suite of the interface's tests"; }
grep -q -F 'test time 3.750s, limit 300s' "$tmp/out" || { cat "$tmp/out"; fail "the interface's seconds join the total"; }
[ ! -e "$tmp/t/ui/unit-seconds" ] && [ ! -e "$tmp/t/ui/unit-junit.xml" ] && [ ! -e "$tmp/t/ui-check-ran" ] ||
  fail "the interface's files and the marker are removed once counted"
expect_pass "a second run without them" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
grep -q -F 'test time 2.500s,' "$tmp/out" || { cat "$tmp/out"; fail "the interface's seconds are counted once"; }
put_ui 298.000
expect_pass "the two together over the one limit" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
grep -q -F "warning: test time 300.500s exceeds the limit of 300s" "$tmp/out" || { cat "$tmp/out"; fail "the two together over the one limit: warned, not failed"; }
put_ui NaN
expect_fail "seconds that are not a number" "are not a number" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
rm -f "$tmp/t/ui/unit-seconds" "$tmp/t/ui/unit-junit.xml" "$tmp/t/ui-check-ran"

# Two trees, each counted exactly once, as two rows of their own.
put_tree ui 1.250 src/shell.test.ts
put_tree ui-next 0.500 src/api/client.test.ts
printf 'ui\nnext\n' >"$tmp/t/ui-check-ran"
expect_pass "two trees counted once each" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
grep -q -E '^ui: src/shell.test.ts +1 +0\.080$' "$tmp/out" && grep -q -E '^ui-next: src/api/client.test.ts +1 +0\.080$' "$tmp/out" ||
  { cat "$tmp/out"; fail "each tree's suites are rows of their own"; }
[ "$(grep -c -E '^ui(-next)?: ' "$tmp/out")" = 4 ] || { cat "$tmp/out"; fail "each suite of each tree once"; }
grep -q -F 'test time 4.250s, limit 300s' "$tmp/out" || { cat "$tmp/out"; fail "both trees' seconds join the total once"; }
[ -z "$(find "$tmp/t" -type f)" ] || fail "both trees' files and the marker are removed once counted"
# A tree the marker names whose files are missing, or cannot be read.
put_tree ui 1.250 src/shell.test.ts
printf 'ui\nnext\n' >"$tmp/t/ui-check-ran"
expect_fail "a tree the marker names with no files" "names next, and its results in $tmp/t/ui-next are missing or unreadable" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
put_tree ui-next 0.500 src/api/client.test.ts
rm "$tmp/t/ui-next/unit-junit.xml"
expect_fail "a tree the marker names with a file missing" "missing or unreadable" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
printf 'pixel\n' >"$tmp/t/ui-check-ran"
expect_fail "a marker that names no tree" "names a tree that is not ui or next: pixel" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
# A tree's files with no marker naming them: left by a run that was never counted.
rm -f "$tmp/t/ui-check-ran"
find "$tmp/t" -type f -delete
put_tree ui-next 0.500 src/api/client.test.ts
expect_fail "a stale tree's files without the marker" "holds unit test results that $tmp/t/ui-check-ran does not name" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
printf 'ui\n' >"$tmp/t/ui-check-ran"
put_tree ui 1.250 src/shell.test.ts
expect_fail "a stale tree's files beside a marker of the other" "$tmp/t/ui-next holds unit test results" "$timing" --junit "$tmp/junit.xml" --ui "$tmp/t"
find "$tmp/t" -type f -delete

# The two parts CI runs in jobs of their own (`--part`), against a cargo that only records
# what nextest was asked and leaves the recorded result file: `sweeps` is one expression,
# `fast` is exactly `not` of it, so the two are the whole; without a part nothing is
# filtered; the interface's seconds are counted in `fast` and never in `sweeps`. Each run
# names a folder of its own for those seconds, so the real target/ is never read.
mkdir -p "$tmp/fake" "$tmp/target/nextest/default" "$tmp/fake-ui/ui"
cat >"$tmp/fake/cargo" <<SH
#!/usr/bin/env bash
case "\$1" in
  metadata) echo '{"target_directory":"$tmp/target"}' ;;
  nextest) printf '%s\n' "\$@" >"$tmp/asked"; cp "$tmp/junit.xml" "$tmp/target/nextest/default/junit.xml" ;;
  *) exit 9 ;;
esac
SH
chmod +x "$tmp/fake/cargo"
fake() { env PATH="$tmp/fake:$PATH" "$@" --ui "$tmp/fake-ui"; }
asked() { tr '\n' ' ' <"$tmp/asked"; }
lines() { wc -l <"$tmp/asked" | tr -d ' '; }
expect_pass "every fast test" fake "$timing"
[ "$(asked)" = "nextest run --workspace --profile default " ] || fail "the whole is not filtered: $(asked)"
grep -q -x -F 'tests run: every fast test' "$tmp/out" || { cat "$tmp/out"; fail "the whole names itself"; }
expect_pass "the part sweeps" fake "$timing" --part sweeps
sweeps=$(sed -n '7p' "$tmp/asked")
[ "$(sed -n '6p' "$tmp/asked")" = "-E" ] && [ "$(lines)" = 7 ] &&
  case "$sweeps" in *'group(crash-sweeps)'*) true ;; *) false ;; esac ||
  fail "sweeps is one expression with the group crash-sweeps: $(asked)"
grep -q -x -F "tests run: the part sweeps: $sweeps" "$tmp/out" || { cat "$tmp/out"; fail "the part sweeps names its expression"; }
expect_pass "the part fast" fake "$timing" --part fast
[ "$(sed -n '6p' "$tmp/asked")" = "-E" ] && [ "$(sed -n '7p' "$tmp/asked")" = "not ($sweeps)" ] && [ "$(lines)" = 7 ] ||
  fail "fast is exactly not (the sweeps): $(asked)"
# The interface's seconds: left alone by sweeps, counted once by fast.
printf '1.250\n' >"$tmp/fake-ui/ui/unit-seconds"
printf 'ui\n' >"$tmp/fake-ui/ui-check-ran"
cat >"$tmp/fake-ui/ui/unit-junit.xml" <<'XML'
<testsuites name="vitest tests" tests="1" failures="0" errors="0" time="0.010">
    <testsuite name="src/app.test.tsx" tests="1" failures="0" errors="0" skipped="0" time="0.010">
    </testsuite>
</testsuites>
XML
expect_pass "sweeps without the interface" fake "$timing" --part sweeps
grep -q -F 'test time 2.500s,' "$tmp/out" && [ -e "$tmp/fake-ui/ui/unit-seconds" ] && [ -e "$tmp/fake-ui/ui-check-ran" ] ||
  { cat "$tmp/out"; fail "sweeps neither counts nor removes the interface's seconds"; }
expect_pass "fast with the interface" fake "$timing" --part fast
grep -q -F 'test time 3.750s,' "$tmp/out" && [ ! -e "$tmp/fake-ui/ui/unit-seconds" ] && [ ! -e "$tmp/fake-ui/ui-check-ran" ] ||
  { cat "$tmp/out"; fail "fast counts the interface's seconds once"; }
expect_fail "a part that is not there" "the part must be fast or sweeps" fake "$timing" --part slow

# The real run, opt-in because it runs the whole fast tier a second time: the fast tests,
# with a limit no run can meet.
if [ "${WHIZBANG_SLOW_TESTS:-}" = "1" ]; then
  expect_pass "the real fast tests under a zero limit" "$timing" --limit 0
  grep -q -E "warning: test time [0-9.]+s exceeds the limit of 0s" "$tmp/out" || { cat "$tmp/out"; fail "the real fast tests under a zero limit: warned, not failed"; }
  grep -q -F 'whizbang::it' "$tmp/out" || { cat "$tmp/out"; fail "the real run prints a row for the binary's tests"; }
else
  echo "skip: the real run under a zero limit; set WHIZBANG_SLOW_TESTS=1 (just test-scripts-slow)"
fi

finished
