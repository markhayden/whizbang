#!/usr/bin/env bash
# What is outgoing: every commit the remote does not have, whatever local refs say.
source "$(dirname "$0")/common.sh"

# A key added in one commit and deleted in the next.
fresh add-then-delete
commit_file "feat: a config" config.txt "token = $key"
added=$(git rev-parse HEAD)
git rm -q config.txt
git commit -q -m "fix: drop the config"
expect_pass "the tree after the deletion is clean" "$scan"
expect_fail "a key added then deleted, pushed" "$added:config.txt:1" git push origin add-then-delete
quiet "$key"
not_on_remote refs/heads/add-then-delete
expect_fail "a key added then deleted, as a range" "$added:config.txt:1" "$scan" --range "$first" HEAD
expect_fail "a key added then deleted, as CI runs it" "$added:config.txt:1" env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" HEAD

# The same on local `main`, never published, pushed under a new name. Being on local main,
# or on a remote-tracking ref that says more than the remote has, is not being published.
git checkout -q main
git merge -q --ff-only add-then-delete
expect_fail "local main, pushed under a new name" "$added:config.txt:1" git push origin main:refs/heads/brand-new
not_on_remote refs/heads/brand-new
git update-ref refs/remotes/origin/main "$(git rev-parse main)"
expect_fail "a remote-tracking ref ahead of the remote" "$added:config.txt:1" git push origin main:refs/heads/brand-new
not_on_remote refs/heads/brand-new
git update-ref refs/remotes/origin/main "$first"
git reset -q --hard "$first"

# A key added in one commit, kept through others and deleted three commits later, in a
# range that changes far more paths than a command line holds: every commit is still
# searched, in what it brought.
# many_paths <branch> <config>: five commits on a new branch: 450 files, then a config
# among them, a changed file, a moved one, and the config deleted.
many_paths() {
  local i=0
  fresh "$1"
  mkdir many
  while [ "$i" -lt 450 ]; do
    printf 'file %s\n' "$i" >"many/f$i.txt"
    i=$((i + 1))
  done
  commit_all "feat: many files"
  printf '%s\n' "$2" >many/config.txt
  commit_all "feat: a config among them"
  added=$(git rev-parse HEAD)
  printf 'more\n' >>many/f1.txt
  commit_all "feat: more"
  git mv many/f2.txt many/g2.txt
  commit_all "feat: a move"
  git rm -q many/config.txt
  commit_all "fix: drop the config"
}
many_paths many-paths "token = $key"
expect_pass "the tree after the deletion is clean" "$scan"
expect_fail "a key added then deleted commits later, among many paths, as a range" "$added:many/config.txt:1" \
  "$scan" --range "$first" HEAD
quiet "$key"
expect_fail "the same, as CI runs it" "$added:many/config.txt:1" \
  env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" HEAD
expect_fail "the same, pushed" "$added:many/config.txt:1" git push origin many-paths
not_on_remote refs/heads/many-paths
# Each file is searched where it was brought, once: 450 files, the config, the changed
# file and the moved one; not the whole tree of every commit.
many_paths many-clean "nothing here"
expect_pass "the same commits without the key" env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" HEAD
says "secrets scan: clean (5 commits, 453 files, 0 tags)"
expect_pass "pushed" git push origin many-clean
says "secrets scan: clean (5 commits, 453 files, 0 tags)"
# On top of a big published tree, one small commit: one file is searched, whatever the
# size of the tree.
printf 'one more\n' >many/f3.txt
commit_all "feat: one more"
expect_pass "a small push on a big tree" git push origin many-clean
says "secrets scan: clean (1 commits, 1 files, 0 tags)"
expect_pass "a small range on a big tree" "$scan" --range HEAD~1 HEAD
says "secrets scan: clean (1 commits, 1 files, 0 tags)"

# A range of more commits than a process may hold files open (macOS gives 256 by
# default), each bringing a file, with a key in one of them deleted later.
fresh many-commits
i=0
while [ "$i" -lt 300 ]; do
  if [ "$i" -eq 150 ]; then
    commit_file "feat: file $i" "c/f$i.txt" "token = $key"
    keyed=$(git rev-parse HEAD)
  else
    commit_file "feat: file $i" "c/f$i.txt" "file $i"
  fi
  i=$((i + 1))
done
commit_file "fix: no key" c/f150.txt "file 150"
expect_fail "a key in one of 301 commits, with 256 files open at most" "$keyed:c/f150.txt:1" \
  bash -c "ulimit -n 256 && exec env -u WHIZBANG_WORDLIST '$scan' --secrets-only --range '$first' HEAD"
quiet "$key"
quiet "perl"
git reset -q --hard "$keyed~1"
i=150
while [ "$i" -lt 300 ]; do
  commit_file "feat: file $i" "c/f$i.txt" "file $i"
  i=$((i + 1))
done
expect_pass "301 clean commits, with 256 files open at most" \
  bash -c "ulimit -n 256 && exec env -u WHIZBANG_WORDLIST '$scan' --secrets-only --range '$first' HEAD"
says "secrets scan: clean (300 commits, 300 files, 0 tags)"

# A replacement (refs/replace/) does not hide what a commit holds: a push sends the
# commit itself.
fresh replaced
commit_file "feat: a config" config.txt "token = $key"
real=$(git rev-parse HEAD)
git checkout -q -B stand-in "$first"
commit_file "feat: a config" config.txt "nothing here"
git replace "$real" HEAD
git checkout -q replaced
expect_fail "a replaced commit, as a range" "$real:config.txt:1" \
  env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" "$real"
expect_fail "a replaced commit, pushed" "$real:config.txt:1" git push origin replaced
not_on_remote refs/heads/replaced
git replace -d "$real"
git branch -q -D stand-in

# Merges. A key added on a side branch and deleted there before the merge is found in the
# side branch's commit; a key the merge itself brings, in neither parent, in the merge.
fresh merged
commit_file "feat: main's side" mine.txt "mine"
git checkout -q -b side "$first"
commit_file "feat: a config" config.txt "token = $key"
side_added=$(git rev-parse HEAD)
git rm -q config.txt
git commit -q --no-verify -m "fix: drop the config"
git checkout -q merged
git merge -q --no-verify --no-edit side
expect_fail "a key added and deleted on a merged branch" "$side_added:config.txt:1" \
  env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" HEAD
git reset -q --hard HEAD~1
git checkout -q -B side "$first"
commit_file "feat: theirs" theirs.txt "theirs"
git checkout -q merged
git merge -q --no-verify --no-commit side
printf 'token = %s\n' "$key" >evil.txt
git add evil.txt
git commit -q --no-verify -m "Merge branch side"
merge=$(git rev-parse HEAD)
expect_fail "a key the merge itself brings" "$merge:evil.txt:1" \
  env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" HEAD
expect_fail "the same, pushed" "$merge:evil.txt:1" git push origin merged
not_on_remote refs/heads/merged
# A clean merge brings nothing of its own: each parent's files are searched in the
# commit that brought them, once.
git reset -q --hard HEAD~1
git merge -q --no-verify --no-edit side
expect_pass "a clean merge" env -u WHIZBANG_WORDLIST "$scan" --secrets-only --range "$first" HEAD
says "secrets scan: clean (3 commits, 2 files, 0 tags)"
git branch -q -D side

# Paths and messages are material too.
fresh key-in-path
commit_file "feat: a file" "dir/$key.txt" "nothing here"
expect_fail "a key in a path" "commit-paths/" git push origin key-in-path
quiet "$key"
fresh key-in-message
commit_file "feat: a file with $key in its message" plain.txt "nothing here"
expect_fail "a key in a commit message" "commit-message/" git push origin key-in-message
quiet "$key"

finished
