//! `play_pictures::…`: a picture sent from the page with its projection (plan mU, task
//! H2): flat or a 360° panorama, the page's word, else decided as `whizbang store import
//! --picture` decides it; and who may send one, or a mask (`play_masks`). The host runs in
//! process over the binary's wiring and the test kit's backends (`play::Kitted`).

use serde_json::Value as Json;
use whizbang_core::artifact::{self, Artifact, ArtifactId, ArtifactType};
use whizbang_core::identity::{DecodeLimits, Digest, Projection, Topology};

use crate::play::{Answer, Kitted, png, send};

/// A picture sent as the page sends one, with these fields in its address.
fn upload(kitted: &Kitted, query: &str, bytes: &[u8]) -> Answer {
    kitted.send_bytes(&format!("/api/pictures?{query}"), "image/png", bytes)
}

/// The space the store's image of this identity is in: its projection and topology.
fn space_of(kitted: &Kitted, id: &str) -> (Projection, Topology, u32, u32) {
    let id = ArtifactId(id.parse::<Digest>().unwrap());
    let limits = DecodeLimits::default();
    let read = artifact::get(kitted.store(), ArtifactType::Image, id, &limits).unwrap();
    let Artifact::Image(image) = read else {
        panic!("not an image");
    };
    let space = image.space();
    (
        space.projection(),
        space.topology(),
        space.width(),
        space.height(),
    )
}

/// Every name the store holds, but its runs'.
fn names(kitted: &Kitted) -> Vec<String> {
    kitted.generation().entries().keys().cloned().collect()
}

/// A PNG with XMP's word that it is an equirectangular panorama, in a text chunk.
fn tagged(png: &[u8]) -> Vec<u8> {
    let xmp = b"XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta GPano:ProjectionType=\"equirectangular\"/>";
    let mut tagged = png[..33].to_vec();
    tagged.extend_from_slice(&crate::import::chunk(b"iTXt", xmp));
    tagged.extend_from_slice(&png[33..]);
    tagged
}

#[test]
fn a_picture_uploaded_as_equirectangular_is_stored_with_its_projection_and_wrapping_edges_after_a_reopen()
 {
    let kitted = Kitted::new("pictures-panorama");
    let bytes = png(64, 32, 120);
    let sent = upload(
        &kitted,
        "name=courtyard.png&projection=equirectangular",
        &bytes,
    );
    assert_eq!(sent.status, 201, "{}", sent.text());
    let said = sent.json();
    assert_eq!(said["projection"], "equirectangular", "{said}");
    assert_eq!(said["note"], Json::Null, "{said}");
    let id = said["id"].as_str().unwrap().to_owned();
    // The same file sent flat is another picture: a panorama is named apart.
    let flat = upload(&kitted, "name=courtyard.png&projection=flat", &bytes);
    assert_eq!(flat.status, 201, "{}", flat.text());
    assert_eq!(flat.json()["projection"], "flat");
    let flat = flat.json()["id"].as_str().unwrap().to_owned();
    assert_ne!(flat, id);
    // After a reopen the store holds it as a panorama whose left and right edges meet,
    // named as an imported panorama, and the library lists it.
    let kitted = kitted.restarted_after(|_| ());
    assert_eq!(
        space_of(&kitted, &id),
        (Projection::Equirectangular, Topology::Wrap, 64, 32)
    );
    assert_eq!(
        space_of(&kitted, &flat),
        (Projection::Flat, Topology::Bounded, 64, 32)
    );
    let file = Digest::of_bytes(&bytes).hex();
    let generation = kitted.generation();
    let entry = generation.get(&format!("imports/panorama/{file}")).unwrap();
    let reader = whizbang_core::store::Reader::open(
        &kitted.root(),
        std::sync::Arc::new(whizbang_core::store::fs::RealFs),
    )
    .unwrap();
    assert_eq!(reader.read(entry).unwrap(), id.as_bytes());
    let listed = kitted.api("GET", &format!("/api/pictures?id={id}"), None);
    assert_eq!(listed.status, 200, "{}", listed.text());
    assert_eq!(listed.json()["pictures"][0]["name"], "courtyard.png");
}

#[test]
fn without_a_projection_the_upload_decides_as_the_command_line_does() {
    let kitted = Kitted::new("pictures-decided");
    let sent = |query: &str, bytes: &[u8]| {
        let answer = upload(&kitted, query, bytes);
        assert_eq!(answer.status, 201, "{query}: {}", answer.text());
        let said = answer.json();
        let id = said["id"].as_str().unwrap().to_owned();
        (said, space_of(&kitted, &id))
    };
    // Two to one and saying nothing: flat, and said so.
    let (said, space) = sent("name=wide.png", &png(64, 32, 10));
    assert_eq!(said["projection"], "flat", "{said}");
    assert!(
        said["note"]
            .as_str()
            .is_some_and(|note| note.contains("two to one and says no projection")),
        "{said}"
    );
    assert_eq!((space.0, space.1), (Projection::Flat, Topology::Bounded));
    // The file's own word: a panorama, with nothing to say.
    let (said, space) = sent("name=tagged.png", &tagged(&png(64, 32, 20)));
    assert_eq!(said["projection"], "equirectangular", "{said}");
    assert_eq!(said["note"], Json::Null, "{said}");
    assert_eq!(
        (space.0, space.1),
        (Projection::Equirectangular, Topology::Wrap)
    );
    // Not two to one and saying nothing: flat, with nothing to say.
    let (said, _) = sent("name=photo.png", &png(64, 48, 30));
    assert_eq!(said["projection"], "flat", "{said}");
    assert_eq!(said["note"], Json::Null, "{said}");
    // The page's word over the file's, and nothing said of it.
    let (said, space) = sent("projection=flat", &tagged(&png(64, 32, 40)));
    assert_eq!(said["projection"], "flat", "{said}");
    assert_eq!(said["note"], Json::Null, "{said}");
    assert_eq!(space.0, Projection::Flat);
    // Any other word is refused before the picture is read.
    for word in ["Flat", "360", "equirectangular%20", "cubemap"] {
        let answer = upload(&kitted, &format!("projection={word}"), &png(8, 4, 50));
        assert_eq!(answer.status, 400, "{word}: {}", answer.text());
    }
}

#[test]
fn a_picture_not_two_to_one_is_refused_as_a_panorama_naming_why() {
    let kitted = Kitted::new("pictures-not-panorama");
    let before = names(&kitted);
    for (width, height) in [(64, 48), (65, 32), (32, 32)] {
        let answer = upload(
            &kitted,
            "name=photo.png&projection=equirectangular",
            &png(width, height, 70),
        );
        assert_eq!(answer.status, 422, "{}", answer.text());
        let why = format!(
            "the picture is {width} by {height}, and an equirectangular panorama is two to one"
        );
        assert!(answer.text().contains(&why), "{}", answer.text());
    }
    // A file that says it is a panorama and is not one is refused the same way.
    let answer = upload(&kitted, "name=said.png", &tagged(&png(64, 48, 80)));
    assert_eq!(answer.status, 422, "{}", answer.text());
    // Nothing was kept.
    assert_eq!(names(&kitted), before);
}

#[test]
fn without_the_token_or_from_another_origin_neither_route_stores_anything() {
    let kitted = Kitted::new("pictures-guard");
    let picture = kitted.picture(90);
    let grey = crate::play_masks::grey_png(64, 48, |x, _| if x < 8 { 255 } else { 0 });
    let mut before = names(&kitted);
    let address = kitted.address();
    let port = address.port();
    let ours = format!("http://127.0.0.1:{port}");
    let token = kitted.token();
    let sends: [(String, Vec<u8>); 2] = [
        (
            "/api/pictures?name=x.png&projection=equirectangular".to_owned(),
            png(64, 32, 11),
        ),
        (format!("/api/masks?onto={picture}&name=m.png"), grey),
    ];
    for (path, body) in &sends {
        let with = |token: &str, origin: Option<&str>, site: Option<&str>| {
            let mut head = format!(
                "POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\
                 Authorization: Bearer {token}\r\nContent-Type: image/png\r\n\
                 Content-Length: {}\r\n",
                body.len()
            );
            if let Some(origin) = origin {
                head.push_str(&format!("Origin: {origin}\r\n"));
            }
            if let Some(site) = site {
                head.push_str(&format!("Sec-Fetch-Site: {site}\r\n"));
            }
            head.push_str("\r\n");
            let mut bytes = head.into_bytes();
            bytes.extend_from_slice(body);
            send(address, &bytes)
        };
        let wrong = "0".repeat(64);
        for (answer, status) in [
            (with(&wrong, Some(&ours), None), 401),
            (with("", Some(&ours), None), 401),
            (
                with(&token, Some("https://elsewhere.example.org"), None),
                403,
            ),
            (with(&token, None, None), 403),
            (with(&token, Some(&ours), Some("cross-site")), 403),
        ] {
            assert_eq!(answer.status, status, "{path}: {}", answer.text());
        }
        // Nothing refused left a name; the same request with the token, from the page,
        // is taken.
        assert_eq!(names(&kitted), before, "{path}");
        let taken = with(&token, Some(&ours), Some("same-origin"));
        assert_eq!(taken.status, 201, "{path}: {}", taken.text());
        before = names(&kitted);
    }
}
