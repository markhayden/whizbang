#!/usr/bin/env bash
# The Chrome tier's table and its limit (scripts/e2e.sh), against saved Playwright reports,
# so no browser is started: the seconds by file, a failed case, the limit of 240 seconds.
source "$(dirname "$0")/lib.sh"

e2e=scripts/e2e.sh
# report <ms of the first case> <status of the second case>
report() {
  cat <<JSON
{
  "suites": [
    { "title": "shell.spec.ts", "file": "shell.spec.ts", "specs": [
      { "title": "a", "tests": [ { "status": "expected", "results": [ { "duration": $1, "status": "passed", "retry": 0 } ] } ] },
      { "title": "b", "tests": [ { "status": "$2", "results": [ { "duration": 500, "status": "passed", "retry": 0 } ] } ] }
    ] },
    { "title": "security.spec.ts", "file": "security.spec.ts", "specs": [], "suites": [
      { "title": "inner", "file": "security.spec.ts", "specs": [
        { "title": "c", "tests": [ { "status": "expected", "results": [ { "duration": 250, "status": "passed", "retry": 0 } ] } ] }
      ] }
    ] }
  ]
}
JSON
}
here() { env -u WHIZBANG_E2E_LIMIT -u WHIZBANG_E2E_SHARD -u WHIZBANG_E2E_TREES "$@"; }

report 1500 expected >"$tmp/ok.json"
expect_pass "every case passed under the limit" here "$e2e" --report "$tmp/ok.json"
grep -q -E '^shell\.spec\.ts +2 +2 +2\.000$' "$tmp/out" || { cat "$tmp/out"; fail "a row per file: cases, passed and seconds"; }
grep -q -E '^security\.spec\.ts +1 +1 +0\.250$' "$tmp/out" || { cat "$tmp/out"; fail "the cases of a nested group count for their file"; }
grep -q -F 'test time 2.250s over 3 cases, limit 240s' "$tmp/out" || { cat "$tmp/out"; fail "the total and the limit of 240 s"; }

report 1500 unexpected >"$tmp/failed.json"
expect_fail "a failed case" "a case failed (2 of 3 passed)" here "$e2e" --report "$tmp/failed.json"
report 1500 flaky >"$tmp/flaky.json"
expect_fail "a case that passed only on a retry" "a case failed (2 of 3 passed)" here "$e2e" --report "$tmp/flaky.json"

report 240000 expected >"$tmp/long.json"
expect_pass "a run over 240 s" here "$e2e" --report "$tmp/long.json"
grep -q -F "warning: test time 240.750s exceeds the limit of 240s" "$tmp/out" || { cat "$tmp/out"; fail "a run over 240 s: warned, not failed"; }
expect_pass "--limit" here "$e2e" --report "$tmp/long.json" --limit 260
grep -q -F 'limit 260s: from --limit' "$tmp/out" || { cat "$tmp/out"; fail "--limit says so"; }
expect_pass "the environment's limit" env WHIZBANG_E2E_LIMIT=1 "$e2e" --report "$tmp/ok.json"
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 1s" "$tmp/out" || { cat "$tmp/out"; fail "the environment's limit: warned, not failed"; }
expect_fail "a limit that is not a number" "must be a number of seconds" here "$e2e" --report "$tmp/ok.json" --limit 1e3

# A shard: its own cases are held to the limit of one shard, 120 s (half the tier's 240), and the line says
# which shard it is.
expect_pass "a shard" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=2/2 "$e2e" --report "$tmp/ok.json"
grep -q -F "limit 120s: the Chrome tier's limit for one shard (plan m5), shard 2/2" "$tmp/out" || { cat "$tmp/out"; fail "a shard says its limit and which it is"; }
report 120000 expected >"$tmp/shard-long.json"
expect_pass "a shard over 120 s" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=1/2 "$e2e" --report "$tmp/shard-long.json"
grep -q -F "warning: test time 120.750s exceeds the limit of 120s" "$tmp/out" || { cat "$tmp/out"; fail "a shard over 120 s: warned, not failed"; }
expect_pass "the whole tier at the same time, under 240 s" here "$e2e" --report "$tmp/shard-long.json"
expect_pass "a shard's --limit" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=1/2 "$e2e" --report "$tmp/shard-long.json" --limit 130
expect_fail "a shard that is not k/n" "must be <k>/<n>" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=half "$e2e" --report "$tmp/ok.json"
expect_fail "a shard past the last" "past the last" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=3/2 "$e2e" --report "$tmp/ok.json"

# The cases a shard takes (scripts/e2e.sh, "WHIZBANG_E2E_SHARD"): dealt round robin from a
# tree's list, sorted by file and line, nested groups included, each case in exactly one
# shard, by an anchored path, so run.spec.ts never names gallery-run.spec.ts's cases.
cat >"$tmp/list.json" <<'JSON'
{ "config": { "rootDir": "/w/ui-next/e2e" },
  "suites": [
    { "title": "run.spec.ts", "file": "run.spec.ts", "specs": [
      { "title": "b", "file": "run.spec.ts", "line": 40, "tests": [ { "projectName": "page" } ] },
      { "title": "a", "file": "run.spec.ts", "line": 9, "tests": [ { "projectName": "page" } ] }
    ] },
    { "title": "gallery-run.spec.ts", "file": "gallery-run.spec.ts", "specs": [
      { "title": "g", "file": "gallery-run.spec.ts", "line": 9, "tests": [ { "projectName": "gallery" } ] }
    ] },
    { "title": "send.spec.ts", "file": "send.spec.ts", "specs": [], "suites": [
      { "title": "inner", "file": "send.spec.ts", "specs": [
        { "title": "c", "file": "send.spec.ts", "line": 12, "tests": [ { "projectName": "page" } ] },
        { "title": "d", "file": "send.spec.ts", "line": 30, "tests": [ { "projectName": "page" } ] }
      ] }
    ] }
  ] }
JSON
WHIZBANG_E2E_SHARD=1/2 "$e2e" --shard-of "$tmp/list.json" >"$tmp/shard-1" || fail "shard 1 of a list"
WHIZBANG_E2E_SHARD=2/2 "$e2e" --shard-of "$tmp/list.json" >"$tmp/shard-2" || fail "shard 2 of a list"
[ "$(cat "$tmp/shard-1")" = '^/w/ui-next/e2e/gallery-run\.spec\.ts$:9
^/w/ui-next/e2e/run\.spec\.ts$:40
^/w/ui-next/e2e/send\.spec\.ts$:30' ] || { cat "$tmp/shard-1"; fail "shard 1 takes the first, third and fifth case, by file and line"; }
[ "$(cat "$tmp/shard-2")" = '^/w/ui-next/e2e/run\.spec\.ts$:9
^/w/ui-next/e2e/send\.spec\.ts$:12' ] || { cat "$tmp/shard-2"; fail "shard 2 takes the second and fourth"; }
[ "$(cat "$tmp/shard-1" "$tmp/shard-2" | sort | uniq -d)" = "" ] || fail "a case is in two shards"
[ "$(cat "$tmp/shard-1" "$tmp/shard-2" | wc -l | tr -d ' ')" = 5 ] || fail "every case is in a shard"
expect_fail "a list with no shard named" "needs WHIZBANG_E2E_SHARD" env -u WHIZBANG_E2E_SHARD "$e2e" --shard-of "$tmp/list.json"

# The trees to run: both, or the old one alone, as CI's macOS jobs run it until the
# switch-over (plan mU, task C1); anything else is refused before anything runs.
expect_pass "the old tree alone" here env WHIZBANG_E2E_TREES=ui "$e2e" --report "$tmp/ok.json"
expect_pass "both trees, by name" here env WHIZBANG_E2E_TREES=both "$e2e" --report "$tmp/ok.json"
expect_fail "a tree that is not one" "WHIZBANG_E2E_TREES must be both or ui" here env WHIZBANG_E2E_TREES=next "$e2e" --report "$tmp/ok.json"

# Two trees, each report read once: a table each, their sum held to the one limit.
report 1500 expected >"$tmp/old.json"
report 100000 expected >"$tmp/next.json"
expect_pass "two trees' reports" here "$e2e" --report "$tmp/old.json" --report "$tmp/next.json"
[ "$(grep -c -E '^shell\.spec\.ts ' "$tmp/out")" = 2 ] || { cat "$tmp/out"; fail "a table for each tree"; }
grep -q -F 'test time 103.000s over 6 cases, limit 240s' "$tmp/out" || { cat "$tmp/out"; fail "both trees summed, each once"; }
report 120000 expected >"$tmp/next.json"
expect_pass "two trees over the limit together" here "$e2e" --report "$tmp/shard-long.json" --report "$tmp/next.json"
grep -q -F "warning: test time 241.500s exceeds the limit of 240s" "$tmp/out" || { cat "$tmp/out"; fail "two trees over the limit together: warned, not failed"; }
expect_pass "two trees in a shard over its 120 s together" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=1/2 "$e2e" --report "$tmp/old.json" --report "$tmp/next.json"
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 120s" "$tmp/out" || { cat "$tmp/out"; fail "two trees in a shard over its 120 s together: warned, not failed"; }
report 1500 unexpected >"$tmp/next-failed.json"
expect_fail "a failed case of the second tree" "a case failed (5 of 6 passed)" here "$e2e" --report "$tmp/old.json" --report "$tmp/next-failed.json"
expect_fail "--old-all with a saved report" "usage" here "$e2e" --old-all --report "$tmp/old.json"

echo '{ "suites": [] }' >"$tmp/empty.json"
expect_fail "a tree whose report holds no case" "holds no case" here "$e2e" --report "$tmp/ok.json" --report "$tmp/empty.json"
expect_fail "a report with no case" "holds no case" here "$e2e" --report "$tmp/empty.json"
expect_fail "no report" "no report at" here "$e2e" --report "$tmp/absent.json"
echo 'not json' >"$tmp/broken.json"
expect_fail "a report that cannot be read" "cannot be read" here "$e2e" --report "$tmp/broken.json"

# The recipe runs exactly this script, and the Playwright configuration keeps the tier's
# rules: Chrome as installed, one worker, no retry, 30 seconds a case, the JSON report
# where the script reads it.
grep -q -x -F '    scripts/e2e.sh' justfile || fail "justfile: e2e must run scripts/e2e.sh"
for config in ui/playwright.config.ts ui-next/playwright.config.ts; do
for line in '  workers: 1,' '  retries: 0,' '  timeout: 30_000,' '    channel: "chrome",' \
  '  reporter: [["list"], ["json", { outputFile: "../target/e2e/report.json" }], ["html", { outputFolder: "../target/e2e/html", open: "never" }]],'; do
  [ "$config" = ui/playwright.config.ts ] || line=${line//target\/e2e\//target/e2e/ui-next/}
  grep -q -x -F -e "$line" "$config" || fail "$config must hold: $line"
done
done

# The retirements (plan mU, "How new tests stay inside the budgets"): owners.tsv names every
# old case and every old unit group exactly once, each given to tasks of the plan; every
# line of every task's file names an old case or group that is there, a replacement that is
# there in the new tree, and a task owners.tsv gives it to.
owners=scripts/e2e-retired/owners.tsv
[ -f "$owners" ] || fail "$owners is missing"
rows() { grep -v -e '^#' -e '^[[:space:]]*$' "$1" || true; }
# The old tree as it is: each case, file and title; each unit group, file and describe.
for file in ui/e2e/*.spec.ts; do
  sed -n 's/^ *test("\([^"]*\)".*$/\1/p' "$file" | while IFS= read -r title; do printf 'case\t%s\t%s\n' "$file" "$title"; done
done >"$tmp/old-cases"
[ "$(wc -l <"$tmp/old-cases" | tr -d ' ')" = 62 ] || fail "the old tree has 62 cases, found $(wc -l <"$tmp/old-cases" | tr -d ' ')"
find ui/src -name '*.test.ts' -o -name '*.test.tsx' | sort | while IFS= read -r file; do
  sed -n 's/^describe("\([^"]*\)".*$/\1/p' "$file" | while IFS= read -r title; do printf 'unit\t%s\t%s\n' "$file" "$title"; done
done >"$tmp/old-units"
cat "$tmp/old-cases" "$tmp/old-units" | sort >"$tmp/old"
rows "$owners" | cut -f 1-3 | sort >"$tmp/owned"
cmp -s "$tmp/old" "$tmp/owned" ||
  { diff "$tmp/old" "$tmp/owned" >&2 || true; fail "$owners must name every old case and unit group exactly once (< the old tree, > $owners)"; }
[ -z "$(cut -f 3 "$tmp/old-units" | sort | uniq -d)" ] || fail "an old unit group's title is in two files; scripts/ui.sh leaves groups out by title"
tasks='b1a b1b b1c b1c-2 b1c-3 b0a b0b b0c b0d b0e b0f h1 h2 b2a b2b b3 b4a b4b b5a b5b b6 b7 b8 b9a b9b s'
rows "$owners" | while IFS=$'\t' read -r kind file title owned; do
  [ -n "$owned" ] || fail "$owners: no task for $file · $title"
  for task in ${owned//,/ }; do
    case " $tasks " in *" $task "*) ;; *) fail "$owners: $task, for $file · $title, is no task of plan mU" ;; esac
  done
done
# held <task file>: each line's old case or group is there and is the task's, and its
# replacement is there in the new tree.
held() {
  local file=$1 task
  task=$(basename "$file" .tsv)
  rows "$file" | while IFS=$'\t' read -r old title new replacement; do
    [ -n "$replacement" ] || { echo "$file: a line is not an old file, its title, a new file and its title: $old · $title"; return 1; }
    owned=$(awk -F '\t' -v f="$old" -v t="$title" '$2 == f && $3 == t { print $4 }' "$owners")
    [ -n "$owned" ] || { echo "$file: $old · $title is no old case or unit group of $owners"; return 1; }
    case ",$owned," in *",$task,"*) ;; *) echo "$file: $old · $title is given to $owned, not $task"; return 1 ;; esac
    case "$old" in
      ui/e2e/*) case "$new" in ui-next/e2e/*.spec.ts) ;; *) echo "$file: an old case's replacement is a case of ui-next/e2e/: $new"; return 1 ;; esac
        grep -F -e "test(\"$replacement\"" "$new" >/dev/null 2>&1 || { echo "$file: no case \"$replacement\" in $new"; return 1; } ;;
      ui/src/*) case "$new" in ui-next/src/*.test.ts | ui-next/src/*.test.tsx) ;; *) echo "$file: an old group's replacement is a test file of ui-next/src/: $new"; return 1 ;; esac
        grep -F -e "describe(\"$replacement\"" "$new" >/dev/null 2>&1 || { echo "$file: no group \"$replacement\" in $new"; return 1; } ;;
      *) echo "$file: $old is not of ui/e2e/ or ui/src/"; return 1 ;;
    esac
  done
}
for file in scripts/e2e-retired/*.tsv; do
  [ "$file" != "$owners" ] || continue
  out=$(held "$file") || fail "$out"
done
[ "$(rows scripts/e2e-retired/b1b.tsv | cut -f 1 | grep -c '^ui/e2e/')" = 4 ] || fail "b1b.tsv retires four cases: the guard's three and the page's origins; the token case waits for Home (B6)"
[ "$(rows scripts/e2e-retired/b6.tsv | cut -f 1 | grep -c '^ui/e2e/')" = 2 ] || fail "b6.tsv retires two cases: the third kit and the token case that shows Home; home · lists pictures waits for B2b, and inputs · a picture picked in search for B3"
[ "$(rows scripts/e2e-retired/b2a.tsv | cut -f 1 | grep -c '^ui/e2e/')" = 1 ] || fail "b2a.tsv retires one case: readiness · each choice; readiness · a paid run, run · five use cases, run · a value refused and send · run again go on to run, and B3 retires them"
[ "$(rows scripts/e2e-retired/b2b.tsv | grep '^ui/e2e/' | cut -f 1,2 | sort -u | wc -l | tr -d ' ')" = 4 ] || fail "b2b.tsv retires four cases: inputs · variadic, inputs · artifact port, security · upload over the limit, and home · lists pictures with B6's case; inputs · box and stroke, changed on disk and picked in search go on to run, and B3 retires them"
[ "$(rows scripts/e2e-retired/b8.tsv | cut -f 1 | grep -c '^ui/e2e/')" = 5 ] || fail "b8.tsv retires five cases: models ×5; status · ProgressBar, SpendMeter, AllowanceBar, CostTable waits for B3"
[ "$(rows scripts/e2e-retired/b3.tsv | grep '^ui/e2e/' | cut -f 1,2 | sort -u | wc -l | tr -d ' ')" = 20 ] || fail "b3.tsv retires twenty cases: reconnect ×2, run ×9, send ×5, readiness · a paid run, inputs · box and stroke, changed on disk and picked in search"
[ "$(rows scripts/e2e-retired/b4a.tsv | grep '^ui/e2e/' | cut -f 1,2 | sort -u | wc -l | tr -d ' ')" = 4 ] || fail "b4a.tsv retires four cases: canvas, compare ×2 and connections; compare · a pinned baseline is B9b's"
[ "$(rows scripts/e2e-retired/b4b.tsv | grep -c '^ui/e2e/')" = 0 ] && [ "$(rows scripts/e2e-retired/b4b.tsv | grep '^ui/src/' | cut -f 1,2 | sort -u | wc -l | tr -d ' ')" = 2 ] || fail "b4b.tsv retires no case and two unit groups: the result screen's two, which span B4a and B4b"
[ "$(rows scripts/e2e-retired/b5b.tsv | grep '^ui/e2e/' | cut -f 1,2 | sort -u | wc -l | tr -d ' ')" = 1 ] || fail "b5b.tsv retires one case: command · a check sent from a removal; command · copy command is B7's"
# A line that is wrong in each way is found.
mkdir -p "$tmp/retired"
bad() { printf '%s\n' "$2" >"$tmp/retired/$1.tsv"; out=$(held "$tmp/retired/$1.tsv") && fail "a bad line passed: $2"; printf '%s\n' "$out"; }
bad b1b $'ui/e2e/home.spec.ts\tno such case\tui-next/e2e/home.spec.ts\tthe page loads nothing from any origin but its host' | grep -F 'is no old case' >/dev/null ||
  fail "an old case that is not there is found"
bad b3 $'ui/e2e/home.spec.ts\tthe page loads nothing from any origin but its host\tui-next/e2e/home.spec.ts\tthe page loads nothing from any origin but its host' | grep -F 'not b3' >/dev/null ||
  fail "a case retired by a task that does not own it is found"
bad b1b $'ui/e2e/home.spec.ts\tthe page loads nothing from any origin but its host\tui-next/e2e/home.spec.ts\tno such replacement' | grep -F 'no case "no such replacement"' >/dev/null ||
  fail "a replacement that is not there is found"
bad b1b $'ui/src/format.test.ts\tformat\tui-next/src/format.test.ts\tno such group' | grep -F 'no group' >/dev/null ||
  fail "a replacement group that is not there is found"

finished
