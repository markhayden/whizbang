#!/usr/bin/env bash
# The interface's screenshot baselines (ui/e2e/*-snapshots/), written on this
# machine without a CI run (`just ui-baselines`; plan mU, task C1). Heavy.
#
#   scripts/ui-baselines.sh             write every baseline of the screenshot cases again
#                                       (ui/e2e/gallery*.spec.ts, the project `gallery`)
#   scripts/ui-baselines.sh --changed   write only those that no longer match
#   scripts/ui-baselines.sh --check     write nothing: compare the committed baselines with
#                                       what this draws, as CI does, and fail on a difference
#   scripts/ui-baselines.sh --from-ci [<pull request> | <run id>]
#                                       no Docker: write the pictures a failed CI run drew,
#                                       of this branch, a pull request or a run, and list
#                                       them to be looked at (scripts/ui-baselines/ci.sh)
#
# The usual way: push, let CI's Linux e2e fail on the pictures that moved, then
# `--from-ci`. This script's Docker run is the fallback, for when CI is not at hand.
#
# The baselines are compared on Linux alone, in CI's jobs `e2e (ubuntu-22.04, shard <k>)`, so
# they are made where CI makes its pictures: in Docker, on x86-64 (emulated on an Arm Mac),
# in the image of scripts/ui-baselines/Dockerfile: Ubuntu 22.04 with its DejaVu fonts, the
# Google Chrome CI's Ubuntu runner reported, the Node of scripts/tool-versions.txt and the
# toolchain of rust-toolchain.toml; Playwright is the version ui/package-lock.json pins. The image is
# built once for each version of that file, and named by its hash. The working tree's files
# (git's tracked and untracked ones it does not ignore) are copied in, the gallery build and
# the fixture host are made there, and Playwright writes the baselines there; they are copied
# back into ui/e2e/. Cargo's home, its build and npm's cache are kept in the Docker
# volume `whizbang-ui-baselines`, so a second run builds little; the fixture host is built
# with the copied files dated by their hashes against the tree the cache last built in
# full, under a lock (scripts/ui-baselines/mtimes.sh), so a changed source is rebuilt
# whichever worktree ran last. Commit the pictures it
# changed with the change that moved them: CI then compares against them in the same run.
#
# When CI's Ubuntu runner moves to another Chrome (the Chrome tier's log says which:
# `e2e: Google Chrome <version>`), its pictures may move with it: set CHROME_VERSION and
# CHROME_SHA256 in the Dockerfile to that version's .deb, and write the baselines again.
# It needs Docker, and reaches Docker's registry, Google's, nodejs.org's and Rust's
# downloads (for the image), npm's registry and crates.io (in the container).
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ui baselines: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
cd "$(git rev-parse --show-toplevel)"

die() {
  echo "ui baselines: $*" >&2
  exit 1
}
mode=all
case "${1:-}" in
  --from-ci) shift; exec scripts/ui-baselines/ci.sh fetch "$@" ;;
esac
case "$*" in
  '') ;;
  --changed) mode=changed ;;
  --check) mode=none ;;
  *) echo "usage: scripts/ui-baselines.sh [--changed | --check | --from-ci [<pull request> | <run id>]]" >&2; exit 2 ;;
esac
command -v docker >/dev/null || die "Docker is not installed; it is needed to make the pictures CI makes"
docker info >/dev/null 2>&1 || die "Docker is not running"

dockerfile=scripts/ui-baselines/Dockerfile
image="whizbang-ui-baselines:$(git hash-object "$dockerfile" | cut -c1-12)"
if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "ui baselines: building the image $image (once for this Dockerfile)"
  docker build --platform linux/amd64 -t "$image" scripts/ui-baselines || die "the image did not build"
fi

out=target/ui-baselines
rm -rf "$out"
mkdir -p "$out"
# The working tree as git sees it, files that are there only, into the container's own
# folder: node_modules/ here is this machine's, not Linux's.
git ls-files -z --cached --others --exclude-standard |
  while IFS= read -r -d '' path; do
    [ ! -f "$path" ] || printf '%s\0' "$path"
  done |
  COPYFILE_DISABLE=1 tar --null -T - -cf - |
  docker run --rm -i --init --platform linux/amd64 --shm-size=2g \
    -v whizbang-ui-baselines:/cache \
    -v "$PWD/$out":/out \
    -e WHIZBANG_BASELINES_MODE="$mode" \
    "$image" bash -c 'mkdir -p /work && tar -x --warning=no-unknown-keyword -C /work && exec bash /work/scripts/ui-baselines/inside.sh' ||
  die "the baselines were not written; the run's own lines above say why"

if [ "$mode" = none ]; then
  echo "ui baselines: every committed baseline matches what this draws, as CI compares them"
  exit 0
fi
# Back into the tree: each picture the run wrote.
count=0
for picture in "$out"/*-snapshots/*.png; do
  [ -e "$picture" ] || continue
  dir=ui/e2e/$(basename "$(dirname "$picture")")
  mkdir -p "$dir"
  cp "$picture" "$dir/"
  count=$((count + 1))
done
[ "$count" -gt 0 ] || die "the run wrote no picture"
echo "ui baselines: $count pictures written into ui/e2e/; what changed:"
git status --short -- ui/e2e | sed 's/^/  /'
[ -n "$(git status --short -- ui/e2e)" ] || echo "  nothing: every picture is the one committed"
}
main "$@"; exit
