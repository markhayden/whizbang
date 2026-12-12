#!/usr/bin/env bash
# A build in the container of scripts/ui-baselines.sh from a copied tree, into cargo's cache
# in the Docker volume, with the copied files dated by their hashes, not their own times.
# Not run by hand.
#
#   scripts/ui-baselines/mtimes.sh <tree> <record> <build command...>
#
# Cargo calls a unit fresh when no source of it is newer than its last build. The copy keeps
# each file's time from the machine it came from, and the volume is shared by every
# worktree and branch, so a file edited in one worktree before another worktree's run looked
# older than that run's build, and cargo kept the old binary (the `touch -t` workaround).
#
# Here <record> holds the hashes of the tree the cache last built in full. Each file of
# <tree> whose hash is the one in <record> is dated 2000-01-01, older than any build; any
# other is dated now, newer than any build, by the container's own clock. <record> is then
# removed, the build command runs in <tree>, and only when it succeeds is <record> written
# with this tree's hashes. So a build that fails or is cut off part way leaves no record,
# and the next run counts every file as changed. All of it holds a lock (`flock`) on
# <record>.lock, so two runs sharing the volume take turns.
#
# What this rests on: that cargo rebuilds a unit whose source is newer than its last build,
# and that nothing but this script builds into that target folder.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ui baselines: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
[ $# -ge 3 ] && [ -d "$1" ] && [ -d "$(dirname "$2")" ] ||
  { echo "usage: scripts/ui-baselines/mtimes.sh <tree> <record> <build command...>" >&2; exit 2; }
tree=$1
# Kept outside the tree, by its whole path: the tree is read from inside it.
record=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
shift 2
cd "$tree"
# The lock: Linux's flock, which the container has, released when the run ends however it
# ends. Where there is none (a Mac, in the script test) the run goes without it.
if command -v flock >/dev/null; then
  exec 9>"$record.lock"
  flock 9 || { echo "ui baselines: the cache's lock cannot be taken" >&2; exit 1; }
fi
hasher=(sha256sum)
command -v sha256sum >/dev/null || hasher=(shasum -a 256)
started=$(date +%s)
find . -type f -print | sort >"$record.files"
: >"$record.next"
[ ! -s "$record.files" ] || tr '\n' '\0' <"$record.files" | xargs -0 "${hasher[@]}" >"$record.next"
[ -f "$record" ] || : >"$record"
# Each line is a hash of 64 characters, two spaces and the path. By name: the record may be empty.
awk 'FILENAME == ARGV[1] { old[$0] = 1; next } !($0 in old) { print substr($0, 67) }' "$record" "$record.next" >"$record.changed"
total=$(wc -l <"$record.next" | tr -d ' ')
changed=$(wc -l <"$record.changed" | tr -d ' ')
[ ! -s "$record.files" ] || tr '\n' '\0' <"$record.files" | xargs -0 touch -t 200001010000
[ ! -s "$record.changed" ] || tr '\n' '\0' <"$record.changed" | xargs -0 touch
rm -f "$record.changed" "$record.files"
echo "ui baselines: $changed of $total files differ from the tree the cache last built; only they count as changed ($(($(date +%s) - started)) s)"
# No record while the build runs: one that fails part way has changed the cache.
rm -f "$record"
"$@"
mv "$record.next" "$record"
}
main "$@"; exit
