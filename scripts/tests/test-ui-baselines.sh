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

finished
