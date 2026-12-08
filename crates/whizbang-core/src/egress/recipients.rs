//! The recipients of one config revision, listed in a fixed order, each with a key
//! (plan mU, task B0a): what the playground names a recipient by when it says one is
//! not approved, and what its approve and revoke routes take back (task B0b).
//!
//! A recipient is its origin, its account and its upstreams together (ADR 0012): the
//! key names one of them whole, never by its origin alone, so two accounts at one
//! origin have two keys. A key holds the list's revision: the digest of the config's
//! digest and of every recipient listed, whole and in order. So a key names nothing in
//! any other list: not under another config, and not under the same config once what
//! is listed changed (a backend that became ready or stopped being so, when its env
//! file changed, which the config's digest does not cover). A place never comes to
//! name another recipient.

use std::fmt;

use super::Recipient;
use crate::identity::{Digest, Encoder, Fields};

/// The most recipients one list holds: every approval a policy names, and as many
/// backends again. Those past it are not listed, and so have no key.
pub const LISTED_LIMIT: usize = 2 * super::APPROVED_LIMIT;

/// The recipients of one config revision: each the config names, in the config's
/// order, then each a configured backend declares that is not named already, in the
/// order they are given. One is listed once; one past [`LISTED_LIMIT`] is not listed
/// and has no key. What `{:?}` prints is the revision and each recipient as a
/// recipient is printed.
#[derive(Clone, PartialEq, Eq)]
pub struct Recipients {
    revision: Digest,
    listed: Vec<Recipient>,
}

/// A recipient's place in one list, with that list's revision. Its text is the place
/// and the revision, as `<place>@<revision>`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Key {
    place: usize,
    revision: Digest,
}

impl Recipients {
    /// The list of the config of this digest: the recipients it names (`named`), then
    /// those its backends declare (`declared`). Past [`LISTED_LIMIT`], no more are
    /// listed. Its revision is the digest of `config` and of every recipient listed,
    /// whole, in order ([`Recipients::revision`]).
    pub fn of<'a>(
        config: Digest,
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
        let revision = revision_of(config, &listed);
        Recipients { revision, listed }
    }

    /// The list's revision: the digest, kind `recipients/1` in the encoding of ADR
    /// 0001, of the config's digest, the count of recipients, and each as its origin,
    /// 1 and its whole account or 0, the count of its upstreams and each. Any change to
    /// the config or to what is listed is another revision.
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

fn revision_of(config: Digest, listed: &[Recipient]) -> Digest {
    let mut fields = Encoder::new("recipients/1");
    fields.digest(&config);
    fields.unsigned(listed.len() as u64);
    for recipient in listed {
        fields.bytes(recipient.origin().to_string().as_bytes());
        match recipient.account() {
            Some(account) => {
                fields.unsigned(1);
                fields.bytes(account.whole().as_bytes());
            }
            None => fields.unsigned(0),
        }
        fields.unsigned(recipient.upstreams().len() as u64);
        for upstream in recipient.upstreams() {
            fields.bytes(upstream.to_string().as_bytes());
        }
    }
    fields.finish()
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

    /// The revision of the list it was made of ([`Recipients::revision`]).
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
