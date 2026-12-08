//! The recipients of one config revision, listed in a fixed order, each with a key
//! (plan mU, task B0a): what the playground names a recipient by when it says one is
//! not approved, and what its approve and revoke routes take back (task B0b).
//!
//! A recipient is its origin, its account and its upstreams together (ADR 0012): the
//! key names one of them whole, never by its origin alone, so two accounts at one
//! origin have two keys. A key holds the revision of the config its list was made
//! from, and names nothing in a list of another revision.

use std::fmt;

use super::Recipient;
use crate::identity::Digest;

/// The most recipients one list holds: every approval a policy names, and as many
/// backends again.
pub const LISTED_LIMIT: usize = 2 * super::APPROVED_LIMIT;

/// The recipients of one config revision: each the config names, in the config's
/// order, then each a configured backend declares that is not named already, in the
/// order they are given. One is listed once. What `{:?}` prints is the revision and
/// each recipient as a recipient is printed.
#[derive(Clone, PartialEq, Eq)]
pub struct Recipients {
    revision: Digest,
    listed: Vec<Recipient>,
}

/// A recipient's place in the list of one config revision. Its text is the place and
/// the revision, as `<place>@<revision>`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Key {
    place: usize,
    revision: Digest,
}

impl Recipients {
    /// The list of this revision: the recipients the config names (`named`), then
    /// those its backends declare (`declared`). Past [`LISTED_LIMIT`], no more are
    /// listed.
    pub fn of<'a>(
        revision: Digest,
        named: impl IntoIterator<Item = &'a Recipient>,
        declared: impl IntoIterator<Item = &'a Recipient>,
    ) -> Recipients {
        let mut listed: Vec<Recipient> = Vec::new();
        for recipient in named.into_iter().chain(declared) {
            if listed.len() >= LISTED_LIMIT {
                break;
            }
            if !listed.contains(recipient) {
                listed.push(recipient.clone());
            }
        }
        Recipients { revision, listed }
    }

    /// The revision of the config the list was made from.
    pub fn revision(&self) -> Digest {
        self.revision
    }

    /// Every recipient, in the list's order.
    pub fn iter(&self) -> impl Iterator<Item = &Recipient> {
        self.listed.iter()
    }

    /// The key of this recipient, whole: its origin, its account and its upstreams.
    /// None when the list does not hold it.
    pub fn key_of(&self, recipient: &Recipient) -> Option<Key> {
        let place = self.listed.iter().position(|listed| listed == recipient)?;
        Some(Key {
            place,
            revision: self.revision,
        })
    }

    /// The recipient a key names in this list: none for a key of another revision, a
    /// place the list does not have, or a text that is no key.
    pub fn find(&self, key: &str) -> Option<&Recipient> {
        let key = Key::parse(key)?;
        if key.revision != self.revision {
            return None;
        }
        self.listed.get(key.place)
    }
}

impl fmt::Debug for Recipients {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Recipients")
            .field("revision", &self.revision)
            .field("listed", &self.listed)
            .finish()
    }
}

impl Key {
    /// The recipient's place in its list.
    pub fn place(&self) -> usize {
        self.place
    }

    /// The revision of the config the list was made from.
    pub fn revision(&self) -> Digest {
        self.revision
    }
}

impl fmt::Display for Key {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}@{}", self.place, self.revision)
    }
}

impl Key {
    /// A key's text read back: a place of at most three digits written plainly, `@`,
    /// and a revision. None for any other text.
    pub fn parse(text: &str) -> Option<Key> {
        let (place, revision) = text.split_once('@')?;
        let plain = !place.is_empty()
            && place.len() <= 3
            && place.bytes().all(|b| b.is_ascii_digit())
            && (place == "0" || !place.starts_with('0'));
        if !plain {
            return None;
        }
        Some(Key {
            place: place.parse().ok()?,
            revision: revision.parse().ok()?,
        })
    }
}
