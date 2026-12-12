#!/usr/bin/env bash
# The times of the tree copied into the container of scripts/ui-baselines.sh, set so that
# cargo's cache in the Docker volume rebuilds exactly what changed. Not run by hand.
#
#   scripts/ui-baselines/mtimes.sh <tree> <record>
#
# Cargo calls a unit fresh when no source of it is newer than its last build. The copy keeps
# each file's time from the machine it came from, and the volume is shared by every
# worktree and branch, so a file edited in one worktree before another worktree's run looked
# older than that run's build: cargo kept the old binary (the `touch -t` workaround). Here
# each file of <tree> is hashed, and its time no longer counts: a file whose hash is the one
# in <record> (the tree the cache last built) is dated 2000-01-01, older than any build, and
# any other is dated now, newer than any build. The hashes of this tree are written to
# <record>.next; the caller moves it to <record> once cargo has built this tree. With no
# <record>, every file is new. Only the container's own clock is read, so a host's clock
# does not matter either.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "ui baselines: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
main() {
set -euo pipefail
export LC_ALL=C
[ $# = 2 ] && [ -d "$1" ] && [ -d "$(dirname "$2")" ] ||
  { echo "usage: scripts/ui-baselines/mtimes.sh <tree> <record>" >&2; exit 2; }
tree=$1
# Kept outside the tree, by its whole path: the tree is read from inside it.
record=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
hasher=(sha256sum)
command -v sha256sum >/dev/null || hasher=(shasum -a 256)
cd "$tree"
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
echo "ui baselines: $changed of $total files differ from the tree the cache last built; only they count as changed"
}
main "$@"; exit
