//! The playground's page read from one directory instead of the embedded one (plan mU,
//! task B1a, "The page-dir switch"; ADR 0043): `--page-dir <DIR>` on `whizbang play` and on
//! the fixture host, for the dev loop and the Chrome cases of the interface that is not
//! embedded yet. **It exists only in a debug build with the feature `page-dir`**: this
//! module, the field of [`super::Settings`] that holds it and the option are all behind
//! `cfg(all(debug_assertions, feature = "page-dir"))`, and no release build names the
//! feature (`scripts/release-absent.sh` holds the binary that ships to it).
//!
//! **Confined by a handle, not by a path.** The directory is opened once, when the host
//! starts, as a handle (`O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC`) the host keeps for its life.
//! A request's path is split on `/`, and an empty, `.` or `..` part, a `\`, a NUL or any `%`
//! is refused before anything is opened. Each directory part is opened relative to the
//! handle of the part before it, with `O_NOFOLLOW`; the last part with `O_RDONLY |
//! O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC`, so a FIFO or a device cannot hold the open. So no
//! symbolic link is followed at any depth and no path is resolved from the root. The
//! file's type and size are read from its handle (`fstat`): only a regular file of a listed
//! extension, at most [`FILE_LIMIT`] bytes, with one name only (a hard link could name it
//! from outside), is read, from that handle; anything else is
//! not found. All of it through `rustix`'s safe calls: no `unsafe` is written.

use std::fmt;
use std::fs::File;
use std::io::{self, Read};
use std::os::fd::OwnedFd;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use rustix::fs::{CWD, FileType, Mode, OFlags, fstat, openat};

/// The largest file read: 16 MiB.
pub const FILE_LIMIT: u64 = 16 * 1024 * 1024;

/// The page, which the host serves at `/`.
pub const INDEX: &str = "index.html";

/// The extensions served, each with its type; a file of any other is not found.
const TYPES: &[(&str, &str)] = &[
    ("html", "text/html; charset=utf-8"),
    ("js", "text/javascript; charset=utf-8"),
    ("css", "text/css; charset=utf-8"),
    ("woff2", "font/woff2"),
    ("svg", "image/svg+xml"),
    ("webp", "image/webp"),
    ("png", "image/png"),
];

/// Where a read is, for a test that holds it there ([`PageDir::open_paused`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Moment<'a> {
    /// At start: the directory's handle is open, and `index.html` is not opened yet.
    Started,
    /// A request's path was split and passed its checks; nothing of it is opened yet.
    Split(&'a str),
}

/// What a test is called with at each [`Moment`]: it may hold the read there, while it
/// changes the directory, and lets it go on by returning.
pub type Pause = Arc<dyn Fn(Moment<'_>) + Send + Sync>;

/// One directory the page is read from, held by its handle.
pub struct PageDir {
    handle: OwnedFd,
    named: PathBuf,
    pause: Option<Pause>,
}

impl fmt::Debug for PageDir {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("PageDir")
            .field("named", &self.named)
            .finish_non_exhaustive()
    }
}

/// Two are the same when they are one: a handle is compared by nothing else.
impl PartialEq for PageDir {
    fn eq(&self, other: &PageDir) -> bool {
        std::ptr::eq(self, other)
    }
}

impl Eq for PageDir {}

impl PageDir {
    /// Opens the directory `dir`, which must be given by an absolute path, and reads its
    /// `index.html` as a request would: or why not, in words that name the option.
    pub fn open(dir: &Path) -> Result<PageDir, String> {
        PageDir::opened(dir, None)
    }

    /// The same, calling `pause` at each [`Moment`]: for the tests that change the
    /// directory between two steps of a read.
    pub fn open_paused(dir: &Path, pause: Pause) -> Result<PageDir, String> {
        PageDir::opened(dir, Some(pause))
    }

    fn opened(dir: &Path, pause: Option<Pause>) -> Result<PageDir, String> {
        if !dir.is_absolute() {
            return Err(format!(
                "--page-dir takes a directory by its absolute path, and {} is not one",
                dir.display()
            ));
        }
        let handle = openat(
            CWD,
            dir,
            OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
            Mode::empty(),
        )
        .map_err(|error| {
            format!(
                "--page-dir {}: not a directory that can be opened, and not a symbolic link: {}",
                dir.display(),
                io::Error::from(error)
            )
        })?;
        let page = PageDir {
            handle,
            named: dir.to_path_buf(),
            pause,
        };
        if let Some(pause) = &page.pause {
            pause(Moment::Started);
        }
        if page.read(INDEX).is_none() {
            return Err(format!(
                "--page-dir {}: it holds no index.html that is a regular file of at most 16 MiB",
                dir.display()
            ));
        }
        Ok(page)
    }

    /// The directory as it was named.
    pub fn named(&self) -> &Path {
        &self.named
    }

    /// The file at this path of a request (after its leading `/`; empty for the page): its
    /// type and its bytes, or none, which the host answers 404.
    pub fn read(&self, path: &str) -> Option<(&'static str, Vec<u8>)> {
        let path = if path.is_empty() { INDEX } else { path };
        let parts = split(path)?;
        if let Some(pause) = &self.pause {
            pause(Moment::Split(path));
        }
        let (last, folders) = parts.split_last()?;
        let content_type = type_of(last)?;
        let mut folder: Option<OwnedFd> = None;
        for part in folders {
            let at = folder.as_ref().unwrap_or(&self.handle);
            let next = openat(
                at,
                *part,
                OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                Mode::empty(),
            )
            .ok()?;
            folder = Some(next);
        }
        let at = folder.as_ref().unwrap_or(&self.handle);
        let file = openat(
            at,
            *last,
            OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
            Mode::empty(),
        )
        .ok()?;
        let stat = fstat(&file).ok()?;
        if FileType::from_raw_mode(stat.st_mode) != FileType::RegularFile {
            return None;
        }
        // A hard link may name the same file from outside the directory, and no path shows
        // it: a file with more than one name is refused.
        if stat.st_nlink > 1 {
            return None;
        }
        let size = u64::try_from(stat.st_size).ok()?;
        if size > FILE_LIMIT {
            return None;
        }
        let mut bytes = Vec::new();
        File::from(file)
            .take(FILE_LIMIT + 1)
            .read_to_end(&mut bytes)
            .ok()?;
        // A file that grew past the limit after its size was read is refused all the same.
        if bytes.len() as u64 > FILE_LIMIT {
            return None;
        }
        Some((content_type, bytes))
    }
}

/// The parts of a request's path, or none when one is refused: an empty, `.` or `..`
/// part, or a `\`, a NUL or a `%` anywhere.
fn split(path: &str) -> Option<Vec<&str>> {
    if path.contains(['\\', '\0', '%']) {
        return None;
    }
    let parts: Vec<&str> = path.split('/').collect();
    if parts
        .iter()
        .any(|part| part.is_empty() || *part == "." || *part == "..")
    {
        return None;
    }
    Some(parts)
}

/// The type a file of this name is served as, by its extension; none for an extension
/// that is not listed.
fn type_of(name: &str) -> Option<&'static str> {
    let (_, extension) = name.rsplit_once('.')?;
    TYPES
        .iter()
        .find(|(listed, _)| *listed == extension)
        .map(|(_, content_type)| *content_type)
}
