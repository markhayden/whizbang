#!/usr/bin/env bash
# The check that the binary that ships has no page-dir switch (scripts/release-absent.sh;
# plan mU, task B1a), against stand-ins for the binary: one that is right, and one for each
# failure: the option listed, the option accepted, a store made though it was refused, 200
# or 401 to another site's Origin with the token, 200 without the token, the page without
# its policy. The playground's host is a stand-in too
# (scripts/tests/fixtures/release-absent-stand-in.pl), asked with the system's curl. Nothing
# is built. That the release build passes is `just smoke`'s, and `scripts/package.sh`'s.
source "$(dirname "$0")/lib.sh"

script=scripts/release-absent.sh

# stand_in <file> <kind>: a binary that answers the three things the check asks.
stand_in() {
  cat >"$1" <<SH
#!/bin/bash
kind=$2
env | sed 's/=.*//' | sort | tr '\n' ' ' >"$tmp/env"
case "\$*" in
  'play --help')
    printf '%s\n' 'Usage: whizbang play [OPTIONS]' '      --port <PORT>' '      --no-open' '      --stdin-quit'
    [ "\$kind" != listed ] || echo '      --page-dir <DIR>  Serve the page from this directory'
    ;;
  'play --page-dir /tmp --store '*' --no-open --stdin-quit --port 0')
    [ "\$kind" != accepted ] || exit 0
    [ "\$kind" != started ] || mkdir -p "\$5"
    echo "error: unexpected argument '--page-dir' found" >&2
    exit 2
    ;;
  'play --store '*' --no-open --stdin-quit --port 0')
    exec /usr/bin/perl "$root/scripts/tests/fixtures/release-absent-stand-in.pl" "\$kind"
    ;;
  *) echo "the stand-in was asked what it does not know: \$*" >&2; exit 64 ;;
esac
SH
  chmod +x "$1"
}

# --- A binary with no switch, whose host refuses what it must, passes.
stand_in "$tmp/whizbang" good
expect_pass "a binary without the switch" env WHIZBANG_RELEASE_ABSENT_LIMIT=5 "$script" "$tmp/whizbang"
for said in "release-absent: ok: whizbang play --help does not name page-dir" \
  "release-absent: ok: whizbang play --page-dir is refused as an unexpected argument, and starts nothing" \
  "release-absent: ok: the playground refused another site's Origin (403) and a call without its token (401), and served its page under its policy" \
  "release-absent: passed: $tmp/whizbang has no page-dir switch"; do
  grep -x -F "$said" "$tmp/out" >/dev/null || { cat "$tmp/out" >&2; fail "it says: $said"; }
done
# The binary is given a cleared environment: its home, its temporary folder and the path.
for held in $(cat "$tmp/env"); do
  case "$held" in HOME | PATH | TMPDIR | PWD | SHLVL | _ | OLDPWD) ;; *) fail "the binary is given the variable $held" ;; esac
done
# The token is never on a command line: curl reads it from a file.
grep -F -e '--header "@$2"' "$script" >/dev/null && ! grep -E 'Bearer \$token"? ' "$script" >/dev/null ||
  fail "the token goes to curl in a file"

# --- Each failure, in its own words.
refused() { # <kind> <expected text>
  stand_in "$tmp/whizbang" "$1"
  expect_fail "a binary that is $1" "$2" env WHIZBANG_RELEASE_ABSENT_LIMIT=5 "$script" "$tmp/whizbang"
}
refused listed "whizbang play --help names page-dir"
refused accepted "whizbang play --page-dir must be refused as an unexpected argument, exit 2 (it exited 0)"
refused started "whizbang play --page-dir started something"
refused foreign-200 "the playground answered 200 to a call with its token from another site's Origin, where it must refuse it 403"
refused foreign-401 "the playground answered 401 to a call with its token from another site's Origin, where it must refuse it 403"
refused tokenless-200 "the playground answered 200 to a call without its token, where it must refuse it 401"
refused no-policy "the playground's page was not served, 200, under its content security policy"

# --- What it is given.
expect_fail "no binary" "the binary is not a file that can be run" "$script" "$tmp/no-such"
status=0
"$script" >"$tmp/out" 2>&1 || status=$?
[ "$status" = 2 ] || fail "no argument is a usage error (got $status)"
status=0
WHIZBANG_RELEASE_ABSENT_LIMIT=31 "$script" "$tmp/whizbang" >"$tmp/out" 2>&1 || status=$?
[ "$status" = 2 ] || fail "a limit past 30 seconds is a usage error (got $status)"

finished
