//! `play_calls::…`: a run's calls in five forms (plan mU, task B5b; D-05), through the
//! host's route `GET /api/runs/{id}/calls`. The sequence's tests run the host in process
//! over the binary's wiring and the test kit's `playkit` backends (`play::Kitted`), which
//! has no command line of a run; the command line's own tests start `whizbang play`
//! itself, over actions that need no backend, and run its form in a shell.

use std::path::Path;
use std::sync::Arc;

use serde_json::{Value as Json, json};
use whizbang_core::contract::RunRecord;
use whizbang_core::store::Reader;
use whizbang_core::store::fs::RealFs;
use whizbang_testkit::scratch::Scratch;

use crate::play::{Kitted, Played, play, png, request, send};
use crate::play_chain::{as_the_page_sends, chain_in, ran};

/// The forms by name, in the page's order.
const FORMS: [&str; 5] = ["cli", "python", "typescript", "curl", "mcp"];

fn calls(kitted: &Kitted, run: &str) -> Json {
    let answer = kitted.api("GET", &format!("/api/runs/{run}/calls"), None);
    assert_eq!(answer.status, 200, "{}", answer.text());
    answer.json()
}

fn record(kitted: &Kitted, run: &str) -> Json {
    let answer = kitted.api("GET", &format!("/api/runs/{run}/record"), None);
    assert_eq!(answer.status, 200, "{}", answer.text());
    answer.json()
}

/// The text of one form, which must be said.
fn form<'a>(said: &'a Json, name: &str) -> &'a str {
    let one = (said["forms"].as_array().unwrap().iter())
        .find(|form| form["form"] == name)
        .unwrap_or_else(|| panic!("no form {name}: {said}"));
    one["text"]
        .as_str()
        .unwrap_or_else(|| panic!("the form {name} is not said: {one}"))
}

/// The runs of the sequence, in order.
fn runs_of(said: &Json) -> Vec<String> {
    (said["calls"].as_array().unwrap().iter())
        .map(|call| call["run"].as_str().unwrap().to_owned())
        .collect()
}

/// An input of a call of the sequence, by its index from 1 and its port.
fn input<'a>(said: &'a Json, call: usize, port: &str) -> &'a Json {
    (said["calls"][call - 1]["inputs"].as_array().unwrap().iter())
        .find(|input| input["port"] == port)
        .unwrap_or_else(|| panic!("call {call} takes no {port}: {said}"))
}

/// A removal of a picture by its phrase, to its end.
fn removal(kitted: &Kitted, picture: &str) -> String {
    ran(
        kitted,
        "remove_prompt",
        &json!({"image": picture, "prompt": "the hose"}),
    )
}

/// The check of an edit a removal's record offers, as the page sends it, its job taken
/// from that removal.
fn check_of(kitted: &Kitted, removal: &str) -> String {
    let said = record(kitted, removal);
    let check = (said["send_to"].as_array().unwrap().iter())
        .find(|target| target["task"] == "source-fidelity")
        .unwrap()
        .clone();
    let mut sent = as_the_page_sends(&check);
    let sent_map = sent.as_object_mut().unwrap();
    sent_map.remove("brief");
    sent_map.insert("job_of".to_owned(), json!(removal));
    ran(kitted, "source-fidelity", &sent)
}

#[test]
fn a_runs_sequence_follows_its_recorded_links_in_order() {
    let kitted = Kitted::new("calls-links");
    let picture = kitted.picture(110);
    kitted.kit().set("fail-at-fill").unwrap();
    let failed = removal(&kitted, &picture);
    kitted.kit().set("reset").unwrap();
    // The continue its record offers, started as the page starts it.
    let draft = record(&kitted, &failed)["continue"].clone();
    let arguments = as_the_page_sends(&draft);
    let prepared = kitted.prepare("remove_prompt", &arguments);
    let body = json!({"action": "remove_prompt", "arguments": arguments,
                      "handle": prepared["handle"], "request_id": crate::play::fresh_id(),
                      "continues": draft["continues"]});
    let started = kitted.api("POST", "/api/runs", Some(&body));
    assert_eq!(started.status, 201, "{}", started.text());
    let continued = started.json()["run"].as_str().unwrap().to_owned();
    kitted.until_ended(&continued);
    let check = check_of(&kitted, &continued);
    let said = calls(&kitted, &check);
    // The failed run, the run that continued it, the check that took its job from that.
    assert_eq!(
        runs_of(&said),
        [failed.as_str(), continued.as_str(), check.as_str()],
        "{said}"
    );
    assert_eq!(
        said["calls"][0]["before"],
        json!({"call": 2, "link": "continued"})
    );
    assert_eq!(
        said["calls"][1]["before"],
        json!({"call": 3, "link": "job_of"})
    );
    assert!(said["calls"][2]["before"].is_null());
    // The picture is given, one placeholder, the same in every call that takes it; the
    // check's candidate is the continuation's output, and what the failed run's steps
    // made is said by its identity, made inside it.
    assert_eq!(said["placeholders"].as_array().unwrap().len(), 1, "{said}");
    assert_eq!(said["placeholders"][0]["id"], picture.as_str());
    assert_eq!(said["several"], false);
    let given = json!({"placeholder": "IMAGE"});
    assert_eq!(input(&said, 1, "image")["from"], given);
    assert_eq!(input(&said, 2, "image")["from"], given);
    let from_mask = (said["calls"][1]["inputs"].as_array().unwrap().iter())
        .find(|i| i["port"].as_str().unwrap().starts_with("from_"))
        .unwrap();
    assert_eq!(from_mask["from"], json!({"call": 1, "inside": true}));
    let images = said["calls"][2]["inputs"].as_array().unwrap();
    assert!(images.iter().any(|i| i["from"] == given), "{said}");
    assert!(
        images
            .iter()
            .any(|i| i["from"] == json!({"call": 2, "port": "image"})),
        "{said}"
    );
    // The forms say the same calls in the same order.
    let python = form(&said, "python");
    let at = |text: &str| {
        python
            .find(text)
            .unwrap_or_else(|| panic!("{text}: {python}"))
    };
    assert!(at("call_1 = call(\"remove_prompt\"") < at("call_2 = call(\"remove_prompt\""));
    assert!(at("call_2 = call(\"remove_prompt\"") < at("call_3 = call(\"source-fidelity\""));
    assert!(python.contains("output(call_2, \"image\")"), "{python}");
    let typescript = form(&said, "typescript");
    assert!(typescript.contains("const call3 = await call(\"source-fidelity\""));
    assert!(form(&said, "curl").contains("CALL_3=$(call 'source-fidelity'"));
    let messages: Json = serde_json::from_str(form(&said, "mcp")).unwrap();
    let names: Vec<&str> = (messages.as_array().unwrap().iter())
        .map(|m| m["params"]["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["remove_prompt", "remove_prompt", "source-fidelity"]);
    // The in-process host has no command line, and says so in place of the form.
    let cli = &said["forms"][0];
    assert_eq!(cli["form"], "cli");
    assert!(cli["text"].is_null() && cli["why"].is_string(), "{cli}");
    // The same answer each time.
    assert_eq!(calls(&kitted, &check), said);
}

#[test]
fn an_identity_made_by_two_runs_is_a_placeholder_not_a_guess() {
    let kitted = Kitted::new("calls-several");
    let picture = kitted.picture(111);
    let one = removal(&kitted, &picture);
    let two = removal(&kitted, &picture);
    let mask = |run: &str| {
        (record(&kitted, run)["outputs"].as_array().unwrap().iter())
            .find(|o| o["port"] == "mask")
            .unwrap()["id"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    assert_eq!(mask(&one), mask(&two));
    let grown = ran(&kitted, "grow", &json!({"mask": mask(&two), "px": 2.0}));
    let said = calls(&kitted, &grown);
    assert_eq!(runs_of(&said), [grown.as_str()], "{said}");
    assert_eq!(said["several"], true);
    assert_eq!(said["placeholders"][0]["several"], true);
    assert_eq!(
        input(&said, 1, "mask")["from"],
        json!({"placeholder": "MASK"})
    );
    assert!(form(&said, "python").contains("could come from more than one run"));
    assert_eq!(calls(&kitted, &grown), said);
    // A mask one run alone made is linked to that run.
    let other = removal(&kitted, &kitted.picture(112));
    let grown = ran(&kitted, "grow", &json!({"mask": mask(&other), "px": 2.0}));
    let said = calls(&kitted, &grown);
    assert_eq!(runs_of(&said), [other.as_str(), grown.as_str()], "{said}");
    assert_eq!(
        said["calls"][0]["before"],
        json!({"call": 2, "link": "made"})
    );
    assert_eq!(
        input(&said, 2, "mask")["from"],
        json!({"call": 1, "port": "mask"})
    );
    assert_eq!(said["several"], false);
}

#[test]
fn a_check_from_one_of_two_identical_removals_follows_its_recorded_job_of_after_a_reopen() {
    let kitted = Kitted::new("calls-two-removals");
    let picture = kitted.picture(113);
    let one = removal(&kitted, &picture);
    let two = removal(&kitted, &picture);
    assert_eq!(
        record(&kitted, &one)["outputs"],
        record(&kitted, &two)["outputs"]
    );
    let check = check_of(&kitted, &two);
    let kitted = kitted.restarted_after(|_| ());
    let said = calls(&kitted, &check);
    assert_eq!(runs_of(&said), [two.as_str(), check.as_str()], "{said}");
    assert_eq!(
        said["calls"][0]["before"],
        json!({"call": 2, "link": "job_of"})
    );
    let images = said["calls"][1]["inputs"].as_array().unwrap();
    assert!(
        images
            .iter()
            .any(|i| i["from"] == json!({"call": 1, "port": "image"})),
        "{said}"
    );
    assert!(!said.to_string().contains(&one), "{said}");
    assert_eq!(said["several"], false);
}

#[test]
fn a_check_from_an_example_starts_its_sequence_at_the_check_with_the_job_given() {
    let kitted = Kitted::new("calls-example");
    let chain = chain_in(&kitted, 114);
    let body = json!({"run": chain.check, "name": "The cup, checked", "notes": ""});
    let saved = kitted.api("POST", "/api/examples", Some(&body));
    assert_eq!(saved.status, 201, "{}", saved.text());
    let id = saved.json()["id"].as_str().unwrap().to_owned();
    let opened = kitted.api("POST", &format!("/api/examples/{id}/open"), None);
    assert_eq!(opened.status, 200, "{}", opened.text());
    let draft = opened.json();
    assert_eq!(draft["job_of"], json!({"example": id}), "{draft}");
    let check = ran(&kitted, "source-fidelity", &as_the_page_sends(&draft));
    assert_eq!(record(&kitted, &check)["job_of"]["example"], id.as_str());
    let said = calls(&kitted, &check);
    // The removal is still in the store, and alone made the candidate: still, no run is
    // put before a check whose job came from an example.
    assert_eq!(runs_of(&said), [check.as_str()], "{said}");
    assert!(!said.to_string().contains(&chain.removal), "{said}");
    let images = said["calls"][0]["inputs"].as_array().unwrap();
    assert!(
        images.iter().all(|i| i["from"]["placeholder"].is_string()),
        "{said}"
    );
    assert!(images.iter().any(|i| i["id"] == chain.removed.as_str()));
    // The job is given whole, as the check's record holds it.
    let job = (record(&kitted, &check)["arguments"]
        .as_array()
        .unwrap()
        .iter())
    .find(|a| a["name"] == "job")
    .unwrap()["value"]
        .clone();
    let messages: Json = serde_json::from_str(form(&said, "mcp")).unwrap();
    assert_eq!(messages[0]["params"]["arguments"]["job"], job);
}

// --- the command line, with the shipped binary -------------------------------------------

/// `whizbang play` over a store, and what it runs: actions that need no backend.
struct Shipped {
    played: Played,
    origin: String,
}

impl Shipped {
    fn new(root: &Path, more: &[&str]) -> Shipped {
        let played = play(root, more);
        let origin = format!("http://127.0.0.1:{}", played.address().port());
        Shipped { played, origin }
    }

    fn post(&self, path: &str, body: &Json) -> crate::play::Answer {
        let address = self.played.address();
        let token = &self.played.token;
        send(
            address,
            &request(address, token, "POST", path, Some(&self.origin), Some(body)),
        )
    }

    fn picture(&self, shade: u8) -> String {
        let address = self.played.address();
        let bytes = png(40, 30, shade);
        let mut head = format!(
            "POST /api/pictures?name=box.png HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\
             Authorization: Bearer {token}\r\nOrigin: {origin}\r\n\
             Content-Type: image/png\r\nContent-Length: {}\r\n\r\n",
            bytes.len(),
            port = address.port(),
            token = self.played.token,
            origin = self.origin,
        )
        .into_bytes();
        head.extend_from_slice(&bytes);
        let sent = send(address, &head);
        assert_eq!(sent.status, 201, "{}", sent.text());
        sent.json()["id"].as_str().unwrap().to_owned()
    }

    fn ran(&self, action: &str, arguments: &Json) -> String {
        let prepared = self.post(
            "/api/prepare",
            &json!({"action": action, "arguments": arguments}),
        );
        assert_eq!(prepared.status, 200, "{}", prepared.text());
        let started = self.post(
            "/api/runs",
            &json!({"action": action, "arguments": arguments,
                    "handle": prepared.json()["handle"], "request_id": crate::play::fresh_id()}),
        );
        assert_eq!(started.status, 201, "{}", started.text());
        let run = started.json()["run"].as_str().unwrap().to_owned();
        for _ in 0..2000 {
            let polled = self.played.api("GET", &format!("/api/runs/{run}?after=0"));
            if polled.json()["state"] == "ended" {
                return run;
            }
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        panic!("the run never ended");
    }

    /// A box's mask of a new picture, then its mask grown: the grow's run, and its calls.
    fn grown(&self) -> (String, Json) {
        let picture = self.picture(9);
        let boxed = self.ran("mask_rect", &json!({"image": picture, "box": "3 4 20 25"}));
        let record = self
            .played
            .api("GET", &format!("/api/runs/{boxed}/record"))
            .json();
        let mask = (record["outputs"].as_array().unwrap().iter())
            .find(|o| o["type"] == "mask")
            .unwrap()["id"]
            .as_str()
            .unwrap()
            .to_owned();
        let grown = self.ran("grow", &json!({"mask": mask, "px": 2.0}));
        let said = self.played.api("GET", &format!("/api/runs/{grown}/calls"));
        assert_eq!(said.status, 200, "{}", said.text());
        (grown, said.json())
    }
}

/// The record of the run `run` in the store at `root`.
fn stored(root: &Path, run: &str) -> RunRecord {
    let reader = Reader::open(root, Arc::new(RealFs)).unwrap();
    let generation = reader.snapshot().unwrap();
    whizbang_core::contract::record::stored(&generation, run, |e| reader.read(e))
        .unwrap()
        .unwrap()
}

/// One start of `whizbang play` for both of the plan's cases of the command line, which
/// each started one before (the review of B5b's pull request): the forms hold no path,
/// key or token, and the command line, run in a shell, makes the same calls.
#[test]
fn each_form_holds_no_path_key_or_token_and_the_cli_form_makes_the_same_call_in_a_shell() {
    let scratch = Scratch::new("calls-private");
    let root = scratch.path().join("store");
    let config = scratch.path().join("whizbang.toml");
    let env_file = scratch.path().join("whizbang.env");
    let secret = "calls-test-secret-4f1d9e2b7a6c3058";
    std::fs::write(
        &config,
        "[backends.fill]\nkind = \"service\"\nprovider = \"fal\"\nmodel = \"bria-eraser\"\n\
         key_env = \"FAL_KEY\"\n\n[egress.recipients.fal]\norigin = \"https://fal.run\"\n\
         classes = [\"source_images\", \"derived_images\"]\n",
    )
    .unwrap();
    std::fs::write(&env_file, format!("FAL_KEY={secret}\n")).unwrap();
    let shipped = Shipped::new(
        &root,
        &[
            "--config",
            config.to_str().unwrap(),
            "--env-file",
            env_file.to_str().unwrap(),
        ],
    );
    let (grown, said) = shipped.grown();
    let token = shipped.played.token.clone();
    let (code, _, err) = shipped.played.ended();
    assert_eq!(code, Some(0), "{err}");
    let scratch_path = scratch.path().to_string_lossy().into_owned();
    let home = std::path::absolute(scratch.path()).unwrap();
    for name in FORMS {
        let text = form(&said, name);
        for private in [
            scratch_path.as_str(),
            &home.to_string_lossy(),
            root.to_str().unwrap(),
            config.to_str().unwrap(),
            env_file.to_str().unwrap(),
            "whizbang.toml",
            "whizbang.env",
            secret,
            token.as_str(),
            "/Users/",
            "/home/",
            "/private/",
            "/var/folders",
            "/tmp/",
        ] {
            assert!(!text.contains(private), "{name} holds {private}: {text}");
        }
    }
    // Each file and the token by a variable.
    let cli = form(&said, "cli");
    for variable in [
        "\"$WHIZBANG_STORE\"",
        "\"$WHIZBANG_CONFIG\"",
        "\"$WHIZBANG_ENV_FILE\"",
    ] {
        assert!(cli.contains(variable), "{cli}");
    }
    assert!(form(&said, "python").contains("os.environ[\"WHIZBANG_TOKEN\"]"));
    assert!(form(&said, "typescript").contains("process.env.WHIZBANG_TOKEN"));
    assert!(form(&said, "curl").contains("Bearer $WHIZBANG_TOKEN"));
    // The command line as the page shows it, run by a shell once the host has quit:
    // `whizbang` is the shipped binary, and the files are the variables the form names.
    let ran = runs_of(&said);
    assert_eq!(ran.len(), 2, "{said}");
    let script: String = cli
        .lines()
        .map(|line| match line.strip_prefix("whizbang ") {
            Some(rest) => format!("\"$WHIZBANG\" {rest}\n"),
            None => format!("{line}\n"),
        })
        .collect();
    let mut shell = crate::models::binary().under_shell(&format!("set -e\n{script}"));
    shell
        .env("WHIZBANG_STORE", &root)
        .env("WHIZBANG_CONFIG", &config)
        .env("WHIZBANG_ENV_FILE", &env_file);
    let out = shell.output().unwrap();
    let printed = String::from_utf8(out.stdout).unwrap();
    assert!(
        out.status.success(),
        "{cli}\n{printed}\n{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let again: Vec<String> = (printed.lines())
        .filter_map(|line| {
            Some(
                line.strip_prefix("run ")?
                    .split_whitespace()
                    .next()?
                    .to_owned(),
            )
        })
        .collect();
    assert_eq!(again.len(), 2, "{printed}");
    // Each made the same call as the run of the same place in the sequence.
    for (first, second) in ran.iter().zip(&again) {
        let (first, second) = (stored(&root, first), stored(&root, second));
        assert_ne!(first.identity().run, second.identity().run);
        assert_eq!(first.asked().action, second.asked().action);
        assert_eq!(first.asked().arguments, second.asked().arguments);
        assert_eq!(first.asked().settings, second.asked().settings);
        assert_eq!(first.asked().config, second.asked().config);
        assert_eq!(first.inputs(), second.inputs());
    }
    assert_eq!(ran[1], grown);
}
