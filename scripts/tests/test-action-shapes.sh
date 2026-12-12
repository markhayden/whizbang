#!/usr/bin/env bash
# Appendix A of docs/plans/archive/mU-playground-redesign.md is the table scripts/action-shapes.sh
# prints from the build's description (plan mU, task B0f, item 6): a change to a descriptor
# that leaves the appendix as it was fails here. And the script reads what it is given.
source "$(dirname "$0")/lib.sh"

plan=docs/plans/archive/mU-playground-redesign.md
awk '/^## Appendix A/ { i = 1 } /^## Appendix B/ { i = 0 } i && /^\|/' "$plan" >"$tmp/kept"
scripts/action-shapes.sh >"$tmp/made"
[ -s "$tmp/kept" ] || fail "appendix A of $plan holds no table"
if ! diff -u "$tmp/kept" "$tmp/made" >"$tmp/diff"; then
  cat "$tmp/diff" >&2
  fail "appendix A differs from the build: run scripts/action-shapes.sh --write"
fi

# Of a description of its own: an optional port, a list with no most, results, and the
# order of the names.
cat >"$tmp/description.json" <<'JSON'
{"actions": [
  {"name": "zeta", "kind": "primitive", "results": ["measurements"],
   "inputs": [{"name": "image", "artifact": "image", "count": {"min": 1, "max": 1}}],
   "outputs": [{"name": "mask", "artifact": "mask", "count": {"min": 0, "max": 1}}]},
  {"name": "alpha", "kind": "recipe", "results": [],
   "inputs": [{"name": "images", "artifact": "image", "count": {"min": 1, "max": null}}],
   "outputs": []}
]}
JSON
scripts/action-shapes.sh "$tmp/description.json" >"$tmp/own"
expected='| action | kind | inputs | outputs | results |
|---|---|---|---|---|
| alpha | recipe | images:image[1–None] |  |  |
| zeta | primitive | image:image | mask:mask? | measurements |'
[ "$(cat "$tmp/own")" = "$expected" ] || { cat "$tmp/own" >&2; fail "the table of a description of its own"; }
expect_fail "a description that is not there" "no description" scripts/action-shapes.sh "$tmp/none.json"

finished
