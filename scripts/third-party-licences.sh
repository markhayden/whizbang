#!/usr/bin/env bash
# Writes the licence texts of the crates the `whizbang` binary holds: the file
# `THIRD-PARTY-LICENSES.md` of a release archive (plan m4, task R1, item 3). A release
# hands other people's code to a third party, and their licences ask that their text goes
# with it.
#
#   scripts/third-party-licences.sh <target> <file>
#                                    write the file for the binary of that target
#   scripts/third-party-licences.sh --list <target>
#                                    print the crates only, one a line: name, version,
#                                    licence and folder, apart by tabs
#   scripts/third-party-licences.sh --render <list> <target> <file>
#                                    write the file from such a list
#                                    (scripts/tests/test-third-party-licences.sh)
#
# Which crates. Those the binary is linked from, as the lock file resolves them for the
# target: `cargo tree -p whizbang --edges normal`, which follows what a crate uses when it
# is built into the binary and leaves out what only a test or a build script uses, with the
# features of a release build (`cargo build --release -p whizbang`: no `fakes`, no
# `baseline-replay`, ADR 0034). A procedural macro is on the list: what it writes is in the
# binary. The workspace's own crates are not: their licence is the archive's `LICENSE`.
# Every crate comes from crates.io, which `just deny` holds (deny.toml, `[sources]`), and
# carries a licence `just deny` allows; the test holds this list to the one `cargo deny`
# checks.
#
# Which texts. Every file of the crate's folder, at any depth, as crates.io published it,
# whose name starts with LICENSE, LICENCE, COPYING, UNLICENSE, NOTICE or COPYRIGHT, in any
# letter case (a crate that carries other people's code keeps their notices in subfolders),
# and the file its manifest names as its licence. A text that several crates carry byte for
# byte is written once and named by each. **A crate with no such file fails the script**,
# and so does a crate under several licences at once (`A AND B`) with no text for one of
# them, told by words every text of that licence holds: no archive is made, and the text is
# then added by a decision, not left out.
#
# The playground's interface is in the binary too (ui/dist/, embedded by
# crates/whizbang-serve/src/play/assets.rs; plan m5, task U1): the npm packages that ship in
# it, which are the dependencies of ui/package.json, and the fonts under ui/public/fonts/.
# Their texts are committed under ui/licences/, named by ui/licences/list.tsv, because the
# archive is made with no Node and no npm. The script fails when that list and those files
# disagree: a dependency without a row, or at another version than ui/package-lock.json
# pins; a row for a package that is not a dependency; a package under a licence that
# deny.toml does not allow; a font file without a row, or a font under neither OFL-1.1 nor a
# licence deny.toml allows; a font outlined into a file of ui/public/brand/ (the wordmark)
# under a licence deny.toml does not allow, or naming a file that is not there; a text that
# is missing, empty, or not of its licence. The texts hold no address of a person. The new
# interface beside it until milestone U's switch-over, ui-next/ (plan mU, task B1b), is held
# to its own ui-next/licences/list.tsv the same way, and ships nothing, so none of its rows
# is written.
#
# The Rust standard library is in the binary too, and in no lock file. Its two licence
# texts are taken from the toolchain that builds the binary (`share/doc/rust/licenses` of
# its sysroot; nothing is downloaded), and a toolchain without them fails the script. The
# notices of what the standard library itself holds are the toolchain's
# `COPYRIGHT-library.html`, an HTML page of 1.5 MB, which is named in the file and not
# repeated in it: scripts/package.sh puts that page in the archive beside this file, as
# it is (plan m4, "Owed after R1", item 3).
#
# The file is not committed: licence texts hold their authors' addresses, which no tracked
# file here may (AGENTS.md, "Secrets and private data"). `just package` makes it for each
# archive, and the same lock file gives the same bytes.
#
# Nothing here uses the network: cargo is run offline and with the lock file as it is. The
# crates are read from cargo's home, where a build or `just deny` put them. Needs jq.
# Parse the whole file first: see the top of scripts/scan.sh.
"$BASH" -n "${BASH_SOURCE[0]}" || { echo "third-party licences: ${BASH_SOURCE[0]} has a syntax error; refusing to run" >&2; exit 2; }
# The whole script is one function, read before any of it runs, so a change to this file
# during a run does not change the run: see `main` in scripts/scan.sh.
main() {
set -euo pipefail
export LC_ALL=C
cd "$(git rev-parse --show-toplevel)"

die() {
  echo "third-party licences: $*" >&2
  exit 1
}
usage() {
  echo "usage: scripts/third-party-licences.sh <target> <file> | --list <target> | --render <list> <target> <file>" >&2
  exit 2
}
known_target() {
  case "$1" in
    aarch64-apple-darwin | x86_64-unknown-linux-gnu) ;;
    *) die "no archive is made for the target $1: only aarch64-apple-darwin and x86_64-unknown-linux-gnu (SPEC.md section 5)" ;;
  esac
}
sha256() { # <file>: its SHA-256, in hexadecimal
  if command -v sha256sum >/dev/null; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

mode=write
list=
case "${1:-}" in
  --list)
    [ $# -eq 2 ] || usage
    mode=list
    target=$2
    ;;
  --render)
    [ $# -eq 4 ] || usage
    list=$2
    target=$3
    out=$4
    [ -f "$list" ] || die "no such list: $list"
    ;;
  -*) usage ;;
  *)
    [ $# -eq 2 ] || usage
    target=$1
    out=$2
    ;;
esac
known_target "$target"

tmp=$(mktemp -d)
# An exit of 0 that is not one meant to succeed becomes 70: see the top of scripts/scan.sh.
done_ok=0
trap 'rc=$?; rm -rf "$tmp"; [ "$done_ok" = 1 ] || [ "$rc" -ne 0 ] || { echo "third-party licences: stopped before its end; failing" >&2; rc=70; }; exit "$rc"' EXIT

# crates: the list, sorted, on the standard output.
crates() {
  command -v jq >/dev/null || die "jq is not installed"
  # What the binary is linked from, as `name version`. A crate met again ends in ` (*)`, a
  # procedural macro in ` (proc-macro)`, a crate of the workspace in its folder.
  cargo tree -p whizbang --edges normal --target "$target" --prefix none --format '{p}' \
    --locked --offline >"$tmp/tree" 2>"$tmp/error" ||
    { cat "$tmp/error" >&2; die "cargo could not list the crates of the binary"; }
  awk '{ sub(/^v/, "", $2); print $1 " " $2 }' "$tmp/tree" | sort -u >"$tmp/linked"
  [ -s "$tmp/linked" ] || die "cargo listed no crate of the binary"
  # Every crate of the lock file that is not the workspace's own: its licence and folder.
  cargo metadata --format-version 1 --locked --offline >"$tmp/metadata" 2>"$tmp/error" ||
    { cat "$tmp/error" >&2; die "cargo could not describe the crates of the lock file"; }
  jq -r '.packages[] | select(.source != null)
    | [.name + " " + .version, (.license // ""), (.manifest_path | sub("/Cargo\\.toml$"; "")), (.license_file // "")]
    | @tsv' "$tmp/metadata" | sort >"$tmp/known"
  jq -r '.packages[] | select(.source == null) | .name + " " + .version' "$tmp/metadata" | sort >"$tmp/own"
  local crate found
  while IFS= read -r crate; do
    if grep -x -F -e "$crate" "$tmp/own" >/dev/null; then
      continue
    fi
    found=$(awk -F '\t' -v crate="$crate" '$1 == crate' "$tmp/known")
    [ -n "$found" ] || die "the binary is linked from $crate, which the lock file's crates do not hold"
    [ "$(printf '%s\n' "$found" | wc -l | tr -d ' ')" = 1 ] || die "the lock file holds $crate from more than one place"
    printf '%s\n' "$found" | awk -F '\t' '{ split($1, id, " "); print id[1] "\t" id[2] "\t" $2 "\t" $3 "\t" $4 }'
  done <"$tmp/linked"
}

if [ -z "$list" ]; then
  crates >"$tmp/list"
  list=$tmp/list
fi
[ -s "$list" ] || die "the list holds no crate"
if [ "$mode" = list ]; then
  cut -f 1-4 "$list"
  done_ok=1
  exit 0
fi

# The list with another mark than a tab between its fields: `read` takes several tabs
# for one, and a field that is empty would be lost.
tr '\t' '\037' <"$list" >"$tmp/fields"

# conjuncts <expression>: the parts a licence expression joins with AND, one a line, each
# the licences it offers a choice of, apart by spaces; an exception after WITH is left
# out. A `/` is read as OR, the older form crates.io still shows for some crates
# (`signal-hook`'s `Apache-2.0/MIT`), as `cargo deny` reads it. It fails on an expression it cannot read so: an AND inside brackets, or an AND
# beside an OR with no brackets to say which binds.
conjuncts() {
  printf '%s\n' "$1" | awk '{
    gsub(/\//, " OR "); gsub(/\(/, " ( "); gsub(/\)/, " ) ")
    n = split($0, word, " "); depth = 0; part = ""; ands = 0; ors = 0
    for (i = 1; i <= n; i++) {
      if (word[i] == "(") depth++
      else if (word[i] == ")") depth--
      else if (word[i] == "AND") { if (depth > 0) exit 3; ands++; print part; part = "" }
      else if (word[i] == "OR") { if (depth == 0) ors++ }
      else if (word[i] == "WITH") i++
      else part = part " " word[i]
    }
    if (depth != 0 || (ands > 0 && ors > 0) || part == "") exit 3
    print part
  }'
}
# marker <licence>: words the text of that licence holds; fails for one it does not know.
marker() {
  case "$1" in
    Apache-2.0) echo 'Apache License' ;;
    MIT | MIT-0) echo 'Permission is hereby granted, free of charge' ;;
    ISC | 0BSD) echo 'Permission to use, copy, modify, and' ;;
    BSD-2-Clause | BSD-3-Clause) echo 'Redistribution and use in source and binary forms' ;;
    Zlib) echo "This software is provided 'as-is'" ;;
    Unlicense) echo 'This is free and unencumbered software' ;;
    Unicode-3.0) echo 'UNICODE LICENSE V3' ;;
    CDLA-Permissive-2.0) echo 'Community Data License Agreement' ;;
    MPL-2.0) echo 'Mozilla Public License' ;;
    *) return 1 ;;
  esac
}
# has_phrase <words>: one of the crate's files ($tmp/files.sorted) holds the words, in any
# letter case and however its lines are broken.
has_phrase() {
  local file
  while IFS= read -r file; do
    if tr -s '[:space:]' ' ' <"$file" | grep -i -F -e "$1" >/dev/null; then return 0; fi
  done <"$tmp/files.sorted"
  return 1
}

# The texts of each crate: one line for each, its SHA-256, the crate, the file's name and
# where it is. A crate with none is kept for the complaint.
: >"$tmp/texts"
: >"$tmp/without"
while IFS=$'\037' read -r name version licence folder named; do
  [ -n "$name" ] && [ -n "$version" ] || die "a line of the list names no crate and version"
  [ -n "$licence" ] || die "$name $version states no licence"
  [ -d "$folder" ] || die "the folder of $name $version is not there: $folder (a build, or just deny, puts it in cargo's home)"
  # At any depth: a crate that carries other people's code keeps their notices beside it.
  find "$folder" -type f \( -iname 'LICENSE*' -o -iname 'LICENCE*' -o -iname 'COPYING*' -o -iname 'UNLICENSE*' \
    -o -iname 'UNLICENCE*' -o -iname 'NOTICE*' -o -iname 'COPYRIGHT*' \) >"$tmp/files"
  if [ -n "$named" ] && [ -f "$folder/$named" ]; then
    printf '%s\n' "$folder/$named" >>"$tmp/files"
  fi
  if [ ! -s "$tmp/files" ]; then
    printf '%s %s (%s)\n' "$name" "$version" "$licence" >>"$tmp/without"
    continue
  fi
  sort -u "$tmp/files" >"$tmp/files.sorted"
  # Every licence the crate is under at once has its text: each part of `A AND B`.
  conjuncts "$licence" >"$tmp/conjuncts" ||
    die "the licence of $name $version is not an expression this script can read: $licence (it reads AND between parts that are one licence or a choice of several)"
  while IFS= read -r part; do
    found=0
    for id in $part; do
      if phrase=$(marker "$id") && has_phrase "$phrase"; then
        found=1
        break
      fi
    done
    [ "$found" = 1 ] || printf '%s %s (%s): no text of %s among its files\n' "$name" "$version" "$licence" "$(echo $part | sed 's/ / or /g')" >>"$tmp/without"
  done <"$tmp/conjuncts"
  while IFS= read -r file; do
    [ -s "$file" ] || die "$file of $name $version is empty"
    printf '%s\t%s %s\t%s\t%s\n' "$(sha256 "$file")" "$name" "$version" "${file#"$folder"/}" "$file" >>"$tmp/texts"
  done <"$tmp/files.sorted"
done <"$tmp/fields"
if [ -s "$tmp/without" ]; then
  echo "third-party licences: these crates of the binary carry no licence text, or not one for each licence they are under, so no archive can carry it:" >&2
  sed 's/^/    /' "$tmp/without" >&2
  exit 1
fi

# The interfaces' packages and fonts: the rows of each tree's licences/list.tsv, held to its
# files. The old tree, ui/, ships and its rows are written below; the new one, ui-next/, is
# held to its list the same way until it replaces ui/ (plan mU, task B1b), and ships nothing.
fence='~~~~'
# Apart by another mark than a tab, as the crates' list is: `read` takes several tabs for one.
rows_of() { grep -v -e '^#' -e '^[[:space:]]*$' "$1/licences/list.tsv" | tr '\t' '\037'; }
ui_rows() { rows_of ui; }
allowed=$(awk '/^allow = \[/ { on = 1; next } on && /^\]/ { exit } on' deny.toml | sed -n 's/^ *"\([^"]*\)".*$/\1/p')
[ -n "$allowed" ] || die "deny.toml allows no licence"
# check_tree <folder>: the tree's licences/list.tsv against its package.json, its lock file,
# its fonts and their hashes, and each text against its licence.
check_tree() {
  local tree=$1 kind name version licence text source files pinned parts part phrase file sum
  [ -f "$tree/licences/list.tsv" ] || die "$tree/licences/list.tsv is missing"
  jq -r '.dependencies | keys[]' "$tree/package.json" | sort >"$tmp/ui-deps"
  rows_of "$tree" | awk -F '\037' '$1 == "package" { print $2 }' | sort >"$tmp/ui-packages"
  cmp -s "$tmp/ui-deps" "$tmp/ui-packages" ||
    { diff "$tmp/ui-deps" "$tmp/ui-packages" | sed 's/^/    /' >&2 || true; die "$tree/licences/list.tsv must hold one row for each dependency of $tree/package.json, and no other package (< dependencies, > rows)"; }
  : >"$tmp/ui-fonts"
  while IFS=$'\037' read -r kind name version licence text source files; do
    [ -n "$kind" ] && [ -n "$name" ] && [ -n "$version" ] && [ -n "$licence" ] && [ -n "$text" ] && [ -n "$source" ] ||
      die "a row of $tree/licences/list.tsv is not a kind, a name, a version, a licence, a text and a source: $kind $name"
    [ -s "$tree/licences/$text" ] || die "the text of $name, $tree/licences/$text, is missing or empty"
    if grep -e "^$fence" "$tree/licences/$text" >/dev/null; then die "$tree/licences/$text holds a line that starts with $fence"; fi
    case "$kind" in
      package)
        pinned=$(jq -r --arg at "node_modules/$name" '.packages[$at].version // ""' "$tree/package-lock.json")
        [ "$pinned" = "$version" ] || die "$tree/licences/list.tsv says $name $version, and $tree/package-lock.json pins ${pinned:-nothing}"
        # A package under several licences at once (`A AND B`, marked's MIT and the BSD
        # licence of the Markdown it is drawn from) has the text of each in its file.
        parts=${licence// AND /$'\n'}
        while IFS= read -r part; do
          printf '%s\n' "$allowed" | grep -x -F -e "$part" >/dev/null ||
            die "the package $name is under $part, which deny.toml does not allow"
          phrase=$(marker "$part") || die "the package $name is under $part, whose text this script cannot tell"
          tr -s '[:space:]' ' ' <"$tree/licences/$text" | grep -i -F -e "$phrase" >/dev/null ||
            die "$tree/licences/$text is not a text of $part"
        done <<<"$parts"
        ;;
      font)
        # A font is under the SIL Open Font License, or a licence deny.toml allows (Roboto
        # Slab's Apache-2.0, plan mU, task B1b).
        if [ "$licence" = OFL-1.1 ]; then
          phrase="SIL Open Font License"
        else
          printf '%s\n' "$allowed" | grep -x -F -e "$licence" >/dev/null ||
            die "the font $name is under $licence; a font is under OFL-1.1 or a licence deny.toml allows"
          phrase=$(marker "$licence") || die "the font $name is under $licence, whose text this script cannot tell"
        fi
        [ -n "$files" ] || die "the font $name names no file"
        for file in $files; do printf '%s\n' "$file" >>"$tmp/ui-fonts"; done
        ;;
      outlined)
        # A font whose letters are drawn as outlines into a file of public/brand/ (the
        # wordmark): no font file ships, so its licence is any deny.toml allows.
        printf '%s\n' "$allowed" | grep -x -F -e "$licence" >/dev/null ||
          die "the outlined font $name is under $licence, which deny.toml does not allow"
        phrase=$(marker "$licence") || die "the outlined font $name is under $licence, whose text this script cannot tell"
        [ -n "$files" ] || die "the outlined font $name names no file"
        for file in $files; do
          [ -f "$tree/public/brand/$file" ] || die "the outlined font $name names $tree/public/brand/$file, which is missing"
        done
        ;;
      *) die "a row of $tree/licences/list.tsv is of no kind this script knows: $kind" ;;
    esac
    tr -s '[:space:]' ' ' <"$tree/licences/$text" | grep -i -F -e "$phrase" >/dev/null ||
      die "$tree/licences/$text is not a text of $licence"
  done < <(rows_of "$tree")
  (cd "$tree/public/fonts" && find . -type f | sed 's|^\./||' | sort) >"$tmp/ui-font-files"
  sort "$tmp/ui-fonts" >"$tmp/ui-fonts.sorted"
  cmp -s "$tmp/ui-font-files" "$tmp/ui-fonts.sorted" ||
    { diff "$tmp/ui-font-files" "$tmp/ui-fonts.sorted" | sed 's/^/    /' >&2 || true; die "$tree/licences/list.tsv must name each file of $tree/public/fonts/ once (< files, > named)"; }
  # Each font file is the one its source published: its SHA-256 is in licences/fonts.sha256.
  [ -f "$tree/licences/fonts.sha256" ] || die "$tree/licences/fonts.sha256 is missing"
  awk '{ print $2 }' "$tree/licences/fonts.sha256" | sort >"$tmp/ui-hashed"
  cmp -s "$tmp/ui-font-files" "$tmp/ui-hashed" ||
    { diff "$tmp/ui-font-files" "$tmp/ui-hashed" | sed 's/^/    /' >&2 || true; die "$tree/licences/fonts.sha256 must hold each file of $tree/public/fonts/ once (< files, > hashed)"; }
  while read -r sum file; do
    [ "$(sha256 "$tree/public/fonts/$file")" = "$sum" ] || die "$tree/public/fonts/$file is not the file $tree/licences/fonts.sha256 names"
  done <"$tree/licences/fonts.sha256"
}
check_tree ui
[ ! -d ui-next ] || check_tree ui-next

# The standard library's own two licence texts, from the toolchain that builds the binary:
# nothing is downloaded. A toolchain without them fails the script.
compiler=$(rustc -V) || die "rustc did not say its version"
std=$(rustc --print sysroot)/share/doc/rust/licenses
for text in MIT.txt Apache-2.0.txt; do
  [ -s "$std/$text" ] || die "the toolchain does not carry the standard library's licence text $text (looked in its share/doc/rust/licenses)"
  if grep -e '^~~~~' "$std/$text" >/dev/null; then die "$std/$text holds a line that starts with ~~~~"; fi
done

# A text is named by the first twelve digits of its SHA-256.
label() { printf 'text-%s' "$(printf '%s' "$1" | cut -c 1-12)"; }
fence='~~~~'
released=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | sed -n '1p')
[ -n "$released" ] || die "Cargo.toml names no version"
{
  echo "# Third-party licences"
  echo
  echo "The \`whizbang\` binary of version $released for \`$target\` is built from the crates below,"
  echo "each as crates.io published it, at the version the lock file names. Whizbang's own"
  echo "licence is the file \`LICENSE\` beside this one. A text that several crates carry, byte"
  echo "for byte, is printed once, under the name the table gives it."
  echo
  echo "The binary also holds the Rust standard library; its two licences are at the end. No"
  echo "model is in the archive, and so no model's licence."
  echo
  echo "## Crates"
  echo
  echo "| Crate | Version | Licence | Texts |"
  echo "|---|---|---|---|"
  while IFS=$'\037' read -r name version licence folder named; do
    texts=$(awk -F '\t' -v crate="$name $version" '$2 == crate { print $1 "\t" $3 }' "$tmp/texts" |
      while IFS=$'\t' read -r sum file; do printf '%s (`%s`), ' "$(label "$sum")" "$file"; done)
    printf '| %s | %s | %s | %s |\n' "$name" "$version" "$licence" "${texts%, }"
  done <"$tmp/fields"
  echo
  echo "## Texts"
  cut -f 1 "$tmp/texts" | sort -u >"$tmp/sums"
  while IFS= read -r sum; do
    file=$(awk -F '\t' -v sum="$sum" '$1 == sum { print $4; exit }' "$tmp/texts")
    if grep -e "^$fence" "$file" >/dev/null; then
      die "$file holds a line that starts with $fence, which would end its block in the file"
    fi
    echo
    echo "### $(label "$sum")"
    echo
    echo "Carried by: $(awk -F '\t' -v sum="$sum" '$1 == sum { print $2 }' "$tmp/texts" | sort -u | tr '\n' ',' | sed 's/,$//; s/,/, /g')."
    echo
    echo "$fence"
    # As it is, without a carriage return at a line's end, and ending in one line break.
    tr -d '\r' <"$file" | sed -e '$a\'
    echo "$fence"
  done <"$tmp/sums"
  echo
  echo "## The playground's interface"
  echo
  echo "The binary holds the playground's built interface, which holds these npm packages, at"
  echo "the versions \`ui/package-lock.json\` pins, and these fonts, each under the SIL Open Font"
  echo "License. A font of the kind \`outlined\` ships as no font file: its letters are drawn as"
  echo "outlines into the files it names, under \`ui/public/brand/\`."
  echo
  echo "| Package or font | Version | Licence | From | Files |"
  echo "|---|---|---|---|---|"
  while IFS=$'\037' read -r kind name version licence text source files; do
    printf '| %s %s | %s | %s | %s | %s |\n' "$kind" "$name" "$version" "$licence" "$source" "${files:-}"
  done < <(ui_rows)
  while IFS=$'\037' read -r kind name version licence text source files; do
    echo
    echo "### The $kind $name"
    echo
    echo "$fence"
    tr -d '\r' <"ui/licences/$text" | sed -e '$a\'
    echo "$fence"
  done < <(ui_rows)
  echo
  echo "## The Rust standard library"
  echo
  echo "The binary is linked with the standard library of \`$compiler\`, which is under MIT"
  echo "or Apache-2.0 at the choice of whoever uses it. Both texts follow, as the toolchain"
  echo "that built the binary carries them. The notices of the code the standard library"
  echo "itself holds are that toolchain's \`share/doc/rust/COPYRIGHT-library.html\`, which"
  echo "is the file \`COPYRIGHT-library.html\` beside this one, as the toolchain carries it."
  for text in MIT.txt Apache-2.0.txt; do
    echo
    echo "### The standard library's $text"
    echo
    echo "$fence"
    tr -d '\r' <"$std/$text" | sed -e '$a\'
    echo "$fence"
  done
} >"$tmp/out"
mkdir -p "$(dirname "$out")"
cp "$tmp/out" "$out"
echo "third-party licences: wrote $out ($(wc -l <"$list" | tr -d ' ') crates, $(wc -l <"$tmp/sums" | tr -d ' ') texts, $(ui_rows | wc -l | tr -d ' ') packages and fonts of the interface)"
done_ok=1
exit 0
}
main "$@"; exit
