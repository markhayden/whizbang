#!/usr/bin/env bash
# Prints the table of appendix A of docs/plans/archive/mU-playground-redesign.md, every action's
# shape, from the build's description (plan mU, task B0f, item 6): what `whizbang describe
# --json` prints, which docs/reference/description.json holds and `just docs` keeps equal to
# the build. The appendix's words around the table are not printed and not changed.
#
#   scripts/action-shapes.sh [<description.json>]     the table, to standard output
#   scripts/action-shapes.sh --write                  the table written into the appendix
#
# A row is `| action | kind | inputs | outputs | results |`, the actions in the order of
# their names. A port is `name:type`; `?` marks one of 0 to 1, `[min–max]` any other count
# but exactly 1 (`None` for no most). Results are what the run reports beside its outputs.
# scripts/tests/test-action-shapes.sh fails when the appendix differs from this table, so a
# change to a description carries its appendix with it.
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
main() {
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

plan=docs/plans/archive/mU-playground-redesign.md
write=0
from=docs/reference/description.json
case "${1:-}" in
  --write) write=1 ;;
  '') ;;
  *) from=$1 ;;
esac
command -v jq >/dev/null || { echo "action-shapes: jq is not installed" >&2; exit 2; }
[ -f "$from" ] || { echo "action-shapes: no description at $from" >&2; exit 2; }

table() {
  echo '| action | kind | inputs | outputs | results |'
  echo '|---|---|---|---|---|'
  jq -r '
    def port: .name + ":" + .artifact +
      (if .count.min == 0 and .count.max == 1 then "?"
       elif .count.min == 1 and .count.max == 1 then ""
       else "[" + (.count.min | tostring) + "–" +
         (if .count.max == null then "None" else (.count.max | tostring) end) + "]"
       end);
    .actions | sort_by(.name)[] |
    "| " + .name + " | " + .kind + " | " +
    ([.inputs[] | port] | join(", ")) + " | " +
    ([.outputs[] | port] | join(", ")) + " | " +
    ((.results // []) | join(", ")) + " |"
  ' "$from"
}

if [ "$write" = 0 ]; then
  table
  exit 0
fi

# The appendix's table: its lines from the first that starts with `|` after the heading of
# appendix A to the last before the heading of appendix B. Replaced whole.
made=$(mktemp)
table >"$made"
awk -v made="$made" '
  /^## Appendix A/ { inside = 1 }
  /^## Appendix B/ { inside = 0 }
  inside && /^\|/ {
    if (!done) { while ((getline line < made) > 0) print line; done = 1 }
    next
  }
  { print }
' "$plan" >"$made.plan"
mv "$made.plan" "$plan"
rm -f "$made"
}
main "$@"; exit
