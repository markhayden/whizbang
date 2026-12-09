#!/usr/bin/env bash
# The playground's interfaces: the old tree, `ui/` (plan m5, task U1; ADR 0043), and until
# milestone U's switch-over the new tree beside it, `ui-next/` (plan mU, task B1b). A tree is
# named `ui` or `next`.
#
#   scripts/ui.sh install [ui|next]     install a tree's packages and nothing else (by
#                                       default the old tree; scripts/e2e.sh installs both)
#   scripts/ui.sh build [ui]            write ui/dist/ from the sources (`just ui-build`);
#                                       commit the result
#   scripts/ui.sh build next [--gallery]
#                                       write ui-next/dist/, the production build, which is not
#                                       committed before the switch-over; with --gallery, the
#                                       gallery build (Vite's mode `gallery`) into
#                                       target/ui-next-gallery/, for the screenshot cases
#   scripts/ui.sh check [ui|next] [--all]
#                                       a tree's checks, or both trees' one after the other
#                                       (`just ui-check`, part of `just check`); see below
#
# Each uses the Node that scripts/tool-versions.txt pins (its major version is required
# here; `just setup` checks the whole version) and the packages that the tree's
# package-lock.json pins, installed by `npm ci` from npm's registry when the tree's
# node_modules/ is missing or older than the lock file. No package runs an install script,
# and Playwright downloads no browser (the Chrome tier uses the Chrome installed on the
# machine). The unit tests run under scripts/thread-guard.sh.
#
# `check ui`: the type check, the unit tests, ui/dist/ against a fresh build, and the host's
# list of the files it embeds against ui/dist/. It leaves out the old unit groups that a
# retirement file names (scripts/e2e-retired/<task>.tsv, a line whose old file is under
# ui/src/: that file's `describe` of that title, plan mU, "How new tests stay inside the
# budgets"); --all runs every one of them, as the orchestrator does before a release
# candidate and before the switch-over. It fails when:
# - the type check or a unit test fails;
# - ui/dist/ is not, byte for byte, what the sources build (run `just ui-build` and commit);
# - a file of ui/dist/ is not tracked by git, or one git tracks is not there;
# - crates/whizbang-serve/src/play/assets.rs does not list exactly the files of ui/dist/.
#
# `check next`: the type check; src/tokens.css against what ui-next/scripts/tokens.mjs
# writes from ui-next/tokens/paper.json; the production build into a scratch folder; and the
# unit tests, which fail past 20 seconds (the plan's allocation for the new tree's unit tests
# together) and are told that folder (WHIZBANG_UI_NEXT_DIST), so a test can hold the
# production build to holding no gallery (plan mU, task B1c, item 3).
#
# Each tree's unit tests leave their seconds, the whole run of them as the clock saw it, and
# their results in target/ui/ or target/ui-next/ (unit-seconds, unit-junit.xml), and the
# check leaves target/ui-check-ran naming the trees it ran, one a line (`ui`, `next`):
# scripts/timing.sh, whose part fast `just check` runs next, counts each tree exactly once
# under that part's limit of 300 seconds (SPEC.md section 13) and removes the files. A
# check removes every tree's files and the marker first, so none of an earlier run is left.
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ui: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
cd "$(git rev-parse --show-toplevel)"

die() {
  echo "ui: $*" >&2
  exit 1
}
usage() {
  echo "usage: scripts/ui.sh install [ui|next] | build [ui] | build next [--gallery] | check [ui|next] [--all]" >&2
  exit 2
}
[ $# -ge 1 ] || usage
mode=$1
shift
trees=""
gallery=0
all=0
while [ $# -gt 0 ]; do
  case "$1" in
    ui | next) [ -z "$trees" ] || usage; trees=$1 ;;
    --gallery) gallery=1 ;;
    --all) all=1 ;;
    *) usage ;;
  esac
  shift
done
case "$mode" in
  install | build) [ -n "$trees" ] || trees=ui ;;
  check) [ -n "$trees" ] || trees="ui next" ;;
  *) usage ;;
esac
[ "$gallery" = 0 ] || { [ "$mode" = build ] && [ "$trees" = next ]; } || usage
[ "$all" = 0 ] || { [ "$mode" = check ] && [ "$trees" != next ]; } || usage

assets=crates/whizbang-serve/src/play/assets.rs
pin=$(awk '$1 == "node" { print $2 }' scripts/tool-versions.txt)
[ -n "$pin" ] || die "scripts/tool-versions.txt pins no Node"
command -v node >/dev/null ||
  die "Node is missing; Node $pin is needed (scripts/tool-versions.txt): install it from nodejs.org, or with a version manager (fnm install $pin)"
have=$(node --version | sed 's/^v//')
[ "${have%%.*}" = "${pin%%.*}" ] ||
  die "Node is at another version: found $have, pinned $pin; the major version must match (fnm install $pin, then use it)"

# folder <tree>: the tree's folder.
folder() { if [ "$1" = next ]; then echo ui-next; else echo ui; fi; }
# install <tree>: the packages, as the lock file pins them, when they are missing or older
# than it.
install() {
  local dir
  dir=$(folder "$1")
  if [ ! -f "$dir/node_modules/.package-lock.json" ] || [ "$dir/package-lock.json" -nt "$dir/node_modules/.package-lock.json" ]; then
    echo "ui: installing the packages $dir/package-lock.json pins (npm ci)"
    (cd "$dir" && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) ||
      die "npm ci failed in $dir"
  fi
}
now() { node -e 'process.stdout.write(String(Date.now()))'; }

if [ "$mode" = install ]; then
  install "$trees"
  exit 0
fi
if [ "$mode" = build ]; then
  install "$trees"
  if [ "$trees" = ui ]; then
    (cd ui && node_modules/.bin/vite build --logLevel warn) || die "the build failed"
    echo "ui: wrote ui/dist/ ($(find ui/dist -type f | wc -l | tr -d ' ') files); commit it with its sources"
  elif [ "$gallery" = 1 ]; then
    (cd ui-next && node_modules/.bin/vite build --logLevel warn --mode gallery --outDir ../target/ui-next-gallery --emptyOutDir) ||
      die "the gallery build failed"
    echo "ui: wrote target/ui-next-gallery/ ($(find target/ui-next-gallery -type f | wc -l | tr -d ' ') files), the gallery build"
  else
    (cd ui-next && node_modules/.bin/vite build --logLevel warn) || die "the build failed"
    echo "ui: wrote ui-next/dist/ ($(find ui-next/dist -type f | wc -l | tr -d ' ') files), which is not committed"
  fi
  exit 0
fi

# The check. Nothing of an earlier run is left for scripts/timing.sh to count.
rm -f target/ui-check-ran target/ui/unit-seconds target/ui/unit-junit.xml target/ui-next/unit-seconds target/ui-next/unit-junit.xml
tmp=$(mktemp -d)
# An exit of 0 that is not one meant to succeed becomes 70: see the top of scripts/scan.sh.
done_ok=0
trap 'rc=$?; rm -rf "$tmp"; [ "$done_ok" = 1 ] || [ "$rc" -ne 0 ] || { echo "ui: stopped before its end; failing" >&2; rc=70; }; exit "$rc"' EXIT

# The old unit groups the retirement files name, as a pattern of the full names Vitest
# leaves out: each group's title, escaped, then the space before its test's own name.
retired() {
  local file
  for file in scripts/e2e-retired/*.tsv; do
    [ -e "$file" ] || continue
    [ "$(basename "$file")" != owners.tsv ] || continue
    awk -F '\t' '/^#/ || NF == 0 { next } $1 ~ /^ui\/src\// { print $2 }' "$file"
  done | sed 's/[][\.*^$+?(){}|/]/\\&/g' | sort -u
}

check_ui() {
  install ui
  (cd ui && node_modules/.bin/tsc --noEmit) || die "the type check of ui/ failed"
  mkdir -p target/ui
  local pattern=() groups
  groups=$(retired | paste -s -d '|' -)
  if [ "$all" = 0 ] && [ -n "$groups" ]; then
    pattern=(--testNamePattern "^(?!(?:$groups) )")
    echo "ui: leaving out the old unit groups that scripts/e2e-retired/ retires ($(retired | wc -l | tr -d ' ')); --all runs them"
  fi
  local started
  started=$(now)
  (cd ui && "$OLDPWD/scripts/thread-guard.sh" node_modules/.bin/vitest run ${pattern[@]+"${pattern[@]}"} --reporter=default --reporter=junit --outputFile.junit=../target/ui/unit-junit.xml) ||
    die "a unit test of ui/ failed"
  awk -v a="$started" -v b="$(now)" 'BEGIN { printf "%.3f\n", (b - a) / 1000 }' >target/ui/unit-seconds

  (cd ui && node_modules/.bin/vite build --logLevel warn --outDir "$tmp/dist" --emptyOutDir) || die "the build failed"
  [ -d ui/dist ] || die "ui/dist/ is missing: run just ui-build and commit it"
  diff -r "$tmp/dist" ui/dist >"$tmp/diff" 2>&1 ||
    { sed 's/^/    /' "$tmp/diff" | head -n 20 >&2 || true; die "ui/dist/ is not what the sources build: run just ui-build and commit ui/dist/ with its sources"; }

  (cd ui/dist && find . -type f | sed 's|^\./||' | sort) >"$tmp/built"
  git ls-files ui/dist | sed 's|^ui/dist/||' | sort >"$tmp/tracked"
  cmp -s "$tmp/built" "$tmp/tracked" ||
    { diff "$tmp/tracked" "$tmp/built" | sed 's/^/    /' >&2 || true; die "ui/dist/ and what git tracks of it differ: commit ui/dist/ as the build writes it (< tracked, > built)"; }
  sed -n 's/^    asset!("\([^"]*\)", .*$/\1/p' "$assets" | sort >"$tmp/listed"
  [ -s "$tmp/listed" ] || die "$assets lists no file"
  cmp -s "$tmp/built" "$tmp/listed" ||
    { diff "$tmp/listed" "$tmp/built" | sed 's/^/    /' >&2 || true; die "$assets must list exactly the files of ui/dist/ (< listed, > built)"; }
  echo "ui: the type check and the unit tests pass; ui/dist/ is what the sources build, tracked, and listed in $assets"
}

# The new tree's unit tests together: at most this many seconds (plan mU, "Test time by
# task"). WHIZBANG_UI_NEXT_LIMIT sets another, for scripts/tests/test-ui.sh alone.
next_limit=${WHIZBANG_UI_NEXT_LIMIT:-20}
check_next() {
  install next
  (cd ui-next && node_modules/.bin/tsc --noEmit) || die "the type check of ui-next/ failed"
  (cd ui-next && node scripts/tokens.mjs --check) ||
    die "ui-next/src/tokens.css is not what ui-next/scripts/tokens.mjs writes from ui-next/tokens/paper.json: run node scripts/tokens.mjs in ui-next/ and commit the result"
  (cd ui-next && node_modules/.bin/vite build --logLevel warn --outDir "$tmp/next-dist" --emptyOutDir) || die "the build of ui-next/ failed"
  mkdir -p target/ui-next
  local started seconds
  started=$(now)
  (cd ui-next && WHIZBANG_UI_NEXT_DIST="$tmp/next-dist" "$OLDPWD/scripts/thread-guard.sh" node_modules/.bin/vitest run --reporter=default --reporter=junit --outputFile.junit=../target/ui-next/unit-junit.xml) ||
    die "a unit test of ui-next/ failed"
  seconds=$(awk -v a="$started" -v b="$(now)" 'BEGIN { printf "%.3f\n", (b - a) / 1000 }')
  printf '%s\n' "$seconds" >target/ui-next/unit-seconds
  echo "ui: the unit tests of ui-next/ took ${seconds}s, limit ${next_limit}s"
  if awk -v t="$seconds" -v l="$next_limit" 'BEGIN { exit !(t + 0 > l + 0) }'; then
    die "the unit tests of ui-next/ took ${seconds}s, over their ${next_limit}s (plan mU, Test time by task): review coverage first"
  fi
  echo "ui: the type check and the tokens of ui-next/ pass, it builds, and its unit tests pass"
}

for tree in $trees; do
  if [ "$tree" = ui ]; then check_ui; else check_next; fi
done
printf '%s\n' $trees >target/ui-check-ran
done_ok=1
exit 0
}
main "$@"; exit
