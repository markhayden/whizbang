//! `play_resume::…`: continuing a recipe's run from a stop, a failure or a cancellation
//! (plan mU, task B0c; D-02), and the record's provenance, `continued` and a check's
//! `job_of` (`run/9`), through the host's routes. The host runs in process over the
//! binary's wiring and the test kit's `playkit` backends (`play::Kitted`), whose script
//! holds or fails a fill (`hold-fill`, `fail-at-fill`).

use std::sync::Arc;

use serde_json::{Value as Json, json};
use whizbang::wiring::{self, Make};
use whizbang_core::contract::RunRecord;
use whizbang_core::store::Reader;
use whizbang_core::store::fs::RealFs;
use whizbang_testkit::scratch::Scratch;

use crate::play::{Kitted, fresh_id, kit_config};
use crate::play_chain::{as_the_page_sends, chain_in, ran};

/// The record of a run, as the store holds it.
fn stored(kitted: &Kitted, run: &str) -> RunRecord {
    let reader = Reader::open(&kitted.root(), Arc::new(RealFs)).unwrap();
    let generation = reader.snapshot().unwrap();
    whizbang_core::contract::record::stored(&generation, run, |e| reader.read(e))
        .unwrap()
        .unwrap()
}

/// The ids of the recipe's steps a run ran, in order.
fn steps_ran(kitted: &Kitted, run: &str) -> Vec<String> {
    (stored(kitted, run).steps().iter())
        .filter_map(|step| Some(step.recipe()?.id.clone()))
        .collect()
}

/// What the step `step` of the run `run` made at its port `port`.
fn made_by(kitted: &Kitted, run: &str, step: &str, port: &str) -> String {
    let record = stored(kitted, run);
    let child = (record.steps().iter())
        .find(|s| s.recipe().is_some_and(|r| r.id == step))
        .unwrap();
    let made = stored(kitted, child.run());
    let output = made.outputs().iter().find(|o| o.port == port).unwrap();
    output.artifact.to_string()
}

fn record(kitted: &Kitted, run: &str) -> Json {
    let answer = kitted.api("GET", &format!("/api/runs/{run}/record"), None);
    assert_eq!(answer.status, 200, "{}", answer.text());
    answer.json()
}

/// Starts a call, prepared first, and answers the host's answer to the start; `continues`
/// is the draft's, when it says one.
fn start(kitted: &Kitted, action: &str, arguments: &Json, continues: Option<&Json>) -> (u16, Json) {
    let prepared = kitted.prepare(action, arguments);
    assert_eq!(prepared["ready"], true, "{prepared}");
    let mut body = json!({"action": action, "arguments": arguments,
                          "handle": prepared["handle"], "request_id": fresh_id()});
    if let Some(continues) = continues {
        body["continues"] = continues.clone();
    }
    let answer = kitted.api("POST", "/api/runs", Some(&body));
    (answer.status, answer.json())
}

/// A draft started as the page starts it, `continues` and all, to its end: its run.
fn continued(kitted: &Kitted, draft: &Json) -> String {
    let task = draft["task"].as_str().unwrap();
    let (status, said) = start(
        kitted,
        task,
        &as_the_page_sends(draft),
        Some(&draft["continues"]),
    );
    assert_eq!(status, 201, "{said}");
    let run = said["run"].as_str().unwrap().to_owned();
    kitted.until_ended(&run);
    run
}

/// A removal of a picture by its phrase, with these arguments more, to its end.
fn removal(kitted: &Kitted, picture: &str, more: &Json) -> String {
    let mut arguments = json!({"image": picture, "prompt": "the hose"});
    for (name, value) in more.as_object().unwrap() {
        arguments[name] = value.clone();
    }
    ran(kitted, "remove_prompt", &arguments)
}

/// A removal that fails at its step `fill`, the kit's fill refusing it.
fn failed_at_fill(kitted: &Kitted, picture: &str) -> String {
    kitted.kit().set("fail-at-fill").unwrap();
    let run = removal(kitted, picture, &json!({}));
    kitted.kit().set("reset").unwrap();
    run
}

/// A removal cancelled while its fill is held.
fn cancelled_at_fill(kitted: &Kitted, arguments: &Json, continues: Option<&Json>) -> String {
    kitted.kit().set("hold-fill").unwrap();
    let held = kitted.kit().fills_held();
    let (status, said) = start(kitted, "remove_prompt", arguments, continues);
    assert_eq!(status, 201, "{said}");
    let run = said["run"].as_str().unwrap().to_owned();
    // Waits for the fill to be held, as `Kitted::until_ended` waits for an end.
    for _ in 0..4000 {
        if kitted.kit().fills_held() > held {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    assert!(kitted.kit().fills_held() > held, "the fill was never held");
    let stopped = kitted.api("POST", &format!("/api/runs/{run}/cancel"), None);
    assert!(stopped.status < 300, "{}", stopped.text());
    kitted.until_ended(&run);
    kitted.kit().set("reset").unwrap();
    run
}

/// The continue a run's record offers.
fn draft_of(kitted: &Kitted, run: &str) -> Json {
    let said = record(kitted, run);
    assert!(said["continue"].is_object(), "{said}");
    said["continue"].clone()
}

#[test]
fn a_run_stopped_with_until_continues_from_the_next_step_without_until() {
    let kitted = Kitted::new("resume-stopped");
    let picture = kitted.picture(90);
    let stopped = removal(&kitted, &picture, &json!({"until": "feather"}));
    let said = record(&kitted, &stopped);
    let mask = (said["outputs"].as_array().unwrap().iter())
        .find(|o| o["port"] == "until_feather_mask")
        .unwrap()["id"]
        .clone();
    let draft = &said["continue"];
    assert_eq!(draft["case"], "stopped", "{draft}");
    assert_eq!(
        draft["continues"],
        json!({"run": stopped, "step": "feather"})
    );
    assert_eq!(draft["kept"]["from"], "fill", "{draft}");
    assert!(draft["kept"].get("until").is_none(), "{draft}");
    assert_eq!(draft["kept"]["from_feather_mask"], mask, "{draft}");
    assert_eq!(draft["runs"], json!(["fill"]));
    assert_eq!(draft["values"]["image"], picture.as_str());
    let run = continued(&kitted, draft);
    let made = record(&kitted, &run);
    assert_eq!(made["outcome"], "completed", "{made}");
    assert_eq!(steps_ran(&kitted, &run), ["fill"]);
    assert_eq!(
        made["continued"],
        json!({"run": stopped, "step": "feather", "case": "stopped", "gone": false})
    );
    assert_eq!(stored(&kitted, &run).version(), "run/9");
}

#[test]
fn a_run_failed_at_fill_continues_from_fill_with_every_crossing_output_bound() {
    let kitted = Kitted::new("resume-failed");
    let picture = kitted.picture(91);
    let failed = failed_at_fill(&kitted, &picture);
    assert_eq!(record(&kitted, &failed)["outcome"], "error");
    let draft = draft_of(&kitted, &failed);
    assert_eq!(draft["case"], "failed", "{draft}");
    assert_eq!(draft["continues"], json!({"run": failed, "step": "fill"}));
    assert_eq!(draft["kept"]["from"], "fill");
    // Every crossing output, and only those: fill takes feather's mask, and the picture,
    // which is the recipe's own input.
    let mask = made_by(&kitted, &failed, "feather", "mask");
    let ports: Vec<&String> = (draft["kept"].as_object().unwrap().keys())
        .filter(|name| name.starts_with("from_"))
        .collect();
    assert_eq!(ports, ["from_feather_mask"], "{draft}");
    assert_eq!(draft["kept"]["from_feather_mask"], mask.as_str());
    assert_eq!(draft["values"]["image"], picture.as_str());
    // Held outside runs by the failed run, so a run of another tree takes it.
    let hex = mask.strip_prefix("sha256:").unwrap();
    assert!(
        kitted
            .generation()
            .get(&format!("artifacts/mask/{hex}"))
            .is_some()
    );
    let run = continued(&kitted, &draft);
    assert_eq!(record(&kitted, &run)["outcome"], "completed");
    assert_eq!(steps_ran(&kitted, &run), ["fill"]);
    let given = stored(&kitted, &run).started().unwrap().given.clone();
    assert_eq!(given.len(), 1);
    assert_eq!(given[0].artifact.to_string(), mask);
}

#[test]
fn a_cancelled_run_continues_as_a_failed_one() {
    let kitted = Kitted::new("resume-cancelled");
    let picture = kitted.picture(92);
    let arguments = json!({"image": picture, "prompt": "the hose"});
    let cancelled = cancelled_at_fill(&kitted, &arguments, None);
    let said = record(&kitted, &cancelled);
    assert_eq!(said["outcome"], "cancelled", "{said}");
    let draft = &said["continue"];
    assert_eq!(draft["case"], "cancelled", "{draft}");
    assert_eq!(
        draft["continues"],
        json!({"run": cancelled, "step": "fill"})
    );
    assert_eq!(draft["kept"]["from"], "fill");
    let mask = made_by(&kitted, &cancelled, "feather", "mask");
    assert_eq!(draft["kept"]["from_feather_mask"], mask.as_str());
    let run = continued(&kitted, draft);
    assert_eq!(record(&kitted, &run)["outcome"], "completed");
    assert_eq!(steps_ran(&kitted, &run), ["fill"]);
    assert_eq!(record(&kitted, &run)["continued"]["case"], "cancelled");
}

/// A host whose config lists one recipe file more, which `file` holds, written in
/// `scratch`.
fn with_recipe(label: &str, scratch: &Scratch, name: &str, text: &str) -> Kitted {
    let file = scratch.path().join(format!("{name}.toml"));
    std::fs::write(&file, text).unwrap();
    let config = format!(
        "{}\n[recipes]\npaths = [\"{}\"]\n",
        kit_config("fill"),
        file.display()
    );
    Kitted::configured(label, &config)
}

/// A fill first, then a grow of its mask.
const FILL_FIRST: &str = r#"version = 1
name = "fill_first"
purpose = "Fills what a mask covers, then grows the mask."
use = "A test's recipe whose first step is a fill."

[inputs]
image = { type = "Image" }
mask = { type = "Mask" }

[[step]]
id = "fill"
op = "fill"
inputs = { image = "inputs.image", mask = "inputs.mask" }

[[step]]
id = "grow"
op = "grow"
inputs = { mask = "fill.mask" }
px = 2.0

[outputs]
mask = "grow.mask"
"#;

#[test]
fn a_run_failed_at_its_first_step_offers_run_again_and_no_continue() {
    let scratch = Scratch::new("resume-first-recipe");
    let kitted = with_recipe("resume-first", &scratch, "fill_first", FILL_FIRST);
    let picture = kitted.picture(93);
    let stopped = removal(&kitted, &picture, &json!({"until": "feather"}));
    let mask = (record(&kitted, &stopped)["outputs"]
        .as_array()
        .unwrap()
        .iter())
    .find(|o| o["port"] == "until_feather_mask")
    .unwrap()["id"]
        .clone();
    kitted.kit().set("fail-at-fill").unwrap();
    let failed = ran(
        &kitted,
        "fill_first",
        &json!({"image": picture, "mask": mask}),
    );
    kitted.kit().set("reset").unwrap();
    let said = record(&kitted, &failed);
    assert_eq!(said["outcome"], "error", "{said}");
    assert!(said["continue"].is_null(), "{said}");
    assert_eq!(said["again"]["task"], "fill_first", "{said}");
    // A start that says it continues it is refused, and makes no run.
    let runs = kitted.generation().runs().len();
    let arguments = json!({"image": picture, "mask": mask, "from": "grow"});
    let body = json!({"action": "fill_first", "arguments": arguments, "request_id": fresh_id(),
                      "handle": kitted.prepare("fill_first", &arguments)["handle"],
                      "continues": {"run": failed, "step": "fill"}});
    let answer = kitted.api("POST", "/api/runs", Some(&body));
    assert_eq!(answer.status, 409, "{}", answer.text());
    assert_eq!(kitted.generation().runs().len(), runs);
}

/// A find, a look that measures, a fill, and a find again by what the look measured.
const LOOK_THEN_FILL: &str = r#"version = 1
name = "look_then_fill"
purpose = "Finds, looks, fills, and finds again by what it looked at."
use = "A test's recipe of a step that takes what an earlier step measured."

[inputs]
image = { type = "Image" }
prompt = { type = "Text" }

[[step]]
id = "find"
op = "segment"
inputs = { image = "inputs.image" }
query = "inputs.prompt"

[[step]]
id = "pick"
op = "select"
inputs = { mask = "find.mask" }

[[step]]
id = "look"
op = "inspect"
inputs = { mask = "pick.mask", image = "inputs.image" }

[[step]]
id = "fill"
op = "fill"
inputs = { image = "inputs.image", mask = "pick.mask" }

[[step]]
id = "again"
op = "segment"
inputs = { image = "inputs.image" }
query = "look.measurements"

[outputs]
image = "fill.image"
"#;

#[test]
fn a_continue_past_a_measuring_step_starts_at_the_measuring_step() {
    let scratch = Scratch::new("resume-look-recipe");
    let kitted = with_recipe("resume-look", &scratch, "look_then_fill", LOOK_THEN_FILL);
    let picture = kitted.picture(94);
    kitted.kit().set("fail-at-fill").unwrap();
    let failed = ran(
        &kitted,
        "look_then_fill",
        &json!({"image": picture, "prompt": "the hose"}),
    );
    kitted.kit().set("reset").unwrap();
    assert_eq!(
        steps_ran(&kitted, &failed),
        ["find", "pick", "look", "fill"]
    );
    let draft = draft_of(&kitted, &failed);
    // It failed at fill; `again` takes what `look` measured, which nobody can give, so the
    // continue starts at `look`, which runs again, and says why.
    assert_eq!(draft["continues"], json!({"run": failed, "step": "fill"}));
    assert_eq!(draft["kept"]["from"], "look", "{draft}");
    assert_eq!(draft["kept_steps"], json!(["find", "pick"]));
    assert_eq!(draft["runs"], json!(["look", "fill", "again"]));
    assert_eq!(
        draft["again"],
        json!([{"step": "look", "why": "the step again takes what look measured"}])
    );
    let mask = made_by(&kitted, &failed, "pick", "mask");
    assert_eq!(draft["kept"]["from_pick_mask"], mask.as_str());
    let run = continued(&kitted, &draft);
    assert_eq!(record(&kitted, &run)["outcome"], "completed");
    assert_eq!(steps_ran(&kitted, &run), ["look", "fill", "again"]);
}

#[test]
fn a_continue_runs_only_the_steps_from_there_and_reserves_only_for_them() {
    let kitted = Kitted::new("resume-reserves");
    let picture = kitted.picture(95);
    let stopped = removal(&kitted, &picture, &json!({"until": "feather"}));
    let draft = draft_of(&kitted, &stopped);
    let requests = |prepared: &Json, capability: &str| {
        (prepared["needs"].as_array().unwrap().iter())
            .find(|need| need["capability"] == capability)
            .map_or(0, |need| need["requests"].as_u64().unwrap())
    };
    // Its preparation plans the stretch alone: no segmenter, one fill; the whole recipe's
    // plans both.
    let arguments = as_the_page_sends(&draft);
    let prepared = kitted.prepare("remove_prompt", &arguments);
    assert_eq!(prepared["ready"], true, "{prepared}");
    assert_eq!(requests(&prepared, "segment"), 0, "{prepared}");
    assert_eq!(requests(&prepared, "fill"), 1, "{prepared}");
    let whole = kitted.prepare(
        "remove_prompt",
        &json!({"image": picture, "prompt": "the hose"}),
    );
    assert_eq!(requests(&whole, "segment"), 1, "{whole}");
    let asked = kitted.kit().requests();
    let run = continued(&kitted, &draft);
    assert_eq!(steps_ran(&kitted, &run), ["fill"]);
    assert_eq!(
        kitted.kit().requests(),
        asked + 1,
        "one fill and nothing else"
    );
    let said = record(&kitted, &run);
    assert_eq!(said["reserved"], prepared["bound"], "{said}");
}

#[test]
fn a_continue_whose_inputs_are_not_what_the_run_made_is_refused_409() {
    let kitted = Kitted::new("resume-refused");
    let picture = kitted.picture(96);
    let failed = failed_at_fill(&kitted, &picture);
    let draft = draft_of(&kitted, &failed);
    let sent = as_the_page_sends(&draft);
    let other = made_by(&kitted, &failed, "grow", "mask");
    let changed = |change: &dyn Fn(&mut Json)| {
        let mut arguments = sent.clone();
        change(&mut arguments);
        arguments
    };
    let continues = draft["continues"].clone();
    // A run the failed run called: its step `fill`.
    let nested = (stored(&kitted, &failed).steps().iter())
        .find(|s| s.recipe().is_some_and(|r| r.id == "fill"))
        .map(|s| s.run().to_owned())
        .unwrap();
    let refused: [(&str, Json, Json); 10] = [
        (
            "no mask at from_feather_mask",
            changed(&|a| {
                a.as_object_mut().unwrap().remove("from_feather_mask");
            }),
            continues.clone(),
        ),
        (
            "another mask at from_feather_mask",
            changed(&|a| a["from_feather_mask"] = json!(other)),
            continues.clone(),
        ),
        (
            "a port more",
            changed(&|a| a["from_grow_mask"] = json!(other)),
            continues.clone(),
        ),
        (
            "from another step",
            changed(&|a| a["from"] = json!("feather")),
            continues.clone(),
        ),
        (
            "an until",
            changed(&|a| a["until"] = json!("feather")),
            continues.clone(),
        ),
        (
            "another picture",
            changed(&|a| a["image"] = json!(kitted.picture(97))),
            continues.clone(),
        ),
        (
            "another step",
            sent.clone(),
            json!({"run": failed, "step": "feather"}),
        ),
        (
            "no such run",
            sent.clone(),
            json!({"run": "1-1", "step": "fill"}),
        ),
        (
            "a changed set line of a step before the start",
            changed(&|a| a["set"] = json!("grow.px=5")),
            continues.clone(),
        ),
        (
            "a nested run",
            sent.clone(),
            json!({"run": nested, "step": "fill"}),
        ),
    ];
    let runs = kitted.generation().runs().len();
    let refuses = |what: &str, action: &str, arguments: Json, continues: Json| {
        let prepared = kitted.prepare(action, &arguments);
        let body = json!({"action": action, "arguments": arguments,
                          "handle": prepared["handle"], "request_id": fresh_id(),
                          "continues": continues});
        let answer = kitted.api("POST", "/api/runs", Some(&body));
        assert_eq!(answer.status, 409, "{what}: {}", answer.text());
        answer.text()
    };
    for (what, arguments, continues) in refused {
        let said = refuses(what, "remove_prompt", arguments, continues);
        // Each of the review's three is refused by its own check.
        let words = match what {
            "a changed set line of a step before the start" => "an override of a step before",
            "a nested run" => "not of the action of the run it continues",
            _ => "",
        };
        assert!(said.contains(words), "{what}: {said}");
    }
    // A call of another action, naming the run and its step as the draft does.
    let said = refuses(
        "a call of another action",
        "grow",
        json!({"mask": other, "px": 4.0}),
        continues.clone(),
    );
    assert!(
        said.contains("not of the action of the run it continues"),
        "{said}"
    );
    assert_eq!(
        kitted.generation().runs().len(),
        runs,
        "nothing was admitted"
    );
    // The draft as it is starts.
    let run = continued(&kitted, &draft);
    assert_eq!(record(&kitted, &run)["outcome"], "completed");
}

/// A draft as the page changes one field: a field a step before the start takes makes it
/// an ordinary run of the whole recipe (`continues`, and what `dropped` names, go).
fn changed(draft: &Json, field: &str, value: Json) -> Json {
    let mut draft = draft.clone();
    draft["values"][field] = value;
    let before = draft["before"].as_array().unwrap();
    if before.iter().any(|name| name == field) {
        let dropped = draft["dropped"].as_array().unwrap().clone();
        let kept = draft["kept"].as_object_mut().unwrap();
        for name in dropped {
            kept.remove(name.as_str().unwrap());
        }
        draft.as_object_mut().unwrap().remove("continues");
    }
    draft
}

#[test]
fn a_changed_picture_before_from_drops_from_its_inputs_and_the_added_until() {
    let kitted = Kitted::new("resume-changed");
    let picture = kitted.picture(98);
    let stopped = removal(&kitted, &picture, &json!({"until": "feather"}));
    let draft = draft_of(&kitted, &stopped);
    // What a step before fill takes; the filler only fill does.
    assert_eq!(
        draft["before"],
        json!(["backend", "image", "prompt", "protect"])
    );
    assert_eq!(draft["dropped"], json!(["from", "from_feather_mask"]));
    // A new picture: no continue, no from, no from_ port and no until; an ordinary run of
    // the whole recipe.
    let other = kitted.picture(99);
    let whole = changed(&draft, "image", json!(other));
    assert!(whole.get("continues").is_none(), "{whole}");
    let sent = as_the_page_sends(&whole);
    let named: Vec<&String> = sent.as_object().unwrap().keys().collect();
    assert!(
        !named
            .iter()
            .any(|name| *name == "from" || *name == "until" || name.starts_with("from_")),
        "{sent}"
    );
    let run = ran(&kitted, "remove_prompt", &sent);
    assert_eq!(steps_ran(&kitted, &run).len(), 8);
    assert!(record(&kitted, &run)["continued"].is_null());
    // A filler of its own changes only what fill takes: still a continue, which starts.
    let kept = changed(&draft, "filler", json!("default"));
    assert!(kept.get("continues").is_some(), "{kept}");
    let run = continued(&kitted, &kept);
    assert_eq!(steps_ran(&kitted, &run), ["fill"]);
}

#[test]
fn two_runs_that_made_identical_artifacts_are_told_apart_by_the_record() {
    let kitted = Kitted::new("resume-identical");
    let picture = kitted.picture(100);
    let first = failed_at_fill(&kitted, &picture);
    let second = failed_at_fill(&kitted, &picture);
    let (one, two) = (draft_of(&kitted, &first), draft_of(&kitted, &second));
    // The same artifacts cross from both.
    assert_eq!(
        one["kept"]["from_feather_mask"],
        two["kept"]["from_feather_mask"]
    );
    assert_eq!(one["continues"]["run"], first.as_str());
    let run = continued(&kitted, &two);
    let said = record(&kitted, &run);
    assert_eq!(said["continued"]["run"], second.as_str(), "{said}");
}

/// The same host started again over its store, with `runs` deleted while none held it.
fn deleting(kitted: Kitted, runs: &[&str]) -> Kitted {
    kitted.restarted_after(|root| {
        if runs.is_empty() {
            return;
        }
        let opening = wiring::opening(root, Make::Nothing, wiring::recovery()).unwrap();
        let remover = opening.remover().unwrap();
        remover.delete_with_descendants(runs).unwrap();
    })
}

#[test]
fn provenance_survives_a_reopen_and_says_gone_once_the_source_is_deleted() {
    let kitted = Kitted::new("resume-provenance");
    let picture = kitted.picture(101);
    let failed = failed_at_fill(&kitted, &picture);
    let run = continued(&kitted, &draft_of(&kitted, &failed));
    let said = record(&kitted, &run);
    assert_eq!(
        said["continued"],
        json!({"run": failed, "step": "fill", "case": "failed", "gone": false})
    );
    // One reopen, with the source deleted: the record's `continued` comes back whole and
    // says gone. A reopened host answering `gone: false` for a source still there is
    // `stop_continue_cancel_continue_after_a_reopen_names_only_the_immediate_source`'s
    // (`continued`) and `two_removals_…_after_a_reopen_…`'s (`job_of`), so the plain
    // reopen this test made before is left out (plan mU, task T1).
    let kitted = deleting(kitted, &[failed.as_str()]);
    let said = record(&kitted, &run);
    assert_eq!(
        said["continued"],
        json!({"run": failed, "step": "fill", "case": "failed", "gone": true})
    );
    assert_eq!(said["outcome"], "completed");
}

#[test]
fn stop_continue_fail_continue_binds_the_skipped_steps_outputs_from_the_middle_runs_given() {
    let kitted = Kitted::new("resume-chain-fail");
    let picture = kitted.picture(102);
    let stopped = removal(&kitted, &picture, &json!({"until": "feather"}));
    let feathered = made_by(&kitted, &stopped, "feather", "mask");
    kitted.kit().set("fail-at-fill").unwrap();
    let middle = continued(&kitted, &draft_of(&kitted, &stopped));
    kitted.kit().set("reset").unwrap();
    assert_eq!(record(&kitted, &middle)["outcome"], "error");
    // The middle run skipped feather: its continue binds feather's mask through what it
    // was given there, which the first run's step made.
    let draft = draft_of(&kitted, &middle);
    assert_eq!(draft["continues"], json!({"run": middle, "step": "fill"}));
    assert_eq!(draft["kept"]["from_feather_mask"], feathered.as_str());
    let last = continued(&kitted, &draft);
    let said = record(&kitted, &last);
    assert_eq!(said["outcome"], "completed");
    assert_eq!(said["continued"]["run"], middle.as_str());
    let given = stored(&kitted, &last).started().unwrap().given.clone();
    assert_eq!(given[0].artifact.to_string(), feathered);
}

#[test]
fn stop_continue_cancel_continue_after_a_reopen_names_only_the_immediate_source() {
    let kitted = Kitted::new("resume-chain-cancel");
    let picture = kitted.picture(103);
    let stopped = removal(&kitted, &picture, &json!({"until": "feather"}));
    let draft = draft_of(&kitted, &stopped);
    let middle = cancelled_at_fill(
        &kitted,
        &as_the_page_sends(&draft),
        Some(&draft["continues"]),
    );
    assert_eq!(record(&kitted, &middle)["outcome"], "cancelled");
    let kitted = deleting(kitted, &[]);
    let draft = draft_of(&kitted, &middle);
    assert_eq!(draft["case"], "cancelled");
    let last = continued(&kitted, &draft);
    let said = record(&kitted, &last);
    assert_eq!(said["outcome"], "completed");
    assert_eq!(
        said["continued"],
        json!({"run": middle, "step": "fill", "case": "cancelled", "gone": false})
    );
    assert!(!said["continued"].to_string().contains(&stopped), "{said}");
    let kept = stored(&kitted, &last);
    assert_eq!(kept.continued().unwrap().run, middle);
}

#[test]
fn a_continuation_whose_source_was_deleted_offers_no_continue() {
    let kitted = Kitted::new("resume-source-gone");
    let picture = kitted.picture(104);
    let first = failed_at_fill(&kitted, &picture);
    kitted.kit().set("fail-at-fill").unwrap();
    let middle = continued(&kitted, &draft_of(&kitted, &first));
    kitted.kit().set("reset").unwrap();
    let draft = draft_of(&kitted, &middle);
    let kitted = deleting(kitted, &[first.as_str()]);
    let said = record(&kitted, &middle);
    assert!(said["continue"].is_null(), "{said}");
    assert_eq!(said["again"]["task"], "remove_prompt");
    assert_eq!(said["continued"]["gone"], true);
    // The draft it offered before is refused now.
    let (status, _) = start(
        &kitted,
        "remove_prompt",
        &as_the_page_sends(&draft),
        Some(&draft["continues"]),
    );
    assert_eq!(status, 409);
}

// --- a check's job source (plan mU, task B0c, item 5a) -----------------------------------------

/// The check a removal's record sends to, as the page sends it.
fn check_of(kitted: &Kitted, removal: &str) -> Json {
    let said = record(kitted, removal);
    let check = (said["send_to"].as_array().unwrap().iter())
        .find(|target| target["task"] == "source-fidelity")
        .unwrap()
        .clone();
    as_the_page_sends(&check)
}

/// The job a run's record says it was given.
fn job_given(kitted: &Kitted, run: &str) -> Json {
    let said = record(kitted, run);
    (said["arguments"].as_array().unwrap().iter())
        .find(|a| a["name"] == "job")
        .unwrap()["value"]
        .clone()
}

#[test]
fn a_checks_job_of_is_recorded_and_part_of_its_fingerprint() {
    let kitted = Kitted::new("resume-job-of");
    let chain = chain_in(&kitted, 105);
    let said = record(&kitted, &chain.check);
    assert_eq!(said["job_of"], json!({"run": chain.removal, "gone": false}));
    assert_eq!(stored(&kitted, &chain.check).version(), "run/9");
    // A check given its brief, and no job's source, records none.
    let mut plain = check_of(&kitted, &chain.removal);
    plain.as_object_mut().unwrap().remove("job_of");
    plain["brief"] = json!("keep the porch");
    let run = ran(&kitted, "source-fidelity", &plain);
    assert!(record(&kitted, &run)["job_of"].is_null());
    // The request's fingerprint holds it, a unit test of the core's
    // (`contract::request::step_tests::a_job_source_and_a_continued_run_are_part_of_the_fingerprint`);
    // and the host's: one request id, sent from another removal, is a conflict.
    let second = removal(&kitted, &kitted.picture(106), &json!({}));
    let id = fresh_id();
    let body = |arguments: Json| {
        json!({"action": "source-fidelity", "arguments": arguments,
               "handle": kitted.prepare("source-fidelity", &arguments)["handle"],
               "request_id": id})
    };
    let mut sent = check_of(&kitted, &chain.removal);
    let first = kitted.api("POST", "/api/runs", Some(&body(sent.clone())));
    assert_eq!(first.status, 201, "{}", first.text());
    kitted.until_ended(first.json()["run"].as_str().unwrap());
    sent["job_of"] = json!(second);
    let again = kitted.api("POST", "/api/runs", Some(&body(sent)));
    assert_eq!(again.status, 409, "{}", again.text());
}

#[test]
fn two_removals_with_identical_outputs_after_a_reopen_the_check_names_the_one_it_was_sent_from() {
    let kitted = Kitted::new("resume-two-removals");
    let picture = kitted.picture(107);
    let one = removal(&kitted, &picture, &json!({}));
    let two = removal(&kitted, &picture, &json!({}));
    assert_eq!(
        record(&kitted, &one)["outputs"],
        record(&kitted, &two)["outputs"]
    );
    let check = ran(&kitted, "source-fidelity", &check_of(&kitted, &two));
    let kitted = deleting(kitted, &[]);
    assert_eq!(
        record(&kitted, &check)["job_of"],
        json!({"run": two, "gone": false})
    );
}

#[test]
fn a_checks_job_source_deleted_reads_gone_and_its_job_unchanged() {
    let kitted = Kitted::new("resume-job-gone");
    let chain = chain_in(&kitted, 108);
    let job = job_given(&kitted, &chain.check);
    let kitted = deleting(kitted, &[chain.removal.as_str()]);
    let said = record(&kitted, &chain.check);
    assert_eq!(said["job_of"], json!({"run": chain.removal, "gone": true}));
    assert_eq!(job_given(&kitted, &chain.check), job);
}

/// A check saved as an example, then its runs deleted: the example's id, the host, and
/// the check run from the example's draft.
fn checked_from_an_example(label: &str, shade: u8) -> (String, Kitted, String) {
    let kitted = Kitted::new(label);
    let chain = chain_in(&kitted, shade);
    let body = json!({"run": chain.check, "name": "The hose, checked", "notes": ""});
    let saved = kitted.api("POST", "/api/examples", Some(&body));
    assert_eq!(saved.status, 201, "{}", saved.text());
    let id = saved.json()["id"].as_str().unwrap().to_owned();
    let kitted = deleting(kitted, &[chain.check.as_str(), chain.removal.as_str()]);
    let opened = kitted.api("POST", &format!("/api/examples/{id}/open"), None);
    assert_eq!(opened.status, 200, "{}", opened.text());
    let draft = opened.json();
    assert_eq!(draft["job_of"], json!({"example": id}), "{draft}");
    let run = ran(&kitted, "source-fidelity", &as_the_page_sends(&draft));
    (id, kitted, run)
}

/// One check run from a saved example after its original runs were deleted: it records
/// the example as its job's source, and once the example is deleted too that source reads
/// gone and the check's own job is unchanged. One test, not two: each built the same
/// chain, example and reopen (plan mU, task T1).
#[test]
fn a_saved_check_run_after_its_original_run_is_deleted_records_job_of_its_example_and_keeps_its_job_once_it_is_deleted()
 {
    let (id, kitted, run) = checked_from_an_example("resume-example", 109);
    let said = record(&kitted, &run);
    assert_eq!(said["outcome"], "completed", "{said}");
    assert_eq!(said["job_of"], json!({"example": id, "gone": false}));
    assert_eq!(stored(&kitted, &run).version(), "run/9");
    let job = job_given(&kitted, &run);
    let deleted = kitted.api("DELETE", &format!("/api/examples/{id}"), None);
    assert_eq!(deleted.status, 200, "{}", deleted.text());
    let said = record(&kitted, &run);
    assert_eq!(said["job_of"], json!({"example": id, "gone": true}));
    assert_eq!(job_given(&kitted, &run), job);
}

/// A find, a pick of what it found, a fill, a grow of the fill's mask, and, past the
/// grow, a pick again of what the find found.
const TAKEN_LATE: &str = r#"version = 1
name = "taken_late"
purpose = "Finds, picks, fills, grows, and picks again what it found."
use = "A test's recipe whose last step takes what its first step made."

[inputs]
image = { type = "Image" }
prompt = { type = "Text" }

[[step]]
id = "find"
op = "segment"
inputs = { image = "inputs.image" }
query = "inputs.prompt"

[[step]]
id = "pick"
op = "select"
inputs = { mask = "find.mask" }

[[step]]
id = "fill"
op = "fill"
inputs = { image = "inputs.image", mask = "pick.mask" }

[[step]]
id = "grow"
op = "grow"
inputs = { mask = "fill.mask" }
px = 2.0

[[step]]
id = "last"
op = "select"
inputs = { mask = "find.mask" }

[outputs]
mask = "last.mask"
"#;

/// A run with its own `until` that failed before it keeps and binds what a step past
/// that `until` takes, so its continuation, which stops there, is continued again to
/// the end with every port bound (the review of B0c's pull request).
#[test]
fn a_failed_run_with_its_own_until_continues_twice_to_the_end_with_every_port_bound() {
    let scratch = Scratch::new("resume-late-recipe");
    let kitted = with_recipe("resume-late", &scratch, "taken_late", TAKEN_LATE);
    let picture = kitted.picture(111);
    let arguments = json!({"image": picture, "prompt": "the hose", "until": "grow"});
    kitted.kit().set("fail-at-fill").unwrap();
    let failed = ran(&kitted, "taken_late", &arguments);
    kitted.kit().set("reset").unwrap();
    let found = made_by(&kitted, &failed, "find", "mask");
    let draft = draft_of(&kitted, &failed);
    assert_eq!(draft["kept"]["until"], "grow", "{draft}");
    // The find's masks cross too, though only a step past the until takes them.
    assert_eq!(draft["kept"]["from_find_mask"], json!([found]), "{draft}");
    let middle = continued(&kitted, &draft);
    let said = record(&kitted, &middle);
    assert_eq!(said["outcome"], "completed", "{said}");
    assert_eq!(steps_ran(&kitted, &middle), ["fill", "grow"]);
    let draft = draft_of(&kitted, &middle);
    assert_eq!(draft["case"], "stopped", "{draft}");
    assert_eq!(draft["kept"]["from"], "last");
    assert_eq!(draft["kept"]["from_find_mask"], json!([found]), "{draft}");
    let last = continued(&kitted, &draft);
    assert_eq!(record(&kitted, &last)["outcome"], "completed");
    assert_eq!(steps_ran(&kitted, &last), ["last"]);
    let given = stored(&kitted, &last).started().unwrap().given.clone();
    assert!(
        given.iter().any(|g| g.port == "mask" && g.step == "find"),
        "{given:?}"
    );
}

/// A run of a recipe whose text changed since offers no continue, and a start that
/// continues it is refused (the review of B0c's pull request).
#[test]
fn a_run_of_a_recipe_changed_since_offers_no_continue_and_is_refused_409() {
    let scratch = Scratch::new("resume-changed-recipe");
    let kitted = with_recipe("resume-digest", &scratch, "taken_late", TAKEN_LATE);
    let picture = kitted.picture(112);
    kitted.kit().set("fail-at-fill").unwrap();
    let failed = ran(
        &kitted,
        "taken_late",
        &json!({"image": picture, "prompt": "the hose"}),
    );
    kitted.kit().set("reset").unwrap();
    let draft = draft_of(&kitted, &failed);
    let file = scratch.path().join("taken_late.toml");
    let kitted = kitted.restarted_after(|_| {
        std::fs::write(&file, format!("# changed\n{TAKEN_LATE}")).unwrap();
    });
    assert!(record(&kitted, &failed)["continue"].is_null());
    let arguments = as_the_page_sends(&draft);
    let body = json!({"action": "taken_late", "arguments": arguments, "request_id": fresh_id(),
                      "handle": kitted.prepare("taken_late", &arguments)["handle"],
                      "continues": draft["continues"]});
    let answer = kitted.api("POST", "/api/runs", Some(&body));
    assert_eq!(answer.status, 409, "{}", answer.text());
}
