//! The route of a run's calls (plan mU, task B5b; D-05; ADR 0041, `docs/adr/0041/b5b.md`):
//! `GET /api/runs/{id}/calls`, the run's call and each run its record links it to before
//! it, in five forms, as the [`super::Play`] says them; registered by one line in
//! [`super::routes`]'s list of tables. It reads only: nothing is run or kept.

use super::Shared;
use super::guard::Guarded;
use super::http::Response;
use super::routes::{Body, Route, refused_by_play, run_of};

/// The route of a run's calls.
pub(crate) const ROUTES: &[Route] = &[CALLS];

/// `GET /api/runs/{id}/calls`.
pub(crate) const CALLS: Route = Route {
    method: "GET",
    pattern: "/api/runs/{id}/calls",
    body: Body::None,
    query: &[],
    handler: calls,
};

fn calls(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let run = match run_of(guarded) {
        Ok(run) => run,
        Err(refused) => return refused,
    };
    match shared.play.calls(&run) {
        Ok(said) => Response::json(200, &said),
        Err(refused) => refused_by_play(&refused),
    }
}
