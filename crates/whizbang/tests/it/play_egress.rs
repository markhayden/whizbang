//! Where pictures go, approved and revoked from the playground (plan mU, task B0b; spec
//! section 12): the host over the kit's backends and a config of each test's own, in a
//! folder of its own. A confirmation changes only the recipient its review bound, a
//! stale one leaves the file as it is, and every other byte of the config stays.

use std::time::{Duration, Instant};

use serde_json::{Value as Json, json};

use crate::play::{Kitted, fresh_id, kit_config, request, send};

const FILL_CLASSES: &str = "classes = [\"source_images\", \"derived_images\"]";

fn bytes(kitted: &Kitted) -> String {
    std::fs::read_to_string(kitted.config_path()).unwrap()
}

/// The list's row a test picks out.
fn row(kitted: &Kitted, pick: impl Fn(&Json) -> bool) -> Json {
    let listed = kitted.api("GET", "/api/egress", None);
    assert_eq!(listed.status, 200, "{}", listed.text());
    let listed = listed.json();
    let rows = listed["recipients"].as_array().unwrap();
    rows.iter()
        .find(|row| pick(row))
        .unwrap_or_else(|| panic!("no such row: {listed}"))
        .clone()
}

fn at(origin: &'static str) -> impl Fn(&Json) -> bool {
    move |row: &Json| row["origin"] == origin
}

fn sent_by(capability: &'static str, backend: &'static str) -> impl Fn(&Json) -> bool {
    move |row: &Json| {
        row["senders"].as_array().is_some_and(|senders| {
            senders
                .iter()
                .any(|s| s["capability"] == capability && s["backend"] == backend)
        })
    }
}

fn review(kitted: &Kitted, key: &Json) -> Json {
    let reviewed = kitted.api(
        "POST",
        "/api/egress/review",
        Some(&json!({"recipient": key})),
    );
    assert_eq!(reviewed.status, 200, "{}", reviewed.text());
    reviewed.json()
}

fn confirm(kitted: &Kitted, route: &str, review: &Json) -> crate::play::Answer {
    let body = json!({"review": review["review"]});
    kitted.api("POST", &format!("/api/egress/{route}"), Some(&body))
}

fn classes_line(review: &Json) -> String {
    let names: Vec<String> = review["classes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|name| format!("\"{}\"", name.as_str().unwrap()))
        .collect();
    format!("classes = [{}]", names.join(", "))
}

fn recovery_of(kitted: &Kitted, saved: &Json) -> String {
    let name = saved["recovery"].as_str().unwrap();
    assert!(name.starts_with("whizbang.toml.replaced-"), "{saved}");
    std::fs::read_to_string(kitted.config_path().with_file_name(name)).unwrap()
}

/// The kit's config with the filler approved for its picture alone.
fn picture_only() -> String {
    kit_config("fill").replace(FILL_CLASSES, "classes = [\"source_images\"]   # mine")
}

#[test]
fn approve_writes_only_the_reviewed_recipients_classes_and_keeps_every_other_byte() {
    let before = picture_only();
    let kitted = Kitted::configured("egress-approve", &before);
    let arguments = json!({"image": kitted.picture(40), "prompt": "the hose"});
    assert_eq!(kitted.prepare("remove_prompt", &arguments)["ready"], false);
    let fill = row(&kitted, at("https://fill.example.org"));
    assert_eq!(fill["approved"], json!(["source_images"]), "{fill}");
    assert_eq!(fill["table"]["name"], "fill");
    let reviewed = review(&kitted, &fill["key"]);
    assert_eq!(
        reviewed["classes"],
        json!(["source_images", "derived_images", "prompts"]),
        "{reviewed}"
    );
    assert_eq!(reviewed["recipient"]["origin"], "https://fill.example.org");
    let saved = confirm(&kitted, "approve", &reviewed);
    assert_eq!(saved.status, 200, "{}", saved.text());
    let saved = saved.json();
    assert_eq!(saved["saved"], "approved");
    assert!(
        saved["said"]
            .as_str()
            .unwrap()
            .contains(saved["recovery"].as_str().unwrap())
    );
    // One line changed, its comment kept; the old file kept whole beside it.
    let line = classes_line(&reviewed);
    assert_eq!(
        bytes(&kitted),
        before.replace(
            "classes = [\"source_images\"]   # mine",
            &format!("{line}   # mine")
        )
    );
    assert_eq!(recovery_of(&kitted, &saved), before);
    assert_eq!(kitted.prepare("remove_prompt", &arguments)["ready"], true);
}

#[test]
fn approving_a_recipient_with_new_upstreams_replaces_its_entry_and_shows_both_lists() {
    let before = kit_config("fill")
        .replace(
            "url = \"https://fill.example.org/v1\"\n",
            "url = \"https://fill.example.org/v1\"\n\n[backends.fill.settings]\n\
             forwards = \"https://up-a.example.org,https://up-b.example.org\"\n",
        )
        .replace(
            "origin = \"https://fill.example.org\"\n",
            "origin = \"https://fill.example.org\"\nupstreams = [\"https://up-a.example.org\"]\n",
        );
    let kitted = Kitted::configured("egress-upstreams", &before);
    // The table's recipient and the backend's are two rows: one more upstream is another
    // recipient.
    let declared = row(&kitted, sent_by("fill", "default"));
    assert_eq!(
        declared["upstreams"],
        json!(["https://up-a.example.org", "https://up-b.example.org"])
    );
    assert_eq!(declared["approved"], json!([]), "{declared}");
    let reviewed = review(&kitted, &declared["key"]);
    assert_eq!(reviewed["replaces_upstreams"], true, "{reviewed}");
    assert_eq!(
        reviewed["table"]["upstreams"],
        json!(["https://up-a.example.org"])
    );
    assert_eq!(reviewed["recipient"]["upstreams"], declared["upstreams"]);
    let saved = confirm(&kitted, "approve", &reviewed);
    assert_eq!(saved.status, 200, "{}", saved.text());
    // The one table, its upstreams and classes lines replaced; no second table.
    assert_eq!(
        bytes(&kitted),
        before
            .replace(
                "upstreams = [\"https://up-a.example.org\"]",
                "upstreams = [\"https://up-a.example.org\", \"https://up-b.example.org\"]"
            )
            .replacen(FILL_CLASSES, &classes_line(&reviewed), 1)
    );
    assert_eq!(bytes(&kitted).matches("[egress.recipients.").count(), 3);
}

/// Two judges at one origin, under two accounts whose first four characters are alike,
/// each with a table of its own.
fn two_accounts() -> String {
    let kind = whizbang_testkit::playkit::KIND;
    let mut text = kit_config("fill");
    for n in 1..=2 {
        text.push_str(&format!(
            "\n[backends.judge.alpha-{n}]\nkind = \"{kind}\"\nmodel = \"alpha-{n}\"\n\
             url = \"https://accounts.example.org/v1\"\n\n[backends.judge.alpha-{n}.settings]\n\
             account = \"acct-alpha-{n}\"\n"
        ));
    }
    text.push_str(
        "\n[egress.recipients.alpha-1]\norigin = \"https://accounts.example.org\"\n\
         account = \"acct-alpha-1\"\nclasses = []\n\n\
         [egress.recipients.alpha-2]\norigin = \"https://accounts.example.org\"\n\
         account = \"acct-alpha-2\"\nclasses = [\"prompts\"]\n",
    );
    text
}

#[test]
fn two_accounts_sharing_their_first_four_characters_are_approved_and_revoked_apart() {
    let before = two_accounts();
    let kitted = Kitted::configured("egress-accounts", &before);
    let one = row(&kitted, sent_by("judge", "alpha-1"));
    let two = row(&kitted, sent_by("judge", "alpha-2"));
    // Shown alike, keyed apart; the whole account is never shown.
    assert_eq!(one["account"], "acct...");
    assert_eq!(two["account"], "acct...");
    assert_ne!(one["key"], two["key"]);
    assert!(
        !kitted
            .api("GET", "/api/egress", None)
            .text()
            .contains("acct-alpha")
    );
    let reviewed = review(&kitted, &one["key"]);
    assert_eq!(reviewed["table"]["name"], "alpha-1");
    assert_eq!(confirm(&kitted, "approve", &reviewed).status, 200);
    let approved = before.replacen(
        "account = \"acct-alpha-1\"\nclasses = []",
        &format!("account = \"acct-alpha-1\"\n{}", classes_line(&reviewed)),
        1,
    );
    assert_eq!(bytes(&kitted), approved);
    let reviewed = review(&kitted, &row(&kitted, sent_by("judge", "alpha-2"))["key"]);
    assert_eq!(reviewed["table"]["name"], "alpha-2");
    assert_eq!(confirm(&kitted, "revoke", &reviewed).status, 200);
    assert_eq!(
        bytes(&kitted),
        approved.replace(
            "account = \"acct-alpha-2\"\nclasses = [\"prompts\"]",
            "account = \"acct-alpha-2\"\nclasses = []"
        )
    );
}

#[test]
fn a_review_id_is_served_once_expires_and_cannot_be_made_from_page_text() {
    let before = picture_only();
    let kitted = Kitted::configured("egress-once", &before);
    let fill = row(&kitted, at("https://fill.example.org"));
    // A key the page makes up, an account or an origin as text, a field the route does
    // not take: no review.
    let key = fill["key"].as_str().unwrap();
    let revision = key.split_once('@').unwrap().1;
    for forged in [
        json!({"recipient": format!("7@{revision}")}),
        json!({"recipient": format!("0@sha256:{}", "0".repeat(64))}),
        json!({"recipient": "https://fill.example.org"}),
        json!({"recipient": "acct-alpha-1"}),
    ] {
        let refused = kitted.api("POST", "/api/egress/review", Some(&forged));
        assert_eq!(refused.status, 409, "{forged}: {}", refused.text());
    }
    let extra = json!({"recipient": key, "origin": "https://elsewhere.example.org"});
    assert_eq!(
        kitted
            .api("POST", "/api/egress/review", Some(&extra))
            .status,
        400
    );
    let reviewed = review(&kitted, &fill["key"]);
    // A confirmation carries the id alone: classes the page sends are refused.
    let more = json!({"review": reviewed["review"], "classes": ["evidence"]});
    assert_eq!(
        kitted
            .api("POST", "/api/egress/approve", Some(&more))
            .status,
        400
    );
    let made_up = json!({"review": "0123456789abcdef0123456789abcdef"});
    assert_eq!(
        kitted
            .api("POST", "/api/egress/approve", Some(&made_up))
            .status,
        409
    );
    assert_eq!(bytes(&kitted), before);
    // Served once: the second use is refused, whichever route.
    assert_eq!(confirm(&kitted, "approve", &reviewed).status, 200);
    let after = bytes(&kitted);
    assert_eq!(confirm(&kitted, "revoke", &reviewed).status, 409);
    assert_eq!(bytes(&kitted), after);
    // A review past its life is refused, and nothing is written.
    let expiring = Kitted::reviewing("egress-expired", &before, Some(Duration::ZERO));
    let reviewed = review(
        &expiring,
        &row(&expiring, at("https://fill.example.org"))["key"],
    );
    let refused = confirm(&expiring, "approve", &reviewed);
    assert_eq!(refused.status, 409, "{}", refused.text());
    assert_eq!(bytes(&expiring), before);
}

/// The filler's recipient revoked, as the page does it.
fn revoke_fill(kitted: &Kitted) -> Json {
    let reviewed = review(kitted, &row(kitted, at("https://fill.example.org"))["key"]);
    let revoked = confirm(kitted, "revoke", &reviewed);
    assert_eq!(revoked.status, 200, "{}", revoked.text());
    revoked.json()
}

#[test]
fn revoke_writes_an_empty_class_list_and_a_preparation_made_before_it_is_refused_at_run() {
    let before = kit_config("fill");
    let kitted = Kitted::configured("egress-revoke", &before);
    let arguments = json!({"image": kitted.picture(41), "prompt": "the hose"});
    let prepared = kitted.prepare("remove_prompt", &arguments);
    assert_eq!(prepared["ready"], true, "{prepared}");
    let revoked = revoke_fill(&kitted);
    assert_eq!(revoked["saved"], "revoked");
    assert_eq!(revoked["classes"], json!([]));
    assert_eq!(
        bytes(&kitted),
        before.replacen(FILL_CLASSES, "classes = []", 1)
    );
    let started = kitted.begin(
        "remove_prompt",
        &arguments,
        &prepared["handle"],
        &fresh_id(),
    );
    assert_eq!(started.status, 409, "{}", started.text());
    assert_eq!(kitted.kit().requests(), 0);
    let again = kitted.prepare("remove_prompt", &arguments);
    assert_eq!(again["ready"], false);
    assert_eq!(again["missing"][0]["kind"], "not_approved", "{again}");
}

#[test]
fn a_run_admitted_before_a_revoke_finishes_under_its_own_snapshot() {
    let kitted = Kitted::configured("egress-going", &kit_config("fill"));
    let arguments = json!({"image": kitted.picture(42), "prompt": "the hose"});
    let prepared = kitted.prepare("remove_prompt", &arguments);
    kitted.kit().set("hold").unwrap();
    let started = kitted.begin(
        "remove_prompt",
        &arguments,
        &prepared["handle"],
        &fresh_id(),
    );
    assert_eq!(started.status, 201, "{}", started.text());
    let run = started.json()["run"].as_str().unwrap().to_owned();
    // The run's first request has arrived and is held.
    let limit = Instant::now() + Duration::from_secs(20);
    while kitted.kit().requests() == 0 {
        assert!(Instant::now() < limit, "the run never asked");
        std::thread::sleep(Duration::from_millis(5));
    }
    let revoked = revoke_fill(&kitted);
    let going: Vec<&str> = revoked["runs_going"]
        .as_array()
        .unwrap()
        .iter()
        .map(|going| going["run"].as_str().unwrap())
        .collect();
    assert_eq!(going, [run.as_str()], "{revoked}");
    kitted.kit().set("release").unwrap();
    let ended = kitted.until_ended(&run);
    assert_eq!(ended["outcome"], "completed", "{ended}");
}

#[test]
fn a_run_admitted_after_a_revoke_is_refused_before_anything_is_sent() {
    let kitted = Kitted::configured("egress-after", &kit_config("fill"));
    revoke_fill(&kitted);
    let arguments = json!({"image": kitted.picture(43), "prompt": "the hose"});
    let prepared = kitted.prepare("remove_prompt", &arguments);
    assert_eq!(prepared["ready"], false, "{prepared}");
    assert_eq!(prepared["handle"], Json::Null);
    assert_eq!(prepared["missing"][0]["kind"], "not_approved", "{prepared}");
    // Without a handle, the host refuses it as one that runs only under a preparation,
    // before the engine's admission, which would refuse it too (task B0g).
    let started = kitted.begin("remove_prompt", &arguments, &Json::Null, &fresh_id());
    assert_eq!(started.status, 409, "{}", started.text());
    assert!(
        started
            .text()
            .contains("runs only under the preparation it was shown"),
        "{}",
        started.text()
    );
    assert_eq!(kitted.kit().requests(), 0);
}

#[test]
fn an_upstream_added_after_review_is_refused_409_and_a_fresh_review_replaces_the_entrys_upstreams()
{
    let forwards = |to: &str| {
        kit_config("fill")
            .replace(
                "url = \"https://fill.example.org/v1\"\n",
                &format!(
                    "url = \"https://fill.example.org/v1\"\n\n[backends.fill.settings]\nforwards = \"{to}\"\n"
                ),
            )
            .replace(
                "origin = \"https://fill.example.org\"\n",
                "origin = \"https://fill.example.org\"\nupstreams = [\"https://up-a.example.org\"]\n",
            )
    };
    let kitted = Kitted::configured("egress-added", &forwards("https://up-a.example.org"));
    let reviewed = review(&kitted, &row(&kitted, sent_by("fill", "default"))["key"]);
    assert_eq!(reviewed["replaces_upstreams"], false);
    // The backend gains an upstream after the review: another recipient.
    let added = forwards("https://up-a.example.org,https://up-b.example.org");
    std::fs::write(kitted.config_path(), &added).unwrap();
    let refused = confirm(&kitted, "approve", &reviewed);
    assert_eq!(refused.status, 409, "{}", refused.text());
    assert!(
        refused.text().contains("another recipient"),
        "{}",
        refused.text()
    );
    assert_eq!(bytes(&kitted), added);
    let fresh = review(&kitted, &row(&kitted, sent_by("fill", "default"))["key"]);
    assert_eq!(fresh["replaces_upstreams"], true, "{fresh}");
    assert_eq!(confirm(&kitted, "approve", &fresh).status, 200);
    assert_eq!(
        bytes(&kitted),
        added
            .replace(
                "upstreams = [\"https://up-a.example.org\"]",
                "upstreams = [\"https://up-a.example.org\", \"https://up-b.example.org\"]"
            )
            .replacen(FILL_CLASSES, &classes_line(&fresh), 1)
    );
}

#[test]
fn a_config_changed_while_the_dialog_is_open_is_refused_409() {
    let before = picture_only();
    let kitted = Kitted::configured("egress-changed", &before);
    let reviewed = review(
        &kitted,
        &row(&kitted, at("https://fill.example.org"))["key"],
    );
    // Another program saves while the dialog is open, as the fixture's `touch-config`.
    let touched = format!("{before}# touched by another program\n");
    std::fs::write(kitted.config_path(), &touched).unwrap();
    let refused = confirm(&kitted, "approve", &reviewed);
    assert_eq!(refused.status, 409, "{}", refused.text());
    assert!(
        refused.text().contains("review again"),
        "{}",
        refused.text()
    );
    assert_eq!(bytes(&kitted), touched);
}

#[test]
fn without_the_token_or_from_another_origin_nothing_is_written() {
    let before = picture_only();
    let kitted = Kitted::configured("egress-guard", &before);
    let reviewed = review(
        &kitted,
        &row(&kitted, at("https://fill.example.org"))["key"],
    );
    let body = json!({"review": reviewed["review"]});
    let ours = format!("http://127.0.0.1:{}", kitted.address().port());
    let address = kitted.address();
    for path in [
        "/api/egress/approve",
        "/api/egress/revoke",
        "/api/egress/review",
    ] {
        let wrong = "0".repeat(64);
        let tokenless = send(
            address,
            &request(address, &wrong, "POST", path, Some(&ours), Some(&body)),
        );
        assert_eq!(tokenless.status, 401, "{path}: {}", tokenless.text());
        let token = kitted.token();
        let foreign = Some("https://elsewhere.example.org");
        let foreign = send(
            address,
            &request(address, &token, "POST", path, foreign, Some(&body)),
        );
        assert_eq!(foreign.status, 403, "{path}: {}", foreign.text());
    }
    let listed = send(
        address,
        &request(address, "", "GET", "/api/egress", None, None),
    );
    assert_eq!(listed.status, 401);
    assert_eq!(bytes(&kitted), before);
    // The review was never reached, so it still serves.
    assert_eq!(confirm(&kitted, "approve", &reviewed).status, 200);
}
