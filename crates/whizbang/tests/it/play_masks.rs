//! `play_masks::…`: a mask dropped from the page onto a picture the store holds (plan mU,
//! task H2), `POST /api/masks?onto=<id>&name=<words>`: held as `whizbang store import
//! --mask --onto` holds one, kept as a mask bound to that picture, and bound in a draft.
//! The host runs in process over the binary's wiring and the test kit's backends
//! (`play::Kitted`). Who may send one is `play_pictures`'.

use std::io::Write;
use std::net::TcpStream;
use std::time::Duration;

use image::ImageEncoder;
use serde_json::json;

use crate::play::{Answer, Kitted, png, send};

/// An 8-bit grey PNG of this size, each pixel's value `at(x, y)`.
pub(crate) fn grey_png(width: u32, height: u32, at: impl Fn(u32, u32) -> u8) -> Vec<u8> {
    let samples: Vec<u8> = (0..width * height)
        .map(|i| at(i % width, i / width))
        .collect();
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(&samples, width, height, image::ExtendedColorType::L8)
        .unwrap();
    png
}

/// A mask's file dropped as the page drops one.
fn dropped(kitted: &Kitted, query: &str, bytes: &[u8]) -> Answer {
    kitted.send_bytes(&format!("/api/masks?{query}"), "image/png", bytes)
}

/// Every name the store holds, but its runs'.
fn names(kitted: &Kitted) -> Vec<String> {
    kitted.generation().entries().keys().cloned().collect()
}

/// A grey PNG of one plane, as the data route gives it.
fn plane(kitted: &Kitted, id: &str, name: &str) -> Vec<u8> {
    let answer = kitted.api("GET", &format!("/api/artifacts/{id}/plane/{name}"), None);
    assert_eq!(answer.status, 200, "{name}: {}", answer.text());
    image::load_from_memory_with_format(&answer.body, image::ImageFormat::Png)
        .unwrap()
        .into_luma8()
        .into_raw()
}

#[test]
fn a_mask_dropped_onto_a_stored_picture_is_a_mask_bound_to_it_and_binds_in_a_draft() {
    let kitted = Kitted::new("masks-dropped");
    let picture = kitted.picture(90);
    // A core, a blend of two steps beside it, nothing elsewhere.
    let value = |x: u32, _: u32| match x {
        16..32 => 255,
        14 | 15 | 32 | 33 => 128,
        _ => 0,
    };
    let file = grey_png(64, 48, value);
    let answer = dropped(
        &kitted,
        &format!("onto={picture}&name=drawn%20mask.png"),
        &file,
    );
    assert_eq!(answer.status, 201, "{}", answer.text());
    let said = answer.json();
    assert_eq!(said["type"], "mask", "{said}");
    assert_eq!(said["onto"], picture, "{said}");
    assert_eq!(said["name"], "drawn mask.png", "{said}");
    assert_eq!(
        (said["width"].as_u64(), said["height"].as_u64()),
        (Some(64), Some(48))
    );
    let mask = said["id"].as_str().unwrap().to_owned();
    // A mask whose planes are the file's: 255 its core, the rest its blend.
    let core: Vec<u8> = (0..64 * 48)
        .map(|i| if value(i % 64, i / 64) == 255 { 255 } else { 0 })
        .collect();
    let blend: Vec<u8> = (0..64 * 48)
        .map(|i| match value(i % 64, i / 64) {
            255 => 0,
            other => other,
        })
        .collect();
    assert_eq!(plane(&kitted, &mask, "core"), core);
    assert_eq!(plane(&kitted, &mask, "blend"), blend);
    assert!(plane(&kitted, &mask, "protect").iter().all(|s| *s == 0));
    let data = kitted.api("GET", &format!("/api/artifacts/{mask}/mask-data"), None);
    assert_eq!(data.status, 200, "{}", data.text());
    let data = data.json();
    assert_eq!(data["use_case"], "custom", "{data}");
    assert_eq!(data["support"], json!([14, 0, 34, 48]), "{data}");
    // Its name is kept beside it.
    let hex = mask.strip_prefix("sha256:").unwrap();
    assert!(
        names(&kitted).contains(&format!("play/masks/{hex}")),
        "{:?}",
        names(&kitted)
    );
    // Bound to that picture: a draft that takes it on that picture is ready, and one that
    // takes it on another picture is refused.
    let prepared = kitted.prepare("window", &json!({"image": picture, "mask": mask}));
    assert_eq!(prepared["ready"], true, "{prepared}");
    let other = kitted.picture(91);
    let elsewhere = kitted.prepare("window", &json!({"image": other, "mask": mask}));
    assert_eq!(elsewhere["ready"], false, "{elsewhere}");
    assert_eq!(elsewhere["refused"], true, "{elsewhere}");
    // The same file dropped again is the same mask.
    let again = dropped(&kitted, &format!("onto={picture}"), &file);
    assert_eq!(again.status, 201, "{}", again.text());
    assert_eq!(again.json()["id"], mask);
}

#[test]
fn a_mask_of_another_size_an_unknown_onto_and_a_body_that_is_not_a_picture_are_refused() {
    let kitted = Kitted::new("masks-refused");
    let picture = kitted.picture(90);
    let fine = grey_png(64, 48, |x, _| if x < 8 { 255 } else { 0 });
    // A mask already in the store, which is no picture to drop onto.
    let mask = dropped(&kitted, &format!("onto={picture}"), &fine);
    assert_eq!(mask.status, 201, "{}", mask.text());
    let mask = mask.json()["id"].as_str().unwrap().to_owned();
    let before = names(&kitted);
    let onto = format!("onto={picture}");
    let refused = |query: &str, bytes: &[u8], status: u16, said: &str| {
        let answer = dropped(&kitted, query, bytes);
        assert_eq!(answer.status, status, "{query}: {}", answer.text());
        assert!(answer.text().contains(said), "{query}: {}", answer.text());
    };
    // Another size, smaller or larger, named with the picture's, by the header alone.
    let small = grey_png(32, 24, |_, _| 255);
    refused(
        &onto,
        &small,
        422,
        "the mask is 32 by 24, and the picture is 64 by 48",
    );
    let large = grey_png(128, 96, |_, _| 255);
    refused(
        &onto,
        &large,
        422,
        "the mask is 128 by 96, and the picture is 64 by 48",
    );
    let turned = grey_png(48, 64, |_, _| 255);
    refused(&onto, &turned, 422, "the mask is 48 by 64");
    // Its pixels not a mask's: a colour, said where.
    let colour = png(64, 48, 200);
    refused(
        &onto,
        &colour,
        422,
        "the pixel at 0, 0 is not grey and opaque",
    );
    // No such picture, or one that is no picture: 404.
    let nothing = format!("onto=sha256:{}", "0".repeat(64));
    refused(&nothing, &fine, 404, "no picture of that identity");
    refused(
        &format!("onto={mask}"),
        &fine,
        404,
        "no picture of that identity",
    );
    // An onto that is no identity, or none: 400, before the store is read.
    for query in [
        "onto=not-an-id",
        "onto=..%2f..%2fetc%2fpasswd",
        "onto=sha256:ABC",
        "name=nothing-else",
    ] {
        let answer = dropped(&kitted, query, &fine);
        assert_eq!(answer.status, 400, "{query}: {}", answer.text());
    }
    let upper = format!("onto={}", picture.to_ascii_uppercase());
    assert_eq!(dropped(&kitted, &upper, &fine).status, 400);
    let long = format!("{onto}&name={}", "n".repeat(201));
    assert_eq!(dropped(&kitted, &long, &fine).status, 400);
    // A field the route does not take, and a path past it: refused by the guard.
    assert_eq!(
        dropped(&kitted, &format!("{onto}&path=x"), &fine).status,
        400
    );
    for path in [
        format!("/api/masks/../pictures?{onto}"),
        format!("/api/masks/{picture}?{onto}"),
    ] {
        let status = kitted.send_bytes(&path, "image/png", &fine).status;
        assert!(status == 404 || status == 400, "{path}: {status}");
    }
    // A body that is no picture: by its header (the guard, 415), or cut short (400).
    refused(&onto, b"not a picture at all", 415, "not a PNG or JPEG");
    let mut cut = fine.clone();
    cut.truncate(60);
    refused(&onto, &cut, 400, "not a picture this build reads");
    let sent = kitted.send_bytes(&format!("/api/masks?{onto}"), "text/plain", &fine);
    assert_eq!(sent.status, 415, "{}", sent.text());
    // A header that claims more pixels than the core decodes, and a body over the
    // picture limit: 413, before the body is read.
    let mut huge = fine[..33].to_vec();
    huge[16..20].copy_from_slice(&100_000u32.to_be_bytes());
    huge[20..24].copy_from_slice(&100_000u32.to_be_bytes());
    refused(&onto, &huge, 413, "over the limit");
    let over = whizbang_serve::play::guard::PICTURE_LIMIT + 1;
    let head = kitted.head_of("POST", &format!("/api/masks?{onto}"), "image/png", over);
    let answer = send(kitted.address(), &head);
    assert_eq!(answer.status, 413, "{}", answer.text());
    // Nothing refused was kept.
    assert_eq!(names(&kitted), before);
    // Another size is refused from the size kept beside the picture, before the stored
    // picture is read: with the picture's file gone from the store, the answer is the
    // same, and a drop of its size finds no picture.
    let id = whizbang_core::artifact::ArtifactId(picture.parse().unwrap());
    let stored = whizbang_core::artifact::name(whizbang_core::artifact::ArtifactType::Image, id);
    let file = kitted.generation().entries()[&stored].digest.hex();
    std::fs::remove_file(kitted.root().join("objects").join(file)).unwrap();
    refused(
        &onto,
        &small,
        422,
        "the mask is 32 by 24, and the picture is 64 by 48",
    );
    assert_ne!(dropped(&kitted, &onto, &fine).status, 201);
}

#[test]
fn a_mask_upload_takes_an_upload_place_and_a_third_is_refused_429() {
    let kitted = Kitted::new("masks-places");
    let picture = kitted.picture(90);
    let path = format!("/api/masks?onto={picture}");
    // A mask and a picture that send their head and a few bytes, and then nothing: each
    // holds one of the two upload places.
    let stall = |path: &str| {
        let mut stream = TcpStream::connect(kitted.address()).unwrap();
        let mut head = kitted.head_of("POST", path, "image/png", 4096);
        head.extend_from_slice(&[0u8; 16]);
        stream.write_all(&head).unwrap();
        stream.set_nonblocking(true).unwrap();
        stream
    };
    let paths = [path.as_str(), "/api/pictures?name=slow.png"];
    let mut stalled: Vec<TcpStream> = paths.iter().map(|path| stall(path)).collect();
    // A probe sent whole (it is no picture, so one taken before both are held is
    // answered at once) is refused once both are; a stalled upload a probe beat to a
    // place was answered, and is sent again.
    let mut third = None;
    for _ in 0..200 {
        for (one, path) in stalled.iter_mut().zip(paths) {
            let mut byte = [0u8; 1];
            if !matches!(one.peek(&mut byte), Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock)
            {
                *one = stall(path);
            }
        }
        let mut head = kitted.head_of("POST", &path, "image/png", 64);
        head.extend_from_slice(&[0u8; 64]);
        let answer = send(kitted.address(), &head);
        if answer.status == 429 {
            third = Some(answer);
            break;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    let third = third.expect("a third upload is refused while two are held");
    assert!(third.text().contains("at most two"), "{}", third.text());
    assert!(third.head.contains("Retry-After: 1"), "{}", third.head);
    // Once they are let go, a mask is taken again.
    drop(stalled);
    let fine = grey_png(64, 48, |x, _| if x < 8 { 255 } else { 0 });
    for _ in 0..400 {
        let answer = dropped(&kitted, &format!("onto={picture}"), &fine);
        if answer.status != 429 {
            assert_eq!(answer.status, 201, "{}", answer.text());
            return;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    panic!("no upload place came back");
}
