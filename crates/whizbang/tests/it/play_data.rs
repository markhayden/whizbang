//! `play_data::…`: the artifact data routes (plan mU, task H1): a band profile, a series
//! and a plan as bounded JSON, a mask's three planes as grey pictures, and what a mask
//! carries beside them. The host runs in process over the binary's wiring and the test
//! kit's backends (`play::Kitted`). The artifacts the steps make (cut, line, fan, profile,
//! ramp) are made by running them through the host, as the fixture host of the Chrome
//! cases runs them; the ones a test needs exactly, or over a bound, are committed to the
//! host's store by the host's own writer.

use serde_json::{Value as Json, json};
use whizbang::import;
use whizbang_core::artifact::ArtifactId;
use whizbang_core::artifact::{
    Artifact, BandProfile, Line, Location, Mask, Origin, Series, Shape, Source, Step, UseCase,
    Windows,
};
use whizbang_core::identity::{
    Binding, DecodeLimits, Digest, PixelDigest, Projection, Space, identify,
};

use crate::play::{Answer, Kitted, fresh_id, png, request, send};

/// Runs a call through the host's prepare and start; the identity of the one output of
/// this type it made.
fn made(kitted: &Kitted, action: &str, arguments: &Json, kind: &str) -> String {
    let prepared = kitted.prepare(action, arguments);
    assert_eq!(prepared["ready"], true, "{action}: {prepared}");
    let started = kitted.begin(action, arguments, &prepared["handle"], &fresh_id());
    assert_eq!(started.status, 201, "{}", started.text());
    let ended = kitted.until_ended(started.json()["run"].as_str().unwrap());
    assert_eq!(ended["outcome"], "completed", "{action}: {ended}");
    (ended["outputs"].as_array().unwrap().iter())
        .find(|output| output["type"] == kind)
        .unwrap_or_else(|| panic!("{action} made no {kind}: {ended}"))["id"]
        .as_str()
        .unwrap()
        .to_owned()
}

/// Commits an artifact to the host's store, as the host's own writer does: its identity.
fn commit(kitted: &Kitted, artifact: Artifact) -> String {
    let id = artifact.id().to_string();
    import::commit_to(kitted.store(), &artifact, None, &[]).unwrap();
    id
}

fn origin() -> Origin {
    Origin::new(Step::new("play-data-test", "1")).unwrap()
}

/// A binding on an image of this size that no store need hold.
fn on(width: u32, height: u32) -> Binding {
    let image = PixelDigest(Digest::of_bytes(format!("{width}x{height}").as_bytes()));
    Binding::root(image, Space::flat(width, height).unwrap())
}

fn get(kitted: &Kitted, path: &str) -> Answer {
    kitted.api("GET", path, None)
}

/// The JSON a data route answered, which must be 200, as JSON and as data, never a page.
fn read(kitted: &Kitted, path: &str) -> Json {
    let answer = get(kitted, path);
    assert_eq!(answer.status, 200, "{path}: {}", answer.text());
    assert!(
        answer.head.contains("Content-Type: application/json"),
        "{}",
        answer.head
    );
    served_as_data(&answer);
    answer.json()
}

fn served_as_data(answer: &Answer) {
    assert!(
        answer.head.contains("X-Content-Type-Options: nosniff"),
        "{}",
        answer.head
    );
    assert!(
        answer
            .head
            .contains("Content-Security-Policy: default-src 'none'; sandbox"),
        "{}",
        answer.head
    );
}

#[test]
fn a_band_profile_a_series_and_a_plan_read_as_bounded_json() {
    let kitted = Kitted::new("data-types");
    // A plan, made by cutting a panorama the store holds.
    let limits = DecodeLimits::default();
    let identified = identify(&png(64, 32, 40), &limits).unwrap();
    let panorama =
        import::image_of_identified(&identified, &limits, Projection::Equirectangular).unwrap();
    let panorama = commit(&kitted, Artifact::Image(panorama));
    let plan = made(
        &kitted,
        "cut",
        &json!({"image": panorama, "strip": 0.25}),
        "plan",
    );
    let said = read(&kitted, &format!("/api/artifacts/{plan}/data"));
    assert_eq!(said["type"], "plan", "{said}");
    assert_eq!(said["id"], plan);
    assert_eq!(said["strip"], 16, "{said}");
    assert_eq!(said["left_span"], json!([48, 64]));
    assert_eq!(said["right_span"], json!([0, 16]));
    assert_eq!(said["on"]["projection"], "equirectangular");
    assert_eq!(
        (said["on"]["width"].as_u64(), said["on"]["height"].as_u64()),
        (Some(64), Some(32))
    );
    // A band profile, its half-widths one a row of its image, numbers as numbers.
    let half: Vec<f64> = (0..6).map(|row| 1.5 + f64::from(row) / 4.0).collect();
    let windows = Windows {
        gap: 2,
        step_columns: 3,
        texture_columns: 5,
    };
    let line = ArtifactId(Digest::of_bytes(b"a line"));
    let band = BandProfile::new(
        on(8, 6),
        line,
        4,
        1.5,
        half.clone(),
        windows,
        "fan-v3",
        origin(),
    );
    let band = commit(&kitted, Artifact::BandProfile(band.unwrap()));
    let said = read(&kitted, &format!("/api/artifacts/{band}/data"));
    assert_eq!(said["type"], "band_profile", "{said}");
    assert_eq!(said["half"], json!(half));
    assert_eq!(said["line"], line.to_string());
    assert_eq!(
        (said["column"].clone(), said["thin"].clone()),
        (json!(4), json!(1.5))
    );
    assert_eq!(
        said["windows"],
        json!({"gap": 2, "step_columns": 3, "texture_columns": 5})
    );
    assert_eq!(said["constants"], "fan-v3");
    // A series over some rows, each row its channels' values.
    let rows = vec![1, 3, 4];
    let values = vec![0.5, -1.0, 2.25, 3.0, 4.0, 5.5];
    let series = Series::with_rows(on(8, 6), "drift", "dE", 2, rows, values, origin());
    let series = commit(&kitted, Artifact::Series(series.unwrap()));
    let said = read(&kitted, &format!("/api/artifacts/{series}/data"));
    assert_eq!(said["type"], "series", "{said}");
    assert_eq!(
        (said["name"].clone(), said["unit"].clone()),
        (json!("drift"), json!("dE"))
    );
    assert_eq!(said["channels"], 2);
    assert_eq!(said["rows"], json!([1, 3, 4]));
    assert_eq!(
        said["values"],
        json!([[0.5, -1.0], [2.25, 3.0], [4.0, 5.5]])
    );
}

#[test]
fn another_type_is_415_and_an_unknown_id_404() {
    let kitted = Kitted::new("data-refused");
    let picture = kitted.picture(31);
    let core: Vec<u8> = (0..48).map(|at| if at % 8 < 4 { 255 } else { 0 }).collect();
    let mask = Mask::from_core(on(8, 6), UseCase::Remove, core, Source::default(), origin());
    let mask = commit(&kitted, Artifact::Mask(mask.unwrap()));
    let series = Series::new(on(8, 6), "s", "", 1, vec![0.0; 6], origin()).unwrap();
    let series = commit(&kitted, Artifact::Series(series));
    // Another type: a picture or a mask has no data; a picture or a series no planes.
    for path in [
        format!("/api/artifacts/{picture}/data"),
        format!("/api/artifacts/{mask}/data"),
        format!("/api/artifacts/{picture}/mask-data"),
        format!("/api/artifacts/{series}/mask-data"),
        format!("/api/artifacts/{picture}/plane/core"),
        format!("/api/artifacts/{series}/plane/blend"),
    ] {
        let answer = get(&kitted, &path);
        assert_eq!(answer.status, 415, "{path}: {}", answer.text());
        served_as_data(&answer);
    }
    // No such artifact, and an id that is none: 404. A path that would climb is refused,
    // by the guard or as no artifact: nothing is read.
    let nothing = format!("sha256:{}", "0".repeat(64));
    for (id, refused) in [
        (nothing.as_str(), &[404][..]),
        ("not-an-id", &[404]),
        ("..", &[400, 404]),
        ("%2e%2e", &[400, 404]),
        ("..%2f..%2fetc", &[400, 404]),
    ] {
        for path in [
            format!("/api/artifacts/{id}/data"),
            format!("/api/artifacts/{id}/mask-data"),
            format!("/api/artifacts/{id}/plane/core"),
        ] {
            let answer = get(&kitted, &path);
            assert!(
                refused.contains(&answer.status),
                "{path}: {}",
                answer.status
            );
            assert!(!answer.text().contains("\"type\""), "{path}");
        }
    }
    for path in [
        format!("/api/artifacts/{mask}/plane/../../{mask}"),
        format!("/api/artifacts/{mask}/data/more"),
        format!("/api/artifacts/{mask}/data?edge=8"),
    ] {
        let status = get(&kitted, &path).status;
        assert!(status == 404 || status == 400, "{path}: {status}");
    }
    // Only GET.
    let address = kitted.address();
    let ours = format!("http://127.0.0.1:{}", address.port());
    let path = format!("/api/artifacts/{series}/data");
    let posted = send(
        address,
        &request(
            address,
            &kitted.token(),
            "POST",
            &path,
            Some(&ours),
            Some(&json!({})),
        ),
    );
    assert_eq!(posted.status, 405, "{}", posted.text());
}

#[test]
fn a_series_over_its_bound_is_refused_413_naming_it() {
    let kitted = Kitted::new("data-bounds");
    let refused = |artifact: Artifact, said: &str| {
        let id = commit(&kitted, artifact);
        let answer = get(&kitted, &format!("/api/artifacts/{id}/data"));
        assert_eq!(answer.status, 413, "{}", answer.text());
        assert!(answer.text().contains(said), "{}", answer.text());
    };
    // More channels than a row is read with.
    let five = Series::new(on(4, 2), "wide", "", 5, vec![1.0; 10], origin());
    refused(
        Artifact::Series(five.unwrap()),
        "5 channels: over the bound of 4",
    );
    // More rows than any series is read with, though its image is that tall: held by the
    // reader the route calls, on a series no store need hold (a follow-up of the review of
    // task H1, which kept the test's time down).
    let tall = Series::new(on(1, 65_537), "tall", "", 1, vec![0.0; 65_537], origin());
    let Err(over) = whizbang::play_data::series_json(&tall.unwrap()) else {
        panic!("a series of 65,537 rows was read");
    };
    assert_eq!(over.status, 413);
    assert!(
        over.why.contains("65537 rows: over the bound of 65536"),
        "{}",
        over.why
    );
    // Within both, and over the bytes an answer may hold: held by the host, whatever the
    // door gave (`whizbang_serve::play::data`'s own test, which needs no store).
}

#[test]
fn names_in_an_artifact_are_escaped() {
    let kitted = Kitted::new("data-escaped");
    let series = Series::new(
        on(2, 2),
        "\u{1b}[2Jgone <b>bold</b>",
        "px\u{7}",
        1,
        vec![1.0, 2.0],
        origin(),
    );
    let series = commit(&kitted, Artifact::Series(series.unwrap()));
    let answer = get(&kitted, &format!("/api/artifacts/{series}/data"));
    assert_eq!(answer.status, 200, "{}", answer.text());
    // No control character reaches the page; the markup is text, which the page shows as text.
    assert!(
        !answer
            .body
            .iter()
            .any(|byte| *byte == 0x1b || *byte == 0x07)
    );
    let said = answer.json();
    assert_eq!(said["name"], "\\u{1b}[2Jgone <b>bold</b>", "{said}");
    assert_eq!(said["unit"], "px\\u{7}", "{said}");
    let half = vec![1.0, 1.0];
    let windows = Windows {
        gap: 1,
        step_columns: 1,
        texture_columns: 1,
    };
    let line = ArtifactId(Digest::of_bytes(b"line"));
    let band = BandProfile::new(
        on(2, 2),
        line,
        1,
        1.0,
        half,
        windows,
        "set\u{1b}]8;;",
        origin(),
    );
    let band = commit(&kitted, Artifact::BandProfile(band.unwrap()));
    let said = read(&kitted, &format!("/api/artifacts/{band}/data"));
    assert_eq!(said["constants"], "set\\u{1b}]8;;", "{said}");
}

/// A PNG's pixels, which must be 8-bit grey: its width, height and samples.
fn grey(png: &[u8]) -> (u32, u32, Vec<u8>) {
    let read = image::load_from_memory_with_format(png, image::ImageFormat::Png).unwrap();
    assert_eq!(read.color(), image::ColorType::L8);
    (read.width(), read.height(), read.into_luma8().into_raw())
}

#[test]
fn a_masks_three_planes_read_as_png_and_another_name_is_404() {
    let kitted = Kitted::new("data-planes");
    // A feathered and protected mask: a core, a blend beside it, a protected column.
    let (width, height) = (16, 12);
    let at = |pick: &dyn Fn(u32) -> u8| -> Vec<u8> {
        (0..width * height).map(|i| pick(i % width)).collect()
    };
    let mut mask = Mask::from_core(
        on(width, height),
        UseCase::Remove,
        at(&|x| if (4..8).contains(&x) { 255 } else { 0 }),
        Source::default(),
        origin(),
    )
    .unwrap();
    mask.set_blend(at(&|x| match x {
        3 | 8 => 160,
        2 | 9 => 60,
        _ => 0,
    }))
    .unwrap();
    mask.protect_union(&at(&|x| if x == 15 { 255 } else { 0 }))
        .unwrap();
    let planes = [
        ("core", mask.core().to_vec()),
        ("blend", mask.blend().to_vec()),
        ("protect", mask.protect().to_vec()),
    ];
    let id = commit(&kitted, Artifact::Mask(mask));
    for (name, plane) in &planes {
        let answer = get(&kitted, &format!("/api/artifacts/{id}/plane/{name}"));
        assert_eq!(answer.status, 200, "{name}: {}", answer.text());
        assert!(
            answer.head.contains("Content-Type: image/png"),
            "{}",
            answer.head
        );
        served_as_data(&answer);
        assert_eq!(grey(&answer.body), (width, height, plane.clone()), "{name}");
        assert!(plane.iter().any(|sample| *sample != 0), "{name} is empty");
        // With `edge`, as the thumbnail route has it: no larger, and still grey.
        let small = get(&kitted, &format!("/api/artifacts/{id}/plane/{name}?edge=8"));
        assert_eq!(small.status, 200, "{}", small.text());
        let (w, h, _) = grey(&small.body);
        assert_eq!((w, h), (8, 6), "{name}");
    }
    for name in ["Core", "weight", "..", "core.png"] {
        let answer = get(&kitted, &format!("/api/artifacts/{id}/plane/{name}"));
        assert_eq!(answer.status, 404, "{name}: {}", answer.text());
    }
    let encoded = get(&kitted, &format!("/api/artifacts/{id}/plane/%63ore"));
    assert!([400, 404].contains(&encoded.status), "{}", encoded.status);
    for edge in ["7", "2049", "big"] {
        let path = format!("/api/artifacts/{id}/plane/core?edge={edge}");
        assert_eq!(get(&kitted, &path).status, 400, "{edge}");
    }
}

#[test]
fn a_real_ramp_results_mask_data_holds_its_profile_and_its_tone_step_series() {
    let kitted = Kitted::new("data-ramp");
    let picture = kitted.picture(90);
    // The line `line` would make, committed by the host's writer: one run fewer (a
    // follow-up of the review of task H1); fan, profile and ramp run as the page runs them.
    let Artifact::Image(image) = whizbang_core::artifact::get(
        kitted.store(),
        whizbang_core::artifact::ArtifactType::Image,
        ArtifactId(picture.parse().unwrap()),
        &DecodeLimits::default(),
    )
    .unwrap() else {
        panic!("the picture is an image");
    };
    let shape = Shape::Line {
        line: Line::Column(32.0),
        width: 4.0,
    };
    let line = Location::new(image.binding(), shape, origin()).unwrap();
    let line = commit(&kitted, Artifact::Location(line));
    let band = made(
        &kitted,
        "fan",
        &json!({"image": picture, "line": line}),
        "band_profile",
    );
    let banded = made(&kitted, "profile", &json!({"band": band}), "mask");
    let ramped = made(
        &kitted,
        "ramp",
        &json!({"image": picture, "mask": banded}),
        "mask",
    );
    // The band fan made, read as data.
    let read_band = read(&kitted, &format!("/api/artifacts/{band}/data"));
    assert_eq!(read_band["type"], "band_profile", "{read_band}");
    assert_eq!(read_band["line"], line);
    assert_eq!(read_band["half"].as_array().unwrap().len(), 48);
    // The ramp's mask: its profile, that band, and its tone step, three channels a row.
    let said = read(&kitted, &format!("/api/artifacts/{ramped}/mask-data"));
    assert_eq!(said["type"], "mask", "{said}");
    assert_eq!(said["use_case"], "seam", "{said}");
    assert_eq!(said["profile"]["band"], read_band, "{said}");
    assert_eq!(said["profile"]["sigma"]["type"], "series", "{said}");
    let support = said["support"].as_array().unwrap();
    assert_eq!(support.len(), 4, "{said}");
    let prescriptions = said["prescriptions"].as_array().unwrap();
    assert_eq!(prescriptions.len(), 1, "{said}");
    let ramp = &prescriptions[0];
    assert_eq!(ramp["kind"], "tone_ramp", "{ramp}");
    assert_eq!(ramp["version"], 1, "{ramp}");
    assert_eq!(ramp["share"], 0.5, "{ramp}");
    let step = &ramp["step"];
    assert_eq!(step["type"], "series", "{step}");
    assert_eq!(step["channels"], 3, "{step}");
    assert_eq!(step["rows"], json!((0..48).collect::<Vec<u32>>()));
    let values = step["values"].as_array().unwrap();
    assert_eq!(values.len(), 48);
    assert!(values.iter().all(|row| row.as_array().unwrap().len() == 3));
    // The mask before the ramp holds the same profile and no prescription.
    let before = read(&kitted, &format!("/api/artifacts/{banded}/mask-data"));
    assert_eq!(before["profile"], said["profile"]);
    assert_eq!(before["prescriptions"], json!([]));
}

#[test]
fn a_mask_without_prescriptions_reads_an_empty_list() {
    let kitted = Kitted::new("data-plain-mask");
    let core: Vec<u8> = (0..48)
        .map(|at| u8::from((2..5).contains(&(at % 8)) && (1..4).contains(&(at / 8))) * 255)
        .collect();
    let mask = Mask::from_core(on(8, 6), UseCase::Repair, core, Source::default(), origin());
    let id = commit(&kitted, Artifact::Mask(mask.unwrap()));
    let said = read(&kitted, &format!("/api/artifacts/{id}/mask-data"));
    assert_eq!(said["use_case"], "repair", "{said}");
    assert_eq!(said["support"], json!([2, 1, 5, 4]), "{said}");
    assert_eq!(said["profile"], Json::Null, "{said}");
    assert_eq!(said["prescriptions"], json!([]), "{said}");
    assert_eq!(said["on"]["width"], 8);
}

#[test]
fn without_the_token_or_from_another_origin_nothing_is_read() {
    let kitted = Kitted::new("data-guard");
    let series = Series::new(on(2, 2), "s", "", 1, vec![1.0, 2.0], origin()).unwrap();
    let series = commit(&kitted, Artifact::Series(series));
    let core = vec![255, 0, 0, 255];
    let mask = Mask::from_core(on(2, 2), UseCase::Remove, core, Source::default(), origin());
    let mask = commit(&kitted, Artifact::Mask(mask.unwrap()));
    let address = kitted.address();
    let token = kitted.token();
    for path in [
        format!("/api/artifacts/{series}/data"),
        format!("/api/artifacts/{mask}/mask-data"),
        format!("/api/artifacts/{mask}/plane/core"),
    ] {
        let wrong = "0".repeat(64);
        let tokenless = send(address, &request(address, &wrong, "GET", &path, None, None));
        assert_eq!(tokenless.status, 401, "{path}: {}", tokenless.text());
        assert!(!tokenless.text().contains("values"), "{path}");
        let none = send(address, &request(address, "", "GET", &path, None, None));
        assert_eq!(none.status, 401, "{path}");
        let foreign = Some("https://elsewhere.example.org");
        let foreign = send(
            address,
            &request(address, &token, "GET", &path, foreign, None),
        );
        assert_eq!(foreign.status, 403, "{path}: {}", foreign.text());
        let mut cross = request(address, &token, "GET", &path, None, None);
        cross.truncate(cross.len() - 2);
        cross.extend_from_slice(b"Sec-Fetch-Site: cross-site\r\n\r\n");
        let cross = send(address, &cross);
        assert_eq!(cross.status, 403, "{path}: {}", cross.text());
        // The same request with the token and from the page is answered.
        assert_eq!(get(&kitted, &path).status, 200, "{path}");
    }
}

#[test]
fn a_mask_holding_an_unknown_kind_of_prescription_is_404_on_its_mask_data_and_planes() {
    // A follow-up of the review of task H1: the mask's reader refuses such a mask whole
    // (`artifact::masks::a_mask_holding_a_kind_of_prescription_this_build_does_not_know_is_not_read`
    // in the core), so nothing of it is read. Its file is put under its name as a newer
    // build would have written it.
    let kitted = Kitted::new("data-unknown-prescription");
    let core: Vec<u8> = (0..48).map(|at| u8::from(at % 8 < 4) * 255).collect();
    let mut mask =
        Mask::from_core(on(8, 6), UseCase::Seam, core, Source::default(), origin()).unwrap();
    let step = Series::new(on(8, 6), "tone_step", "", 3, vec![0.5; 18], origin()).unwrap();
    mask.push_tone_ramp(step, 0.5).unwrap();
    let id = mask.id();
    let mut bytes = Artifact::Mask(mask).to_bytes();
    // One prescription of the kind 0, version 1, then its step: the kind made 9.
    let mut written = b"u\0\0\0\0\0\0\0\x01u\0\0\0\0\0\0\0\0u\0\0\0\0\0\0\0\x01".to_vec();
    written.extend_from_slice(b"awhizbang:series");
    let at = (bytes.windows(written.len()))
        .position(|window| window == written)
        .unwrap();
    bytes[at + 17] = 9;
    let mut publication = kitted.store().begin().unwrap();
    let name = whizbang_core::artifact::name(whizbang_core::artifact::ArtifactType::Mask, id);
    publication.put(&name, &bytes).unwrap();
    publication.publish().unwrap();
    for path in [
        format!("/api/artifacts/{id}/mask-data"),
        format!("/api/artifacts/{id}/plane/core"),
    ] {
        let answer = get(&kitted, &path);
        assert_eq!(answer.status, 404, "{path}: {}", answer.text());
        served_as_data(&answer);
    }
}
