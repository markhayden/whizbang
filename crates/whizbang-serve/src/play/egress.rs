//! Where pictures go (plan mU, task B0b; spec section 12; ADR 0041, its milestone U rows): the
//! recipients the config names and its backends send to, and a person's approval or
//! revoke of one, saved to the config. The first routes that write the config; the guard
//! before them is the one every route has.
//!
//! **A review the host holds.** `POST /api/egress/review` takes a recipient's key from
//! the list (`<place>@<revision>`, an index into the host's own list, never text that
//! names an account) and keeps, under a random 128-bit id that lives
//! [`Settings::review_life`](super::Settings) and serves once, what the door binds
//! ([`Review`]): the recipient in full, the classes shown, the revision of the config's
//! bytes and the table it would change. `POST /api/egress/approve` and
//! `POST /api/egress/revoke` take that id alone. Selection is always by the recipient
//! whole; the account as shown is for the eye.
//!
//! **Runs going** are named in every answer and never cancelled: each finishes under the
//! snapshot of the config it was admitted under (ADR 0015).

use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Instant;

use serde::Deserialize;
use serde_json::{Value as Json, json};
use whizbang_core::config::edit::{Change, Review};

use super::guard::Guarded;
use super::http::Response;
use super::routes::{Body, Route, body};
use super::token::random_hex;
use super::{Refused, Shared};
use crate::escaped;

/// The most reviews the host keeps at once; the oldest goes first.
pub const REVIEWS_LIMIT: usize = 32;

/// What the binary hands the host for these routes: the config it reads and may change.
pub trait Egress: Send + Sync {
    /// `{"recipients": [...]}`: each recipient of the config's list, in its order, with
    /// its key, origin, account as shown, upstreams, the classes it is approved for, the
    /// backends that send to it with the classes each would send, and whether it may be
    /// probed. Every text escaped.
    fn listed(&self) -> Result<Json, Refused>;
    /// The review of the recipient this key names in the list as it reads now, and what
    /// the dialog shows of it. 409 for a key the list does not hold.
    fn review(&self, key: &str) -> Result<(Review, Json), Refused>;
    /// Saves the change this review binds, once it still holds: what was saved, naming
    /// the file the config as it was is kept as. 409 for a review that no longer holds.
    fn save(&self, review: &Review, change: Change, id: &str) -> Result<Json, Refused>;
}

/// The reviews the host keeps, by id.
#[derive(Default)]
pub(crate) struct Reviews(Mutex<BTreeMap<String, (Review, Instant)>>);

impl Reviews {
    fn held(&self) -> MutexGuard<'_, BTreeMap<String, (Review, Instant)>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The routes of this module, registered in [`super::routes`] by one line.
pub(crate) const ROUTES: &[Route] = &[
    Route {
        method: "GET",
        pattern: "/api/egress",
        body: Body::None,
        query: &[],
        handler: list,
    },
    Route {
        method: "POST",
        pattern: "/api/egress/review",
        body: Body::Json,
        query: &[],
        handler: review,
    },
    Route {
        method: "POST",
        pattern: "/api/egress/approve",
        body: Body::Json,
        query: &[],
        handler: approve,
    },
    Route {
        method: "POST",
        pattern: "/api/egress/revoke",
        body: Body::Json,
        query: &[],
        handler: revoke,
    },
];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Keyed {
    recipient: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Confirmed {
    review: String,
}

fn egress_of(shared: &Shared) -> Result<&dyn Egress, Response> {
    shared
        .play
        .egress()
        .ok_or_else(|| Response::refused(501, "this build changes no approval from the playground"))
}

/// The runs the host started that are going: each finishes under its own snapshot.
fn going(shared: &Shared) -> Json {
    let state = shared.state();
    let runs: Vec<Json> = state
        .runs
        .iter()
        .filter_map(|held| {
            let run = held.run.as_ref()?;
            Some(json!({"run": escaped(run.as_str()), "action": escaped(&held.action)}))
        })
        .collect();
    json!(runs)
}

fn refused(why: &Refused) -> Response {
    Response::refused(why.status, &why.why)
}

fn list(shared: &Shared, _: &Guarded<'_>) -> Response {
    let egress = match egress_of(shared) {
        Ok(egress) => egress,
        Err(response) => return response,
    };
    match egress.listed() {
        Ok(mut said) => {
            said["runs_going"] = going(shared);
            Response::json(200, &said)
        }
        Err(why) => refused(&why),
    }
}

fn review(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    let keyed: Keyed = match body(guarded) {
        Ok(keyed) => keyed,
        Err(response) => return response,
    };
    let egress = match egress_of(shared) {
        Ok(egress) => egress,
        Err(response) => return response,
    };
    let (bound, mut said) = match egress.review(&keyed.recipient) {
        Ok(reviewed) => reviewed,
        Err(why) => return refused(&why),
    };
    let Ok(id) = random_hex(16) else {
        return Response::refused(500, "the system gave no randomness for a review");
    };
    let life = shared.settings.review_life;
    let mut held = shared.reviews.held();
    held.retain(|_, (_, at)| at.elapsed() < life);
    while held.len() >= REVIEWS_LIMIT {
        let oldest = held
            .iter()
            .min_by_key(|(_, (_, at))| *at)
            .map(|(id, _)| id.clone());
        match oldest {
            Some(oldest) => held.remove(&oldest),
            None => break,
        };
    }
    held.insert(id.clone(), (bound, Instant::now()));
    drop(held);
    said["review"] = json!(id);
    said["expires_in_s"] = json!(life.as_secs());
    said["runs_going"] = going(shared);
    Response::json(200, &said)
}

/// The review an id names, taken: it serves once, whatever comes of it.
fn taken(shared: &Shared, guarded: &Guarded<'_>) -> Result<(String, Review), Response> {
    let confirmed: Confirmed = body(guarded)?;
    let fresh = || {
        Response::refused(
            409,
            "that review is unknown, used or expired; review the recipient again",
        )
    };
    let mut held = shared.reviews.held();
    let (review, at) = held.remove(&confirmed.review).ok_or_else(fresh)?;
    if at.elapsed() >= shared.settings.review_life {
        return Err(fresh());
    }
    Ok((confirmed.review, review))
}

fn saved(shared: &Shared, guarded: &Guarded<'_>, revoke: bool) -> Response {
    let egress = match egress_of(shared) {
        Ok(egress) => egress,
        Err(response) => return response,
    };
    let (id, review) = match taken(shared, guarded) {
        Ok(taken) => taken,
        Err(response) => return response,
    };
    // An approval sets the classes the review showed, and nothing the page sends.
    let change = match revoke {
        true => Change::Revoke,
        false => Change::Approve(review.classes),
    };
    match egress.save(&review, change, &id) {
        Ok(mut said) => {
            said["runs_going"] = going(shared);
            Response::json(200, &said)
        }
        Err(why) => refused(&why),
    }
}

fn approve(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    saved(shared, guarded, false)
}

fn revoke(shared: &Shared, guarded: &Guarded<'_>) -> Response {
    saved(shared, guarded, true)
}
