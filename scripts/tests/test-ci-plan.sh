#!/usr/bin/env bash
# Which of CI's jobs run, and where (scripts/ci-plan.sh; plan mU, task C1): a push to main
# runs everything on both runners; a pull request runs the script tests and the release
# archive on Linux alone, and none of the Rust check, the sweeps or the release when it
# changes nothing but docs or nothing but ui-next. When in doubt, everything runs.
source "$(dirname "$0")/lib.sh"

plan=scripts/ci-plan.sh
both='["macos-15","ubuntu-22.04"]'
linux='["ubuntu-22.04"]'

# expect_plan <name> <check> <sweeps> <release> <scripts> <e2e> <ui_next> <command...>
expect_plan() {
  local name=$1 want
  want=$(printf 'check=%s\nsweeps=%s\nrelease=%s\nscripts=%s\ne2e=%s\nui_next=%s' "$2" "$3" "$4" "$5" "$6" "$7")
  shift 7
  "$@" >"$tmp/plan" 2>"$tmp/said" || { cat "$tmp/said" >&2; fail "$name: the plan failed"; }
  [ "$(cat "$tmp/plan")" = "$want" ] || { printf 'got:\n%s\nwanted:\n%s\n' "$(cat "$tmp/plan")" "$want" >&2; fail "$name: the plan"; }
}
# paths <path...>: the plan for these paths, one a line.
paths() { printf '%s\n' "$@" | "$plan" --paths; }
everything() { expect_plan "$1" "$both" "$both" "$linux" "$linux" "$both" '[]' "${@:2}"; }

# --- A push, or a run by hand: everything on both runners, whatever changed.
expect_plan "a push" "$both" "$both" "$both" "$both" "$both" '[]' "$plan" push
expect_plan "a run by hand" "$both" "$both" "$both" "$both" "$both" '[]' "$plan" workflow_dispatch

# --- A pull request that changes anything else: everything, the script tests and the
# release archive on Linux alone.
everything "a crate's source" paths crates/whizbang/src/main.rs
everything "a script" paths scripts/e2e.sh
everything "the workflow" paths .github/workflows/ci.yml
everything "the old interface" paths ui/src/main.ts
everything "a Markdown file of a crate" paths crates/whizbang-squint/prompts/v1.md
everything "a Markdown file of the old interface" paths ui/public/brand/README.md
everything "nothing listed" paths
grep -q -F "no changed path" "$tmp/said" || fail "an empty list says so"
# docs the crates' tests read by folder, or by name, or the spec.
everything "the reference" paths docs/reference/tools/view.md
everything "a result" paths docs/results/m3-gates.md
everything "a guide" paths docs/guides/loop.md
everything "the baseline's manifest" paths docs/baseline/manifest.toml
everything "the carry-over list, which a test reads" paths docs/carry-over.md
everything "an ADR a test reads" paths docs/adr/0011-the-config-file.md
everything "the spec" paths SPEC.md
everything "the readme the archive holds" paths README.md
# ui-next files the release archive's licence check reads.
everything "ui-next's packages" paths ui-next/package.json
everything "ui-next's lock" paths ui-next/package-lock.json
everything "ui-next's licences" paths ui-next/licences/list.tsv
everything "ui-next's fonts" paths ui-next/public/fonts/inter-400.woff2
# One other path among docs and ui-next is enough.
everything "docs, ui-next and a crate" paths docs/plans/mU-build.md ui-next/src/main.ts crates/whizbang/src/main.rs
grep -q -F "crates/whizbang/src/main.rs among them" "$tmp/said" || { cat "$tmp/said"; fail "names the path that made it run everything"; }

# --- Docs alone: the script tests on Linux, which read docs/ and the rules; nothing else.
expect_plan "a plan" '[]' '[]' '[]' "$linux" '[]' '[]' paths docs/plans/mU-build.md
expect_plan "plans and a new ADR" '[]' '[]' '[]' "$linux" '[]' '[]' paths docs/plans/mU-build.md docs/adr/9999-not-yet.md
expect_plan "the changelog" '[]' '[]' '[]' "$linux" '[]' '[]' paths CHANGELOG.md

# --- ui-next alone: its own checks, the script tests that hold parts of it, and the Chrome
# tier, on Linux.
expect_plan "ui-next's source" '[]' '[]' '[]' "$linux" "$linux" "$linux" paths ui-next/src/main.ts ui-next/e2e/home.spec.ts
expect_plan "ui-next's Playwright configuration, which test-e2e holds" '[]' '[]' '[]' "$linux" "$linux" "$linux" paths ui-next/playwright.config.ts
# --- Both: the script tests for the docs, and ui-next's checks and the Chrome tier.
expect_plan "docs and ui-next" '[]' '[]' '[]' "$linux" "$linux" "$linux" paths docs/plans/mU-build.md ui-next/src/main.ts

# --- From a range of commits: a file moved out of a crate into docs/ is a change to both.
repo="$tmp/repo"
mkdir -p "$repo/crates/a/src" "$repo/docs/plans"
git -C "$repo" init -q
git -C "$repo" config user.email test@example.invalid
git -C "$repo" config user.name test
printf 'fn main() {}\n' >"$repo/crates/a/src/main.rs"
git -C "$repo" add -A
git -C "$repo" commit -q -m "test: one"
base=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" mv crates/a/src/main.rs docs/plans/moved.md
git -C "$repo" commit -q -m "test: moved"
head=$(git -C "$repo" rev-parse HEAD)
everything "a file moved from a crate into docs" bash -c 'cd "$1" && "$2" pull_request "$3" "$4"' _ "$repo" "$root/$plan" "$base" "$head"
printf 'more\n' >>"$repo/docs/plans/moved.md"
git -C "$repo" commit -q -a -m "test: docs"
expect_plan "a docs change in a range" '[]' '[]' '[]' "$linux" '[]' '[]' bash -c 'cd "$1" && "$2" pull_request "$3" "$4"' _ "$repo" "$root/$plan" "$head" "$(git -C "$repo" rev-parse HEAD)"
everything "a range that cannot be listed" bash -c 'cd "$1" && "$2" pull_request "$3" "$4"' _ "$repo" "$root/$plan" 0000000000000000000000000000000000000000 "$head"
grep -q -F "cannot be listed" "$tmp/said" || { cat "$tmp/said"; fail "an unlistable range says so"; }

# --- Usage.
expect_fail "no event" "usage:" "$plan"
expect_fail "another event" "usage:" "$plan" schedule
expect_fail "a pull request without its range" "usage:" "$plan" pull_request "$base"

finished
