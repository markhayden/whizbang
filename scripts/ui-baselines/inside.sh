#!/usr/bin/env bash
# Inside the container of scripts/ui-baselines.sh, in its copy of the working tree (/work):
# the gallery build, the fixture host, then Playwright writing the screenshot baselines of
# the project `gallery` (ui/e2e/gallery*.spec.ts), each copied to /out. Not run by hand.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ui baselines: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
cd /work
[ -d /cache ] && [ -d /out ] || { echo "ui baselines: run by scripts/ui-baselines.sh, in its container" >&2; exit 2; }
case "${WHIZBANG_BASELINES_MODE:-}" in
  all | changed | none) ;;
  *) echo "ui baselines: WHIZBANG_BASELINES_MODE must be all, changed or none" >&2; exit 2 ;;
esac
# The build of the fixture host has a target folder of its own, apart from /cache/target,
# which the script before scripts/ui-baselines/mtimes.sh built into and which a worktree
# made before it may still build into, keeping no record of what it built.
export CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/target-hashed npm_config_cache=/cache/npm
echo "ui baselines: $(google-chrome --version), Node $(node --version), $(uname -m)"

# The fixture host, built with the copied files dated by their hashes against the tree the
# cache last built, under the cache's lock, and copied out of the cache before the lock is
# let go, so another run's build cannot change it under this one (scripts/ui-baselines/mtimes.sh).
mkdir -p "$CARGO_TARGET_DIR"
fixture=/work/target/ui-baselines/play_fixture
scripts/ui-baselines/mtimes.sh /work "$CARGO_TARGET_DIR/whizbang-sources.sha256" bash -c \
  'cargo build --quiet -p whizbang --example play_fixture --features page-dir &&
   mkdir -p "$(dirname "$1")" && cp "$CARGO_TARGET_DIR/debug/examples/play_fixture" "$1"' _ "$fixture"
[ -x "$fixture" ] || { echo "ui baselines: no fixture host at $fixture" >&2; exit 1; }
scripts/ui.sh build --gallery
status=0
(cd ui && WHIZBANG_PLAY_FIXTURE="$fixture" ../scripts/thread-guard.sh node_modules/.bin/playwright test \
  --project gallery --update-snapshots="$WHIZBANG_BASELINES_MODE" e2e/gallery) || status=$?
# What a failed comparison drew, and how it differs, for a person to look at.
if [ "$status" != 0 ] && [ -d target/e2e/results ]; then
  mkdir -p /out/failed
  find target/e2e/results -name '*-actual.png' -o -name '*-diff.png' | while IFS= read -r picture; do
    cp "$picture" "/out/failed/$(basename "$(dirname "$picture")")-$(basename "$picture")"
  done
  echo "ui baselines: what was drawn and how it differs: target/ui-baselines/failed/" >&2
fi
[ "$status" = 0 ] || exit "$status"
for dir in ui/e2e/*-snapshots; do
  mkdir -p "/out/$(basename "$dir")"
  cp "$dir"/*.png "/out/$(basename "$dir")/"
done
}
main "$@"; exit
