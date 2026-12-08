#!/usr/bin/env bash
# Holds a binary that ships to the absence of the page-dir switch (plan mU, task B1a, "The
# page-dir switch, and its absence from release builds"; ADR 0043). `whizbang play
# --page-dir <DIR>` serves the playground's page from a directory in a debug build with
# the feature `page-dir` alone; a release build names no feature, so it has neither the
# option nor its code. This is the check that the binary that ships is such a build, and
# that its host still refuses what it must:
#
#   1. `<binary> play --help` does not name page-dir;
#   2. `<binary> play --page-dir /tmp …` exits 2 with clap's refusal of an unexpected
#      argument and starts nothing: the store it names is never made;
#   3. `<binary> play --no-open --stdin-quit --port 0`, in a new home and store, prints its
#      address with the launch token; then, asked with the system's `curl`: `/api/hello`
#      with the token and another site's Origin is refused 403, the same without the token
#      401, and `GET /` is 200, the embedded page under its content security policy. It
#      ends with its input.
#
#   scripts/release-absent.sh <binary>
#
# It runs on the binary `scripts/package.sh` builds, before the archive is written (so
# CI's `release (<runner>)` jobs and the `prerelease` workflow run it on the candidate's
# own binary), in `just smoke`, and in `scripts/prerelease-local.sh` on the binary of the
# downloaded candidate before anything is spent. Held by scripts/tests/test-release-absent.sh.
# The binary is given a cleared environment: a home and a temporary folder of this run's,
# and the system's PATH. No process it starts is waited for without a bound.
#
# WHIZBANG_RELEASE_ABSENT_LIMIT: the seconds the binary has for each answer and for
# ending, a whole number from 1 to 30; 15 when not set.
# Parse the whole file first: see the top of scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "release-absent: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
main() {
set -euo pipefail
export LC_ALL=C

die() {
  echo "release-absent: failed: $*" >&2
  exit 1
}
ok() { echo "release-absent: ok: $*"; }
[ $# -eq 1 ] || { echo "usage: scripts/release-absent.sh <binary>" >&2; exit 2; }
binary=$1
limit=${WHIZBANG_RELEASE_ABSENT_LIMIT:-15}
case "$limit" in
  [1-9] | [12][0-9] | 30) ;;
  *) echo "release-absent: WHIZBANG_RELEASE_ABSENT_LIMIT must be a whole number of seconds from 1 to 30" >&2; exit 2 ;;
esac
[ -f "$binary" ] && [ -x "$binary" ] || die "the binary is not a file that can be run: $binary"
case "$binary" in /*) ;; *) binary=$PWD/$binary ;; esac
[ -x /usr/bin/curl ] || die "the system's curl (/usr/bin/curl) is not there"

work=$(mktemp -d)
work=$(cd "$work" && pwd -P)
player=
# stop_player: ends the playground, if one was started and has not been waited for: its
# input and output closed, then killed, and waited for, for the limit and no longer.
stop_player() {
  [ -n "$player" ] || return 0
  exec 5>&- 6<&-
  kill -9 "$player" 2>/dev/null || true
  local waited=0
  while kill -0 "$player" 2>/dev/null; do
    if [ "$waited" -ge $((limit * 10)) ]; then
      echo "release-absent: the playground (process $player) is still there $limit seconds after it was killed; it is left" >&2
      player=
      return 0
    fi
    sleep 0.1
    waited=$((waited + 1))
  done
  wait "$player" 2>/dev/null || true
  player=
}
# An exit of 0 that is not one meant to succeed becomes 70: see the top of scripts/scan.sh.
done_ok=0
trap 'rc=$?; stop_player; rm -rf "$work"; [ "$done_ok" = 1 ] || [ "$rc" -ne 0 ] || { echo "release-absent: stopped before its end; failing" >&2; rc=70; }; exit "$rc"' EXIT

mkdir "$work/home" "$work/tmp" "$work/folder"
cd "$work/folder"
cleared=(HOME="$work/home" TMPDIR="$work/tmp" PATH=/usr/bin:/bin:/usr/sbin:/sbin)
# bounded <out> <err> <arguments...>: the binary with the cleared environment and no
# input, ended when it outlasts the limit; its exit status in $status.
bounded() {
  local out=$1 err=$2 pid waited=0
  shift 2
  env -i "${cleared[@]}" "$binary" "$@" </dev/null >"$out" 2>"$err" &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$waited" -ge $((limit * 10)) ]; then
      kill -9 "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
      die "whizbang $* did not end within $limit seconds; it was killed"
    fi
    sleep 0.1
    waited=$((waited + 1))
  done
  status=0
  wait "$pid" || status=$?
}

# --- 1. The option is not offered.
bounded "$work/out" "$work/err" play --help
[ "$status" -eq 0 ] || { sed 's/^/    /' "$work/err" >&2; die "whizbang play --help failed"; }
grep -F -e '--no-open' "$work/out" >/dev/null || die "whizbang play --help does not list the playground's options"
if grep -i -E 'page.dir' "$work/out" "$work/err" >/dev/null; then
  die "whizbang play --help names page-dir: the switch is in this binary, which only a debug build with the feature page-dir may have"
fi
ok "whizbang play --help does not name page-dir"

# --- 2. The option is refused as clap refuses an argument it does not know, and nothing starts.
bounded "$work/out" "$work/err" play --page-dir /tmp --store "$work/never" --no-open --stdin-quit --port 0
grep -F "unexpected argument '--page-dir'" "$work/err" >/dev/null && [ "$status" -eq 2 ] ||
  { sed 's/^/    /' "$work/err" >&2; die "whizbang play --page-dir must be refused as an unexpected argument, exit 2 (it exited $status)"; }
[ ! -s "$work/out" ] && [ ! -e "$work/never" ] || die "whizbang play --page-dir started something: it printed to its output or made its store"
ok "whizbang play --page-dir is refused as an unexpected argument, and starts nothing"

# --- 3. The host of the binary: another site's Origin and a call without the token refused,
# the embedded page served under its policy.
mkfifo "$work/to-play" "$work/from-play"
env -i "${cleared[@]}" "$binary" play --store "$work/store" --no-open --stdin-quit --port 0 <"$work/to-play" >"$work/from-play" 2>"$work/err" &
player=$!
exec 5>"$work/to-play" 6<"$work/from-play"
opened=
IFS= read -r -t "$limit" opened <&6 || { sed 's/^/    /' "$work/err" >&2; die "the playground printed no address within $limit seconds"; }
[[ "$opened" =~ ^http://127\.0\.0\.1:([0-9]+)/#k=([0-9a-f]{64})$ ]] ||
  die "the playground's first line is not its address with its token"
port=${BASH_REMATCH[1]}
token=${BASH_REMATCH[2]}
# The token goes to curl in a file of this run's, read with `--header @file`, and never on
# a command line, which other users of the machine can read; printf is the shell's own.
(umask 077 && printf 'Authorization: Bearer %s\nOrigin: http://foreign.example\n' "$token" >"$work/foreign")
(umask 077 && printf 'Origin: http://127.0.0.1:%s\n' "$port" >"$work/own")
# asked <path> <file of headers>: one request; the answer's head in $work/head, its status in $answered.
asked() {
  /usr/bin/curl --silent --noproxy '*' --max-time "$limit" --dump-header "$work/head" --output "$work/body" \
    --header "@$2" "http://127.0.0.1:$port$1" || die "the playground did not answer $1 within $limit seconds"
  answered=$(head -n 1 "$work/head" | sed -n 's|^HTTP/1\.1 \([0-9][0-9][0-9]\) .*$|\1|p')
}
asked /api/hello "$work/foreign"
[ "$answered" = 403 ] || die "the playground answered ${answered:-nothing} to a call with its token from another site's Origin, where it must refuse it 403"
asked /api/hello "$work/own"
[ "$answered" = 401 ] || die "the playground answered ${answered:-nothing} to a call without its token, where it must refuse it 401"
asked / "$work/own"
[ "$answered" = 200 ] && grep -i '^content-security-policy: default-src' "$work/head" >/dev/null ||
  die "the playground's page was not served, 200, under its content security policy"
exec 5>&-
waited=0
while kill -0 "$player" 2>/dev/null; do
  if [ "$waited" -ge $((limit * 10)) ]; then
    stop_player
    die "the playground did not end within $limit seconds of the end of its input; it was killed and waited for"
  fi
  sleep 0.1
  waited=$((waited + 1))
done
status=0
wait "$player" || status=$?
player=
exec 6<&-
[ "$status" -eq 0 ] || { sed 's/^/    /' "$work/err" >&2; die "the playground ended with status $status"; }
ok "the playground refused another site's Origin (403) and a call without its token (401), and served its page under its policy"

echo "release-absent: passed: $binary has no page-dir switch"
done_ok=1
exit 0
}
main "$@"; exit
