//! What the playground keeps in its store beside runs, and reads back for the page (plan
//! m5, task W1, item 3): a picture the page sent, imported as `whizbang store import
//! --picture` imports one, through the host's own writer, with the name it came with in
//! the same publication, flat or as a panorama (plan mU, task H2); a grey picture dropped
//! onto a stored picture, kept as `whizbang store import --mask --onto` keeps one, as a
//! mask bound to it; a shape drawn on a picture, committed as a location bound to it;
//! an artifact as the page shows it; and what the ledger says a run spent.
//!
//! A picture is kept as the import keeps every picture: its canonical pixels as a PNG,
//! with nothing of the file's metadata. The name a person gave it is the one thing kept
//! beside it, under `play/pictures/<the image's digest>`, at most 200 characters, kept as
//! given and escaped when it is shown. The same picture sent again under another name
//! keeps the newest name and moves to the front of the list: one picture, one entry. A
//! picture that fails to decode, or to publish, leaves nothing behind.

use std::cell::{Ref, RefCell};
use std::collections::{BTreeSet, HashMap};
use std::io::Cursor;

use image::{ExtendedColorType, ImageEncoder, ImageReader};
use serde::{Deserialize, Serialize};
use serde_json::{Value as Json, json};
use whizbang_core::artifact::{
    self, Artifact, ArtifactId, ArtifactType, Location, Mask, Origin, Shape, Step,
};
use whizbang_core::contract::RunId;
use whizbang_core::identity::{
    DecodeLimits, Digest, IdentityError, PixelDigest, Point, Projection,
};
use whizbang_core::spend::fold::Folded;
use whizbang_core::spend::reading::{Names, Reading};
use whizbang_core::store::{Generation, Store};
use whizbang_serve::escaped;
use whizbang_serve::play::Refused;

use crate::import;

/// What the name of each picture the playground kept starts with; the image's digest's
/// hex follows.
pub const PICTURES: &str = "play/pictures/";

/// The longest name a picture is kept with, in characters.
pub const NAME_LIMIT: usize = 200;

/// The step a drawn location's origin names.
pub const DRAW_STEP: &str = "play-draw";

/// The most points of a drawn polygon (ADR 0002's).
pub const POLYGON_LIMIT: usize = 64;

/// The most points of a drawn stroke or line.
pub const PATH_LIMIT: usize = 512;

/// What is kept beside a picture.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Named {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub at_ms: u64,
    /// The hex of the picture's pixel digest, so that the image a mask lies on is found
    /// by reading these small files (finding O1-31). A name kept before has none, and its
    /// picture's file head is read instead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pixels: Option<String>,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |since| {
            u64::try_from(since.as_millis()).unwrap_or(u64::MAX)
        })
}

/// Keeps a picture the page sent: decoded within the core's limits, refused whole when it
/// is over them (413, naming the limit) or is no picture (400), and otherwise committed
/// with its name beside it in one publication. Its projection is the page's word, else
/// decided as `whizbang store import --picture` decides it: the file's own word, else
/// flat, with a note when it is two to one (plan mU, task H2). A picture kept as a
/// panorama that is not two to one is refused 422 with the import's words.
pub fn picture(
    store: &Store,
    bytes: &[u8],
    name: &str,
    projection: Option<Projection>,
) -> Result<Json, Refused> {
    if name.chars().count() > NAME_LIMIT {
        return Err(Refused::new(
            400,
            "a picture's name is at most 200 characters",
        ));
    }
    let limits = DecodeLimits::default();
    // Decoded once, within the core's limits: what judges the bytes is what is kept.
    let identified =
        whizbang_core::identity::identify(bytes, &limits).map_err(|error| match error {
            IdentityError::Limit(why) => Refused::new(
                413,
                &format!("the picture is over the core's decode limits: {why}"),
            ),
            _ => Refused::new(400, "the body is not a picture this build reads"),
        })?;
    let (width, height) = (identified.pixels.width(), identified.pixels.height());
    let mut note = None;
    let projection = match projection {
        Some(projection) => projection,
        None if import::says_equirectangular(bytes) => Projection::Equirectangular,
        None => {
            if import::not_a_panorama(width, height).is_none() {
                note = Some(
                    "the picture is two to one and says no projection: it is kept as flat; \
                     send it again as 360° if it is a panorama",
                );
            }
            Projection::Flat
        }
    };
    if projection == Projection::Equirectangular
        && let Some(why) = import::not_a_panorama(width, height)
    {
        return Err(Refused::new(422, &escaped(&why)));
    }
    let image = import::image_of_identified(&identified, &limits, projection)
        .map_err(|_| Refused::new(400, "the body is not a picture this build reads"))?;
    let space = image.space();
    let id = image.id();
    let named = Named {
        id: id.to_string(),
        name: name.to_owned(),
        width: space.width(),
        height: space.height(),
        at_ms: now_ms(),
        pixels: Some(image.identity().pixels.0.hex()),
    };
    let text = serde_json::to_vec(&named).map_err(|_| Refused::new(500, "cannot keep the name"))?;
    let beside = vec![(format!("{PICTURES}{}", id.0.hex()), text)];
    let file = Digest::of_bytes(bytes);
    import::commit_to(
        store,
        &Artifact::Image(image),
        Some((import::imported_as(projection), file)),
        &beside,
    )
    .map_err(|_| Refused::new(500, "the store could not keep the picture"))?;
    Ok(json!({"id": named.id, "name": escaped(&named.name),
              "width": named.width, "height": named.height,
              "projection": projection_word(projection), "note": note}))
}

/// A projection as the page reads it.
pub fn projection_word(projection: Projection) -> &'static str {
    match projection {
        Projection::Flat => "flat",
        Projection::Equirectangular => "equirectangular",
    }
}

/// What the name of each mask the page dropped onto a picture starts with; the mask's
/// digest's hex follows (plan mU, task H2).
pub const MASKS: &str = "play/masks/";

/// What is kept beside a mask the page dropped: its name, and the picture it lies on.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MaskNamed {
    pub id: String,
    pub name: String,
    pub onto: String,
    pub at_ms: u64,
}

/// Keeps a grey picture the page dropped onto a stored picture as a mask bound to it (plan
/// mU, task H2), held as `whizbang store import --mask --onto` holds one
/// ([`import::mask_of`]): `onto` must be a picture the store holds (404), the file that
/// picture's size exactly (422, naming both sizes) and every pixel grey and opaque (422,
/// naming where); a body this build does not read is 400. It is decoded within the core's
/// limits, its pixels lowered to the picture's, and committed through the host's writer
/// with its name beside it in one publication: the mask's identity, bound to that picture.
pub fn mask(store: &Store, bytes: &[u8], onto: &str, name: &str) -> Result<Json, Refused> {
    if name.chars().count() > NAME_LIMIT {
        return Err(Refused::new(400, "a mask's name is at most 200 characters"));
    }
    let digest = onto
        .parse::<Digest>()
        .map_err(|_| Refused::new(400, "onto is a picture's identity"))?;
    let no_picture = || Refused::new(404, "the store holds no picture of that identity");
    // The size its header states, against the picture's, before a pixel is decoded.
    let Some((sent_width, sent_height)) = whizbang_serve::play::guard::dimensions(bytes) else {
        return Err(Refused::new(
            400,
            "the body is not a picture this build reads",
        ));
    };
    let other_size = |(w, h): (u32, u32), (width, height): (u32, u32)| {
        Refused::new(
            422,
            &format!(
                "the mask is {w} by {h}, and the picture is {width} by {height}: a mask is \
                 its picture's size exactly"
            ),
        )
    };
    // A picture the playground kept has its size kept beside it, in a small file: a drop
    // of another size is refused from that, before the stored picture is read whole.
    if let Some(kept) = named_size(store, &digest)
        && (sent_width, sent_height) != kept
    {
        return Err(other_size((sent_width, sent_height), kept));
    }
    let image = match read_any(store, onto) {
        Ok(Artifact::Image(image)) => image,
        Ok(_) => return Err(no_picture()),
        Err(refused) if refused.status == 404 => return Err(no_picture()),
        Err(refused) => return Err(refused),
    };
    let space = image.binding().source_space();
    let (width, height) = (space.width(), space.height());
    if (sent_width, sent_height) != (width, height) {
        return Err(other_size((sent_width, sent_height), (width, height)));
    }
    let limits = DecodeLimits {
        max_pixels: u64::from(width) * u64::from(height),
        ..DecodeLimits::default()
    };
    let identified = whizbang_core::identity::identify(bytes, &limits)
        .map_err(|_| Refused::new(400, "the body is not a picture this build reads"))?;
    let decoded = (identified.pixels.width(), identified.pixels.height());
    if decoded != (width, height) {
        return Err(other_size(decoded, (width, height)));
    }
    let file = Digest::of_bytes(bytes);
    let mask = import::mask_of(&identified.pixels, (width, height), &image, digest, file)
        .map_err(|why| Refused::new(422, &escaped(&why)))?;
    let id = mask.id();
    let named = MaskNamed {
        id: id.to_string(),
        name: name.to_owned(),
        onto: onto.to_owned(),
        at_ms: now_ms(),
    };
    let text = serde_json::to_vec(&named).map_err(|_| Refused::new(500, "cannot keep the name"))?;
    let beside = vec![(format!("{MASKS}{}", id.0.hex()), text)];
    import::commit_to(store, &Artifact::from(mask), None, &beside)
        .map_err(|_| Refused::new(500, "the store could not keep the mask"))?;
    Ok(json!({"id": named.id, "type": "mask", "onto": named.onto,
              "name": escaped(&named.name), "width": width, "height": height}))
}

/// The width and height kept beside the picture of this identity, when the playground
/// kept it ([`Named`]); nothing for a picture it did not, or a name it cannot read.
fn named_size(store: &Store, picture: &Digest) -> Option<(u32, u32)> {
    let generation = store.snapshot().ok()?;
    let entry = generation
        .entries()
        .get(&format!("{PICTURES}{}", picture.hex()))?;
    let named: Named = serde_json::from_slice(&store.read(entry).ok()?).ok()?;
    (named.id == picture.to_string()).then_some((named.width, named.height))
}

/// The pictures the playground kept, newest first: at most `limit`, after the picture
/// `after` names when it names one.
pub fn pictures(store: &Store, after: Option<&str>, limit: usize) -> Result<Json, Refused> {
    let generation = store
        .snapshot()
        .map_err(|_| Refused::new(500, "the store could not answer"))?;
    let mut kept: Vec<Named> = generation
        .entries()
        .range(PICTURES.to_owned()..)
        .take_while(|(name, _)| name.starts_with(PICTURES))
        .filter_map(|(_, entry)| {
            let bytes = store.read(entry).ok()?;
            serde_json::from_slice::<Named>(&bytes).ok()
        })
        .collect();
    kept.sort_by(|a, b| b.at_ms.cmp(&a.at_ms).then_with(|| a.id.cmp(&b.id)));
    let start = match after {
        Some(after) => match kept.iter().position(|one| one.id == after) {
            Some(at) => at + 1,
            None => {
                return Err(Refused::new(
                    400,
                    "after names no picture the playground kept",
                ));
            }
        },
        None => 0,
    };
    let listed: Vec<Json> = kept
        .iter()
        .skip(start)
        .take(limit)
        .map(|one| {
            json!({"id": one.id, "name": escaped(&one.name), "width": one.width,
                   "height": one.height, "at_ms": one.at_ms})
        })
        .collect();
    Ok(json!({ "pictures": listed }))
}

/// The picture the playground kept under this identity, as the list shows it, or none.
pub fn kept(store: &Store, id: &str) -> Result<Option<Json>, Refused> {
    let Ok(digest) = id.parse::<Digest>() else {
        return Ok(None);
    };
    let generation = store
        .snapshot()
        .map_err(|_| Refused::new(500, "the store could not answer"))?;
    let Some(entry) = generation.get(&format!("{PICTURES}{}", digest.hex())) else {
        return Ok(None);
    };
    let one =
        (store.read(entry).ok()).and_then(|bytes| serde_json::from_slice::<Named>(&bytes).ok());
    Ok(one.map(|one| {
        json!({"id": one.id, "name": escaped(&one.name), "width": one.width,
               "height": one.height, "at_ms": one.at_ms})
    }))
}

fn not_found() -> Refused {
    Refused::new(404, "the store holds no artifact of that identity")
}

/// Reads the artifact of this identity, of whichever type it is: its type found once
/// (`artifact::type_anywhere`), then it is read.
pub(crate) fn read_any(store: &Store, id: &str) -> Result<Artifact, Refused> {
    let id = id
        .parse::<Digest>()
        .map(ArtifactId)
        .map_err(|_| not_found())?;
    let limits = DecodeLimits::default();
    let generation = store
        .snapshot()
        .map_err(|_| Refused::new(500, "the store could not answer"))?;
    let kind = artifact::type_anywhere(&generation, id).ok_or_else(not_found)?;
    artifact::get_anywhere(store, kind, id, &limits).map_err(|_| not_found())
}

fn png_of(
    width: u32,
    height: u32,
    bytes: &[u8],
    colour: ExtendedColorType,
) -> Result<Vec<u8>, Refused> {
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(bytes, width, height, colour)
        .map_err(|_| Refused::new(500, "cannot draw the artifact"))?;
    Ok(png)
}

/// A PNG at most `edge` pixels on its long side, of a PNG.
fn thumbnail(png: &[u8], edge: u32) -> Result<Vec<u8>, Refused> {
    let decoded = ImageReader::with_format(Cursor::new(png), image::ImageFormat::Png)
        .decode()
        .map_err(|_| Refused::new(500, "cannot draw the artifact"))?;
    let (width, height) = (decoded.width(), decoded.height());
    if width.max(height) <= edge {
        return Ok(png.to_vec());
    }
    let small = decoded.thumbnail(edge, edge).to_rgba8();
    png_of(
        small.width(),
        small.height(),
        small.as_raw(),
        ExtendedColorType::Rgba8,
    )
}

/// An artifact as the page shows it: a picture as its PNG, a mask as a grey picture of its
/// core, a location as JSON; a picture or a mask at most `edge` pixels on its long side
/// when a thumbnail is asked for. Nothing is stored.
pub fn artifact(
    store: &Store,
    id: &str,
    edge: Option<u32>,
) -> Result<(&'static str, Vec<u8>), Refused> {
    let png = match read_any(store, id)? {
        Artifact::Image(image) => image.file().to_vec(),
        Artifact::Mask(mask) => {
            let space = mask.space();
            png_of(
                space.width(),
                space.height(),
                mask.core(),
                ExtendedColorType::L8,
            )?
        }
        Artifact::Location(location) => {
            return Ok((
                "application/json",
                location_json(&location).to_string().into_bytes(),
            ));
        }
        _ => return Err(Refused::new(415, "this artifact has no picture to show")),
    };
    match edge {
        Some(edge) => Ok(("image/png", thumbnail(&png, edge)?)),
        None => Ok(("image/png", png)),
    }
}

fn points_json(points: &[Point]) -> Json {
    Json::Array(points.iter().map(|p| json!([p.x, p.y])).collect())
}

/// A location as the page draws it.
pub fn location_json(location: &Location) -> Json {
    match location.shape() {
        Shape::Box {
            left,
            top,
            right,
            bottom,
        } => json!({"kind": "box", "left": left, "top": top, "right": right, "bottom": bottom}),
        Shape::Polygon { points } => json!({"kind": "polygon", "points": points_json(points)}),
        Shape::Stroke { path, radius } => {
            json!({"kind": "stroke", "points": points_json(path), "radius": radius})
        }
        Shape::Line {
            line: whizbang_core::artifact::Line::Path(path),
            width,
        } => json!({"kind": "line", "points": points_json(path), "width": width}),
        _ => json!({"kind": "other"}),
    }
}

/// A shape drawn on a picture, as the page sends it.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Drawn {
    picture: String,
    shape: Drawing,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Drawing {
    Box {
        left: f64,
        top: f64,
        right: f64,
        bottom: f64,
    },
    Polygon {
        points: Vec<[f64; 2]>,
    },
    Stroke {
        points: Vec<[f64; 2]>,
        radius: f64,
    },
    Line {
        points: Vec<[f64; 2]>,
        width: f64,
    },
}

fn path(points: &[[f64; 2]], most: usize) -> Result<Vec<Point>, Refused> {
    if points.len() > most {
        return Err(Refused::new(
            400,
            &format!("a drawn shape has at most {most} points"),
        ));
    }
    Ok(points.iter().map(|[x, y]| Point { x: *x, y: *y }).collect())
}

/// Commits a shape drawn on a picture of the store as a location bound to that picture
/// (ADR 0002), marked as imported as an import is: the location's identity.
pub fn location(store: &Store, drawn: &Json) -> Result<Json, Refused> {
    let drawn: Drawn = serde_json::from_value(drawn.clone()).map_err(|_| {
        Refused::new(
            400,
            "a drawn location is a picture and a shape: a box, a polygon, a stroke or a line",
        )
    })?;
    let Artifact::Image(image) = read_any(store, &drawn.picture)? else {
        return Err(Refused::new(400, "a location is drawn on a picture"));
    };
    let shape = match drawn.shape {
        Drawing::Box {
            left,
            top,
            right,
            bottom,
        } => Shape::Box {
            left,
            top,
            right,
            bottom,
        },
        Drawing::Polygon { points } => Shape::Polygon {
            points: path(&points, POLYGON_LIMIT)?,
        },
        Drawing::Stroke { points, radius } => Shape::Stroke {
            path: path(&points, PATH_LIMIT)?,
            radius,
        },
        Drawing::Line { points, width } => Shape::Line {
            line: whizbang_core::artifact::Line::Path(path(&points, PATH_LIMIT)?),
            width,
        },
    };
    let origin = Origin::new(Step::new(DRAW_STEP, "1"))
        .map_err(|_| Refused::new(500, "cannot make the location"))?;
    let location = Location::new(image.binding(), shape, origin).map_err(|error| {
        Refused::new(
            400,
            &format!(
                "not a location on that picture: {}",
                escaped(&error.to_string())
            ),
        )
    })?;
    let id = location.id();
    import::commit_to(store, &Artifact::Location(location), None, &[])
        .map_err(|_| Refused::new(500, "the store could not keep the location"))?;
    Ok(json!({ "id": id.to_string() }))
}

/// Millionths of a US dollar as dollars.
#[allow(clippy::cast_precision_loss)]
fn dollars(micros: u128) -> f64 {
    micros as f64 / 1_000_000.0
}

/// The allowance of the newest epoch, what is counted against it since that reset (as
/// `GET /api/spend` counts it), split into what was spent and what runs still going hold
/// beyond it, whether the count is exact or only at least that, and what is left of it, in dollars, none before the first reset; with the number of the generation
/// it was read from. It folds the store's
/// books, so [`Playground`](crate::playing::Playground) keeps the answer for that
/// generation and folds again only when the store has published since.
pub fn allowance(store: &Store) -> Option<(u64, Option<Json>)> {
    let generation = store.snapshot().ok()?;
    let reading = Reading::of(&generation, |entry| store.read(entry));
    let balance = Folded::of(reading).balance();
    let (counted, exactly) = match balance.counted {
        whizbang_core::spend::reading::Counted::Exactly(sum) => (sum.micros(), true),
        whizbang_core::spend::reading::Counted::AtLeast(sum) => (sum.micros(), false),
    };
    // What is counted is what was spent and what runs still going hold beyond it: said
    // apart, so a run going does not read as spent.
    let held = balance.held.micros().min(counted);
    let said = (balance.epoch > 0).then(|| {
        json!({"allowance": dollars(u128::from(balance.allowed.micros())),
               "spent": dollars(counted - held),
               "held": dollars(held),
               "exactly": exactly,
               "left": dollars(u128::from(balance.left.micros()))})
    });
    Some((generation.number(), said))
}

/// What the ledger has settled for a run so far, and what its reservation holds, in
/// dollars: read from the names of that one reservation, as the meter reads them, with
/// no fold of the store's books.
pub fn spend(store: &Store, run: &RunId) -> (f64, f64) {
    let Ok(generation) = store.snapshot() else {
        return (0.0, 0.0);
    };
    match Names::of_run(run, &generation, |entry| store.read(entry)) {
        Some(names) => (
            dollars(names.charged().micros()),
            dollars(u128::from(names.amount().micros())),
        ),
        None => (0.0, 0.0),
    }
}

/// The journal a run that has ended keeps in the store: each line as JSON, in order, and
/// how many events the run counted and did not keep.
pub fn journal(store: &Store, run: &RunId) -> Option<(Vec<Json>, u64)> {
    let generation = store.snapshot().ok()?;
    let entry = generation
        .run(run.as_str())?
        .get(whizbang_core::contract::record::JOURNAL_NAME)?
        .clone();
    let bytes = store.read(&entry).ok()?;
    let journal = whizbang_core::contract::Journal::read(&bytes).ok()?;
    let lines = journal
        .lines()
        .iter()
        .filter_map(|line| serde_json::to_value(line).ok())
        .collect();
    let not_kept = journal.not_kept();
    Some((lines, not_kept.messages().saturating_add(not_kept.events())))
}

// --- a mask over the image it lies on (finding O1-31) ------------------------------------

/// The most pictures of the playground's library looked through for the image a mask
/// lies on, newest first, once the hints have not given it.
pub const LIBRARY_LOOKED_THROUGH: usize = 256;

/// The colours a mask is drawn in over the image it lies on: protected red and the core
/// white, as the tool records draw them (`crates/whizbang-rascal/tests/it/record.rs`);
/// the blend, unlike the records' steps on their dark ground, a blue laid over the image
/// as strongly as the blend weighs, so that a feather fades into the image with no edge
/// and no rings (finding O1-44); where it weighs nothing, the image dimmed, or the
/// records' ground when the image is not found.
const PROTECTED: [u8; 3] = [217, 72, 59];
const CORE: [u8; 3] = [255, 255, 255];
const GROUND: [u8; 3] = [30, 36, 48];
/// The blue of a blend that weighs all it can.
const BLEND: [u8; 3] = [120, 170, 250];
/// How bright the image is left where the mask weighs nothing.
const DIMMED: u32 = 35;

/// `BLEND` laid over `under` as strongly as `blend` weighs, out of 255, rounded.
fn blended(under: [u8; 3], blend: u8) -> [u8; 3] {
    let weight = u32::from(blend);
    let mix = |below: u8, above: u8| {
        ((u32::from(below) * (255 - weight) + u32::from(above) * weight + 127) / 255) as u8
    };
    [
        mix(under[0], BLEND[0]),
        mix(under[1], BLEND[1]),
        mix(under[2], BLEND[2]),
    ]
}

/// How many steps back a mask's provenance is followed, through the masks and locations
/// it was made from.
const PROVENANCE_DEPTH: usize = 8;

/// What finds the image a mask lies on (finding O1-31), over one snapshot of the store,
/// remembering each file it read: a page's record view makes one and asks it of every
/// mask. It looks, in order, through the mask's provenance (the inputs of each step that
/// made it, and of the masks and locations those were made from, which finds a picture
/// imported from the command line too, though the library does not list it); the
/// caller's hints (the pictures of the run, and of the runs it called); and last the
/// newest pictures of the playground's library of the mask's size, by the pixel digest
/// kept beside each name, or, for a name kept before that was kept, the picture's file
/// head. No picture is decoded to find it.
pub struct Finder<'a> {
    store: &'a Store,
    generation: Generation,
    pixels: RefCell<HashMap<Digest, Option<PixelDigest>>>,
    library: RefCell<Option<Vec<Named>>>,
}

impl<'a> Finder<'a> {
    pub fn new(store: &'a Store) -> Result<Finder<'a>, Refused> {
        let generation = store
            .snapshot()
            .map_err(|_| Refused::new(500, "the store could not answer"))?;
        Ok(Finder {
            store,
            generation,
            pixels: RefCell::default(),
            library: RefCell::default(),
        })
    }

    /// The pixel digest the store's image of this identity says it has, read once.
    fn pixels_of(&self, id: Digest) -> Option<PixelDigest> {
        if let Some(known) = self.pixels.borrow().get(&id) {
            return *known;
        }
        let name = artifact::name(ArtifactType::Image, ArtifactId(id));
        let found = (self.generation.get(&name))
            .and_then(|entry| self.store.read(entry).ok())
            .and_then(|bytes| artifact::image_pixels_of(&bytes));
        self.pixels.borrow_mut().insert(id, found);
        found
    }

    /// The artifact of this identity and type, when the store holds it.
    fn artifact(&self, id: Digest, kind: ArtifactType) -> Option<Artifact> {
        let entry = self.generation.get(&artifact::name(kind, ArtifactId(id)))?;
        let bytes = self.store.read(entry).ok()?;
        Artifact::from_bytes_as(kind, &bytes, &DecodeLimits::default()).ok()
    }

    /// The image among the inputs of these steps, or of the masks and locations among
    /// them, `depth` steps back at most.
    fn provenance(
        &self,
        steps: &[Step],
        want: PixelDigest,
        depth: usize,
        seen: &mut BTreeSet<Digest>,
    ) -> Option<ArtifactId> {
        let inputs: Vec<Digest> = (steps.iter())
            .flat_map(|step| step.inputs.iter().map(|(_, id)| *id))
            .collect();
        if let Some(found) = inputs.iter().find(|id| self.pixels_of(**id) == Some(want)) {
            return Some(ArtifactId(*found));
        }
        if depth == 0 {
            return None;
        }
        for id in inputs {
            if !seen.insert(id) {
                continue;
            }
            let earlier = match (self.artifact(id, ArtifactType::Mask))
                .or_else(|| self.artifact(id, ArtifactType::Location))
            {
                Some(Artifact::Mask(mask)) => mask.origin().steps().to_vec(),
                Some(Artifact::Location(location)) => location.origin().steps().to_vec(),
                _ => continue,
            };
            if let Some(found) = self.provenance(&earlier, want, depth - 1, seen) {
                return Some(found);
            }
        }
        None
    }

    /// The library's names, newest first, read once and only when asked for.
    fn library(&self) -> Ref<'_, Option<Vec<Named>>> {
        if self.library.borrow().is_none() {
            let mut listed: Vec<Named> = (self.generation.entries())
                .range(PICTURES.to_owned()..)
                .take_while(|(name, _)| name.starts_with(PICTURES))
                .filter_map(|(_, entry)| {
                    serde_json::from_slice::<Named>(&self.store.read(entry).ok()?).ok()
                })
                .collect();
            listed.sort_by(|a, b| b.at_ms.cmp(&a.at_ms).then_with(|| a.id.cmp(&b.id)));
            *self.library.borrow_mut() = Some(listed);
        }
        self.library.borrow()
    }

    /// The identity of the image the mask lies on, when the store holds it.
    pub fn image_on(&self, mask: &Mask, hints: &[ArtifactId]) -> Option<ArtifactId> {
        let want = mask.image();
        let mut seen = BTreeSet::new();
        let steps = mask.origin().steps();
        if let Some(found) = self.provenance(steps, want, PROVENANCE_DEPTH, &mut seen) {
            return Some(found);
        }
        if let Some(found) = hints.iter().find(|id| self.pixels_of(id.0) == Some(want)) {
            return Some(*found);
        }
        let space = mask.space();
        let hex = want.0.hex();
        let library = self.library();
        let sized = (library.iter().flatten())
            .filter(|one| one.width == space.width() && one.height == space.height())
            .take(LIBRARY_LOOKED_THROUGH);
        for one in sized {
            let Ok(id) = one.id.parse::<Digest>() else {
                continue;
            };
            let matches = match &one.pixels {
                Some(pixels) => *pixels == hex,
                None => self.pixels_of(id) == Some(want),
            };
            if matches {
                return Some(ArtifactId(id));
            }
        }
        None
    }
}

/// A mask drawn over the image it lies on, as a PNG: what the page shows of a mask
/// (finding O1-31). The image is found as [`Finder`] finds it, `on` its hint; when the
/// store holds none, the mask is drawn on the records' ground. 400 for an `on` that is no
/// identity, 415 for an artifact that is no mask.
pub fn overlay(
    store: &Store,
    id: &str,
    on: Option<&str>,
) -> Result<(&'static str, Vec<u8>), Refused> {
    let hints: Vec<ArtifactId> = match on {
        None => Vec::new(),
        Some(on) => vec![
            on.parse::<Digest>()
                .map(ArtifactId)
                .map_err(|_| Refused::new(400, "on is the identity of a picture"))?,
        ],
    };
    let Artifact::Mask(mask) = read_any(store, id)? else {
        return Err(Refused::new(415, "this artifact is no mask"));
    };
    let space = mask.space();
    let (width, height) = (space.width(), space.height());
    let limits = DecodeLimits::default();
    let under = Finder::new(store)?
        .image_on(&mask, &hints)
        .and_then(|image| {
            let found = artifact::get(store, artifact::ArtifactType::Image, image, &limits).ok()?;
            let Artifact::Image(image) = found else {
                return None;
            };
            let pixels = image.pixels(&limits).ok()?;
            (pixels.width() == width && pixels.height() == height).then(|| pixels.rgba().to_vec())
        });
    let mut picture = whizbang_core::evidence::Picture::new(width, height, GROUND);
    for y in 0..height {
        for x in 0..width {
            let at = (y * width + x) as usize;
            let (core, blend, protect) = (mask.core()[at], mask.blend()[at], mask.protect()[at]);
            let colour = if protect != 0 {
                PROTECTED
            } else if core != 0 {
                CORE
            } else {
                let below = match &under {
                    Some(rgba) => {
                        let dim = |c: u8| (u32::from(c) * DIMMED / 100) as u8;
                        [
                            dim(rgba[at * 4]),
                            dim(rgba[at * 4 + 1]),
                            dim(rgba[at * 4 + 2]),
                        ]
                    }
                    None => GROUND,
                };
                blended(below, blend)
            };
            picture.set(i64::from(x), i64::from(y), colour);
        }
    }
    let png = picture
        .png()
        .map_err(|_| Refused::new(500, "cannot draw the mask"))?;
    Ok(("image/png", png))
}
