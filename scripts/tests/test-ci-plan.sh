#!/usr/bin/env bash
# Which of CI's jobs run, and where (scripts/ci-plan.sh; plan mU, tasks C1 and S): a push to
# main runs everything on both runners; a pull request runs the script tests and the release
# archive on Linux alone, and none of the Rust check, the sweeps or the release when it
# changes nothing but docs or nothing but the interface's sources. When in doubt, everything
# runs.
source "$(dirname "$0")/lib.sh"

plan=scripts/ci-plan.sh
both='["macos-15","ubuntu-22.04"]'
linux='["ubuntu-22.04"]'

# expect_plan <name> <check> <sweeps> <release> <scripts> <e2e> <ui> <command...>
expect_plan() {
  local name=$1 want
  want=$(printf 'check=%s\nsweeps=%s\nrelease=%s\nscripts=%s\ne2e=%s\nui=%s' "$2" "$3" "$4" "$5" "$6" "$7")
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
everything "the interface's build, which the binary embeds" paths ui/dist/index.html
everything "the host's list of the build's files" paths ui/src/main.tsx crates/whizbang-serve/src/play/assets.rs
everything "a Markdown file of a crate" paths crates/whizbang-squint/prompts/v1.md
everything "a Markdown file the build copies" paths ui/public/brand/README.md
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
# ui files the release archive's licence check reads, or the build copies as they are.
everything "the interface's packages" paths ui/package.json
everything "the interface's lock" paths ui/package-lock.json
everything "the interface's licences" paths ui/licences/list.tsv
everything "the interface's fonts" paths ui/public/fonts/inter-400.woff2
everything "the interface's brand" paths ui/public/brand/crew.webp
# The Chrome cases, which the playground guide's test reads by name (crates/whizbang/tests/it/guides.rs).
everything "a case of the Chrome tier, which a crate's test reads" paths ui/e2e/home.spec.ts
everything "the Chrome tier's helpers" paths ui/e2e/fixtures.ts
# The second tree is gone (plan mU, task S): a path under ui-next/ is no longer one of its own.
everything "a path of the old second tree" paths ui-next/src/main.ts
# One other path among docs and ui is enough.
everything "docs, ui and a crate" paths docs/plans/archive/mU-build.md ui/src/main.tsx crates/whizbang/src/main.rs
grep -q -F "crates/whizbang/src/main.rs among them" "$tmp/said" || { cat "$tmp/said"; fail "names the path that made it run everything"; }

# --- Docs alone: the script tests on Linux, which read docs/ and the rules; nothing else.
expect_plan "a plan" '[]' '[]' '[]' "$linux" '[]' '[]' paths docs/plans/archive/mU-build.md
expect_plan "plans and a new ADR" '[]' '[]' '[]' "$linux" '[]' '[]' paths docs/plans/archive/mU-build.md docs/adr/9999-not-yet.md
expect_plan "the changelog" '[]' '[]' '[]' "$linux" '[]' '[]' paths CHANGELOG.md

# --- The interface's sources alone: its own checks and the script tests that hold parts of
# it on Linux, and the Chrome tier on both runners.
expect_plan "a source with no new build" '[]' '[]' '[]' "$linux" "$both" "$linux" paths ui/src/format.test.ts
expect_plan "the Playwright configuration, which test-e2e holds" '[]' '[]' '[]' "$linux" "$both" "$linux" paths ui/playwright.config.ts
# --- Both: the script tests for the docs, and the interface's checks and the Chrome tier.
expect_plan "docs and ui" '[]' '[]' '[]' "$linux" "$both" "$linux" paths docs/plans/archive/mU-build.md ui/src/format.test.ts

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
