#!/usr/bin/env bash
# `scripts/ui.sh check` (`just ui-check`, in `ci-without-scripts` and so in the jobs
# `check (<runner>)`) and `scripts/ui.sh build` (plan m5, task U1; plan mU, tasks B1b and
# S): the check fails on a type error, on a src/tokens.css that is not what the token export
# gives, on a colour that is not a token, on unit tests over their seconds, on a stale
# ui/dist/, on a file of ui/dist/ that git does not track, and on a host's list of embedded
# files that is not the one the build writes; the build writes that list. It passes on the
# tree as it is and leaves its seconds, results and marker for scripts/timing.sh. Each case
# runs in a throwaway copy, with the packages of this checkout, so nothing here is changed.
# Needs the pinned Node; the packages are installed first when they are missing.
source "$(dirname "$0")/lib.sh"

scripts/ui.sh install >/dev/null
copy=$tmp/repo
# The copy holds the tree alone, no docs/: the unit tests that read the repository's other
# files are told so, and skip.
export WHIZBANG_UI_TREES_ALONE=1
mkdir -p "$copy/scripts" "$copy/crates/whizbang-serve/src/play"
cp scripts/ui.sh scripts/tool-versions.txt scripts/thread-guard.sh "$copy/scripts/"
cp crates/whizbang-serve/src/play/assets.rs "$copy/crates/whizbang-serve/src/play/"
# ui/ as git tracks it, and the packages of this checkout beside it, older than its lock
# file so that the copy does not install them again.
git ls-files ui | while IFS= read -r path; do
  mkdir -p "$copy/$(dirname "$path")"
  cp "$path" "$copy/$path"
done
ln -s "$root/ui/node_modules" "$copy/ui/node_modules"
touch -r ui/node_modules/.package-lock.json "$copy/ui/package-lock.json"
(cd "$copy" && git init -q && git add -A && git -c user.name=test -c user.email=test@example.invalid commit -q -m copy)
check() { (cd "$copy" && scripts/ui.sh check "$@"); }
restore() { (cd "$copy" && git checkout -q -- . && git clean -q -f -d -e ui/node_modules); }
assets=crates/whizbang-serve/src/play/assets.rs

expect_pass "the tree as it is" check
grep -q -F "ui/dist/ is what the sources build, tracked, and listed in $assets" "$tmp/out" || { cat "$tmp/out"; fail "says what passed"; }
[ -s "$copy/target/ui/unit-seconds" ] && [ -s "$copy/target/ui/unit-junit.xml" ] ||
  fail "leaves the unit tests' seconds and results for scripts/timing.sh"
[ "$(cat "$copy/target/ui-check-ran")" = ui ] || fail "the marker names the tree it ran"
grep -q -E 'took [0-9.]+s, limit 20s' "$tmp/out" || { cat "$tmp/out"; fail "says the unit tests' seconds and their limit"; }

# A type error: a number where a string is wanted.
printf '\nexport const wrong: string = 1;\n' >>"$copy/ui/src/format.ts"
expect_fail "a type error" "the type check of ui/ failed" check
restore
[ ! -e "$copy/target/ui-check-ran" ] && [ ! -e "$copy/target/ui/unit-seconds" ] ||
  fail "a check removes what an earlier one left before it runs"
printf '/* by hand */\n' >>"$copy/ui/src/tokens.css"
expect_fail "a tokens.css edited by hand" "is not what ui/scripts/tokens.mjs writes" check
restore
printf '.x { color: #123456; }\n' >>"$copy/ui/src/base.css"
expect_fail "a colour that is not a token" "a unit test of ui/ failed" check
restore
expect_fail "unit tests over their seconds" "over their 0s" env WHIZBANG_UI_LIMIT=0 bash -c 'cd "$1" && scripts/ui.sh check' _ "$copy"
restore

# A stale ui/dist/: a source changed and not built again.
printf '\nexport const changed = "a source changed and not built again";\nconsole.log(changed);\n' >>"$copy/ui/src/main.tsx"
expect_fail "a stale ui/dist/" "ui/dist/ is not what the sources build" check
restore

# A file of ui/dist/ that git does not track.
font=$(cd "$copy/ui/dist" && ls fonts | sed -n 1p)
git -C "$copy" rm -q --cached "ui/dist/fonts/$font"
expect_fail "an untracked file of ui/dist/" "ui/dist/ and what git tracks of it differ" check
git -C "$copy" reset -q --hard

# The host's list without a file of ui/dist/, with one that is not there, and with a type
# that is not the one its ending gives.
sed -i.bak "/fonts\/$font/d" "$copy/$assets"
expect_fail "a list without a built file" "must list exactly the files of ui/dist/" check
restore
sed -i.bak 's|^    asset!("index.html", |    asset!("old.css", "text/css; charset=utf-8"),\n    asset!("index.html", |' "$copy/$assets"
grep -q -F 'old.css' "$copy/$assets" || fail "the edit of the list took"
expect_fail "a list with a file that is not built" "must list exactly the files of ui/dist/" check
restore
sed -i.bak 's|^    asset!("index.html", "text/html; charset=utf-8")|    asset!("index.html", "text/plain")|' "$copy/$assets"
expect_fail "a list with a file of another type" "must list exactly the files of ui/dist/" check
restore
sed -i.bak '/The end of the files\./d' "$copy/$assets"
expect_fail "a list without its marks" "has lost its marks" check
restore

# The build writes ui/dist/ and its list; a changed source moves the hashed name, and the
# list with it.
printf '\nexport const changed = "a source changed";\nconsole.log(changed);\n' >>"$copy/ui/src/main.tsx"
before=$(grep -c -F 'asset!(' "$copy/$assets")
old=$(sed -n 's/^    asset!("\(assets\/index-[^"]*\.js\)".*/\1/p' "$copy/$assets")
expect_pass "the build" bash -c 'cd "$1" && scripts/ui.sh build' _ "$copy"
grep -q -F "and its list in $assets" "$tmp/out" || { cat "$tmp/out"; fail "the build says it wrote the list"; }
new=$(sed -n 's/^    asset!("\(assets\/index-[^"]*\.js\)".*/\1/p' "$copy/$assets")
[ -n "$old" ] && [ -n "$new" ] && [ "$old" != "$new" ] && [ -f "$copy/ui/dist/$new" ] ||
  fail "a changed source is listed under its new hashed name ($old, $new)"
[ "$(grep -c -F 'asset!(' "$copy/$assets")" = "$before" ] || fail "the list holds as many files as before"
(cd "$copy" && git add -A ui/dist "$assets")
expect_pass "the tree once built and its build tracked" check
restore
git -C "$copy" reset -q --hard

# The gallery build is apart, and not committed.
expect_pass "the gallery build" bash -c 'cd "$1" && scripts/ui.sh build --gallery' _ "$copy"
[ -f "$copy/target/ui-gallery/index.html" ] || fail "the gallery build is written into target/ui-gallery/"
expect_fail "an argument that is not one" "usage" bash -c 'cd "$1" && scripts/ui.sh check next' _ "$copy"
expect_fail "--gallery but for a build" "usage" bash -c 'cd "$1" && scripts/ui.sh check --gallery' _ "$copy"

finished
