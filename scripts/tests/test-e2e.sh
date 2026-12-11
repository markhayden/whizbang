#!/usr/bin/env bash
# The Chrome tier's table and its limit (scripts/e2e.sh), against saved Playwright reports,
# so no browser is started: the seconds by file, a failed case, the limit of 300 seconds.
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
here() { env -u WHIZBANG_E2E_LIMIT -u WHIZBANG_E2E_SHARD "$@"; }

report 1500 expected >"$tmp/ok.json"
expect_pass "every case passed under the limit" here "$e2e" --report "$tmp/ok.json"
grep -q -E '^shell\.spec\.ts +2 +2 +2\.000$' "$tmp/out" || { cat "$tmp/out"; fail "a row per file: cases, passed and seconds"; }
grep -q -E '^security\.spec\.ts +1 +1 +0\.250$' "$tmp/out" || { cat "$tmp/out"; fail "the cases of a nested group count for their file"; }
grep -q -F 'test time 2.250s over 3 cases, limit 300s' "$tmp/out" || { cat "$tmp/out"; fail "the total and the limit of 300 s"; }

report 1500 unexpected >"$tmp/failed.json"
expect_fail "a failed case" "a case failed (2 of 3 passed)" here "$e2e" --report "$tmp/failed.json"
report 1500 flaky >"$tmp/flaky.json"
expect_fail "a case that passed only on a retry" "a case failed (2 of 3 passed)" here "$e2e" --report "$tmp/flaky.json"

report 300000 expected >"$tmp/long.json"
expect_pass "a run over 300 s" here "$e2e" --report "$tmp/long.json"
grep -q -F "warning: test time 300.750s exceeds the limit of 300s" "$tmp/out" || { cat "$tmp/out"; fail "a run over 300 s: warned, not failed"; }
expect_pass "--limit" here "$e2e" --report "$tmp/long.json" --limit 260
grep -q -F 'limit 260s: from --limit' "$tmp/out" || { cat "$tmp/out"; fail "--limit says so"; }
expect_pass "the environment's limit" env WHIZBANG_E2E_LIMIT=1 "$e2e" --report "$tmp/ok.json"
grep -q -E "warning: test time [0-9.]+s exceeds the limit of 1s" "$tmp/out" || { cat "$tmp/out"; fail "the environment's limit: warned, not failed"; }
expect_fail "a limit that is not a number" "must be a number of seconds" here "$e2e" --report "$tmp/ok.json" --limit 1e3

# A shard: its own cases are held to the limit of one shard, 150 s (half the tier's 300), and the line says
# which shard it is.
expect_pass "a shard" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=2/2 "$e2e" --report "$tmp/ok.json"
grep -q -F "limit 150s: the Chrome tier's limit for one shard (plan m5), shard 2/2" "$tmp/out" || { cat "$tmp/out"; fail "a shard says its limit and which it is"; }
report 150000 expected >"$tmp/shard-long.json"
expect_pass "a shard over 150 s" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=1/2 "$e2e" --report "$tmp/shard-long.json"
grep -q -F "warning: test time 150.750s exceeds the limit of 150s" "$tmp/out" || { cat "$tmp/out"; fail "a shard over 150 s: warned, not failed"; }
expect_pass "the whole tier at the same time, under 300 s" here "$e2e" --report "$tmp/shard-long.json"
expect_pass "a shard's --limit" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=1/2 "$e2e" --report "$tmp/shard-long.json" --limit 160
expect_fail "a shard that is not k/n" "must be <k>/<n>" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=half "$e2e" --report "$tmp/ok.json"
expect_fail "a shard past the last" "past the last" env -u WHIZBANG_E2E_LIMIT WHIZBANG_E2E_SHARD=3/2 "$e2e" --report "$tmp/ok.json"

# The cases a shard takes (scripts/e2e.sh, "WHIZBANG_E2E_SHARD"): dealt round robin from a
# list of the cases, sorted by file and line, nested groups included, each case in exactly one
# shard, by an anchored path, so run.spec.ts never names gallery-run.spec.ts's cases.
cat >"$tmp/list.json" <<'JSON'
{ "config": { "rootDir": "/w/ui/e2e" },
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
[ "$(cat "$tmp/shard-1")" = '^/w/ui/e2e/gallery-run\.spec\.ts$:9
^/w/ui/e2e/run\.spec\.ts$:40
^/w/ui/e2e/send\.spec\.ts$:30' ] || { cat "$tmp/shard-1"; fail "shard 1 takes the first, third and fifth case, by file and line"; }
[ "$(cat "$tmp/shard-2")" = '^/w/ui/e2e/run\.spec\.ts$:9
^/w/ui/e2e/send\.spec\.ts$:12' ] || { cat "$tmp/shard-2"; fail "shard 2 takes the second and fourth"; }
[ "$(cat "$tmp/shard-1" "$tmp/shard-2" | sort | uniq -d)" = "" ] || fail "a case is in two shards"
[ "$(cat "$tmp/shard-1" "$tmp/shard-2" | wc -l | tr -d ' ')" = 5 ] || fail "every case is in a shard"
expect_fail "a list with no shard named" "needs WHIZBANG_E2E_SHARD" env -u WHIZBANG_E2E_SHARD "$e2e" --shard-of "$tmp/list.json"

# One report: a second is refused, as is a switch of the trees the script no longer has.
expect_fail "two reports" "usage" here "$e2e" --report "$tmp/ok.json" --report "$tmp/ok.json"
expect_fail "the old tree's switch" "usage" here "$e2e" --old-all

echo '{ "suites": [] }' >"$tmp/empty.json"
expect_fail "a report with no case" "holds no case" here "$e2e" --report "$tmp/empty.json"
expect_fail "no report" "no report at" here "$e2e" --report "$tmp/absent.json"
echo 'not json' >"$tmp/broken.json"
expect_fail "a report that cannot be read" "cannot be read" here "$e2e" --report "$tmp/broken.json"

# The recipe runs exactly this script, and the Playwright configuration keeps the tier's
# rules: Chrome as installed, one worker, no retry, 30 seconds a case, the JSON report
# where the script reads it, the project `page` on the page the fixture host embeds and
# `gallery` on the gallery build the script makes (plan mU, task S).
grep -q -x -F '    scripts/e2e.sh' justfile || fail "justfile: e2e must run scripts/e2e.sh"
config=ui/playwright.config.ts
for line in '  workers: 1,' '  retries: 0,' '  timeout: 30_000,' '    channel: "chrome",' \
  '  reporter: [["list"], ["json", { outputFile: "../target/e2e/report.json" }], ["html", { outputFolder: "../target/e2e/html", open: "never" }]],' \
  '    { name: "page", testIgnore: ["**/gallery*.spec.ts", "**/shell.spec.ts"], use: { pageDir: "" } },' \
  '    { name: "gallery", testMatch: [...screenshots, "**/shell.spec.ts"], use: { pageDir: resolve("../target/ui-gallery") } },'; do
  grep -q -x -F -e "$line" "$config" || fail "$config must hold: $line"
done
grep -q -F 'const page = pageDir ? ["--page-dir", pageDir] : [];' ui/e2e/fixtures.ts ||
  fail "ui/e2e/fixtures.ts starts the fixture host without --page-dir when the project names no folder"
# One tree: the old tree's retirements are gone with it.
[ ! -e scripts/e2e-retired ] && [ ! -e ui-next ] || fail "scripts/e2e-retired/ and ui-next/ went with the switch-over"

finished
