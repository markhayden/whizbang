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
export CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/target npm_config_cache=/cache/npm
echo "ui baselines: $(google-chrome --version), Node $(node --version), $(uname -m)"

# The copied files' times are set by their hashes against the tree the cache last built, so
# a changed source is always rebuilt and an unchanged one never is (scripts/ui-baselines/mtimes.sh).
mkdir -p "$CARGO_TARGET_DIR"
record=$CARGO_TARGET_DIR/whizbang-sources.sha256
started=$(date +%s)
scripts/ui-baselines/mtimes.sh /work "$record"
echo "ui baselines: the times set in $(($(date +%s) - started)) s"
scripts/ui.sh build --gallery
cargo build --quiet -p whizbang --example play_fixture --features page-dir
mv "$record.next" "$record"
fixture=$CARGO_TARGET_DIR/debug/examples/play_fixture
[ -x "$fixture" ] || { echo "ui baselines: no fixture host at $fixture" >&2; exit 1; }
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
