//! Changing one recipient's approval in the config file (plan mU, task B0b; ADR 0041,
//! its milestone U rows): the playground's approve and revoke, and nothing else.
//!
//! **The edit** ([`edited`]) makes the new bytes from the old: approving a recipient the
//! file has no table for appends one table; approving one it has changes that table's
//! `classes` line and, when the reviewed upstreams differ, its `upstreams` line; revoking
//! writes `classes = []` there. Every other byte stays. Where the lines are is found by
//! the format's own reader, with the span of each key and value; a table it cannot edit
//! line by line (an inline table, a table of dotted keys, a value over several lines) is
//! refused with words that say to edit the file by hand. The result is read again and
//! must be the old config with that one recipient changed, or nothing is written.
//!
//! **The save** ([`save`]) publishes it. The revision is the SHA-256 of the file's bytes
//! ([`revision_of`]), not the config's digest, which leaves models and paths out.
//! Writers that cooperate take one lock: a lock of this process keyed by the file's
//! place, and an exclusive lock on the file `<config>.lock` beside it; [`Config::read`]
//! takes it shared. Under it: the bytes are read and their revision must be the one
//! checked; a config that is a symbolic link is refused, to be edited by hand; the new
//! bytes are written and synced to `<config>.new-<id>`, and that file is linked to a second
//! name and unlinked again, so a folder that makes no hard link refuses before anything is
//! moved; the file at the path is renamed, whoever wrote it, to `<config>.aside-<id>` and
//! linked from there to `<config>.replaced-<UTC>-<first 8 of id>`, never over a file there;
//! that file's bytes are read and must be the ones checked, else it is linked back to the
//! path (never over a file there), kept as a copy of its own when one can be written, and
//! the save is refused; and the new file is linked to the path, which never overwrites one
//! that appeared there. A
//! step refused after the move puts the config back; when even that is refused, the answer
//! says that the config is not at its place and names the file it is kept as. **No outcome
//! deletes the file that was moved aside**: it is the person's, and each answer names it.

use std::collections::BTreeMap;
use std::io::{self, Read as _, Write as _};
use std::ops::Range;
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use toml::de::{DeTable, DeValue};

use super::{Approval, CONFIG_BYTES_LIMIT, Config, ConfigRefused};
use crate::contract::{Capability, Secrets, text};
use crate::egress::{Classes, Origin, Recipient};
use crate::identity::Digest;

/// The table of the config that approves a recipient's origin under its whole account,
/// as the file holds it: its name, its recipient whole, its classes and its probe.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    name: String,
    recipient: Recipient,
    classes: Classes,
    probe: bool,
}

impl Entry {
    /// The table's name, `[egress.recipients.<name>]`.
    pub fn name(&self) -> &str {
        &self.name
    }

    /// Its origin, its whole account and its upstreams, as the file gives them.
    pub fn recipient(&self) -> &Recipient {
        &self.recipient
    }

    pub fn classes(&self) -> Classes {
        self.classes
    }
}

impl Config {
    /// The table that approves this recipient's origin under the same whole account,
    /// whatever its upstreams: the file holds one at most (two are refused as it is
    /// read). The account is compared whole, never as it is shown.
    pub fn entry_of(&self, recipient: &Recipient) -> Option<Entry> {
        self.recipients
            .iter()
            .find(|(_, approval)| {
                approval.origin() == recipient.origin() && approval.account() == recipient.account()
            })
            .map(|(name, approval)| Entry {
                name: name.clone(),
                recipient: approval.recipient().clone(),
                classes: approval.classes(),
                probe: approval.may_be_probed(),
            })
    }
}

/// What a review binds, kept by the host under its one-time id (plan mU, task B0b,
/// item 1): the recipient wanted, whole, as the backends declare it; the classes shown,
/// which an approval sets; the revision of the file's bytes it was made from; the table
/// it would change, as the file held it; and the backends that declared the recipient,
/// each by its capability and name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Review {
    pub desired: Recipient,
    pub classes: Classes,
    pub revision: Digest,
    pub existing: Option<Entry>,
    pub senders: Vec<(Capability, String)>,
}

/// What an approval or a revoke changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Change {
    /// The recipient may receive these classes, and no others.
    Approve(Classes),
    /// The recipient's table lists no class.
    Revoke,
}

/// Why the new bytes were not made. Each is fixed words; none quotes the file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NotEdited {
    /// The file is not a config this build reads.
    Unreadable(ConfigRefused),
    /// The table the review bound no longer holds the recipient it held, or a table for
    /// the recipient was written since.
    Gone,
    /// A revoke of a recipient no table approves.
    NothingToRevoke,
    /// The table cannot be changed line by line: why, in fixed words.
    ByHand(&'static str),
    /// The config's place holds a symbolic link: a save would put a file there instead.
    Linked,
    /// The changed file did not read as the old config with that one recipient changed.
    Unchecked,
}

impl std::fmt::Display for NotEdited {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            NotEdited::Unreadable(why) => write!(f, "the config cannot be read: {why}"),
            NotEdited::Gone => f.write_str(
                "the config's table for this recipient is not what was reviewed; review it again",
            ),
            NotEdited::NothingToRevoke => {
                f.write_str("the config approves this recipient for nothing already")
            }
            NotEdited::ByHand(why) => write!(
                f,
                "the config's table for this recipient {why}, so it is not changed here; edit \
                 the config by hand"
            ),
            NotEdited::Linked => f.write_str(
                "the config file is a symbolic link; edit it by hand (a save here would put a \
                 file in the link's place)",
            ),
            NotEdited::Unchecked => f.write_str(
                "the changed config did not read as the old one with this recipient changed, \
                 so nothing was written; edit the config by hand",
            ),
        }
    }
}

/// The revision of a config file's bytes: their SHA-256.
pub fn revision_of(bytes: &[u8]) -> Digest {
    Digest::of_bytes(bytes)
}

/// The config file's bytes, read under the shared lock: no writer that takes the lock
/// is between two of its steps while they are read. At most [`CONFIG_BYTES_LIMIT`].
pub fn read_bytes(path: &Path) -> io::Result<Vec<u8>> {
    let _held = Held::shared(path);
    read_bounded(path)
}

/// The new bytes of a config whose `old` bytes read as a config: `desired`'s table
/// changed as `change` says, or one appended for it. `bound` is the table the review
/// found for it, and the file must hold that table, under that name and for that
/// recipient whole, or none when the review found none. Every byte but the lines
/// changed, or the table appended, is the old file's.
pub fn edited(
    old: &[u8],
    secrets: &Secrets,
    desired: &Recipient,
    bound: Option<&Entry>,
    change: Change,
) -> Result<Vec<u8>, NotEdited> {
    let config = Config::parse(old, secrets).map_err(NotEdited::Unreadable)?;
    let now = config.entry_of(desired);
    let same = |a: &Entry, b: &Entry| a.name == b.name && a.recipient == b.recipient;
    match (&now, bound) {
        (None, None) => {}
        (Some(now), Some(bound)) if same(now, bound) => {}
        _ => return Err(NotEdited::Gone),
    }
    // The bytes read as a config, so they are text.
    let text = std::str::from_utf8(old).map_err(|_| NotEdited::Unchecked)?;
    let whole = |recipient: &Recipient| recipient.account().map(|a| a.whole().to_owned());
    let (new, name, approval) = match (now, change) {
        (None, Change::Revoke) => return Err(NotEdited::NothingToRevoke),
        // A table that lists no class already: there is nothing to save.
        (Some(entry), Change::Revoke) if entry.classes.is_empty() => {
            return Err(NotEdited::NothingToRevoke);
        }
        (None, Change::Approve(classes)) => {
            let name = free_name(&config, desired.origin());
            let approval = Approval {
                recipient: desired.clone(),
                account: whole(desired),
                classes,
                probe: false,
            };
            (appended(text, &name, desired, classes), name, approval)
        }
        (Some(entry), change) => {
            let (recipient, classes) = match change {
                Change::Approve(classes) => (desired.clone(), classes),
                Change::Revoke => (entry.recipient.clone(), Classes::none()),
            };
            let upstreams = (entry.recipient.upstreams() != recipient.upstreams())
                .then(|| recipient.upstreams());
            let new = in_table(text, &entry.name, upstreams, classes)?;
            let approval = Approval {
                account: whole(&recipient),
                recipient,
                classes,
                probe: entry.probe,
            };
            (new, entry.name, approval)
        }
    };
    let mut expected = config;
    expected.recipients.insert(name, approval);
    match Config::parse(new.as_bytes(), secrets) {
        Ok(read) if read == expected => Ok(new.into_bytes()),
        _ => Err(NotEdited::Unchecked),
    }
}

/// A name for a new table, from the origin's host: lower-case letters, digits and `-`,
/// a letter first, and a number after it when a table holds the name already.
fn free_name(config: &Config, origin: &Origin) -> String {
    let mut base: String = origin
        .host()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    if !base.starts_with(|c: char| c.is_ascii_lowercase()) {
        base = format!("r-{base}");
    }
    base.truncate(56);
    let base = base.trim_end_matches('-').to_owned();
    let taken =
        |name: &str| config.recipients.contains_key(name) || text::action_name(name).is_err();
    if !taken(&base) {
        return base;
    }
    (2..)
        .map(|n| format!("{base}-{n}"))
        .find(|name| !taken(name))
        .unwrap_or(base)
}

/// The file's line ending: CRLF when it holds one, else LF.
fn line_end(text: &str) -> &'static str {
    match text.contains("\r\n") {
        true => "\r\n",
        false => "\n",
    }
}

fn classes_text(classes: Classes) -> String {
    let names: Vec<String> = classes
        .iter()
        .map(|c| format!("\"{}\"", c.name()))
        .collect();
    format!("[{}]", names.join(", "))
}

fn origins_text(origins: &[Origin]) -> String {
    let names: Vec<String> = origins.iter().map(|o| format!("\"{o}\"")).collect();
    format!("[{}]", names.join(", "))
}

/// The old text with one table appended for this recipient. An origin is written as
/// an origin writes itself, and an account holds no `"`, `\` or control character.
fn appended(text: &str, name: &str, recipient: &Recipient, classes: Classes) -> String {
    let end = line_end(text);
    let mut out = text.to_owned();
    if !out.is_empty() && !out.ends_with('\n') {
        out.push_str(end);
    }
    if !out.is_empty() {
        out.push_str(end);
    }
    out.push_str(&format!("[egress.recipients.{name}]{end}"));
    out.push_str(&format!("origin = \"{}\"{end}", recipient.origin()));
    if let Some(account) = recipient.account() {
        out.push_str(&format!("account = \"{}\"{end}", account.whole()));
    }
    if !recipient.upstreams().is_empty() {
        let upstreams = origins_text(recipient.upstreams());
        out.push_str(&format!("upstreams = {upstreams}{end}"));
    }
    out.push_str(&format!("classes = {}{end}", classes_text(classes)));
    out
}

const NOT_HEADED: &str = "is not written under its own heading";
const NOT_ONE_LINE: &str = "has a key that is not written alone on one line";
const NO_CLASSES: &str = "has no classes line";
const NOT_READ: &str = "cannot be found by the reader";

/// Where one key of a table stands: the start of its line, its value, and the line's end.
struct Line {
    start: usize,
    value: Range<usize>,
}

/// The line of `key` in the table, when the table has it: the key bare and alone at the
/// start of its line, then `=`, then a value on that one line, then nothing but a
/// comment. Any other way of writing it is refused.
fn line_of(text: &str, table: &DeTable<'_>, key: &str) -> Result<Option<Line>, NotEdited> {
    let Some((spelled, value)) = table.iter().find(|(k, _)| k.get_ref() == key) else {
        return Ok(None);
    };
    let (k, v) = (spelled.span(), value.span());
    let start = text[..k.start].rfind('\n').map_or(0, |at| at + 1);
    let blank = |s: &str| s.bytes().all(|b| b == b' ' || b == b'\t');
    let between = text.get(k.end..v.start).unwrap_or("");
    let rest = text.get(v.end..).unwrap_or("");
    let rest = &rest[..rest.find('\n').unwrap_or(rest.len())];
    let rest = rest.strip_suffix('\r').unwrap_or(rest);
    let after = rest.trim_start_matches([' ', '\t']);
    let alone = text.get(k.clone()) == Some(key)
        && blank(&text[start..k.start])
        && between.trim_matches([' ', '\t']) == "="
        && !text[v.clone()].contains('\n')
        && (after.is_empty() || after.starts_with('#'));
    match alone {
        true => Ok(Some(Line { start, value: v })),
        false => Err(NotEdited::ByHand(NOT_ONE_LINE)),
    }
}

/// The text with table `name`'s classes line, and its upstreams line when `upstreams`
/// is given, changed; an upstreams line it lacks is written above its classes line.
fn in_table(
    text: &str,
    name: &str,
    upstreams: Option<&[Origin]>,
    classes: Classes,
) -> Result<String, NotEdited> {
    let root = DeTable::parse(text).map_err(|_| NotEdited::ByHand(NOT_READ))?;
    let child = |table: &DeTable<'_>, key: &str| -> Option<Range<usize>> {
        table
            .iter()
            .find(|(k, _)| k.get_ref() == key)
            .map(|(_, v)| v.span())
    };
    let mut table = root.get_ref();
    for key in ["egress", "recipients"] {
        let found = table.iter().find(|(k, _)| k.get_ref() == key);
        match found.map(|(_, v)| v.get_ref()) {
            Some(DeValue::Table(inner)) => table = inner,
            _ => return Err(NotEdited::ByHand(NOT_READ)),
        }
    }
    let head = child(table, name).ok_or(NotEdited::ByHand(NOT_READ))?;
    let Some(DeValue::Table(table)) = table
        .iter()
        .find(|(k, _)| k.get_ref() == name)
        .map(|(_, v)| v.get_ref())
    else {
        return Err(NotEdited::ByHand(NOT_READ));
    };
    // A table written under its heading is spanned by the heading; an inline table by
    // its braces, and one of dotted keys by its key.
    let heading = &text[head];
    if !heading.starts_with('[') || heading.starts_with("[[") {
        return Err(NotEdited::ByHand(NOT_HEADED));
    }
    let at = line_of(text, table, "classes")?.ok_or(NotEdited::ByHand(NO_CLASSES))?;
    let mut edits: Vec<(Range<usize>, String)> = vec![(at.value.clone(), classes_text(classes))];
    if let Some(upstreams) = upstreams {
        match line_of(text, table, "upstreams")? {
            Some(line) => edits.push((line.value, origins_text(upstreams))),
            None if !upstreams.is_empty() => {
                let end = line_end(text);
                let line = format!("upstreams = {}{end}", origins_text(upstreams));
                edits.push((at.start..at.start, line));
            }
            None => {}
        }
    }
    edits.sort_by_key(|(range, _)| std::cmp::Reverse(range.start));
    let mut out = text.to_owned();
    for (range, with) in edits {
        out.replace_range(range, &with);
    }
    Ok(out)
}

/// A step of [`save_stepping`], where a test does what another program would.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    /// The lock is held; nothing is read yet.
    Locked,
    /// The bytes were read and checked, and the new ones made; nothing is written.
    Checked,
    /// The new file is written and synced, and the folder was seen to make a hard link;
    /// the config is where it was.
    Written,
    /// The config was moved aside; its bytes are not read yet.
    MovedAside,
    /// What was moved aside was read and is what was checked; nothing is published.
    Compared,
}

/// A saved change: the config as it was is kept under this name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Saved {
    recovery: PathBuf,
}

impl Saved {
    /// The file the config was moved to, kept: it is the person's to remove.
    pub fn recovery(&self) -> &Path {
        &self.recovery
    }
}

/// Why nothing was saved. Every file named is kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NotSaved {
    /// The file's bytes are not those reviewed: nothing was written.
    Stale,
    /// The new bytes were not made: nothing was written.
    NotEdited(NotEdited),
    /// The config's folder made no hard link, which every later step needs: nothing was
    /// moved, and the config is as it was.
    NoLinks { kind: io::ErrorKind },
    /// A name the save writes beside the config was another file's already: that file
    /// is left as it is, nothing was saved, and the config is as it was.
    NameTaken { name: PathBuf },
    /// Another program saved after the check: its file was moved aside, read, and linked
    /// back to the path; a copy of what was read is also kept under this name.
    Changed { recovery: PathBuf },
    /// A file appeared at the path while the writer had moved the config aside: it is
    /// left there, the file moved aside is kept, and so is the new one when it was made.
    Taken {
        config: PathBuf,
        recovery: PathBuf,
        new: Option<PathBuf>,
    },
    /// The file system refused a step; every file named holds what it held, and the
    /// config is at its place.
    Failed {
        kind: io::ErrorKind,
        kept: Vec<PathBuf>,
    },
    /// The file system refused a step, then refused to put the config back: no file is at
    /// the config's place. The config is kept under `kept`, and the change under `new`
    /// when it was made.
    Displaced {
        kind: io::ErrorKind,
        kept: PathBuf,
        new: Option<PathBuf>,
    },
}

impl std::fmt::Display for NotSaved {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let name = |path: &Path| {
            path.file_name()
                .map_or_else(String::new, |name| name.to_string_lossy().into_owned())
        };
        match self {
            NotSaved::Stale => f.write_str(
                "the config changed since it was reviewed, and nothing was saved; review again",
            ),
            NotSaved::NotEdited(why) => why.fmt(f),
            NotSaved::NoLinks { kind } => write!(
                f,
                "the config's folder cannot make a hard link ({kind}), which saving the config \
                 without ever overwriting a file needs, so nothing was saved and the config is \
                 as it was; edit the config by hand"
            ),
            NotSaved::NameTaken { name: taken } => write!(
                f,
                "nothing was saved; the config is as it was; {} was already there and is left",
                name(taken)
            ),
            NotSaved::Changed { recovery } => write!(
                f,
                "another program saved the config while it was being saved, so nothing was \
                 saved: its file is at the config's place again, and also kept as {}; review again",
                name(recovery)
            ),
            NotSaved::Taken {
                config,
                recovery,
                new,
            } => {
                write!(
                    f,
                    "another program wrote {} while it was being saved, and nothing was \
                     overwritten: the config as it was is kept as {}",
                    name(config),
                    name(recovery)
                )?;
                if let Some(new) = new {
                    write!(f, ", and the change as {}", name(new))?;
                }
                f.write_str("; put the one you want in place by hand")
            }
            NotSaved::Failed { kind, kept } => {
                write!(f, "the config could not be saved ({kind})")?;
                let kept: Vec<String> = kept.iter().map(|path| name(path)).collect();
                match kept.is_empty() {
                    true => f.write_str("; it is as it was"),
                    false => write!(f, "; these files are kept: {}", kept.join(", ")),
                }
            }
            NotSaved::Displaced { kind, kept, new } => {
                write!(
                    f,
                    "the config could not be saved, nor put back ({kind}): the config is not at \
                     its place; it is kept as {} beside it",
                    name(kept)
                )?;
                if let Some(new) = new {
                    write!(f, ", and the change as {}", name(new))?;
                }
                f.write_str("; move it back by hand")
            }
        }
    }
}

/// Saves the bytes `edit` makes of the config's, when those are the revision `checked`
/// ([`save_stepping`], with nothing done between the steps). `id` is the review's: 8 to
/// 64 lower-case hex digits.
pub fn save(
    path: &Path,
    checked: Digest,
    id: &str,
    edit: impl FnOnce(&[u8]) -> Result<Vec<u8>, NotEdited>,
) -> Result<Saved, NotSaved> {
    save_stepping(path, checked, id, SystemTime::now(), edit, &mut |_| ())
}

/// [`save`], calling `at` at each [`Step`], and naming the file moved aside by `now`.
pub fn save_stepping(
    path: &Path,
    checked: Digest,
    id: &str,
    now: SystemTime,
    edit: impl FnOnce(&[u8]) -> Result<Vec<u8>, NotEdited>,
    at: &mut dyn FnMut(Step),
) -> Result<Saved, NotSaved> {
    let mut ops = Ops {
        fault: &mut |_| None,
    };
    save_with(path, checked, id, now, edit, at, &mut ops)
}

/// A step of the save that links or renames a file, which a test makes fail as a file
/// system would: one without hard links, a full one, one that refuses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Op {
    /// The new file linked to `<new>.probe`, which is then unlinked.
    Probe,
    /// The config renamed to `<config>.aside-<id>`.
    Aside,
    /// That file linked to the recovery name.
    Keep,
    /// A file kept linked back to the config's place.
    Restore,
    /// The new file linked to the config's place.
    Publish,
}

/// The links and renames of a save: the file system's, unless `fault` gives an error
/// for the step instead.
struct Ops<'a> {
    fault: &'a mut dyn FnMut(Op) -> Option<io::Error>,
}

impl Ops<'_> {
    fn link(&mut self, op: Op, from: &Path, to: &Path) -> io::Result<()> {
        match (self.fault)(op) {
            Some(error) => Err(error),
            None => std::fs::hard_link(from, to),
        }
    }

    fn rename(&mut self, op: Op, from: &Path, to: &Path) -> io::Result<()> {
        match (self.fault)(op) {
            Some(error) => Err(error),
            None => std::fs::rename(from, to),
        }
    }

    /// `kept` linked back to the config's place, over nothing.
    fn restore(&mut self, kept: &Path, path: &Path) -> Restored {
        match self.link(Op::Restore, kept, path) {
            Ok(()) => {
                sync_folder(path);
                Restored::Back
            }
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Restored::Taken,
            Err(error) => Restored::Lost(error.kind()),
        }
    }
}

enum Restored {
    /// The file is at the config's place again.
    Back,
    /// Another file is at the config's place, and is left there.
    Taken,
    /// The link was refused: no file is at the config's place.
    Lost(io::ErrorKind),
}

fn save_with(
    path: &Path,
    checked: Digest,
    id: &str,
    now: SystemTime,
    edit: impl FnOnce(&[u8]) -> Result<Vec<u8>, NotEdited>,
    at: &mut dyn FnMut(Step),
    ops: &mut Ops<'_>,
) -> Result<Saved, NotSaved> {
    let failed = |error: io::Error, kept: Vec<PathBuf>| NotSaved::Failed {
        kind: error.kind(),
        kept,
    };
    let plain = (8..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if !plain {
        return Err(failed(io::ErrorKind::InvalidInput.into(), Vec::new()));
    }
    let _held = Held::exclusive(path).map_err(|error| failed(error, Vec::new()))?;
    at(Step::Locked);
    // 1. The bytes, and their revision.
    let found = std::fs::symlink_metadata(path).map_err(|error| failed(error, Vec::new()))?;
    if found.file_type().is_symlink() {
        return Err(NotSaved::NotEdited(NotEdited::Linked));
    }
    if !found.is_file() {
        return Err(NotSaved::NotEdited(NotEdited::Unreadable(
            ConfigRefused::NotAFile,
        )));
    }
    let old = read_bounded(path).map_err(|error| failed(error, Vec::new()))?;
    if revision_of(&old) != checked {
        return Err(NotSaved::Stale);
    }
    let bytes = edit(&old).map_err(NotSaved::NotEdited)?;
    at(Step::Checked);
    // 2. The new file, beside it, with the old one's permissions; and a hard link made
    // of it, which every later step needs, before anything is moved.
    let new = sibling(path, &format!("new-{id}"));
    write_new(&new, &bytes, found.permissions()).map_err(|error| failed(error, Vec::new()))?;
    let probe = sibling(&new, "probe");
    match ops.link(Op::Probe, &new, &probe) {
        Ok(()) => {
            let _ = std::fs::remove_file(&probe);
        }
        Err(error) => {
            let _ = std::fs::remove_file(&new);
            return Err(match error.kind() {
                io::ErrorKind::AlreadyExists => NotSaved::NameTaken { name: probe },
                kind => NotSaved::NoLinks { kind },
            });
        }
    }
    at(Step::Written);
    // 3. Whatever is at the path now, moved aside for good: renamed to a name of the
    // review's whole id, then linked to the recovery name, which a link never
    // overwrites, so the move never replaces a file.
    let recovery = sibling(path, &format!("replaced-{}-{}", utc(now), &id[..8]));
    let aside = sibling(path, &format!("aside-{id}"));
    if std::fs::symlink_metadata(&aside).is_ok() {
        let _ = std::fs::remove_file(&new);
        return Err(NotSaved::NameTaken { name: aside });
    }
    if let Err(error) = ops.rename(Op::Aside, path, &aside) {
        let _ = std::fs::remove_file(&new);
        return Err(failed(error, Vec::new()));
    }
    if let Err(error) = ops.link(Op::Keep, &aside, &recovery) {
        let _ = std::fs::remove_file(&new);
        return Err(match ops.restore(&aside, path) {
            Restored::Back => {
                let _ = std::fs::remove_file(&aside);
                match error.kind() {
                    // Someone else's file: nothing of this save is in it.
                    io::ErrorKind::AlreadyExists => NotSaved::NameTaken { name: recovery },
                    _ => failed(error, Vec::new()),
                }
            }
            Restored::Taken => NotSaved::Taken {
                config: path.to_owned(),
                recovery: aside,
                new: None,
            },
            Restored::Lost(kind) => NotSaved::Displaced {
                kind,
                kept: aside,
                new: None,
            },
        });
    }
    let _ = std::fs::remove_file(&aside);
    at(Step::MovedAside);
    // 4. What was moved is what was checked, or it goes back, over nothing.
    let moved = read_bounded(&recovery);
    if moved.as_ref().map(|bytes| revision_of(bytes)).ok() != Some(checked) {
        let _ = std::fs::remove_file(&new);
        return Err(match ops.restore(&recovery, path) {
            Restored::Back => match moved {
                Ok(theirs) => {
                    apart(&recovery, &theirs, &new);
                    NotSaved::Changed { recovery }
                }
                // Unread, it is back at the config's place, and the recovery name is a
                // second name of it, which goes: the read's error is what is said.
                Err(error) => {
                    let _ = std::fs::remove_file(&recovery);
                    sync_folder(path);
                    failed(error, Vec::new())
                }
            },
            Restored::Taken => NotSaved::Taken {
                config: path.to_owned(),
                recovery,
                new: None,
            },
            Restored::Lost(kind) => NotSaved::Displaced {
                kind,
                kept: recovery,
                new: None,
            },
        });
    }
    at(Step::Compared);
    // 5. Published by a link, which overwrites nothing.
    match ops.link(Op::Publish, &new, path) {
        Ok(()) => {
            let _ = std::fs::remove_file(&new);
            sync_folder(path);
            Ok(Saved { recovery })
        }
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Err(NotSaved::Taken {
            config: path.to_owned(),
            recovery,
            new: Some(new),
        }),
        Err(error) => Err(match ops.restore(&recovery, path) {
            Restored::Back => {
                apart(&recovery, &old, &sibling(path, &format!("copy-{id}")));
                failed(error, vec![recovery, new])
            }
            Restored::Taken => NotSaved::Taken {
                config: path.to_owned(),
                recovery,
                new: Some(new),
            },
            Restored::Lost(kind) => NotSaved::Displaced {
                kind,
                kept: recovery,
                new: Some(new),
            },
        }),
    }
}

/// The file kept at `recovery`, which a restore left as a second name of the config,
/// made a file of its own holding `bytes`: written at the free name `scratch`, then
/// renamed over that name, so a later edit of the config does not change it. When that
/// cannot be done it stays a second name of the config.
fn apart(recovery: &Path, bytes: &[u8], scratch: &Path) {
    let Ok(metadata) = std::fs::metadata(recovery) else {
        return;
    };
    if write_new(scratch, bytes, metadata.permissions()).is_ok()
        && std::fs::rename(scratch, recovery).is_err()
    {
        let _ = std::fs::remove_file(scratch);
    }
}

/// `<config>.<suffix>`, beside it.
fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(".");
    name.push(suffix);
    path.with_file_name(name)
}

/// The time as `YYYYMMDDTHHMMSSZ`.
fn utc(now: SystemTime) -> String {
    let seconds = now
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    let days = i64::try_from(seconds / 86_400).unwrap_or(0);
    let rest = seconds % 86_400;
    // Days since 1970-01-01 to a civil date (H. Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}{month:02}{day:02}T{:02}{:02}{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

fn read_bounded(path: &Path) -> io::Result<Vec<u8>> {
    let file = std::fs::File::open(path)?;
    let mut bytes = Vec::new();
    file.take(CONFIG_BYTES_LIMIT + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > CONFIG_BYTES_LIMIT {
        return Err(io::ErrorKind::FileTooLarge.into());
    }
    Ok(bytes)
}

/// A new file at a free name, written whole and synced; removed again if any of that
/// fails once it was made.
fn write_new(path: &Path, bytes: &[u8], permissions: std::fs::Permissions) -> io::Result<()> {
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path)?;
    let written = file
        .set_permissions(permissions)
        .and_then(|()| file.write_all(bytes))
        .and_then(|()| file.sync_all());
    if written.is_err() {
        let _ = std::fs::remove_file(path);
    }
    written
}

fn sync_folder(path: &Path) {
    #[cfg(unix)]
    if let Some(folder) = path.parent()
        && let Ok(folder) = std::fs::File::open(folder)
    {
        let _ = folder.sync_all();
    }
}

/// The holders of each config's lock in this process: -1 for a writer, else how many
/// readers.
static HOLDERS: Mutex<BTreeMap<PathBuf, i64>> = Mutex::new(BTreeMap::new());
static RELEASED: Condvar = Condvar::new();

/// A config's lock, held: this process's, and the file lock on `<config>.lock` when
/// it could be taken. Both go when it is dropped.
pub(crate) struct Held {
    place: PathBuf,
    _file: Option<std::fs::File>,
}

/// Where a config is, for this process's lock: its folder as the system names it, and
/// its name. The file itself may be moved aside while it is held.
fn place_of(path: &Path) -> PathBuf {
    let folder = path.parent().filter(|p| !p.as_os_str().is_empty());
    let folder = folder.map_or_else(|| PathBuf::from("."), Path::to_owned);
    let folder = std::fs::canonicalize(&folder).unwrap_or(folder);
    folder.join(path.file_name().unwrap_or_default())
}

impl Held {
    fn take(path: &Path, exclusive: bool) -> Held {
        let place = place_of(path);
        let mut holders = HOLDERS.lock().unwrap_or_else(PoisonError::into_inner);
        loop {
            let now = holders.get(&place).copied().unwrap_or(0);
            let free = if exclusive { now == 0 } else { now >= 0 };
            if free {
                holders.insert(place.clone(), if exclusive { -1 } else { now + 1 });
                break;
            }
            holders = RELEASED
                .wait(holders)
                .unwrap_or_else(PoisonError::into_inner);
        }
        Held { place, _file: None }
    }

    /// The writers' lock: this process's, then the file lock, made if missing.
    fn exclusive(path: &Path) -> io::Result<Held> {
        let mut held = Held::take(path, true);
        let mut options = std::fs::OpenOptions::new();
        options.read(true).write(true).create(true).truncate(false);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let file = options.open(sibling(path, "lock"))?;
        file.lock()?;
        held._file = Some(file);
        Ok(held)
    }

    /// A reader's lock: this process's, then the file lock shared when its file is
    /// there. A reader makes no file; one that finds the config moved aside refuses
    /// for want of it, and never reads more than a config allows.
    pub(crate) fn shared(path: &Path) -> Held {
        let mut held = Held::take(path, false);
        if let Ok(file) = std::fs::File::open(sibling(path, "lock"))
            && file.lock_shared().is_ok()
        {
            held._file = Some(file);
        }
        held
    }
}

impl Drop for Held {
    fn drop(&mut self) {
        let mut holders = HOLDERS.lock().unwrap_or_else(PoisonError::into_inner);
        match holders.get(&self.place).copied() {
            Some(n) if n > 1 => {
                holders.insert(self.place.clone(), n - 1);
            }
            _ => {
                holders.remove(&self.place);
            }
        }
        RELEASED.notify_all();
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    // The test kit's scratch directory, removed when it is dropped. The kit is built on
    // this crate as it ships, so only what holds none of this crate's types comes from it.
    use whizbang_testkit::scratch::Scratch;

    use super::*;

    const OLD: &str = "# the person's config\n[models]\n";
    const NEW: &str = "# the person's config\n[models]\n# changed\n";
    const ID: &str = "0123456789abcdef0123456789abcdef";

    fn written(label: &str) -> (Scratch, PathBuf) {
        let scratch = Scratch::new(label);
        let path = scratch.path().join("whizbang.toml");
        std::fs::write(&path, OLD).unwrap();
        (scratch, path)
    }

    fn change(_: &[u8]) -> Result<Vec<u8>, NotEdited> {
        Ok(NEW.as_bytes().to_vec())
    }

    fn checked() -> Digest {
        revision_of(OLD.as_bytes())
    }

    /// The names in the config's folder, sorted.
    fn names(path: &Path) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(path.parent().unwrap())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    fn recovery(path: &Path) -> PathBuf {
        sibling(path, "replaced-19700101T000000Z-01234567")
    }

    fn new_of(path: &Path) -> PathBuf {
        sibling(path, &format!("new-{ID}"))
    }

    fn refused(kind: io::ErrorKind) -> Option<io::Error> {
        Some(kind.into())
    }

    /// A save whose steps `fault` makes fail, with `at` called at each step.
    fn faulted(
        path: &Path,
        at: &mut dyn FnMut(Step),
        fault: &mut dyn FnMut(Op) -> Option<io::Error>,
    ) -> Result<Saved, NotSaved> {
        let mut ops = Ops { fault };
        save_with(path, checked(), ID, UNIX_EPOCH, change, at, &mut ops)
    }

    #[test]
    fn a_folder_that_makes_no_hard_link_is_refused_before_anything_is_moved() {
        let (_scratch, path) = written("edit-no-links");
        // As a file system without hard links: every link refused, a rename allowed.
        let outcome = faulted(&path, &mut |_| (), &mut |op| match op {
            Op::Aside => None,
            _ => refused(io::ErrorKind::Unsupported),
        });
        assert_eq!(
            outcome,
            Err(NotSaved::NoLinks {
                kind: io::ErrorKind::Unsupported
            })
        );
        let said = outcome.unwrap_err().to_string();
        assert!(
            said.contains("cannot make a hard link") && said.contains("the config is as it was"),
            "{said}"
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), OLD);
        assert_eq!(names(&path), ["whizbang.toml", "whizbang.toml.lock"]);
    }

    #[test]
    fn a_publish_refused_otherwise_puts_the_config_back_and_keeps_both_files_apart() {
        let (_scratch, path) = written("edit-publish-refused");
        let outcome = faulted(&path, &mut |_| (), &mut |op| match op {
            Op::Publish => refused(io::ErrorKind::PermissionDenied),
            _ => None,
        });
        let (recovery, new) = (recovery(&path), new_of(&path));
        assert_eq!(
            outcome,
            Err(NotSaved::Failed {
                kind: io::ErrorKind::PermissionDenied,
                kept: vec![recovery.clone(), new.clone()],
            })
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), OLD);
        assert_eq!(std::fs::read_to_string(&recovery).unwrap(), OLD);
        assert_eq!(std::fs::read_to_string(&new).unwrap(), NEW);
        // The kept file is not a second name of the config: an edit of one leaves it.
        std::fs::write(&path, "# later\n").unwrap();
        assert_eq!(std::fs::read_to_string(&recovery).unwrap(), OLD);
        let mut expected = vec![
            "whizbang.toml".to_owned(),
            "whizbang.toml.lock".to_owned(),
            format!("whizbang.toml.new-{ID}"),
            "whizbang.toml.replaced-19700101T000000Z-01234567".to_owned(),
        ];
        expected.sort();
        assert_eq!(names(&path), expected);
    }

    #[test]
    fn a_restore_refused_after_a_refused_publish_says_the_config_is_not_at_its_place() {
        let (_scratch, path) = written("edit-restore-refused");
        let outcome = faulted(&path, &mut |_| (), &mut |op| match op {
            Op::Publish | Op::Restore => refused(io::ErrorKind::PermissionDenied),
            _ => None,
        });
        let (recovery, new) = (recovery(&path), new_of(&path));
        assert_eq!(
            outcome,
            Err(NotSaved::Displaced {
                kind: io::ErrorKind::PermissionDenied,
                kept: recovery.clone(),
                new: Some(new.clone()),
            })
        );
        let said = outcome.unwrap_err().to_string();
        assert!(
            said.contains(
                "the config is not at its place; it is kept as \
                 whizbang.toml.replaced-19700101T000000Z-01234567"
            ) && said.contains(&format!("the change as whizbang.toml.new-{ID}")),
            "{said}"
        );
        assert!(std::fs::symlink_metadata(&path).is_err());
        assert_eq!(std::fs::read_to_string(&recovery).unwrap(), OLD);
        assert_eq!(std::fs::read_to_string(&new).unwrap(), NEW);
    }

    #[test]
    fn a_restore_refused_after_another_program_saved_says_where_its_file_is() {
        let (_scratch, path) = written("edit-changed-restore-refused");
        let theirs = format!("{OLD}# theirs\n");
        let outcome = faulted(
            &path,
            &mut |step| {
                if step == Step::Written {
                    std::fs::write(&path, &theirs).unwrap();
                }
            },
            &mut |op| match op {
                Op::Restore => refused(io::ErrorKind::PermissionDenied),
                _ => None,
            },
        );
        let recovery = recovery(&path);
        assert_eq!(
            outcome,
            Err(NotSaved::Displaced {
                kind: io::ErrorKind::PermissionDenied,
                kept: recovery.clone(),
                new: None,
            })
        );
        assert!(
            outcome
                .unwrap_err()
                .to_string()
                .contains("the config is not at its place; it is kept as whizbang.toml.replaced-")
        );
        assert!(std::fs::symlink_metadata(&path).is_err());
        assert_eq!(std::fs::read_to_string(&recovery).unwrap(), theirs);
        assert!(std::fs::symlink_metadata(new_of(&path)).is_err());
    }

    #[test]
    fn a_recovery_link_refused_puts_the_config_back_or_says_where_it_is() {
        // Refused, and put back: as it was, and nothing else beside it.
        let (_scratch, path) = written("edit-keep-refused");
        let outcome = faulted(&path, &mut |_| (), &mut |op| match op {
            Op::Keep => refused(io::ErrorKind::StorageFull),
            _ => None,
        });
        assert_eq!(
            outcome,
            Err(NotSaved::Failed {
                kind: io::ErrorKind::StorageFull,
                kept: Vec::new(),
            })
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), OLD);
        assert_eq!(names(&path), ["whizbang.toml", "whizbang.toml.lock"]);
        // Refused, and not put back: it is at the name it was moved to, which is said.
        let (_scratch, path) = written("edit-keep-restore-refused");
        let outcome = faulted(&path, &mut |_| (), &mut |op| match op {
            Op::Keep | Op::Restore => refused(io::ErrorKind::StorageFull),
            _ => None,
        });
        let aside = sibling(&path, &format!("aside-{ID}"));
        let Err(NotSaved::Displaced {
            kept, new: None, ..
        }) = &outcome
        else {
            panic!("{outcome:?}");
        };
        assert_eq!(kept, &aside);
        assert!(
            outcome
                .unwrap_err()
                .to_string()
                .contains(&format!("it is kept as whizbang.toml.aside-{ID}"))
        );
        assert_eq!(std::fs::read_to_string(&aside).unwrap(), OLD);
        assert!(std::fs::symlink_metadata(&path).is_err());
    }

    #[test]
    fn a_recovery_name_taken_already_is_never_replaced() {
        let (_scratch, path) = written("edit-recovery-taken");
        let recovery = recovery(&path);
        std::fs::write(&recovery, "# an earlier save's\n").unwrap();
        let outcome = faulted(&path, &mut |_| (), &mut |_| None);
        assert_eq!(
            outcome,
            Err(NotSaved::NameTaken {
                name: recovery.clone(),
            })
        );
        // It says the name was someone else's, and not that this save kept it.
        assert_eq!(
            outcome.unwrap_err().to_string(),
            "nothing was saved; the config is as it was; \
             whizbang.toml.replaced-19700101T000000Z-01234567 was already there and is left"
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), OLD);
        assert_eq!(
            std::fs::read_to_string(&recovery).unwrap(),
            "# an earlier save's\n"
        );
        let mut expected = vec![
            "whizbang.toml".to_owned(),
            "whizbang.toml.lock".to_owned(),
            "whizbang.toml.replaced-19700101T000000Z-01234567".to_owned(),
        ];
        expected.sort();
        assert_eq!(names(&path), expected);
    }

    #[test]
    fn a_file_moved_aside_that_cannot_be_read_is_put_back_and_the_read_is_what_is_said() {
        let (_scratch, path) = written("edit-unread");
        // Grown past what a config may hold once it is moved aside: its read is refused.
        let recovery = recovery(&path);
        let outcome = faulted(
            &path,
            &mut |step| {
                if step == Step::MovedAside {
                    let file = std::fs::OpenOptions::new()
                        .write(true)
                        .open(&recovery)
                        .unwrap();
                    file.set_len(CONFIG_BYTES_LIMIT + 1).unwrap();
                }
            },
            &mut |_| None,
        );
        assert_eq!(
            outcome,
            Err(NotSaved::Failed {
                kind: io::ErrorKind::FileTooLarge,
                kept: Vec::new(),
            })
        );
        let said = outcome.unwrap_err().to_string();
        assert!(!said.contains("another program"), "{said}");
        assert!(said.ends_with("; it is as it was"), "{said}");
        let back = std::fs::metadata(&path).unwrap();
        assert_eq!(back.len(), CONFIG_BYTES_LIMIT + 1);
        assert!(std::fs::symlink_metadata(new_of(&path)).is_err());
        // The recovery name, a second name of the file put back, is gone.
        assert_eq!(names(&path), ["whizbang.toml", "whizbang.toml.lock"]);
    }

    #[test]
    fn a_save_keeps_the_names_beside_it_to_the_config_its_lock_and_the_recovery() {
        let (_scratch, path) = written("edit-clean");
        faulted(&path, &mut |_| (), &mut |_| None).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), NEW);
        let mut expected = vec![
            "whizbang.toml".to_owned(),
            "whizbang.toml.lock".to_owned(),
            "whizbang.toml.replaced-19700101T000000Z-01234567".to_owned(),
        ];
        expected.sort();
        assert_eq!(names(&path), expected);
    }

    #[cfg(unix)]
    #[test]
    fn a_config_of_mode_0644_stays_0644_and_so_does_the_file_kept() {
        use std::os::unix::fs::PermissionsExt as _;
        let (_scratch, path) = written("edit-mode");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        let saved = faulted(&path, &mut |_| (), &mut |_| None).unwrap();
        let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o7777;
        assert_eq!(mode(&path), 0o644);
        assert_eq!(mode(saved.recovery()), 0o644);
    }

    #[cfg(unix)]
    #[test]
    fn a_config_that_is_a_symbolic_link_is_refused_and_left_as_it_is() {
        let (_scratch, target) = written("edit-linked");
        let path = target.with_file_name("linked.toml");
        std::os::unix::fs::symlink(&target, &path).unwrap();
        let outcome = faulted(&path, &mut |_| (), &mut |_| None);
        assert_eq!(outcome, Err(NotSaved::NotEdited(NotEdited::Linked)));
        assert!(
            outcome
                .unwrap_err()
                .to_string()
                .contains("is a symbolic link; edit it by hand")
        );
        assert!(
            std::fs::symlink_metadata(&path)
                .unwrap()
                .file_type()
                .is_symlink()
        );
        assert_eq!(std::fs::read_to_string(&target).unwrap(), OLD);
        let mut expected = vec![
            "linked.toml".to_owned(),
            "linked.toml.lock".to_owned(),
            "whizbang.toml".to_owned(),
        ];
        expected.sort();
        assert_eq!(names(&path), expected);
    }
}
