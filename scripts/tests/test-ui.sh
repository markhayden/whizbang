#!/usr/bin/env bash
# `scripts/ui.sh check` (`just ui-check`, in `ci-without-scripts` and so in the jobs
# `check (<runner>)`). For the old tree, ui/: it fails on a type error, on a stale ui/dist/,
# on a file of ui/dist/ that git does not track, and on a host's list of embedded files that
# is not ui/dist/; it leaves out the old unit groups a retirement file names, and --all runs
# them (plan m5, task U1, item 6; plan mU, task B1b). For the new tree, ui-next/: it fails on
# a type error, on a src/tokens.css that is not what the token export gives, on a colour that
# is not a token, and on unit tests over their seconds. Both pass on the tree as it is, and
# each leaves its seconds and results and the marker naming it for scripts/timing.sh. Each
# case runs in a throwaway copy, with the packages of this checkout, so nothing here is
# changed. Needs the pinned Node; the packages are installed first when they are missing.
source "$(dirname "$0")/lib.sh"

scripts/ui.sh install ui >/dev/null
scripts/ui.sh install next >/dev/null
copy=$tmp/repo
# The copy holds the two trees alone, no docs/: the unit tests that read the repository's
# other files are told so, and skip.
export WHIZBANG_UI_TREES_ALONE=1
mkdir -p "$copy/scripts/e2e-retired" "$copy/crates/whizbang-serve/src/play"
cp scripts/ui.sh scripts/tool-versions.txt scripts/thread-guard.sh "$copy/scripts/"
cp scripts/e2e-retired/*.tsv "$copy/scripts/e2e-retired/"
cp crates/whizbang-serve/src/play/assets.rs "$copy/crates/whizbang-serve/src/play/"
# ui/ as git tracks it, and the packages of this checkout beside it, older than its lock
# file so that the copy does not install them again.
git ls-files ui ui-next | while IFS= read -r path; do
  mkdir -p "$copy/$(dirname "$path")"
  cp "$path" "$copy/$path"
done
for dir in ui ui-next; do
  ln -s "$root/$dir/node_modules" "$copy/$dir/node_modules"
  touch -r "$dir/node_modules/.package-lock.json" "$copy/$dir/package-lock.json"
done
(cd "$copy" && git init -q && git add -A && git -c user.name=test -c user.email=test@example.invalid commit -q -m copy)
check() { (cd "$copy" && scripts/ui.sh check ui "$@"); }
next() { (cd "$copy" && scripts/ui.sh check next "$@"); }
restore() { (cd "$copy" && git checkout -q -- . && git clean -q -f -d -e ui/node_modules -e ui-next/node_modules); }

expect_pass "the tree as it is" check
grep -q -F "ui/dist/ is what the sources build" "$tmp/out" || { cat "$tmp/out"; fail "says what passed"; }
[ -s "$copy/target/ui/unit-seconds" ] && [ -s "$copy/target/ui/unit-junit.xml" ] ||
  fail "leaves the unit tests' seconds and results for scripts/timing.sh"
[ "$(cat "$copy/target/ui-check-ran")" = ui ] || fail "the marker names the tree it ran"
# The old unit groups the retirement files name are left out, and --all runs them.
grep -q -F "leaving out the old unit groups that scripts/e2e-retired/ retires" "$tmp/out" || { cat "$tmp/out"; fail "says it leaves retired groups out"; }
# Read from the results, not the console, which a runner may colour.
grep -E '<testsuite name="src/format\.test\.ts"[^>]* skipped="6"' "$copy/target/ui/unit-junit.xml" >/dev/null ||
  { cat "$copy/target/ui/unit-junit.xml"; fail "a retired group's tests are left out"; }
expect_pass "every old unit group" check --all
! grep -q -F "leaving out" "$tmp/out" && ! grep -E 'skipped="[1-9]' "$copy/target/ui/unit-junit.xml" >/dev/null ||
  { cat "$tmp/out"; fail "--all leaves nothing out"; }

# A type error: a number where a string is wanted.
printf '\nexport const wrong: string = 1;\n' >>"$copy/ui/src/format.ts"
expect_fail "a type error" "the type check of ui/ failed" check
restore

# A stale ui/dist/: a source changed and not built again.
sed -i.bak 's/is kept in the store and shows here\./is kept in the store./' "$copy/ui/src/screens/homepage/Home.tsx"
rm "$copy/ui/src/screens/homepage/Home.tsx.bak"
grep -q -F 'is kept in the store.<' "$copy/ui/src/screens/homepage/Home.tsx" || fail "the edit of a source took"
expect_fail "a stale ui/dist/" "ui/dist/ is not what the sources build" check
restore

# A file of ui/dist/ that git does not track.
git -C "$copy" rm -q --cached ui/dist/fonts/geist-700.woff2
expect_fail "an untracked file of ui/dist/" "ui/dist/ and what git tracks of it differ" check
restore
git -C "$copy" reset -q --hard

# The host's list without a file of ui/dist/, and with one that is not there.
sed -i.bak '/fonts\/geist-700.woff2/d' "$copy/crates/whizbang-serve/src/play/assets.rs"
expect_fail "a list without a built file" "must list exactly the files of ui/dist/" check
restore
sed -i.bak 's|asset!("app.css", |asset!("app.css", "text/css"),\n    asset!("old.css", |' "$copy/crates/whizbang-serve/src/play/assets.rs"
expect_fail "a list with a file that is not built" "must list exactly the files of ui/dist/" check
restore

# The new tree.
expect_pass "the new tree as it is" next
grep -q -F "the type check and the tokens of ui-next/ pass, it builds, and its unit tests pass" "$tmp/out" || { cat "$tmp/out"; fail "says what passed in the new tree"; }
[ -s "$copy/target/ui-next/unit-seconds" ] && [ -s "$copy/target/ui-next/unit-junit.xml" ] && [ "$(cat "$copy/target/ui-check-ran")" = next ] ||
  fail "leaves the new tree's seconds, results and marker for scripts/timing.sh"
[ ! -e "$copy/target/ui/unit-seconds" ] || fail "a check removes what an earlier one left of another tree"
grep -q -E 'took [0-9.]+s, limit 20s' "$tmp/out" || { cat "$tmp/out"; fail "says the new tree's seconds and their limit"; }
printf '\nexport const wrong: string = 1;\n' >>"$copy/ui-next/src/format.ts"
expect_fail "a type error in the new tree" "the type check of ui-next/ failed" next
restore
printf '/* by hand */\n' >>"$copy/ui-next/src/tokens.css"
expect_fail "a tokens.css edited by hand" "is not what ui-next/scripts/tokens.mjs writes" next
restore
printf '.x { color: #123456; }\n' >>"$copy/ui-next/src/base.css"
expect_fail "a colour that is not a token" "a unit test of ui-next/ failed" next
restore
expect_fail "unit tests over their seconds" "over their 0s" env WHIZBANG_UI_NEXT_LIMIT=0 bash -c 'cd "$1" && scripts/ui.sh check next' _ "$copy"
restore

# Both trees, one after the other, as `just ui-check` runs them.
expect_pass "both trees" bash -c 'cd "$1" && scripts/ui.sh check' _ "$copy"
[ "$(tr '\n' ' ' <"$copy/target/ui-check-ran")" = "ui next " ] || fail "the marker names both trees"
expect_fail "a tree that is not one" "usage" bash -c 'cd "$1" && scripts/ui.sh check pixel' _ "$copy"

finished
