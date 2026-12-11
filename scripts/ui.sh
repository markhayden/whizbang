#!/usr/bin/env bash
# The playground's interface, ui/ (plan m5, task U1; plan mU, tasks B1b and S; ADR 0043).
#
#   scripts/ui.sh install          install its packages and nothing else
#   scripts/ui.sh build            write ui/dist/ from the sources, and the host's list of the
#                                  files it embeds from ui/dist/ (`just ui-build`); commit both
#   scripts/ui.sh build --gallery  the gallery build (Vite's mode `gallery`) into
#                                  target/ui-gallery/, for the screenshot cases; not committed
#   scripts/ui.sh check            its checks (`just ui-check`, part of `just check`); below
#
# Each uses the Node that scripts/tool-versions.txt pins (its major version is required
# here; `just setup` checks the whole version) and the packages that ui/package-lock.json
# pins, installed by `npm ci` from npm's registry when ui/node_modules/ is missing or older
# than the lock file. No package runs an install script, and Playwright downloads no browser
# (the Chrome tier uses the Chrome installed on the machine). The unit tests run under
# scripts/thread-guard.sh.
#
# The build names every file it makes from its sources with a hash of its bytes
# (ui/vite.config.ts), so the list of files changes with them: `build` writes that list into
# crates/whizbang-serve/src/play/assets.rs, between its marks, each file with its type by its
# ending, and the binary embeds exactly those files (findings O1-35, O1-67).
#
# `check`: the type check; src/tokens.css against what ui/scripts/tokens.mjs writes from
# ui/tokens/paper.json; the production build into a scratch folder; the unit tests, which
# fail past 20 seconds (the plan's allocation for the interface's unit tests together) and
# are told that folder (WHIZBANG_UI_DIST), so a test can hold the production build to holding
# no gallery (plan mU, task B1c, item 3). It fails when:
# - the type check, the tokens or a unit test fails, or the unit tests take too long;
# - ui/dist/ is not, byte for byte, what the sources build (run `just ui-build` and commit);
# - a file of ui/dist/ is not tracked by git, or one git tracks is not there;
# - crates/whizbang-serve/src/play/assets.rs does not list exactly the files of ui/dist/, as
#   `build` writes the list.
#
# The unit tests leave their seconds, the whole run of them as the clock saw it, and their
# results in target/ui/ (unit-seconds, unit-junit.xml), and the check leaves
# target/ui-check-ran: scripts/timing.sh, whose part fast `just check` runs next, counts them
# exactly once under that part's limit of 300 seconds (SPEC.md section 13) and removes the
# files. A check removes them first, so none of an earlier run is left.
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
  echo "usage: scripts/ui.sh install | build [--gallery] | check" >&2
  exit 2
}
[ $# -ge 1 ] || usage
mode=$1
shift
gallery=0
while [ $# -gt 0 ]; do
  case "$1" in
    --gallery) [ "$mode" = build ] || usage; gallery=1 ;;
    *) usage ;;
  esac
  shift
done
case "$mode" in
  install | build | check) ;;
  *) usage ;;
esac

assets=crates/whizbang-serve/src/play/assets.rs
pin=$(awk '$1 == "node" { print $2 }' scripts/tool-versions.txt)
[ -n "$pin" ] || die "scripts/tool-versions.txt pins no Node"
command -v node >/dev/null ||
  die "Node is missing; Node $pin is needed (scripts/tool-versions.txt): install it from nodejs.org, or with a version manager (fnm install $pin)"
have=$(node --version | sed 's/^v//')
[ "${have%%.*}" = "${pin%%.*}" ] ||
  die "Node is at another version: found $have, pinned $pin; the major version must match (fnm install $pin, then use it)"

# install: the packages, as the lock file pins them, when they are missing or older than it.
install() {
  if [ ! -f ui/node_modules/.package-lock.json ] || [ ui/package-lock.json -nt ui/node_modules/.package-lock.json ]; then
    echo "ui: installing the packages ui/package-lock.json pins (npm ci)"
    (cd ui && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) ||
      die "npm ci failed in ui"
  fi
}
now() { node -e 'process.stdout.write(String(Date.now()))'; }

# listed <dist> <assets.rs>: assets.rs as it is, with the lines between its marks the files
# of <dist>, sorted by path, each with its type by its ending.
listed() {
  local dist=$1 file=$2
  grep -F -x -e '    // The files of ui/dist/, written by scripts/ui.sh build.' "$file" >/dev/null &&
    grep -F -x -e '    // The end of the files.' "$file" >/dev/null ||
    { echo "ui: $file has lost its marks around the list of files" >&2; return 1; }
  (cd "$dist" && find . -type f | sed 's|^\./||' | sort) >"$tmp/files"
  local path type
  : >"$tmp/lines"
  while IFS= read -r path; do
    case "$path" in
      *[!A-Za-z0-9._/-]*) echo "ui: a built file's name holds a character the list does not take: $path" >&2; return 1 ;;
    esac
    case "$path" in
      *.html) type="text/html; charset=utf-8" ;;
      *.js) type="text/javascript; charset=utf-8" ;;
      *.css) type="text/css; charset=utf-8" ;;
      *.md) type="text/markdown; charset=utf-8" ;;
      *.svg) type="image/svg+xml" ;;
      *.webp) type="image/webp" ;;
      *.png) type="image/png" ;;
      *.woff2) type="font/woff2" ;;
      *) echo "ui: a built file of a type the list does not know: $path" >&2; return 1 ;;
    esac
    printf '    asset!("%s", "%s"),\n' "$path" "$type" >>"$tmp/lines"
  done <"$tmp/files"
  awk -v lines="$tmp/lines" '
    $0 == "    // The files of ui/dist/, written by scripts/ui.sh build." { print; while ((getline one < lines) > 0) print one; skip = 1; next }
    $0 == "    // The end of the files." { skip = 0 }
    !skip { print }' "$file"
}

tmp=$(mktemp -d)
# An exit of 0 that is not one meant to succeed becomes 70: see the top of scripts/scan.sh.
done_ok=0
trap 'rc=$?; rm -rf "$tmp"; [ "$done_ok" = 1 ] || [ "$rc" -ne 0 ] || { echo "ui: stopped before its end; failing" >&2; rc=70; }; exit "$rc"' EXIT

if [ "$mode" = install ]; then
  install
  done_ok=1
  exit 0
fi
if [ "$mode" = build ]; then
  install
  if [ "$gallery" = 1 ]; then
    (cd ui && node_modules/.bin/vite build --logLevel warn --mode gallery --outDir ../target/ui-gallery --emptyOutDir) ||
      die "the gallery build failed"
    echo "ui: wrote target/ui-gallery/ ($(find target/ui-gallery -type f | wc -l | tr -d ' ') files), the gallery build"
  else
    (cd ui && node_modules/.bin/vite build --logLevel warn) || die "the build failed"
    listed ui/dist "$assets" >"$tmp/assets.rs" || exit 1
    cat "$tmp/assets.rs" >"$assets"
    echo "ui: wrote ui/dist/ ($(find ui/dist -type f | wc -l | tr -d ' ') files) and its list in $assets; commit both with the sources"
  fi
  done_ok=1
  exit 0
fi

# The check. Nothing of an earlier run is left for scripts/timing.sh to count.
rm -f target/ui-check-ran target/ui/unit-seconds target/ui/unit-junit.xml
# The interface's unit tests together: at most this many seconds (plan mU, "Test time by
# task"). WHIZBANG_UI_LIMIT sets another, for scripts/tests/test-ui.sh alone.
limit=${WHIZBANG_UI_LIMIT:-20}
install
(cd ui && node_modules/.bin/tsc --noEmit) || die "the type check of ui/ failed"
(cd ui && node scripts/tokens.mjs --check) ||
  die "ui/src/tokens.css is not what ui/scripts/tokens.mjs writes from ui/tokens/paper.json: run node scripts/tokens.mjs in ui/ and commit the result"
(cd ui && node_modules/.bin/vite build --logLevel warn --outDir "$tmp/dist" --emptyOutDir) || die "the build failed"
mkdir -p target/ui
started=$(now)
(cd ui && WHIZBANG_UI_DIST="$tmp/dist" "$OLDPWD/scripts/thread-guard.sh" node_modules/.bin/vitest run --reporter=default --reporter=junit --outputFile.junit=../target/ui/unit-junit.xml) ||
  die "a unit test of ui/ failed"
seconds=$(awk -v a="$started" -v b="$(now)" 'BEGIN { printf "%.3f\n", (b - a) / 1000 }')
printf '%s\n' "$seconds" >target/ui/unit-seconds
echo "ui: the unit tests took ${seconds}s, limit ${limit}s"
if awk -v t="$seconds" -v l="$limit" 'BEGIN { exit !(t + 0 > l + 0) }'; then
  die "the unit tests of ui/ took ${seconds}s, over their ${limit}s (plan mU, Test time by task): review coverage first"
fi

[ -d ui/dist ] || die "ui/dist/ is missing: run just ui-build and commit it"
diff -r "$tmp/dist" ui/dist >"$tmp/diff" 2>&1 ||
  { sed 's/^/    /' "$tmp/diff" | head -n 20 >&2 || true; die "ui/dist/ is not what the sources build: run just ui-build and commit ui/dist/ with its sources"; }
(cd ui/dist && find . -type f | sed 's|^\./||' | sort) >"$tmp/built"
git ls-files ui/dist | sed 's|^ui/dist/||' | sort >"$tmp/tracked"
cmp -s "$tmp/built" "$tmp/tracked" ||
  { diff "$tmp/tracked" "$tmp/built" | sed 's/^/    /' >&2 || true; die "ui/dist/ and what git tracks of it differ: commit ui/dist/ as the build writes it (< tracked, > built)"; }
listed ui/dist "$assets" >"$tmp/listed.rs" || exit 1
cmp -s "$tmp/listed.rs" "$assets" ||
  { diff "$assets" "$tmp/listed.rs" | sed 's/^/    /' | head -n 20 >&2 || true; die "$assets must list exactly the files of ui/dist/, as just ui-build writes it (< listed, > built)"; }
echo "ui: the type check, the tokens and the unit tests pass; ui/dist/ is what the sources build, tracked, and listed in $assets"
echo ui >target/ui-check-ran
done_ok=1
exit 0
}
main "$@"; exit
