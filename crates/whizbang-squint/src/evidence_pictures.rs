//! The evidence pictures of squint's measuring tools (finding O1-24 of milestone E's
//! walkthroughs; the owner's decision of 2026-12-01): `edge_similarity`, `change_map` and
//! `align` each keep, beside the number they report, a picture that lets a person confirm
//! or deny it by eye. Each is drawn from the arrays the number was computed from, at the
//! size it was computed at, by the core's drawing helper ([`whizbang_core::evidence`]),
//! and kept as the run's diagnostic [`name_of`] with `write_exact`: never an output, so no
//! judge and no later step is handed it, and `details` hands on nothing new.
//!
//! The key of each picture is said here once, in plain words ([`key_of`]), so that the
//! playground, the command line and the record say the same thing.

use whizbang_core::evidence::{Caption, Picture, Rgb, channel, enlargement, scaled};

use crate::align::gray::Gray;
use crate::compare::{self, Edges};

/// The diagnostic each tool keeps its picture under.
pub const EDGE_SIMILARITY: &str = "edge_similarity-evidence.png";
pub const CHANGE_MAP: &str = "change_map-evidence.png";
pub const ALIGN: &str = "align-evidence.png";

/// `edge_similarity`'s two edge maps, each alone (plan mU, task B0f, item 4): kept beside
/// its evidence picture, never an output (carry-over, O1-24).
pub const EDGE_SIMILARITY_FRAME_EDGES: &str = "edge_similarity-frame-edges.png";
pub const EDGE_SIMILARITY_AGAINST_EDGES: &str = "edge_similarity-against-edges.png";

/// What each picture's colours mean, in plain words.
pub const EDGE_SIMILARITY_KEY: &str = "White: an edge in both images. Magenta: an edge only in \
    frame. Green: an edge only in against. An edge is a pixel above its own map's 75th \
    percentile, printed under the picture; brighter is stronger, and faint grey is an edge \
    below that threshold. The colours are a view of the score, not the score: the 75th \
    percentile line is the picture's own, while edge_similarity correlates the strength of \
    every pixel.";
pub const CHANGE_MAP_KEY: &str = "Red: the pixels counted in changed_fraction, where the \
    locally normalised luminance differs by more than 1 unit. The rest is frame, dimmed. It is \
    drawn in frame's grid, so it assumes the pair is aligned.";
pub const ALIGN_KEY: &str = "Green: image's structure pixels that agree with against under \
    the transform (inliers). Red: those that do not (outliers). Grey: flat pixels, not \
    counted. Dark: outside the overlap, not measured. Yellow: against's frame, as the \
    transform places it on image.";

/// The diagnostic an action keeps its evidence picture under, by the action's name.
pub fn name_of(action: &str) -> Option<&'static str> {
    match action {
        compare::EDGE_SIMILARITY => Some(EDGE_SIMILARITY),
        compare::CHANGE_MAP => Some(CHANGE_MAP),
        crate::align::NAME => Some(ALIGN),
        _ => None,
    }
}

/// What the colours of an action's evidence picture mean, by the action's name.
pub fn key_of(action: &str) -> Option<&'static str> {
    match action {
        compare::EDGE_SIMILARITY => Some(EDGE_SIMILARITY_KEY),
        compare::CHANGE_MAP => Some(CHANGE_MAP_KEY),
        crate::align::NAME => Some(ALIGN_KEY),
        _ => None,
    }
}

const WHITE: Rgb = [255, 255, 255];
const MAGENTA: Rgb = [255, 0, 255];
const GREEN: Rgb = [40, 220, 90];
const RED: Rgb = [235, 40, 40];
const YELLOW: Rgb = [255, 214, 0];
const GROUND: Rgb = [16, 16, 16];
/// The border around `align`'s picture, and its colour.
const BORDER: u32 = 6;
const BORDER_GROUND: Rgb = [40, 40, 40];
/// An edge over its threshold is drawn at least this bright, so a faint one still shows;
/// one in both at least [`BOTH_FLOOR`], so a weak shared edge never reads as the faint
/// grey of an edge under the threshold, which is at most a quarter.
const FLOOR: f64 = 0.35;
const BOTH_FLOOR: f64 = 0.6;

/// The values at the 75th and the 99th percentiles (the nearest rank below each). The
/// value at a rank is the same whatever order a selection leaves the rest in.
fn percentiles(values: &[f32]) -> (f32, f32) {
    if values.is_empty() {
        return (0.0, 0.0);
    }
    let mut copy = values.to_vec();
    let rank = |share: f64| ((copy.len() - 1) as f64 * share).floor() as usize;
    let (third, top) = (rank(0.75), rank(0.99));
    let high = *copy.select_nth_unstable_by(top, f32::total_cmp).1;
    let low = *copy[..=top].select_nth_unstable_by(third, f32::total_cmp).1;
    (low, high)
}

/// One edge map alone, at the working size: each pixel's strength in grey, white at the
/// map's own 99th percentile and over it, black at none; enlarged as the evidence picture
/// is, with no caption.
pub(crate) fn edge_map(map: &Gray) -> Picture {
    let (_, top) = percentiles(&map.data);
    let full = if top > 0.0 { f64::from(top) } else { 1.0 };
    let mut picture = Picture::new(map.width as u32, map.height as u32, [0, 0, 0]);
    for (at, value) in map.data.iter().enumerate() {
        let v = (f64::from(*value) / full).clamp(0.0, 1.0);
        let (x, y) = (at % map.width, at / map.width);
        picture.set(x as i64, y as i64, [channel(v); 3]);
    }
    let factor = enlargement(picture.width(), picture.height());
    picture.enlarged(factor)
}

/// `edge_similarity`'s picture, from its two edge maps at the working size: white where
/// both are over their own 75th percentile, magenta where only `frame`'s is, green where
/// only `against`'s is, faint grey under the threshold; brightness by strength, each map
/// against its own 99th percentile. The thresholds and both measurements are printed
/// under it: a picture of little white can still score high when edges are faint
/// everywhere.
pub(crate) fn edges(ea: &Gray, eb: &Gray, measured: &Edges) -> Picture {
    let ((ta, top_a), (tb, top_b)) = (percentiles(&ea.data), percentiles(&eb.data));
    let full = |top: f32| if top > 0.0 { f64::from(top) } else { 1.0 };
    let (fa, fb) = (full(top_a), full(top_b));
    let mut picture = Picture::new(ea.width as u32, ea.height as u32, GROUND);
    for (at, (a, b)) in ea.data.iter().zip(eb.data.iter()).enumerate() {
        let (sa, sb) = (f64::from(*a) / fa, f64::from(*b) / fb);
        let (over_a, over_b) = (*a > ta && *a > 0.0, *b > tb && *b > 0.0);
        let colour = match (over_a, over_b) {
            (true, true) => scaled(WHITE, sa.max(sb).clamp(BOTH_FLOOR, 1.0)),
            (true, false) => scaled(MAGENTA, sa.clamp(FLOOR, 1.0)),
            (false, true) => scaled(GREEN, sb.clamp(FLOOR, 1.0)),
            (false, false) => {
                let v = 16.0 / 255.0 + 48.0 / 255.0 * sa.max(sb).min(1.0);
                [channel(v); 3]
            }
        };
        let (x, y) = (at % ea.width, at / ea.width);
        picture.set(x as i64, y as i64, colour);
    }
    let factor = enlargement(picture.width(), picture.height());
    picture.enlarged(factor).captioned(&[
        Caption::key(WHITE, "edge in both"),
        Caption::key(MAGENTA, "edge only in frame"),
        Caption::key(GREEN, "edge only in against"),
        Caption::words(&format!(
            "an edge is over its map's 75th percentile: frame {ta:.4}, against {tb:.4}"
        )),
        Caption::words(&format!(
            "edge_similarity {:.3}, edge_energy {:.4}",
            measured.similarity, measured.energy
        )),
        Caption::words("the colours are a view of the score: the 75th percentile line is the picture's, not the score's"),
    ])
}

/// `change_map`'s picture: `frame`'s blurred luminance at the working size, dimmed, and
/// in red each pixel it counted as changed.
pub(crate) fn changes(frame: &Gray, counted: &[bool], fraction: f64) -> Picture {
    let mut picture = Picture::new(frame.width as u32, frame.height as u32, GROUND);
    for (at, (luma, changed)) in frame.data.iter().zip(counted.iter()).enumerate() {
        let colour = if *changed {
            RED
        } else {
            [channel(0.35 * f64::from(*luma)); 3]
        };
        let (x, y) = (at % frame.width, at / frame.width);
        picture.set(x as i64, y as i64, colour);
    }
    let factor = enlargement(picture.width(), picture.height());
    picture.enlarged(factor).captioned(&[
        Caption::key(
            RED,
            &format!(
                "counted in changed_fraction: {:.1}% of pixels",
                fraction * 100.0
            ),
        ),
        Caption::words("a difference over 1 unit, in frame's grid: it assumes the pair is aligned"),
    ])
}

/// What `align` keeps of its finest level to draw its picture from, when the pair
/// registered: the image's luminance there, the class of each pixel in the inlier count,
/// and the corners of `against`'s frame carried onto it by the transform.
#[derive(Debug, Clone, PartialEq)]
pub struct Inliers {
    pub width: usize,
    pub height: usize,
    pub luminance: Vec<f32>,
    /// One of [`OUTSIDE`], [`FLAT`], [`INLIER`] and [`OUTLIER`] a pixel.
    pub class: Vec<u8>,
    pub frame: [(f64, f64); 4],
}

/// A pixel in the margin or outside the overlap: not measured.
pub const OUTSIDE: u8 = 0;
/// A flat pixel inside the overlap: not counted.
pub const FLAT: u8 = 1;
/// A structure pixel that agrees under the transform.
pub const INLIER: u8 = 2;
/// One that does not.
pub const OUTLIER: u8 = 3;

/// `align`'s evidence picture, drawn from what it kept of its finest level; none when
/// the pair did not register.
pub fn aligned(found: &crate::align::Aligned) -> Option<Picture> {
    let kept = found.inliers.as_ref()?;
    let quality = found.quality;
    Some(inliers(kept, quality.inlier_fraction, quality.overlap))
}

/// `align`'s picture, from what it kept of its finest level.
fn inliers(kept: &Inliers, inlier_fraction: f64, overlap: f64) -> Picture {
    let mut picture = Picture::new(kept.width as u32, kept.height as u32, GROUND);
    for (at, (luma, class)) in kept.luminance.iter().zip(kept.class.iter()).enumerate() {
        let luma = f64::from(*luma);
        let colour = match *class {
            INLIER => GREEN,
            OUTLIER => RED,
            FLAT => [channel(0.45 * luma); 3],
            _ => [channel(0.12 * luma); 3],
        };
        let (x, y) = (at % kept.width, at / kept.width);
        picture.set(x as i64, y as i64, colour);
    }
    let factor = enlargement(picture.width(), picture.height());
    // A border, so a frame that matches the image's own edge, or lies just past it, is
    // seen whole.
    let mut picture = picture.enlarged(factor).bordered(BORDER, BORDER_GROUND);
    let (k, at) = (f64::from(factor), f64::from(BORDER));
    let corners = kept.frame.map(|(x, y)| (x * k + at, y * k + at));
    picture.outline(&corners, YELLOW);
    picture.captioned(&[
        Caption::key(GREEN, "inlier: structure that agrees"),
        Caption::key(RED, "outlier: structure that does not"),
        Caption::key(YELLOW, "against's frame, placed by the transform"),
        Caption::words(&format!(
            "inlier_fraction {inlier_fraction:.2}, overlap {overlap:.2}; grey flat, dark not measured"
        )),
    ])
}
