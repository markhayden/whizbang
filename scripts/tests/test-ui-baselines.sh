#!/usr/bin/env bash
# The image `just ui-baselines` draws in (scripts/ui-baselines/Dockerfile; plan mU, task
# C1): its Node is the one scripts/tool-versions.txt pins and its Rust the one
# rust-toolchain.toml pins, its base is named by digest, and Chrome and Node are checked
# against a hash. Nothing here builds or runs the image; the script refuses an argument it
# does not know before it looks for Docker.
source "$(dirname "$0")/lib.sh"

dockerfile=scripts/ui-baselines/Dockerfile

check_image() { # <Dockerfile>
  local node rust
  node=$(awk '$1 == "node" { print $2 }' scripts/tool-versions.txt)
  rust=$(sed -n 's/^channel = "\(.*\)"$/\1/p' rust-toolchain.toml)
  [ -n "$node" ] && [ -n "$rust" ] || { echo "the pins of Node and Rust cannot be read"; return 1; }
  grep -x -F "ARG NODE_VERSION=$node" "$1" >/dev/null ||
    { echo "ui baselines: the image's Node must be scripts/tool-versions.txt's: $node"; return 1; }
  grep -x -F "ARG RUST_TOOLCHAIN=$rust" "$1" >/dev/null ||
    { echo "ui baselines: the image's Rust must be rust-toolchain.toml's: $rust"; return 1; }
  [ "$(grep -c '^FROM ' "$1")" = 1 ] && grep -E '^FROM [^ ]+@sha256:[0-9a-f]{64}$' "$1" >/dev/null ||
    { echo "ui baselines: the image has one base, named by its digest"; return 1; }
  grep -E '^ARG CHROME_SHA256=[0-9a-f]{64}$' "$1" >/dev/null && grep -F 'echo "${CHROME_SHA256}  /tmp/chrome.deb" | sha256sum -c -' "$1" >/dev/null &&
    grep -E '^ARG NODE_SHA256=[0-9a-f]{64}$' "$1" >/dev/null && grep -F 'echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c -' "$1" >/dev/null ||
    { echo "ui baselines: Chrome and Node are each checked against its hash"; return 1; }
}

expect_pass "the image" check_image "$dockerfile"
changed() { # <sed script> <expected text>
  sed "$1" "$dockerfile" >"$tmp/Dockerfile"
  cmp -s "$dockerfile" "$tmp/Dockerfile" && fail "the edit changed nothing: $1"
  expect_fail "the image after: $1" "$2" check_image "$tmp/Dockerfile"
}
changed 's/^ARG NODE_VERSION=.*/ARG NODE_VERSION=24.0.0/' "the image's Node must be"
changed 's/^ARG RUST_TOOLCHAIN=.*/ARG RUST_TOOLCHAIN=stable/' "the image's Rust must be"
changed 's/^\(FROM [^@]*\)@sha256:.*/\1/' "named by its digest"
changed '/sha256sum -c -; \\$/{/chrome/d;}' "checked against its hash"

expect_fail "an argument it does not know" "usage:" scripts/ui-baselines.sh --all

# --- The cache in the Docker volume never keeps a stale binary (scripts/ui-baselines/mtimes.sh).
# A crate of one file stands in for the fixture host, built as the container builds it: from
# a copy whose times are the copied files' own, into a target folder that outlives the copy.
rust=$(sed -n 's/^channel = "\(.*\)"$/\1/p' rust-toolchain.toml)
mkdir -p "$tmp/tree/src" "$tmp/cache"
printf '[package]\nname = "fixture"\nversion = "0.1.0"\nedition = "2021"\n' >"$tmp/tree/Cargo.toml"
says() { printf 'fn main() { println!("%s"); }\n' "$1" >"$tmp/tree/src/main.rs"; }
build() { (cd "$tmp/tree" && RUSTUP_TOOLCHAIN=$rust CARGO_TARGET_DIR="$tmp/cache/target" cargo build --offline 2>&1); }
draws() { # <word>: what the built binary prints
  [ "$("$tmp/cache/target/debug/fixture")" = "$1" ] || fail "$2: the binary prints $("$tmp/cache/target/debug/fixture"), not $1"
}
normalise() { scripts/ui-baselines/mtimes.sh "$tmp/tree" "$tmp/cache/sources.sha256"; }
says one
# Its lock, as the workspace has its own, so the copy holds three files from the start.
(cd "$tmp/tree" && RUSTUP_TOOLCHAIN=$rust cargo generate-lockfile --offline >/dev/null 2>&1) || fail "the stand-in's lock"
normalise | grep -F "3 of 3 files differ" >/dev/null || fail "a first run counts every file as changed"
build >/dev/null || fail "the stand-in does not build"
mv "$tmp/cache/sources.sha256.next" "$tmp/cache/sources.sha256"
draws one "the first build"
# The cause: a source changed in another worktree before this cache's last build keeps that
# older time in the copy, and cargo keeps the old binary.
says two
touch -t 200501010000 "$tmp/tree/src/main.rs"
build >/dev/null
draws one "a changed source with an older time is not rebuilt by cargo alone (the cause)"
# The fix: the changed file is dated now, and the binary is rebuilt.
normalise | grep -F "1 of 3 files differ" >/dev/null || fail "the changed source is found by its hash"
build | grep "Compiling fixture" >/dev/null || fail "the changed source is rebuilt"
mv "$tmp/cache/sources.sha256.next" "$tmp/cache/sources.sha256"
draws two "after the times are set by hash"
# Nothing changed: nothing is rebuilt, whatever the copied times.
touch "$tmp/tree/src/main.rs"
normalise | grep -F "0 of 3 files differ" >/dev/null || fail "an unchanged tree has no changed file"
build | grep "Compiling" >/dev/null && fail "an unchanged tree is built again"
draws two "an unchanged tree"
expect_fail "mtimes.sh with no tree" "usage:" scripts/ui-baselines/mtimes.sh "$tmp/none" "$tmp/cache/x"

finished
