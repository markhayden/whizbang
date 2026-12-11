//! `play_bundles::…`: bundles in the playground (plan m7, task U2, item 1): written from a
//! run or a chain, taken in through the host's bytes and read whole by the core's reader
//! before anything is published, held to the bundle's bound and to the host's two upload
//! places, deleted, and never named by a path.

use std::io::Write;
use std::net::TcpStream;
use std::time::Duration;

use serde_json::json;

use crate::play::Kitted;
use crate::play_chain::{bundled, chain_in, imported, opened, started};

/// The bundles a store holds, by their digests.
fn held(kitted: &Kitted) -> Vec<String> {
    whizbang_core::bundle::held(&kitted.generation())
        .iter()
        .map(ToString::to_string)
        .collect()
}

/// Where the bytes of a tar's last member start: its headers walked, each size read.
fn last_member_data(tar: &[u8]) -> usize {
    let mut at = 0;
    let mut last = 0;
    while at + 512 <= tar.len() && tar[at..at + 512].iter().any(|b| *b != 0) {
        let size = std::str::from_utf8(&tar[at + 124..at + 135]).unwrap();
        let size =
            usize::from_str_radix(size.trim_matches(|c: char| c == '\0' || c == ' '), 8).unwrap();
        last = at + 512;
        at += 512 + size.div_ceil(512) * 512;
    }
    last
}

#[test]
fn a_bundle_uploaded_is_read_whole_before_anything_is_imported() {
    let kitted = Kitted::new("bundles-whole");
    let chain = chain_in(&kitted, 80);
    let bytes = bundled(&kitted, &[&chain.removal, &chain.check]);
    // One run's bundle downloads too, as a tar named for its task and run.
    let one = kitted.api("GET", &format!("/api/runs/{}/bundle", chain.removal), None);
    assert_eq!(one.status, 200, "{}", one.text());
    assert!(whizbang_core::bundle::check(std::io::Cursor::new(&one.body)).is_ok());
    let about = kitted.api(
        "GET",
        &format!("/api/runs/{}/bundle/about", chain.removal),
        None,
    );
    assert!(
        about.json()["about_bytes"].as_u64().unwrap() > 0,
        "{}",
        about.text()
    );
    // A byte changed in its last member: the reader refuses it at the end of its reading,
    // and nothing of it was published.
    let mut broken = bytes.clone();
    let at = last_member_data(&broken);
    broken[at] ^= 0x20;
    let generation = kitted.generation().number();
    let refused = kitted.send_bytes("/api/bundles", "application/x-tar", &broken);
    assert_eq!(refused.status, 422, "{}", refused.text());
    assert!(
        refused.json()["error"]
            .as_str()
            .unwrap()
            .contains("nothing was imported and nothing ran"),
        "{}",
        refused.text()
    );
    assert_eq!(kitted.generation().number(), generation);
    assert!(held(&kitted).is_empty());
    // Whole, it is taken in once; a second time changes nothing.
    let digest = imported(&kitted, &bytes);
    assert_eq!(held(&kitted), vec![digest.clone()]);
    let again = kitted.send_bytes("/api/bundles", "application/x-tar", &bytes);
    assert_eq!(again.json()["imported"], false, "{}", again.text());
    let listed = kitted.api("GET", "/api/bundles", None).json();
    assert_eq!(listed["bundles"][0]["digest"], digest.as_str(), "{listed}");
    // Not a tar's type: refused before it is read.
    let typed = kitted.send_bytes("/api/bundles", "image/png", &bytes);
    assert_eq!(typed.status, 415, "{}", typed.text());
}

#[test]
fn a_bundle_over_256_mib_is_refused_413_before_it_is_read_whole() {
    let kitted = Kitted::new("bundles-bound");
    let over = whizbang_core::bundle::MAX_BYTES + 1;
    // Only the head is sent: the answer comes without one byte of the body.
    let head = kitted.head_of("POST", "/api/bundles", "application/x-tar", over);
    let answer = crate::play::send(kitted.address(), &head);
    assert_eq!(answer.status, 413, "{}", answer.text());
    assert!(answer.text().contains("256 MiB"), "{}", answer.text());
    assert!(held(&kitted).is_empty());
}

#[test]
fn with_two_bundle_uploads_stalled_a_third_is_refused_429_and_polling_and_stop_are_answered() {
    let kitted = Kitted::new("bundles-stalled");
    // Two uploads that send their head and a few bytes, and then nothing.
    let stall = || {
        let mut stream = TcpStream::connect(kitted.address()).unwrap();
        let mut head = kitted.head_of("POST", "/api/bundles", "application/x-tar", 4096);
        head.extend_from_slice(&[0u8; 16]);
        stream.write_all(&head).unwrap();
        stream.set_nonblocking(true).unwrap();
        stream
    };
    let mut stalled = vec![stall(), stall()];
    // Each holds its place once its head is read. A probe, sent whole so that one taken
    // before then is answered at once (it is no bundle), is refused once both are held;
    // a stalled upload that a probe beat to a place was answered, and is sent again.
    let mut third = None;
    for _ in 0..200 {
        for one in &mut stalled {
            let mut byte = [0u8; 1];
            if !matches!(one.peek(&mut byte), Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock)
            {
                *one = stall();
            }
        }
        let mut head = kitted.head_of("POST", "/api/bundles", "application/x-tar", 1024);
        head.extend_from_slice(&[0u8; 1024]);
        let answer = crate::play::send(kitted.address(), &head);
        if answer.status == 429 {
            third = Some(answer);
            break;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    let third = third.expect("a third upload is refused while two are stalled");
    assert!(third.text().contains("at most two"), "{}", third.text());
    // Polls and Stop find a worker.
    let open = kitted.api("GET", "/api/runs?open=1", None);
    assert_eq!(open.status, 200, "{}", open.text());
    let stop = kitted.api("POST", "/api/runs/1-1/cancel", None);
    assert_eq!(stop.status, 404, "{}", stop.text());
    let hello = kitted.api("GET", "/api/hello", None);
    assert_eq!(hello.status, 200);
    drop(stalled);
}

#[test]
fn a_deleted_bundle_leaves_the_artifacts_a_run_names() {
    let first = Kitted::new("bundles-made");
    let chain = chain_in(&first, 81);
    let bytes = bundled(&first, &[&chain.removal]);
    drop(first);
    // Another store takes it in, and a step of it runs there.
    let kitted = Kitted::new("bundles-elsewhere");
    let digest = imported(&kitted, &bytes);
    let draft = opened(&kitted, &digest, 0, &[]);
    let picture = draft["values"]["image"].as_str().unwrap().to_owned();
    let step = json!({"bundle": digest, "step": 0});
    let made = started(&kitted, "remove_prompt", &draft["values"], Some(&step));
    let deleted = kitted.api("DELETE", &format!("/api/bundles/{digest}"), None);
    assert_eq!(deleted.status, 200, "{}", deleted.text());
    assert!(held(&kitted).is_empty());
    assert_eq!(
        kitted
            .api("GET", &format!("/api/bundles/{digest}"), None)
            .status,
        404
    );
    // Once a prune has run, the run still holds the picture it took and what it made.
    let shown = kitted.api("GET", &format!("/api/artifacts/{picture}"), None);
    assert_eq!(shown.status, 200, "{}", shown.text());
    let record = kitted
        .api("GET", &format!("/api/runs/{made}/record"), None)
        .json();
    for output in record["outputs"].as_array().unwrap() {
        let id = output["id"].as_str().unwrap();
        let shown = kitted.api("GET", &format!("/api/artifacts/{id}"), None);
        assert_eq!(shown.status, 200, "{}", shown.text());
    }
    // A second deletion finds nothing.
    let again = kitted.api("DELETE", &format!("/api/bundles/{digest}"), None);
    assert_eq!(again.status, 404, "{}", again.text());
}

#[test]
fn no_bundle_route_takes_a_path() {
    let kitted = Kitted::new("bundles-no-path");
    // A digest is the only name of a bundle; anything else is no bundle.
    for path in [
        "/api/bundles/..%2F..%2Fetc%2Fpasswd",
        "/api/bundles/%2Ftmp%2Fx.tar",
        "/api/bundles/sha256:..",
    ] {
        assert_eq!(kitted.api("GET", path, None).status, 404, "{path}");
        assert_eq!(kitted.api("DELETE", path, None).status, 404, "{path}");
    }
    // A run is named by its id; a field that names a file is not taken.
    let chain = kitted.api(
        "POST",
        "/api/bundles/chain",
        Some(&json!({"runs": ["/etc/passwd"]})),
    );
    assert_eq!(chain.status, 404, "{}", chain.text());
    let file = kitted.api(
        "POST",
        "/api/bundles/chain",
        Some(&json!({"runs": ["1-1"], "to": "/tmp/out.tar"})),
    );
    assert_eq!(file.status, 400, "{}", file.text());
    let from = kitted.send_bytes("/api/bundles?path=/tmp/in.tar", "application/x-tar", b"");
    assert_eq!(from.status, 400, "{}", from.text());
    let opened = kitted.api(
        "POST",
        &format!("/api/bundles/sha256:{}/steps/0/open", "0".repeat(64)),
        Some(&json!({"runs": [], "file": "/tmp/in.tar"})),
    );
    assert_eq!(opened.status, 400, "{}", opened.text());
    let replayed = kitted.api(
        "POST",
        "/api/runs/1-1/replay",
        Some(&json!({"request_id": "page-x", "bundle": "/tmp/in.tar"})),
    );
    assert_eq!(replayed.status, 400, "{}", replayed.text());
}

#[test]
fn a_chain_is_checked_from_its_records_without_being_written() {
    let kitted = Kitted::new("bundles-check");
    let chain = chain_in(&kitted, 83);
    let body = json!({"runs": [chain.removal, chain.check], "check": true});
    let checked = kitted.api("POST", "/api/bundles/chain", Some(&body));
    assert_eq!(checked.status, 200, "{}", checked.text());
    let said = checked.json();
    let linked = said["steps"][1]["inputs"].as_array().unwrap();
    assert!(
        linked.iter().any(|input| input["from"]["step"] == 0),
        "{said}"
    );
    // The same run twice is refused, as the writer refuses it.
    let twice = json!({"runs": [chain.removal, chain.removal], "check": true});
    let refused = kitted.api("POST", "/api/bundles/chain", Some(&twice));
    assert_eq!(refused.status, 422, "{}", refused.text());
    assert!(refused.text().contains("given twice"), "{}", refused.text());
    assert!(held(&kitted).is_empty());
}

#[test]
fn a_link_whose_counts_differ_stops_the_chain_naming_both_counts() {
    let outputs =
        |count: usize| -> Vec<String> { (0..count).map(|at| format!("sha256:{at}")).collect() };
    // Two recorded and three made; two recorded and one made; one recorded and two made:
    // the place among another number of outputs may not be the same output, so the chain
    // stops, and says both counts.
    for (recorded, made) in [(2, 3), (2, 1), (1, 2)] {
        for place in 0..recorded as u32 {
            let why = whizbang::play_bundles::bind(place, recorded, &outputs(made)).unwrap_err();
            assert!(
                why.contains(&format!("made {made} output"))
                    && why.contains(&format!("the recorded run made {recorded}")),
                "{recorded} recorded, {made} made: {why}"
            );
        }
    }
    // None made, where one was recorded: said as none.
    let none = whizbang::play_bundles::bind(0, 1, &[]).unwrap_err();
    assert!(
        none.contains("made no output there, where the recorded run made 1"),
        "{none}"
    );
    // As many as were recorded: each place binds its own.
    assert_eq!(
        whizbang::play_bundles::bind(1, 2, &outputs(2)).unwrap(),
        "sha256:1"
    );
    assert_eq!(
        whizbang::play_bundles::bind(0, 1, &outputs(1)).unwrap(),
        "sha256:0"
    );
}

/// Every file under a folder, by its path, with the folder's own store left out.
fn files_beside(dir: &std::path::Path, store: &std::path::Path) -> Vec<std::path::PathBuf> {
    let mut found = Vec::new();
    let mut walking = vec![dir.to_path_buf()];
    while let Some(at) = walking.pop() {
        for entry in std::fs::read_dir(&at).unwrap() {
            let path = entry.unwrap().path();
            if path.starts_with(store) {
                continue;
            }
            if path.is_dir() {
                walking.push(path.clone());
            }
            found.push(path);
        }
    }
    found.sort();
    found
}

#[test]
fn an_import_never_writes_outside_the_store_or_follows_a_path_out_of_it() {
    let kitted = Kitted::new("bundles-out");
    let chain = chain_in(&kitted, 84);
    let bytes = bundled(&kitted, &[&chain.removal]);
    let root = kitted.root();
    let beside = root.parent().unwrap().to_path_buf();
    let before = files_beside(&beside, &root);
    let members = crate::bundle::Members::of(&bytes);
    let any = members.members.keys().next().unwrap().clone();
    // A member named out of the store, up, absolutely, or as a link to a file outside it.
    let mut up = members.clone();
    up.members
        .insert("../../escaped".to_owned(), b"out".to_vec());
    let mut absolute = members.clone();
    absolute.members.insert(
        format!("{}/escaped", beside.display()),
        members.members[&any].clone(),
    );
    let mut linked = members.bytes();
    linked.truncate(linked.len() - 1024);
    let mut header = whizbang_core::bundle::tar::header("files/link", 0, 0).unwrap();
    header[156] = b'2';
    header[157..157 + 11].copy_from_slice(b"/etc/passwd");
    header[148..156].copy_from_slice(b"        ");
    let sum: u32 = header.iter().map(|b| u32::from(*b)).sum();
    header[148..156].copy_from_slice(format!("{sum:06o}\0 ").as_bytes());
    linked.extend_from_slice(&header);
    linked.extend(std::iter::repeat_n(0u8, 1024));
    let generation = kitted.generation().number();
    for broken in [up.bytes(), absolute.bytes(), linked] {
        let refused = kitted.send_bytes("/api/bundles", "application/x-tar", &broken);
        assert_eq!(refused.status, 422, "{}", refused.text());
        assert!(
            refused
                .text()
                .contains("nothing was imported and nothing ran"),
            "{}",
            refused.text()
        );
        assert_eq!(kitted.generation().number(), generation);
        assert!(held(&kitted).is_empty());
    }
    // Nothing was written beside the store, and nothing named by the bundle anywhere.
    assert_eq!(files_beside(&beside, &root), before);
    assert!(!beside.join("escaped").exists());
    assert!(!root.join("escaped").exists());
}

#[test]
fn an_import_and_a_steps_draft_run_nothing_and_send_nothing() {
    let first = Kitted::new("bundles-quiet-made");
    let chain = chain_in(&first, 85);
    let bytes = bundled(&first, &[&chain.removal, &chain.check]);
    drop(first);
    let kitted = Kitted::new("bundles-quiet");
    let runs = || kitted.generation().runs().len();
    let (ran_before, sent_before) = (runs(), kitted.kit().requests());
    let spend_before = kitted.api("GET", "/api/spend", None).json();
    let digest = imported(&kitted, &bytes);
    // Opening each step gives a draft; nothing runs, nothing is sent to a backend, and
    // nothing is spent, until a person presses Run.
    let draft = opened(&kitted, &digest, 0, &[]);
    assert!(draft["values"].is_object(), "{draft}");
    let open = kitted.api("GET", "/api/runs?open=1", None).json();
    assert_eq!(open["runs"], json!([]), "{open}");
    assert_eq!(runs(), ran_before);
    assert_eq!(kitted.kit().requests(), sent_before);
    assert_eq!(kitted.api("GET", "/api/spend", None).json(), spend_before);
}

#[test]
fn a_bundle_the_playground_writes_holds_no_token_key_or_path() {
    let kitted = Kitted::new("bundles-secret");
    let chain = chain_in(&kitted, 86);
    let one = kitted.api("GET", &format!("/api/runs/{}/bundle", chain.removal), None);
    assert_eq!(one.status, 200, "{}", one.text());
    let both = bundled(&kitted, &[&chain.removal, &chain.check]);
    let root = kitted.root().display().to_string();
    let scratch = kitted.root().parent().unwrap().display().to_string();
    let token = kitted.token();
    // The config names a judge's key by its variable; neither it nor the config's file
    // travels.
    for bytes in [&one.body, &both] {
        for absent in [
            token.as_str(),
            "PLAYKIT_TEST_KEY",
            "key_env",
            "whizbang.toml",
            root.as_str(),
            scratch.as_str(),
            "Bearer",
        ] {
            let found = bytes
                .windows(absent.len())
                .any(|window| window == absent.as_bytes());
            assert!(!found, "the bundle holds {absent}");
        }
    }
}

#[test]
fn a_withheld_output_counts_toward_what_the_recorded_run_made() {
    use whizbang::play_bundles::{bind, recorded_outputs};
    use whizbang_core::bundle::{Role, Use, Withheld};
    let kitted = Kitted::new("bundles-withheld-count");
    let chain = chain_in(&kitted, 87);
    let bytes = bundled(&kitted, &[&chain.removal, &chain.check]);
    let manifest = whizbang_core::bundle::check(std::io::Cursor::new(&bytes))
        .unwrap()
        .manifest;
    let run = manifest.steps[0].run.clone();
    let port = manifest.steps[1]
        .inputs
        .iter()
        .find_map(|input| input.from.as_ref())
        .expect("step 2 takes step 1's output")
        .port
        .clone();
    assert_eq!(recorded_outputs(&manifest, &run, &port), 1);
    let at = |manifest: &whizbang_core::bundle::Manifest| {
        (manifest.artifacts.iter())
            .position(|file| {
                (file.of.iter())
                    .any(|used| used.run == run && used.role == Role::Output && used.port == port)
            })
            .unwrap()
    };
    let withheld = |place: u32, artifact| Withheld::Artifact {
        run: run.clone(),
        role: Role::Output,
        port: port.clone(),
        place,
        artifact,
        why: "its record names it, and the store no longer holds its file".to_owned(),
    };
    let two = || vec!["sha256:a".to_owned(), "sha256:b".to_owned()];

    // Three recorded, the third withheld: two carried are not the whole count, so a new
    // run that made two does not bind silently, and one that made three binds.
    let mut three = manifest.clone();
    let file = at(&three);
    let artifact = three.artifacts[file].artifact;
    three.artifacts[file].of.push(Use {
        run: run.clone(),
        role: Role::Output,
        port: port.clone(),
        place: 1,
    });
    three.withheld.push(withheld(2, artifact));
    assert_eq!(recorded_outputs(&three, &run, &port), 3);
    let why = bind(0, recorded_outputs(&three, &run, &port), &two()).unwrap_err();
    assert!(
        why.contains("made 2 outputs") && why.contains("the recorded run made 3"),
        "{why}"
    );
    let mut made = two();
    made.push("sha256:c".to_owned());
    assert_eq!(bind(2, 3, &made).unwrap(), "sha256:c");

    // The one output recorded, withheld: still one, so a new run that made one binds and
    // the chain does not stop falsely saying the recorded run made none.
    let mut one = manifest.clone();
    let file = at(&one);
    let artifact = one.artifacts[file].artifact;
    one.artifacts[file]
        .of
        .retain(|used| !(used.run == run && used.role == Role::Output && used.port == port));
    one.withheld.push(withheld(0, artifact));
    assert_eq!(recorded_outputs(&one, &run, &port), 1);
    assert_eq!(
        bind(
            0,
            recorded_outputs(&one, &run, &port),
            &["sha256:a".to_owned()]
        )
        .unwrap(),
        "sha256:a"
    );
    // Withheld and carried at the same place are counted once.
    let mut twice = manifest;
    let file = at(&twice);
    let artifact = twice.artifacts[file].artifact;
    twice.withheld.push(withheld(0, artifact));
    assert_eq!(recorded_outputs(&twice, &run, &port), 1);
}
