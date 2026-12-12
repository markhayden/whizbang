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

# --- Cargo's cache in the Docker volume rebuilds what changed (scripts/ui-baselines/mtimes.sh).
# Two crates stand in for the workspace: a library whose word the binary prints. They are
# built as the container builds them: from a copy whose times are the copied files' own,
# into a target folder that outlives the copy.
rust=$(sed -n 's/^channel = "\(.*\)"$/\1/p' rust-toolchain.toml)
mkdir -p "$tmp/tree/word/src" "$tmp/tree/fixture/src" "$tmp/cache"
printf '[workspace]\nmembers = ["word", "fixture"]\nresolver = "2"\n' >"$tmp/tree/Cargo.toml"
printf '[package]\nname = "word"\nversion = "0.1.0"\nedition = "2021"\n' >"$tmp/tree/word/Cargo.toml"
printf '[package]\nname = "fixture"\nversion = "0.1.0"\nedition = "2021"\n[dependencies]\nword = { path = "../word" }\n' >"$tmp/tree/fixture/Cargo.toml"
says() { printf 'pub fn word() -> &'"'"'static str { "%s" }\n' "$1" >"$tmp/tree/word/src/lib.rs"; }
main_rs() { printf '%s\n' "$1" >"$tmp/tree/fixture/src/main.rs"; }
good_main='fn main() { println!("{}", word::word()); }'
record=$tmp/cache/sources.sha256
printf '#!/usr/bin/env bash\nRUSTUP_TOOLCHAIN=%q CARGO_TARGET_DIR=%q exec cargo build --offline -p fixture 2>&1\n' "$rust" "$tmp/cache/target" >"$tmp/cargo-build"
chmod +x "$tmp/cargo-build"
build() { scripts/ui-baselines/mtimes.sh "$tmp/tree" "$record" "$tmp/cargo-build"; }
draws() { # <word> <what>: what the built binary prints
  [ "$("$tmp/cache/target/debug/fixture")" = "$1" ] || fail "$2: the binary prints $("$tmp/cache/target/debug/fixture"), not $1"
}
says one
main_rs "$good_main"
# The lock, as the workspace has its own, so the copy holds six files from the start.
(cd "$tmp/tree" && RUSTUP_TOOLCHAIN=$rust cargo generate-lockfile --offline >/dev/null 2>&1) || fail "the stand-in's lock"
build >"$tmp/build.out" || { cat "$tmp/build.out" >&2; fail "the stand-in does not build"; }
grep -F "6 of 6 files differ" "$tmp/build.out" >/dev/null || { cat "$tmp/build.out" >&2; fail "a first run counts every file as changed"; }
[ -s "$record" ] && [ ! -e "$record.next" ] || fail "a build that succeeded writes its record"
draws one "the first build"
# The cause: a source changed in another worktree before this cache's last build keeps that
# older time in the copy, and cargo alone keeps the old binary.
says two
touch -t 200501010000 "$tmp/tree/word/src/lib.rs"
(cd "$tmp/tree" && "$tmp/cargo-build" >/dev/null) || fail "cargo alone"
draws one "a changed source with an older time is not rebuilt by cargo alone (the cause)"
# The fix: the changed file is dated now, and the binary is rebuilt.
build >"$tmp/build.out" || fail "the second build"
grep -F "1 of 6 files differ" "$tmp/build.out" >/dev/null || { cat "$tmp/build.out" >&2; fail "the changed source is found by its hash"; }
grep "Compiling word" "$tmp/build.out" >/dev/null || fail "the changed source is rebuilt"
draws two "after the times are set by hash"
# Nothing changed: nothing is rebuilt, whatever the copied times.
touch "$tmp/tree/word/src/lib.rs"
build >"$tmp/build.out" || fail "the third build"
grep -F "0 of 6 files differ" "$tmp/build.out" >/dev/null || fail "an unchanged tree has no changed file"
grep "Compiling" "$tmp/build.out" >/dev/null && fail "an unchanged tree is built again"
draws two "an unchanged tree"
# A build that fails part way: another worktree's tree, whose library builds and whose
# binary does not. Its library is in the cache now; the record of tree "two" must not
# survive, or the next run of tree "two" would find every hash the same and keep it.
says three
main_rs 'fn main() { this does not build }'
build >"$tmp/build.out" && fail "a binary that does not build"
grep "Compiling word" "$tmp/build.out" >/dev/null || { cat "$tmp/build.out" >&2; fail "the failed build compiled the library first"; }
[ ! -e "$record" ] || fail "a build that failed leaves no record"
says two
main_rs "$good_main"
touch -t 200501010000 "$tmp/tree/word/src/lib.rs" "$tmp/tree/fixture/src/main.rs"
build >"$tmp/build.out" || { cat "$tmp/build.out" >&2; fail "the old tree again"; }
grep -F "6 of 6 files differ" "$tmp/build.out" >/dev/null || { cat "$tmp/build.out" >&2; fail "after a failed build every file counts as changed"; }
draws two "the old tree, after another tree's build failed part way"
# Two runs sharing the cache take turns: one waits while another holds the lock. Linux's
# flock alone, which the container has.
if command -v flock >/dev/null; then
  flock "$record.lock" sleep 3 &
  holder=$!
  until [ -e "$record.lock" ] && ! flock -n "$record.lock" true; do sleep 0.1; done
  started=$(date +%s)
  build >/dev/null || fail "a build after waiting for the lock"
  [ $(($(date +%s) - started)) -ge 1 ] || fail "a build waits while another run holds the cache's lock"
  wait "$holder"
fi
expect_fail "mtimes.sh with no tree" "usage:" scripts/ui-baselines/mtimes.sh "$tmp/none" "$tmp/cache/x" true
expect_fail "mtimes.sh with no build" "usage:" scripts/ui-baselines/mtimes.sh "$tmp/tree" "$tmp/cache/x"

# --- The pictures CI draws (scripts/ui-baselines/ci.sh): collected from a failed run's
# report under their baselines' paths, then fetched into a checkout with gh, which is faked.
png() { printf '\x89PNG\r\n\x1a\n%s' "$1" >"$2"; }
mkdir -p "$tmp/results/a" "$tmp/results/b"
png drawn-home "$tmp/results/a/home-1440-actual.png"
png diff "$tmp/results/a/home-1440-diff.png"
png drawn-new "$tmp/results/b/fresh-1440-actual.png"
png odd "$tmp/results/b/odd-actual.png"
snap=$root/ui/e2e/gallery-pages.spec.ts-snapshots
cat >"$tmp/report.json" <<EOF
{"suites": [{"file": "gallery-pages.spec.ts", "specs": [{"tests": [{"results": [
  {"attachments": [
    {"name": "home-1440-expected.png", "path": "$snap/home-1440-gallery-linux.png"},
    {"name": "home-1440-actual.png", "path": "$tmp/results/a/home-1440-actual.png"},
    {"name": "home-1440-diff.png", "path": "$tmp/results/a/home-1440-diff.png"},
    {"name": "trace", "path": "$tmp/results/a/trace.zip"}]},
  {"attachments": [
    {"name": "fresh-1440-expected.png", "path": "$snap/fresh-1440-gallery-linux.png"},
    {"name": "fresh-1440-actual.png", "path": "$tmp/results/b/fresh-1440-actual.png"},
    {"name": "odd-expected.png", "path": "$root/crates/odd.png"},
    {"name": "odd-actual.png", "path": "$tmp/results/b/odd-actual.png"}]}
]}]}]}]}
EOF
expect_pass "collect" scripts/ui-baselines/ci.sh collect "$tmp/report.json" "$tmp/collected"
grep -q -F "2 pictures drawn here" "$tmp/out" || { cat "$tmp/out" >&2; fail "collect: a changed and a new picture"; }
grep -q -F "not a baseline's path, left out" "$tmp/out" || fail "collect: a path outside the baselines is left out"
[ "$(cd "$tmp/collected" && find . -type f | sort | tr '\n' ' ')" = "./ui/e2e/gallery-pages.spec.ts-snapshots/fresh-1440-gallery-linux.png ./ui/e2e/gallery-pages.spec.ts-snapshots/home-1440-gallery-linux.png " ] ||
  fail "collect: only the drawn pictures, under their baselines' paths: $(cd "$tmp/collected" && find . -type f)"
cmp -s "$tmp/collected/ui/e2e/gallery-pages.spec.ts-snapshots/home-1440-gallery-linux.png" "$tmp/results/a/home-1440-actual.png" ||
  fail "collect: the picture drawn, not the diff"
expect_pass "collect with no report" scripts/ui-baselines/ci.sh collect "$tmp/none.json" "$tmp/collected-none"
grep -q -F "no picture to collect" "$tmp/out" || fail "collect: no report, nothing collected"

# A checkout of its own, with two baselines committed, and gh faked: the run's artifacts
# are the folder collected above and a shard that drew one picture the same as committed,
# each served as a zip, as GitHub serves them.
repo=$tmp/repo
mkdir -p "$repo/scripts/ui-baselines" "$repo/ui/e2e/gallery-pages.spec.ts-snapshots" "$repo/ui/e2e/gallery-form.spec.ts-snapshots" "$tmp/bin"
cp scripts/ui-baselines/ci.sh "$repo/scripts/ui-baselines/"
printf 'target/\n' >"$repo/.gitignore"
png committed-home "$repo/ui/e2e/gallery-pages.spec.ts-snapshots/home-1440-gallery-linux.png"
png committed-form "$repo/ui/e2e/gallery-form.spec.ts-snapshots/form-1440-gallery-linux.png"
git -C "$repo" init -q -b feature
git -C "$repo" add -A
git -C "$repo" -c user.name=t -c user.email=t@example.invalid commit -q -m one
head=$(git -C "$repo" rev-parse HEAD)
artifacts=$tmp/artifacts/good
mkdir -p "$artifacts/ui-baselines-ubuntu-22.04-shard-2/ui/e2e/gallery-form.spec.ts-snapshots"
cp -R "$tmp/collected" "$artifacts/ui-baselines-ubuntu-22.04-shard-1"
cp "$repo/ui/e2e/gallery-form.spec.ts-snapshots/form-1440-gallery-linux.png" "$artifacts/ui-baselines-ubuntu-22.04-shard-2/ui/e2e/gallery-form.spec.ts-snapshots/"
# The fake reads FAKE_* from the environment: the run's status, its head, the second
# Linux shard's conclusion and start in the latest attempt, the artifacts' folder, and a
# name to add to every zip.
cat >"$tmp/bin/gh" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
artifacts=${FAKE_ARTIFACTS:-$FAKE_GOOD}
case "$1 $2" in
  "run list") echo '[{"databaseId": 99887766554}]' ;;
  "pr view") echo "${FAKE_PR_HEAD:-$FAKE_HEAD}" ;;
  "run view")
    jq -n --arg status "${FAKE_STATUS:-completed}" --arg sha "${FAKE_RUN_HEAD:-$FAKE_HEAD}" --arg e2e "${FAKE_E2E:-completed}" \
      --arg second "${FAKE_SECOND:-failure}" --arg started "${FAKE_STARTED:-2026-12-12T02:00:00Z}" '
      {status: $status, conclusion: "", headSha: $sha, url: "https://example.invalid/run", jobs: [
        {name: "e2e (ubuntu-22.04, shard 1)", status: "completed", conclusion: "failure", startedAt: "2026-12-12T02:00:00Z"},
        {name: "e2e (ubuntu-22.04, shard 2)", status: $e2e, conclusion: $second, startedAt: $started},
        {name: "e2e (macos-15, shard 1)", status: "queued", conclusion: "", startedAt: null}]}' ;;
  "api "*)
    case "$2" in
      */runs/*/artifacts*)
        ls "$artifacts" | jq -R -s 'split("\n") | map(select(. != "")) | to_entries
          | {artifacts: map({id: (.key + 1), name: .value, created_at: "2026-12-12T03:00:00Z", expired: false})}' ;;
      */artifacts/*/zip)
        id=${2%/zip}
        id=${id##*/}
        folder="$artifacts/$(ls "$artifacts" | sed -n "${id}p")"
        python3 -I - "$folder" "${FAKE_EXTRA:-}" "$FAKE_ZIP" <<'PY'
import os, sys, zipfile
folder, extra, out = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(out, "w") as z:
    for base, _, files in os.walk(folder):
        for f in sorted(files):
            path = os.path.join(base, f)
            z.write(path, os.path.relpath(path, folder))
    if extra:
        z.writestr(extra, b"\x89PNG\r\n\x1a\nextra")
PY
        cat "$FAKE_ZIP" ;;
      *) echo "fake gh: $*" >&2; exit 1 ;;
    esac ;;
  *) echo "fake gh: $*" >&2; exit 1 ;;
esac
EOF
chmod +x "$tmp/bin/gh"
export FAKE_LOG=$tmp/gh.log FAKE_GOOD=$artifacts FAKE_HEAD=$head FAKE_ZIP=$tmp/fake.zip
fetch() { (cd "$repo" && PATH="$tmp/bin:$PATH" scripts/ui-baselines/ci.sh fetch "$@"); }
clean_repo() { git -C "$repo" checkout -q -- . && git -C "$repo" clean -q -f -d; }
expect_pass "fetch this commit's run" fetch
grep -q -F "run list --workflow ci.yml --commit $head" "$tmp/gh.log" || fail "fetch: the newest run of this checkout's commit"
grep -q -x -F "  changed  ui/e2e/gallery-pages.spec.ts-snapshots/home-1440-gallery-linux.png" "$tmp/out" &&
  grep -q -x -F "  new      ui/e2e/gallery-pages.spec.ts-snapshots/fresh-1440-gallery-linux.png" "$tmp/out" &&
  grep -q -F "  same     ui/e2e/gallery-form.spec.ts-snapshots/form-1440-gallery-linux.png" "$tmp/out" &&
  grep -q -F "2 pictures to look at; nothing is committed" "$tmp/out" ||
  { cat "$tmp/out" >&2; fail "fetch: each picture written is listed, changed or new"; }
cmp -s "$repo/ui/e2e/gallery-pages.spec.ts-snapshots/home-1440-gallery-linux.png" "$tmp/results/a/home-1440-actual.png" ||
  fail "fetch: the picture CI drew is written over the baseline"
[ "$(git -C "$repo" rev-parse HEAD)" = "$head" ] || fail "fetch: nothing is committed"
[ ! -e "$repo/target/ui-baselines-ci-fetch" ] || fail "fetch: the download is cleaned up"
clean_repo
: >"$tmp/gh.log"
expect_pass "fetch a pull request's run" fetch 12
grep -q -F "pr view 12" "$tmp/gh.log" && grep -q -F "run list --workflow ci.yml --commit $head" "$tmp/gh.log" || fail "fetch: a pull request's head"
clean_repo
FAKE_PR_HEAD=0123456789abcdef0123456789abcdef01234567 expect_fail "fetch a pull request whose head is not this checkout" "check out its head" fetch 12
FAKE_RUN_HEAD=0123456789abcdef0123456789abcdef01234567 expect_fail "fetch a run of another commit, unnamed" "this checkout is at" fetch
[ -z "$(git -C "$repo" status --short)" ] || fail "fetch: nothing is written for another commit"
: >"$tmp/gh.log"
FAKE_RUN_HEAD=0123456789abcdef0123456789abcdef01234567 expect_pass "fetch a run of another commit, named by its id" fetch 99887766554
grep -q -F "warning: this checkout is at" "$tmp/out" || fail "fetch: a named run of another commit warns"
grep -q -F "run view 99887766554" "$tmp/gh.log" && ! grep -q -F "run list" "$tmp/gh.log" || fail "fetch: a run by its id"
clean_repo
FAKE_STATUS=in_progress FAKE_E2E=in_progress expect_fail "fetch a run whose Linux e2e is still going" "wait for them" fetch
FAKE_STATUS=in_progress expect_pass "fetch a run going on once its Linux e2e is done" fetch
grep -q -F "2 pictures to look at" "$tmp/out" || { cat "$tmp/out" >&2; fail "fetch: a run going on, its Linux e2e done"; }
clean_repo
# A re-run: the second shard passed in the latest attempt, or started after its artifact
# was made. That artifact is the first attempt's, and is not taken.
for rerun in "FAKE_SECOND=success" "FAKE_STARTED=2026-12-12T04:00:00Z"; do
  (export "${rerun?}"; fetch) >"$tmp/out" 2>&1 || { cat "$tmp/out" >&2; fail "fetch after a re-run ($rerun)"; }
  grep -q -F "gallery-form" "$tmp/out" && { cat "$tmp/out" >&2; fail "fetch: an earlier attempt's artifact is not taken ($rerun)"; }
  grep -q -F "gallery-pages" "$tmp/out" || fail "fetch: the latest attempt's failed shard is taken ($rerun)"
  clean_repo
done
mkdir -p "$tmp/artifacts/none"
FAKE_ARTIFACTS=$tmp/artifacts/none expect_fail "fetch a run that drew nothing" "drew no picture" fetch
# An artifact holding anything but baselines writes nothing, and a zip's names are checked
# before it is opened.
n=0
for bad in "ui/e2e/gallery-pages.spec.ts-snapshots/x.png:not a baseline" "scripts/evil-gallery-linux.png:not a baseline" \
  "ui/e2e/gallery-pages.spec.ts-snapshots/x-gallery-linux.png:not a PNG"; do
  n=$((n + 1))
  cp -R "$artifacts" "$tmp/artifacts/bad$n"
  mkdir -p "$tmp/artifacts/bad$n/ui-baselines-ubuntu-22.04-shard-2/$(dirname "${bad%%:*}")"
  echo text >"$tmp/artifacts/bad$n/ui-baselines-ubuntu-22.04-shard-2/${bad%%:*}"
  FAKE_ARTIFACTS=$tmp/artifacts/bad$n expect_fail "fetch an artifact holding ${bad%%:*}" "${bad#*:}" fetch
  [ -z "$(git -C "$repo" status --short)" ] || fail "fetch: nothing is written when an artifact holds ${bad%%:*}"
done
for entry in "../../ui/e2e/gallery-pages.spec.ts-snapshots/x-gallery-linux.png" "/tmp/x-gallery-linux.png" \
  "ui/e2e/../../x.spec.ts-snapshots/x-gallery-linux.png"; do
  FAKE_EXTRA=$entry expect_fail "fetch a zip naming $entry" "not a baseline" fetch
  [ -z "$(git -C "$repo" status --short)" ] && [ ! -e "$tmp/x-gallery-linux.png" ] || fail "fetch: nothing is written for a zip naming $entry"
done
expect_fail "fetch something not a run" "usage:" fetch main
expect_fail "--from-ci, an argument too many" "usage:" scripts/ui-baselines.sh --from-ci 1 2

finished
