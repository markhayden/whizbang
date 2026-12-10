//! The artifact data routes (plan mU, task H1; ADR 0041, "Routes"): what the page reads of
//! an artifact that is no picture, [`ROUTES`], registered by one line in
//! [`super::routes`]'s list of tables.
//!
//! - `GET /api/artifacts/{id}/data`: a band profile, a series or a plan as JSON.
//! - `GET /api/artifacts/{id}/plane/{core|blend|protect}`: one plane of a mask as an 8-bit
//!   grey PNG, at most `edge` pixels on its long side when that is asked.
//! - `GET /api/artifacts/{id}/mask-data`: what a mask carries beside its planes, as JSON.
//!
//! Each passes the guard as every route does, takes one of the places of what is shown
//! whole (a plane asked with `edge`, one of the thumbnails'), as the thumbnail route does,
//! and answers what the [`super::Play`] says, its texts escaped there. A JSON answer is at
//! most [`DATA_MOST_BYTES`], else 413 naming that bound. Every answer of these handlers, a
//! refusal of theirs too, is served under [`DATA_POLICY`] beside the
//! `X-Content-Type-Options: nosniff` every answer carries: it is data, never a page. The
//! guard's own refusals (401 and 403, a field or a body the route does not take, and 404 or
//! 405 for no route) come before a handler and carry the `nosniff` alone.

use super::Shared;
use super::guard::Guarded;
use super::http::Response;
use super::routes::{Body, Route, edge_asked, making, refused_by_play};

/// The data routes.
pub(crate) const ROUTES: &[Route] = &[DATA, PLANE, MASK_DATA];

/// `GET /api/artifacts/{id}/data`.
pub(crate) const DATA: Route = Route {
    method: "GET",
    pattern: "/api/artifacts/{id}/data",
    body: Body::None,
    query: &[],
    handler: data,
};

/// `GET /api/artifacts/{id}/plane/{name}`.
pub(crate) const PLANE: Route = Route {
    method: "GET",
    pattern: "/api/artifacts/{id}/plane/{id}",
    body: Body::None,
    query: &["edge"],
    handler: plane,
};

/// `GET /api/artifacts/{id}/mask-data`.
pub(crate) const MASK_DATA: Route = Route {
    method: "GET",
    pattern: "/api/artifacts/{id}/mask-data",
    body: Body::None,
    query: &[],
    handler: mask_data,
};

/// The most bytes of a JSON answer of these routes: 4 MiB.
pub const DATA_MOST_BYTES: usize = 4 * 1024 * 1024;

/// The planes of a mask a page may ask for, by name.
pub const PLANES: [&str; 3] = ["core", "blend", "protect"];

/// What every answer of these routes is served under: the policy of a run's diagnostic,
/// so that what it holds may load nothing and run nothing.
pub const DATA_POLICY: &str = "default-src 'none'; sandbox";

fn id_of<'a>(guarded: &'a Guarded<'_>) -> &'a str {
    guarded
        .params
        .first()
        .map(String::as_str)
        .unwrap_or_default()
}

/// The answer under [`DATA_POLICY`].
fn served(response: Response) -> Response {
    response.with("Content-Security-Policy", DATA_POLICY)
}

/// A JSON answer, or 413 naming the bound when it is over [`DATA_MOST_BYTES`].
fn bounded(said: &serde_json::Value) -> Response {
    let bytes = said.to_string().into_bytes();
    if bytes.len() > DATA_MOST_BYTES {
        return Response::refused(
            413,
            &format!("the artifact's data is over the bound of 4 MiB ({DATA_MOST_BYTES} bytes)"),
        );
    }
    Response::bytes(200, "application/json", bytes)
}

fn data(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let _making = match making(shared, false) {
        Ok(place) => place,
        Err(refused) => return served(refused),
    };
    served(match shared.play.artifact_data(id_of(guarded)) {
        Ok(said) => bounded(&said),
        Err(refused) => refused_by_play(&refused),
    })
}

fn mask_data(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let _making = match making(shared, false) {
        Ok(place) => place,
        Err(refused) => return served(refused),
    };
    served(match shared.play.mask_data(id_of(guarded)) {
        Ok(said) => bounded(&said),
        Err(refused) => refused_by_play(&refused),
    })
}

fn plane(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    // Only the three names: nothing else reaches the door, so no name is read as a path.
    let name = guarded
        .params
        .get(1)
        .map(String::as_str)
        .unwrap_or_default();
    if !PLANES.contains(&name) {
        return served(Response::refused(
            404,
            "a mask's planes are core, blend and protect",
        ));
    }
    let edge = match edge_asked(guarded) {
        Ok(edge) => edge,
        Err(refused) => return served(refused),
    };
    let _making = match making(shared, edge.is_some()) {
        Ok(place) => place,
        Err(refused) => return served(refused),
    };
    served(match shared.play.plane(id_of(guarded), name, edge) {
        Ok((content_type, bytes)) => Response::bytes(200, content_type, bytes),
        Err(refused) => refused_by_play(&refused),
    })
}

#[cfg(test)]
mod tests {
    use super::{DATA_MOST_BYTES, bounded};

    #[test]
    fn an_answer_over_four_mebibytes_is_refused_413_naming_the_bound() {
        // A series of 65,536 rows of four values each, the most a row is read with, can
        // be over the bound: the bytes are held as well as the rows and the values.
        let row = serde_json::json!([1.0 / 3.0, 2.0 / 3.0, 1.0 / 7.0, 1.0 / 9.0]);
        let mut rows = vec![row; 65_536];
        let over = bounded(&serde_json::json!({ "values": rows }));
        assert_eq!(over.status, 413);
        let said = String::from_utf8(over.body).unwrap_or_default();
        assert!(
            said.contains("over the bound of 4 MiB (4194304 bytes)"),
            "{said}"
        );
        rows.truncate(1024);
        let within = bounded(&serde_json::json!({ "values": rows }));
        assert_eq!(within.status, 200);
        assert!(within.body.len() <= DATA_MOST_BYTES);
    }
}
