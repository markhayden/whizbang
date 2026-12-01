//! The result's routes (plan m5, task W2; ADR 0041, "Routes"): a run's record as the
//! result screen reads it, the command line that makes its call again, and what the run
//! kept as its diagnostics, one by its name (finding O1-24 of milestone E): [`ROUTES`],
//! registered by one line in [`super::routes`]'s list of tables. Each answers what the
//! [`super::Play`] says, every text of it escaped there.

use super::Shared;
use super::guard::Guarded;
use super::http::Response;
use super::routes::{Body, Route, refused_by_play, run_of};

/// The result's routes.
pub(crate) const ROUTES: &[Route] = &[RECORD, COMMAND, DIAGNOSTIC];

/// `GET /api/runs/{id}/record`.
pub(crate) const RECORD: Route = Route {
    method: "GET",
    pattern: "/api/runs/{id}/record",
    body: Body::None,
    query: &[],
    handler: record,
};

/// `GET /api/runs/{id}/command`.
pub(crate) const COMMAND: Route = Route {
    method: "GET",
    pattern: "/api/runs/{id}/command",
    body: Body::None,
    query: &[],
    handler: command,
};

/// `GET /api/runs/{id}/diagnostics/{name}`.
pub(crate) const DIAGNOSTIC: Route = Route {
    method: "GET",
    pattern: "/api/runs/{id}/diagnostics/{id}",
    body: Body::None,
    query: &[],
    handler: diagnostic,
};

/// What a diagnostic is served under beside its type: it is the run's file, never a page,
/// so it may load nothing and run nothing, whatever it holds.
const DIAGNOSTIC_POLICY: &str = "default-src 'none'; sandbox";

fn diagnostic(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let run = match run_of(guarded) {
        Ok(run) => run,
        Err(refused) => return refused,
    };
    // Only the name of a diagnostic: a lower-case letter or a digit, then lower-case
    // letters, digits, `_`, `-` or `.`; so no name reaches the store as a path.
    let name = guarded
        .params
        .get(1)
        .map(String::as_str)
        .unwrap_or_default();
    if !whizbang_core::contract::record::is_diagnostic_name(name) {
        return Response::refused(404, "the run keeps no diagnostic of that name");
    }
    let _making = match super::routes::making(shared, false) {
        Ok(place) => place,
        Err(refused) => return refused,
    };
    match shared.play.diagnostic(&run, name) {
        Ok((content_type, bytes)) => Response::bytes(200, content_type, bytes)
            .with("Content-Security-Policy", DIAGNOSTIC_POLICY),
        Err(refused) => refused_by_play(&refused),
    }
}

fn record(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let run = match run_of(guarded) {
        Ok(run) => run,
        Err(refused) => return refused,
    };
    match shared.play.record(&run) {
        Ok(said) => Response::json(200, &said),
        Err(refused) => refused_by_play(&refused),
    }
}

fn command(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let run = match run_of(guarded) {
        Ok(run) => run,
        Err(refused) => return refused,
    };
    match shared.play.command(&run) {
        Ok(said) => Response::json(200, &said),
        Err(refused) => refused_by_play(&refused),
    }
}
