#!/usr/bin/env bash
# The screenshot baselines CI draws (ui/e2e/*-snapshots/), without a Docker run here.
#
#   scripts/ui-baselines/ci.sh collect [<report> [<folder>]]
#       In CI, after a failed `e2e (ubuntu-22.04, shard <k>)`: from Playwright's report
#       (target/e2e/report.json), each picture a screenshot case drew that differs from its
#       baseline or has none yet, copied into <folder> (target/ui-baselines-ci/) under the
#       path of its baseline, as ui/e2e/<spec>-snapshots/<name>-gallery-linux.png. The job
#       uploads that folder as the artifact `ui-baselines-<runner>-shard-<k>`, and still fails.
#   scripts/ui-baselines/ci.sh fetch [<pull request> | <run id>]
#       Here (`just ui-baselines --from-ci`): the newest CI run of this branch, of a pull
#       request (a number of up to 7 digits), or the run named by its id; its pictures are
#       downloaded with `gh run download`, checked, and written into ui/e2e/*-snapshots/.
#       It prints each picture that is new or changed, to be looked at before it is
#       committed. It commits nothing.
#
# Only PNG files under the path of a baseline are taken; anything else in an artifact is
# refused before any file is written.
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ui baselines: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
cd "$(git rev-parse --show-toplevel)"
root=$PWD

die() {
  echo "ui baselines: $*" >&2
  exit 1
}
usage() {
  echo "usage: scripts/ui-baselines/ci.sh collect [<report> [<folder>]] | fetch [<pull request> | <run id>]" >&2
  exit 2
}
# The path of a baseline, from the top of the repo: the only kind of file taken.
baseline_path='^ui/e2e/[A-Za-z0-9._-]+\.spec\.ts-snapshots/[A-Za-z0-9._-]+-gallery-linux\.png$'
is_png() { [ "$(head -c 8 "$1" | od -An -tx1 | tr -d ' \n')" = 89504e470d0a1a0a ]; }
command -v jq >/dev/null || die "jq is not installed"

collect() {
  local report=${1:-target/e2e/report.json} out=${2:-target/ui-baselines-ci} expected actual rel count=0
  [ $# -le 2 ] || usage
  rm -rf "$out"
  mkdir -p "$out"
  if [ ! -r "$report" ]; then
    echo "ui baselines: no report at $report; no picture to collect"
    return 0
  fi
  # Each failed result's attachments: a drawn picture `<name>-actual.png` beside its
  # baseline `<name>-expected.png`, whose path is the baseline's own place in the checkout
  # (Playwright writes a baseline that was missing there too).
  jq -r '
    [.. | objects | select(has("attachments")) | .attachments] | .[]
    | (map({key: .name, value: .path}) | from_entries) as $by
    | .[] | select(.name | endswith("-actual.png"))
    | ($by[(.name | rtrimstr("-actual.png")) + "-expected.png"] // empty) as $expected
    | [$expected, .path] | @tsv' "$report" >"$out.pairs" || die "the report at $report cannot be read"
  while IFS=$'\t' read -r expected actual; do
    rel=${expected#"$root"/}
    echo "$rel" | grep -E "$baseline_path" >/dev/null || { echo "ui baselines: not a baseline's path, left out: $expected" >&2; continue; }
    [ -f "$actual" ] && is_png "$actual" || { echo "ui baselines: not a PNG, left out: $actual" >&2; continue; }
    mkdir -p "$out/$(dirname "$rel")"
    cp "$actual" "$out/$rel"
    echo "  $rel"
    count=$((count + 1))
  done <"$out.pairs"
  rm -f "$out.pairs"
  echo "ui baselines: $count pictures drawn here differ from their baselines or have none, in $out/"
}

fetch() {
  [ $# -le 1 ] || usage
  command -v gh >/dev/null || die "gh is not installed; it downloads CI's pictures"
  local which=${1:-} run sha branch json status url head names name dir file rel listed=0
  if [ -z "$which" ]; then
    branch=$(git branch --show-current)
    [ -n "$branch" ] || die "not on a branch; name a pull request or a run id"
    json=$(gh run list --workflow ci.yml --branch "$branch" --limit 1 --json databaseId) || die "CI's runs of $branch cannot be listed"
    run=$(echo "$json" | jq -r '.[0].databaseId // empty')
    [ -n "$run" ] || die "no CI run of the branch $branch"
  elif echo "$which" | grep -E '^[0-9]{1,7}$' >/dev/null; then
    sha=$(gh pr view "$which" --json headRefOid --jq .headRefOid) || die "no pull request $which"
    json=$(gh run list --workflow ci.yml --commit "$sha" --limit 1 --json databaseId) || die "CI's runs of $sha cannot be listed"
    run=$(echo "$json" | jq -r '.[0].databaseId // empty')
    [ -n "$run" ] || die "no CI run of pull request $which's head $sha"
  elif echo "$which" | grep -E '^[0-9]+$' >/dev/null; then
    run=$which
  else
    usage
  fi
  json=$(gh run view "$run" --json status,conclusion,headSha,url,jobs) || die "no run $run"
  status=$(echo "$json" | jq -r .status)
  sha=$(echo "$json" | jq -r .headSha)
  url=$(echo "$json" | jq -r .url)
  # The pictures are there once the Linux e2e jobs are done, whatever the rest of the run.
  if [ "$status" != completed ]; then
    [ "$(echo "$json" | jq '[.jobs[] | select(.name | startswith("e2e (ubuntu")) | select(.status != "completed")] | length')" = 0 ] ||
      die "run $run's Linux e2e jobs are not done; wait for them (gh run watch $run) and run this again"
  fi
  echo "ui baselines: run $run ($status $(echo "$json" | jq -r '.conclusion // ""')), drawn from $sha: $url"
  head=$(git rev-parse HEAD)
  [ "$sha" = "$head" ] || echo "ui baselines: warning: this checkout is at $head, not $sha; the pictures are of $sha" >&2
  names=$(gh api "repos/{owner}/{repo}/actions/runs/$run/artifacts?per_page=100" \
    --jq '.artifacts[] | select(.name | startswith("ui-baselines-")) | select(.expired | not) | .name') ||
    die "the artifacts of run $run cannot be listed"
  [ -n "$names" ] || die "run $run drew no picture that differs from its baseline (its Linux e2e passed, failed before a screenshot, or the artifact expired)"
  # Downloaded into the build folder git ignores, and checked whole before any is written.
  dir=target/ui-baselines-ci-fetch
  rm -rf "$dir"
  mkdir -p "$dir"
  while IFS= read -r name; do
    echo "$name" | grep -E '^ui-baselines-[A-Za-z0-9._-]+$' >/dev/null || die "an artifact with an unexpected name: $name"
    gh run download "$run" --name "$name" --dir "$dir/$name" >/dev/null || die "the artifact $name of run $run did not download"
  done <<<"$names"
  [ -z "$(find "$dir" ! -type d ! -type f -print)" ] || die "the artifacts of run $run hold something not a file; nothing written"
  # Each file as <artifact>/<path from the top of the repo>.
  (cd "$dir" && find . -type f -print | sed 's|^\./||' | sort) >"$dir.files"
  [ -s "$dir.files" ] || die "the artifacts of run $run hold no picture"
  while IFS= read -r file; do
    echo "${file#*/}" | grep -E "$baseline_path" >/dev/null || die "the artifacts hold a file that is not a baseline: $file; nothing written"
    is_png "$dir/$file" || die "not a PNG: $file; nothing written"
  done <"$dir.files"
  # The shards share no case, so no picture comes from two of them.
  [ -z "$(sed 's|^[^/]*/||' "$dir.files" | sort | uniq -d)" ] || die "two artifacts hold the same baseline; nothing written"
  echo "ui baselines: CI's pictures written into ui/e2e/; look at each before you commit it:"
  while IFS= read -r file; do
    rel=${file#*/}
    mkdir -p "$(dirname "$rel")"
    cp "$dir/$file" "$rel"
    if ! git ls-files --error-unmatch -- "$rel" >/dev/null 2>&1; then
      echo "  new      $rel"
    elif ! git diff --quiet -- "$rel"; then
      echo "  changed  $rel"
    else
      echo "  same     $rel (as committed)"
      continue
    fi
    listed=$((listed + 1))
  done <"$dir.files"
  rm -rf "$dir" "$dir.files"
  echo "ui baselines: $listed pictures to look at; nothing is committed"
}

case "${1:-}" in
  collect) shift; collect "$@" ;;
  fetch) shift; fetch "$@" ;;
  *) usage ;;
esac
}
main "$@"; exit
