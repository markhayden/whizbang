//! What the page reads of an artifact that is no picture (plan mU, task H1): a band
//! profile, a series or a plan as JSON; one plane of a mask as a grey picture; and what a
//! mask carries beside its planes. Each is made from the artifact's own reader
//! (`whizbang_core::artifact`), numbers as numbers and every text escaped, and every list
//! bounded: a series' rows at most the height of the image it was made on and at most
//! [`ROWS_MOST`], each row at most [`CHANNELS_MOST`] values; a band profile's half-widths,
//! one a row, likewise. An artifact over a bound is refused 413, naming the bound; the
//! host holds the answer's bytes to its own bound (`whizbang_serve::play::data`).
//!
//! A mask's prescriptions are read as the core reads them: a kind of prescription this
//! build does not know is refused by the mask's reader (`artifact/mask.rs`), so a mask
//! that holds one is never read, here or anywhere; each kind it knows is given here by
//! its name, `tone_ramp` the one today.

use std::io::Cursor;

use image::{DynamicImage, ExtendedColorType, GrayImage, ImageEncoder};
use serde_json::{Value as Json, json};
use whizbang_core::artifact::{
    Artifact, BandProfile, Mask, Plan, Prescription, Profile, Series, UseCase,
};
use whizbang_core::identity::{Binding, Projection};
use whizbang_core::store::Store;
use whizbang_serve::escaped;
use whizbang_serve::play::Refused;

use crate::play_kept::read_any;

/// The most rows a series or a band profile is read with.
pub const ROWS_MOST: usize = 65_536;

/// The most values a row of a series is read with.
pub const CHANNELS_MOST: u32 = 4;

fn over(why: &str) -> Refused {
    Refused::new(413, why)
}

/// What every one of these says of the image the artifact lies on: its pixel digest and
/// its size and projection.
fn on(binding: &Binding) -> Json {
    let space = binding.source_space();
    let projection = match space.projection() {
        Projection::Flat => "flat",
        Projection::Equirectangular => "equirectangular",
    };
    json!({"image": binding.source().to_string(), "width": space.width(),
           "height": space.height(), "projection": projection})
}

/// The rows of an image of this height that `rows` rows may be read as: refused over
/// the height or over [`ROWS_MOST`].
fn rows_within(what: &str, rows: usize, height: u32) -> Result<(), Refused> {
    if rows > ROWS_MOST {
        return Err(over(&format!(
            "{what} has {rows} rows: over the bound of {ROWS_MOST}"
        )));
    }
    if rows as u64 > u64::from(height) {
        return Err(over(&format!(
            "{what} has {rows} rows: over the bound of its image's height, {height}"
        )));
    }
    Ok(())
}

/// A series as the page reads it: its name and unit, escaped; its channels; and its rows,
/// each with its values, in order.
pub fn series_json(series: &Series) -> Result<Json, Refused> {
    let channels = series.channels();
    if channels > CHANNELS_MOST {
        return Err(over(&format!(
            "a series has {channels} channels: over the bound of {CHANNELS_MOST}"
        )));
    }
    let height = series.binding().source_space().height();
    rows_within("a series", series.rows().len(), height)?;
    let values: Vec<Json> = (series.values().chunks(channels as usize))
        .map(|row| json!(row))
        .collect();
    Ok(json!({
        "type": "series",
        "id": series.id().to_string(),
        "on": on(series.binding()),
        "name": escaped(series.name()),
        "unit": escaped(series.unit()),
        "channels": channels,
        "rows": series.rows(),
        "values": values,
    }))
}

/// A band profile as the page reads it: the line it follows, its centre column, its least
/// half-width, its half-width a row, its windows and its constants' name, escaped.
pub fn band_json(band: &BandProfile) -> Result<Json, Refused> {
    let height = band.binding().source_space().height();
    rows_within("a band profile", band.half().len(), height)?;
    let windows = band.windows();
    Ok(json!({
        "type": "band_profile",
        "id": band.id().to_string(),
        "on": on(band.binding()),
        "line": band.line().to_string(),
        "column": band.column(),
        "thin": band.thin(),
        "half": band.half(),
        "windows": {"gap": windows.gap, "step_columns": windows.step_columns,
                    "texture_columns": windows.texture_columns},
        "constants": escaped(band.constants()),
    }))
}

/// A plan as the page reads it: the strip taken from each side of the seam, and the
/// panorama's columns each half of the canvas holds.
pub fn plan_json(plan: &Plan) -> Json {
    json!({
        "type": "plan",
        "id": plan.id().to_string(),
        "on": on(plan.binding()),
        "strip": plan.strip(),
        "left_span": plan.left_span(),
        "right_span": plan.right_span(),
    })
}

/// The data of a band profile, a series or a plan of the store: 404 for none of that
/// identity, 415 for an artifact of another type.
pub fn data(store: &Store, id: &str) -> Result<Json, Refused> {
    match read_any(store, id)? {
        Artifact::BandProfile(band) => band_json(&band),
        Artifact::Series(series) => series_json(&series),
        Artifact::Plan(plan) => Ok(plan_json(&plan)),
        _ => Err(Refused::new(
            415,
            "this artifact's data is read elsewhere: a picture or a mask as a picture, a location as its shape",
        )),
    }
}

fn mask_of(store: &Store, id: &str) -> Result<Mask, Refused> {
    match read_any(store, id)? {
        Artifact::Mask(mask) => Ok(mask),
        _ => Err(Refused::new(415, "this artifact is no mask")),
    }
}

/// One plane of a mask of the store, `core`, `blend` or `protect`, as an 8-bit grey PNG,
/// at most `edge` pixels on its long side when that is asked: 404 for another name, 415
/// for an artifact that is no mask.
pub fn plane(
    store: &Store,
    id: &str,
    name: &str,
    edge: Option<u32>,
) -> Result<(&'static str, Vec<u8>), Refused> {
    let mask = mask_of(store, id)?;
    let bytes = match name {
        "core" => mask.core(),
        "blend" => mask.blend(),
        "protect" => mask.protect(),
        _ => {
            return Err(Refused::new(
                404,
                "a mask's planes are core, blend and protect",
            ));
        }
    };
    let space = mask.space();
    let cannot = || Refused::new(500, "cannot draw the plane");
    let mut grey =
        GrayImage::from_raw(space.width(), space.height(), bytes.to_vec()).ok_or_else(cannot)?;
    if let Some(edge) = edge
        && space.width().max(space.height()) > edge
    {
        grey = DynamicImage::ImageLuma8(grey)
            .thumbnail(edge, edge)
            .to_luma8();
    }
    let mut png = Cursor::new(Vec::new());
    image::codecs::png::PngEncoder::new(&mut png)
        .write_image(
            grey.as_raw(),
            grey.width(),
            grey.height(),
            ExtendedColorType::L8,
        )
        .map_err(|_| cannot())?;
    Ok(("image/png", png.into_inner()))
}

fn use_case_name(use_case: UseCase) -> &'static str {
    match use_case {
        UseCase::Seam => "seam",
        UseCase::Remove => "remove",
        UseCase::Repair => "repair",
        UseCase::Protect => "protect",
        UseCase::Custom => "custom",
    }
}

fn prescription_json(prescription: &Prescription) -> Result<Json, Refused> {
    Ok(match prescription {
        Prescription::ToneRamp {
            version,
            step,
            share,
        } => json!({"kind": "tone_ramp", "version": version, "share": share,
                    "step": series_json(step)?}),
    })
}

/// What a mask of the store carries beside its planes: its use case, its support box
/// (left, top, right, bottom; none when nothing weighs), its band profile and feather
/// when it has them (each as [`band_json`] and [`series_json`] give them), and its
/// prescriptions, in order. 415 for an artifact that is no mask.
pub fn mask_data(store: &Store, id: &str) -> Result<Json, Refused> {
    let mask = mask_of(store, id)?;
    let profile = match mask.profile() {
        Some(Profile { band, sigma }) => {
            json!({"band": band_json(band)?, "sigma": series_json(sigma)?})
        }
        None => Json::Null,
    };
    let prescriptions = (mask.prescriptions().iter())
        .map(prescription_json)
        .collect::<Result<Vec<Json>, Refused>>()?;
    Ok(json!({
        "type": "mask",
        "id": mask.id().to_string(),
        "on": on(mask.binding()),
        "use_case": use_case_name(mask.use_case()),
        "support": mask.support(),
        "profile": profile,
        "prescriptions": prescriptions,
    }))
}
