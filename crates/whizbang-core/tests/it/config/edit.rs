//! Changing one recipient's approval in the config file (plan mU, task B0b, items 3 and
//! 3a): the edit keeps every other byte, and the save never loses or overwrites a file
//! that was at the config's place. Each competing write is made by a hook at the exact
//! step it names, so nothing here waits on time. Every file is in the test's own folder.

use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

use whizbang_core::config::Config;
use whizbang_core::config::edit::{
    Change, Entry, NotEdited, NotSaved, Saved, Step, edited, revision_of, save, save_stepping,
};
use whizbang_core::contract::Secrets;
use whizbang_core::egress::{Account, Classes, DataClass, Origin, Recipient};
use whizbang_testkit::scratch::Scratch;
use whizbang_testkit::threads;

const CONFIG: &str = "# the person's own words\n\
[backends.fill]\nkind = \"fake\"   # kept as written\nurl = \"https://fill.example.org/v1\"\n\n\
[egress.recipients.fill]\norigin = \"https://fill.example.org\"\n\
classes = [\"source_images\"]   # a comment kept\nprobe = true\n\n\
[egress.recipients.alpha]\norigin = \"https://acct.example.org\"\naccount = \"acct-alpha-1\"\n\
classes = []\n";

const ID: &str = "0123456789abcdef0123456789abcdef";

fn none() -> Secrets {
    Secrets::none()
}

fn fill() -> Recipient {
    Recipient::at("https://fill.example.org", &none()).unwrap()
}

fn both() -> Classes {
    Classes::of(&[DataClass::SourceImages, DataClass::DerivedImages])
}

fn written(label: &str, text: &str) -> (Scratch, PathBuf) {
    let scratch = Scratch::new(label);
    let path = scratch.path().join("whizbang.toml");
    std::fs::write(&path, text).unwrap();
    (scratch, path)
}

fn entry(path: &Path, recipient: &Recipient) -> Option<Entry> {
    let config = Config::parse(&std::fs::read(path).unwrap(), &none()).unwrap();
    config.entry_of(recipient)
}

/// The change of `recipient` as a review of the file as it is now binds it.
fn change_of(
    path: &Path,
    recipient: Recipient,
    change: Change,
) -> impl FnOnce(&[u8]) -> Result<Vec<u8>, NotEdited> {
    let bound = entry(path, &recipient);
    move |old: &[u8]| edited(old, &none(), &recipient, bound.as_ref(), change)
}

fn checked(path: &Path) -> whizbang_core::identity::Digest {
    revision_of(&std::fs::read(path).unwrap())
}

/// Every file beside the config whose name says it was moved aside.
fn recoveries(path: &Path) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = std::fs::read_dir(path.parent().unwrap())
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|p| p.to_string_lossy().contains(".replaced-"))
        .collect();
    found.sort();
    found
}

fn at(seconds: u64) -> std::time::SystemTime {
    UNIX_EPOCH + Duration::from_secs(seconds)
}

#[test]
fn approve_and_revoke_change_one_line_and_append_one_table_keeping_every_other_byte() {
    let (_scratch, path) = written("edit-lines", CONFIG);
    let saved = save(
        &path,
        checked(&path),
        ID,
        change_of(&path, fill(), Change::Approve(both())),
    )
    .unwrap();
    let expected = CONFIG.replace(
        "classes = [\"source_images\"]   # a comment",
        "classes = [\"source_images\", \"derived_images\"]   # a comment",
    );
    assert_eq!(std::fs::read_to_string(&path).unwrap(), expected);
    assert_eq!(std::fs::read_to_string(saved.recovery()).unwrap(), CONFIG);
    let name = saved
        .recovery()
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    assert!(
        name.starts_with("whizbang.toml.replaced-") && name.ends_with("-01234567"),
        "{name}"
    );
    // A recipient with no table: one appended after the last byte.
    let new = Recipient::at("https://new.example.org", &none()).unwrap();
    let before = std::fs::read_to_string(&path).unwrap();
    save(
        &path,
        checked(&path),
        "11111111aaaaaaaa",
        change_of(&path, new.clone(), Change::Approve(both())),
    )
    .unwrap();
    let after = std::fs::read_to_string(&path).unwrap();
    assert_eq!(
        after,
        format!(
            "{before}\n[egress.recipients.new-example-org]\norigin = \"https://new.example.org\"\n\
             classes = [\"source_images\", \"derived_images\"]\n"
        )
    );
    // A revoke writes an empty list in the bound table, and nothing else.
    let id = "fedcba9876543210";
    save(
        &path,
        checked(&path),
        id,
        change_of(&path, new.clone(), Change::Revoke),
    )
    .unwrap();
    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        after.replacen(
            "origin = \"https://new.example.org\"\nclasses = [\"source_images\", \"derived_images\"]",
            "origin = \"https://new.example.org\"\nclasses = []",
            1
        )
    );
    // New upstreams replace the table's, on a line written above its classes.
    let up = Origin::of("https://up.example.org", &none()).unwrap();
    let forwarding = fill().forwarding_to(vec![up]).unwrap();
    let before = std::fs::read_to_string(&path).unwrap();
    save(
        &path,
        checked(&path),
        "aaaaaaaabbbbbbbb",
        change_of(&path, forwarding, Change::Approve(both())),
    )
    .unwrap();
    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        before.replace(
            "origin = \"https://fill.example.org\"\nclasses",
            "origin = \"https://fill.example.org\"\nupstreams = [\"https://up.example.org\"]\nclasses"
        )
    );
}

#[test]
fn two_writers_at_once_one_approve_one_revoke_both_land_or_one_is_refused_and_none_is_lost() {
    let (_scratch, path) = written("edit-two", CONFIG);
    let revision = checked(&path);
    let alpha = Recipient::at("https://acct.example.org", &none())
        .unwrap()
        .with_account(Account::new("acct-alpha-1", &none()).unwrap());
    let approve = change_of(&path, alpha.clone(), Change::Approve(both()));
    let revoke = change_of(&path, fill(), Change::Revoke);
    // Both checked the same revision: one lands, the other is refused and writes nothing.
    let (a, b) = threads::scope(|scope| {
        let a = scope.spawn(|| save(&path, revision, "aaaaaaaa00000000", approve));
        let b = scope.spawn(|| save(&path, revision, "bbbbbbbb00000000", revoke));
        (a.join().unwrap(), b.join().unwrap())
    });
    let (landed, refused) = match (&a, &b) {
        (Ok(saved), Err(NotSaved::Stale)) => (saved, "b"),
        (Err(NotSaved::Stale), Ok(saved)) => (saved, "a"),
        other => panic!("{other:?}"),
    };
    assert_eq!(std::fs::read_to_string(landed.recovery()).unwrap(), CONFIG);
    assert_eq!(recoveries(&path), vec![landed.recovery().to_owned()]);
    // The refused one, reviewed again, lands on top: neither change is lost.
    let config = |path: &Path| Config::parse(&std::fs::read(path).unwrap(), &none()).unwrap();
    let again = match refused {
        "a" => save(
            &path,
            checked(&path),
            "cccccccc11111111",
            change_of(&path, alpha.clone(), Change::Approve(both())),
        ),
        _ => save(
            &path,
            checked(&path),
            "dddddddd11111111",
            change_of(&path, fill(), Change::Revoke),
        ),
    };
    again.unwrap();
    let now = config(&path);
    assert_eq!(now.entry_of(&alpha).unwrap().classes(), both());
    assert_eq!(
        now.entry_of(&fill()).unwrap().classes(),
        Classes::none(),
        "{refused}: {}",
        std::fs::read_to_string(&path).unwrap()
    );
    assert_eq!(recoveries(&path).len(), 2);
}

#[test]
fn a_save_before_the_check_is_refused_and_left_as_saved() {
    let (_scratch, path) = written("edit-before", CONFIG);
    let revision = checked(&path);
    let theirs = format!("{CONFIG}# saved by another program\n");
    let outcome = save_stepping(
        &path,
        revision,
        ID,
        at(0),
        change_of(&path, fill(), Change::Revoke),
        &mut |step| {
            if step == Step::Locked {
                std::fs::write(&path, &theirs).unwrap();
            }
        },
    );
    assert_eq!(outcome, Err(NotSaved::Stale));
    assert_eq!(std::fs::read_to_string(&path).unwrap(), theirs);
    assert!(recoveries(&path).is_empty());
}

/// Writes these bytes into the file at the path, in place: the same file, as an editor
/// that saves in place does.
fn in_place(path: &Path, bytes: &str) {
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(path)
        .unwrap();
    file.write_all(bytes.as_bytes()).unwrap();
}

#[test]
fn a_save_in_place_after_the_check_is_found_in_the_recovery_file_and_put_back() {
    let (_scratch, path) = written("edit-in-place", CONFIG);
    let theirs = format!("{CONFIG}# saved in place after the check\n");
    let outcome = save_stepping(
        &path,
        checked(&path),
        ID,
        at(0),
        change_of(&path, fill(), Change::Revoke),
        &mut |step| {
            if step == Step::Written {
                in_place(&path, &theirs);
            }
        },
    );
    let Err(NotSaved::Changed { recovery }) = outcome else {
        panic!("{outcome:?}");
    };
    assert_eq!(std::fs::read_to_string(&path).unwrap(), theirs);
    assert_eq!(std::fs::read_to_string(&recovery).unwrap(), theirs);
    assert_eq!(recoveries(&path), vec![recovery.clone()]);
    // The writer's own new file is gone; nothing else is beside the config.
    let names = std::fs::read_dir(path.parent().unwrap()).unwrap().count();
    assert_eq!(names, 3, "the config, its lock and the file kept");
    // The file kept is a copy of its own, not a second name of the config: a later edit
    // of the config leaves it.
    in_place(&path, "# edited later\n");
    assert_eq!(std::fs::read_to_string(&recovery).unwrap(), theirs);
}

#[test]
fn a_revoke_of_a_recipient_approved_for_nothing_saves_nothing() {
    let (_scratch, path) = written("edit-revoke-empty", CONFIG);
    let alpha = Recipient::at("https://acct.example.org", &none())
        .unwrap()
        .with_account(Account::new("acct-alpha-1", &none()).unwrap());
    let outcome = save(
        &path,
        checked(&path),
        ID,
        change_of(&path, alpha, Change::Revoke),
    );
    assert_eq!(
        outcome,
        Err(NotSaved::NotEdited(NotEdited::NothingToRevoke))
    );
    assert_eq!(std::fs::read_to_string(&path).unwrap(), CONFIG);
    assert!(recoveries(&path).is_empty());
}

#[test]
fn a_restore_that_finds_the_path_taken_keeps_both_and_names_both() {
    let (_scratch, path) = written("edit-restore", CONFIG);
    let edited_in_place = format!("{CONFIG}# in place\n");
    let created = "# a new file another program made\n";
    let outcome = save_stepping(
        &path,
        checked(&path),
        ID,
        at(0),
        change_of(&path, fill(), Change::Revoke),
        &mut |step| match step {
            Step::Written => in_place(&path, &edited_in_place),
            Step::MovedAside => std::fs::write(&path, created).unwrap(),
            _ => {}
        },
    );
    let Err(NotSaved::Taken {
        config,
        recovery,
        new: None,
    }) = &outcome
    else {
        panic!("{outcome:?}");
    };
    assert_eq!(config, &path);
    assert_eq!(std::fs::read_to_string(&path).unwrap(), created);
    assert_eq!(std::fs::read_to_string(recovery).unwrap(), edited_in_place);
    let said = outcome.unwrap_err().to_string();
    assert!(
        said.contains("whizbang.toml ") && said.contains(".replaced-"),
        "{said}"
    );
}

#[test]
fn a_file_created_at_the_path_after_the_move_is_never_overwritten_and_all_three_are_named() {
    let (_scratch, path) = written("edit-created", CONFIG);
    let created = "# made after the move\n";
    let outcome = save_stepping(
        &path,
        checked(&path),
        ID,
        at(0),
        change_of(&path, fill(), Change::Revoke),
        &mut |step| {
            if step == Step::Compared {
                std::fs::write(&path, created).unwrap();
            }
        },
    );
    let Err(NotSaved::Taken {
        config,
        recovery,
        new: Some(new),
    }) = &outcome
    else {
        panic!("{outcome:?}");
    };
    assert_eq!(config, &path);
    assert_eq!(std::fs::read_to_string(&path).unwrap(), created);
    assert_eq!(std::fs::read_to_string(recovery).unwrap(), CONFIG);
    assert!(
        std::fs::read_to_string(new)
            .unwrap()
            .contains("classes = []")
    );
    let said = outcome.as_ref().unwrap_err().to_string();
    for name in ["whizbang.toml ", ".replaced-", ".new-"] {
        assert!(said.contains(name), "{said}");
    }
}

#[test]
fn a_write_through_an_open_descriptor_after_the_last_read_is_in_the_kept_recovery_file() {
    let (_scratch, path) = written("edit-descriptor", CONFIG);
    // A program opened the config before the save, and writes through it after the
    // writer's last read of it.
    let mut open = std::fs::OpenOptions::new()
        .append(true)
        .open(&path)
        .unwrap();
    let saved = save_stepping(
        &path,
        checked(&path),
        ID,
        at(0),
        change_of(&path, fill(), Change::Revoke),
        &mut |step| {
            if step == Step::Compared {
                open.write_all(b"# written late\n").unwrap();
            }
        },
    )
    .unwrap();
    assert!(
        std::fs::read_to_string(&path)
            .unwrap()
            .contains("classes = []")
    );
    assert_eq!(
        std::fs::read_to_string(saved.recovery()).unwrap(),
        format!("{CONFIG}# written late\n")
    );
}

#[test]
fn no_outcome_deletes_a_recovery_file() {
    let (_scratch, path) = written("edit-keeps", CONFIG);
    // An earlier save's file, then every outcome in turn.
    let first: Saved = save_stepping(
        &path,
        checked(&path),
        ID,
        at(1),
        change_of(&path, fill(), Change::Revoke),
        &mut |_| (),
    )
    .unwrap();
    let mut kept = vec![first.recovery().to_owned()];
    let approve = || change_of(&path, fill(), Change::Approve(both()));
    let stale = save_stepping(
        &path,
        revision_of(b"other"),
        ID,
        at(2),
        approve(),
        &mut |_| (),
    );
    assert_eq!(stale, Err(NotSaved::Stale));
    let changed = save_stepping(
        &path,
        checked(&path),
        "2222222200000000",
        at(3),
        approve(),
        &mut |step| {
            if step == Step::Written {
                in_place(
                    &path,
                    &format!("{}# x\n", std::fs::read_to_string(&path).unwrap()),
                );
            }
        },
    );
    let Err(NotSaved::Changed { recovery }) = changed else {
        panic!("{changed:?}")
    };
    kept.push(recovery);
    let taken = save_stepping(
        &path,
        checked(&path),
        "3333333300000000",
        at(4),
        approve(),
        &mut |step| {
            if step == Step::Compared {
                std::fs::write(&path, "# y\n").unwrap();
            }
        },
    );
    let Err(NotSaved::Taken { recovery, .. }) = taken else {
        panic!("{taken:?}")
    };
    kept.push(recovery);
    std::fs::write(&path, CONFIG).unwrap();
    let saved = save_stepping(
        &path,
        checked(&path),
        "4444444400000000",
        at(5),
        approve(),
        &mut |_| (),
    )
    .unwrap();
    kept.push(saved.recovery().to_owned());
    kept.sort();
    assert_eq!(recoveries(&path), kept);
}

#[test]
fn a_table_it_cannot_edit_is_refused_and_the_file_is_unchanged() {
    let tables = [
        "[egress.recipients]\nfill = { origin = \"https://fill.example.org\", classes = [] }\n",
        "[egress.recipients]\nfill.origin = \"https://fill.example.org\"\nfill.classes = []\n",
        "[egress.recipients.fill]\norigin = \"https://fill.example.org\"\nclasses = [\n  \"prompts\",\n]\n",
        "[egress.recipients.fill]\norigin = \"https://fill.example.org\"\n\"classes\" = []\n",
    ];
    for text in tables {
        let (_scratch, path) = written("edit-by-hand", text);
        let outcome = save(
            &path,
            checked(&path),
            ID,
            change_of(&path, fill(), Change::Approve(both())),
        );
        let Err(NotSaved::NotEdited(NotEdited::ByHand(_))) = &outcome else {
            panic!("{text}: {outcome:?}");
        };
        assert!(
            outcome
                .unwrap_err()
                .to_string()
                .contains("edit the config by hand")
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), text);
        assert!(recoveries(&path).is_empty(), "{text}");
    }
}

#[test]
fn a_failed_write_leaves_the_old_file_whole() {
    let (_scratch, path) = written("edit-failed", CONFIG);
    let new = path.with_file_name(format!("whizbang.toml.new-{ID}"));
    let outcome = save_stepping(
        &path,
        checked(&path),
        ID,
        at(0),
        change_of(&path, fill(), Change::Revoke),
        &mut |step| {
            if step == Step::Checked {
                // The writer's new file cannot be made: a folder stands at its name.
                std::fs::create_dir(&new).unwrap();
            }
        },
    );
    let Err(NotSaved::Failed { kept, .. }) = outcome else {
        panic!("{outcome:?}");
    };
    assert!(kept.is_empty());
    assert_eq!(std::fs::read_to_string(&path).unwrap(), CONFIG);
    assert!(recoveries(&path).is_empty());
    assert!(new.is_dir(), "what was at the name is left");
}
