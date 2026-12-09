//! Where pictures go, as the binary answers the playground (plan mU, task B0b): the
//! recipients of the config it reads, a review of one, and the approval or revoke that
//! review binds, saved to the config file by `whizbang_core::config::edit`.
//!
//! Each answer reads the config file's bytes under its lock and the list the config
//! makes of them ([`Offers::listed`]); one whose file changed between the two reads is
//! refused, so a review never binds bytes other than those its list was made of. A
//! review holds the recipient whole; a save checks, before it writes, that every backend
//! that declared it still declares it, then saves under the lock, where the file's
//! revision must be the reviewed one.

use std::path::{Path, PathBuf};

use serde_json::{Value as Json, json};
use whizbang_core::config::edit::{self, Change, NotEdited, NotSaved, Review};
use whizbang_core::config::{Config, Offers, Sender};
use whizbang_core::contract::Secrets;
use whizbang_core::egress::{Classes, DataClass, Recipient, Recipients};
use whizbang_serve::escaped;
use whizbang_serve::play::Refused;
use whizbang_serve::play::egress::Egress;

use crate::playing::Playground;

/// The config as one answer reads it: its file, its bytes, what they say, what they
/// offer and the list of recipients they make.
struct Reading {
    path: PathBuf,
    bytes: Vec<u8>,
    config: Config,
    offers: Offers,
    secrets: Secrets,
    listed: Recipients,
}

fn read(path: Option<&Path>, playground: &Playground) -> Result<Reading, Refused> {
    let path = path.ok_or_else(|| {
        Refused::new(
            409,
            "the playground was started with no config file, so there is no approval to change",
        )
    })?;
    let bytes =
        edit::read_bytes(path).map_err(|_| Refused::new(409, "the config file cannot be read"))?;
    let configured = playground
        .over()
        .configured()
        .map_err(|why| Refused::new(409, &escaped(&why)))?
        .ok_or_else(|| Refused::new(409, "the playground reads no config file"))?;
    // What the config is read with: the secrets the command was told of and the env
    // file's values, and not the names of variables kept out of what is written.
    let secrets = playground.over().told().joined(configured.loaded.secrets());
    let config = configured.loaded.config().clone();
    // The bytes the list was made of, or the file changed between the two reads.
    if Config::parse(&bytes, &secrets).ok().as_ref() != Some(&config) {
        return Err(Refused::new(
            409,
            "the config changed while it was read; try again",
        ));
    }
    let listed = configured.offers.listed(&config);
    Ok(Reading {
        path: path.to_owned(),
        bytes,
        config,
        offers: configured.offers,
        secrets,
        listed,
    })
}

fn names(classes: Classes) -> Json {
    json!(classes.iter().map(DataClass::name).collect::<Vec<_>>())
}

fn origins(recipient: &Recipient) -> Json {
    json!(
        recipient
            .upstreams()
            .iter()
            .map(ToString::to_string)
            .collect::<Vec<_>>()
    )
}

/// A recipient as the page shows it: its origin, its account cut as the engine prints
/// it, and its upstreams. Its whole account is never sent.
fn shown(recipient: &Recipient) -> Json {
    json!({
        "origin": recipient.origin().to_string(),
        "account": recipient.account().map(|account| escaped(&account.shown())),
        "upstreams": origins(recipient),
    })
}

fn senders_of<'a>(
    senders: &'a [Sender],
    recipient: &'a Recipient,
) -> impl Iterator<Item = &'a Sender> {
    senders
        .iter()
        .filter(move |sender| &sender.recipient == recipient)
}

fn senders_json<'a>(senders: impl Iterator<Item = &'a Sender>) -> Json {
    json!(
        senders
            .map(|sender| json!({
                "capability": sender.capability.name(),
                "backend": escaped(&sender.name),
                "sends": sender.classes.map(names),
            }))
            .collect::<Vec<_>>()
    )
}

/// The classes an approval of this recipient sets: what each backend that sends to it
/// would send, at most, and what the config approves it for already, so an approval
/// never takes a class away.
fn wanted(senders: &[Sender], recipient: &Recipient, config: &Config) -> Classes {
    let mut classes = Classes::none();
    let sent = senders_of(senders, recipient).filter_map(|sender| sender.classes);
    let approved = config.entry_of(recipient).map(|entry| entry.classes());
    for more in sent.chain(approved) {
        for class in more.iter() {
            classes = classes.with(class);
        }
    }
    classes
}

fn table_json(entry: Option<&edit::Entry>) -> Json {
    match entry {
        Some(entry) => json!({
            "name": escaped(entry.name()),
            "upstreams": origins(entry.recipient()),
            "classes": names(entry.classes()),
        }),
        None => Json::Null,
    }
}

fn file_name(path: &Path) -> String {
    escaped(&path.file_name().unwrap_or_default().to_string_lossy())
}

impl Egress for Playground {
    fn listed(&self) -> Result<Json, Refused> {
        let reading = read(self.over().config_path(), self)?;
        let senders = reading.offers.senders();
        let rows: Vec<Json> = reading
            .listed
            .iter()
            .map(|recipient| {
                let entry = reading.config.entry_of(recipient);
                let approved = entry
                    .as_ref()
                    .filter(|entry| entry.recipient() == recipient)
                    .map_or(Classes::none(), edit::Entry::classes);
                let probe = reading
                    .config
                    .recipients()
                    .find(|(_, approval)| approval.recipient() == recipient)
                    .is_some_and(|(_, approval)| approval.may_be_probed());
                let mut row = shown(recipient);
                row["key"] = json!(reading.listed.key_of(recipient).map(|key| key.to_string()));
                row["approved"] = names(approved);
                row["table"] = table_json(entry.as_ref());
                row["senders"] = senders_json(senders_of(&senders, recipient));
                row["probe"] = json!(probe);
                row
            })
            .collect();
        Ok(json!({"recipients": rows}))
    }

    fn review(&self, key: &str) -> Result<(Review, Json), Refused> {
        let reading = read(self.over().config_path(), self)?;
        let desired = reading.listed.find(key).cloned().ok_or_else(|| {
            Refused::new(
                409,
                "the config's list holds no recipient of that key now; fetch the list again",
            )
        })?;
        let senders = reading.offers.senders();
        let classes = wanted(&senders, &desired, &reading.config);
        let existing = reading.config.entry_of(&desired);
        let replaces = existing
            .as_ref()
            .is_some_and(|entry| entry.recipient().upstreams() != desired.upstreams());
        let said = json!({
            "recipient": shown(&desired),
            "classes": names(classes),
            "table": table_json(existing.as_ref()),
            "replaces_upstreams": replaces,
            "senders": senders_json(senders_of(&senders, &desired)),
        });
        let review = Review {
            senders: senders_of(&senders, &desired)
                .map(|sender| (sender.capability, sender.name.clone()))
                .collect(),
            desired,
            classes,
            revision: edit::revision_of(&reading.bytes),
            existing,
        };
        Ok((review, said))
    }

    fn save(&self, review: &Review, change: Change, id: &str) -> Result<Json, Refused> {
        let reading = read(self.over().config_path(), self)?;
        // Each backend that declared the recipient reviewed still declares it whole: an
        // upstream added since makes another recipient, which is reviewed afresh.
        let senders = reading.offers.senders();
        let moved = review.senders.iter().any(|(capability, name)| {
            !senders.iter().any(|sender| {
                sender.capability == *capability
                    && &sender.name == name
                    && sender.recipient == review.desired
            })
        });
        if moved {
            return Err(Refused::new(
                409,
                "a backend now sends to another recipient than the one reviewed (its account or \
                 upstreams changed); review it again",
            ));
        }
        let secrets = reading.secrets.clone();
        let saved = edit::save(&reading.path, review.revision, id, |old| {
            edit::edited(
                old,
                &secrets,
                &review.desired,
                review.existing.as_ref(),
                change,
            )
        })
        .map_err(|why| {
            let status = match &why {
                NotSaved::NotEdited(
                    NotEdited::ByHand(_) | NotEdited::Linked | NotEdited::Unchecked,
                )
                | NotSaved::NoLinks { .. } => 422,
                NotSaved::Failed { .. } | NotSaved::Displaced { .. } => 500,
                _ => 409,
            };
            Refused::new(status, &escaped(&why.to_string()))
        })?;
        let kept = file_name(saved.recovery());
        let (word, classes) = match change {
            Change::Approve(classes) => ("approved", classes),
            Change::Revoke => ("revoked", Classes::none()),
        };
        Ok(json!({
            "saved": word,
            "recipient": shown(&review.desired),
            "classes": names(classes),
            "recovery": kept,
            "said": format!(
                "Saved. Runs started from now on use it; runs going finish as they began. The \
                 config as it was is kept as {kept}."
            ),
        }))
    }
}
