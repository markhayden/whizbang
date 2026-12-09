//! What `run/9` adds to a run's record (plan mU, task B0c, items 5 and 5a; ADR 0005,
//! "run/9"): `continued`, the run this run continues from a stop, a failure or a
//! cancellation, with the step it ended at and how; and `job_of`, the call a check took
//! its job from. Each is a group after `replayed`, set from what the door checked at
//! admission and written only where the run has it; a record that has neither is written
//! as the version before, which holds all of it.
//!
//! The types are part of the record ([`super::record`] names them again), and are read
//! from JSON only as part of a stored record.

use serde::{Deserialize, Serialize};

use crate::identity::Digest;

use super::seventh::BUNDLE_STEPS_LIMIT;
use super::{RunId, text};

/// How the run a continuation continues had ended: stopped where it was asked to
/// (`until`), failed at a step, or cancelled at a step.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContinuedCase {
    Stopped,
    Failed,
    Cancelled,
}

impl ContinuedCase {
    /// The word, as a record writes it.
    pub fn word(self) -> &'static str {
        match self {
            ContinuedCase::Stopped => "stopped",
            ContinuedCase::Failed => "failed",
            ContinuedCase::Cancelled => "cancelled",
        }
    }
}

/// The run a recipe's run continues (plan mU, task B0c, item 5): its id, the step it
/// ended at (the step it stopped at with `until`, or the one that failed or was
/// cancelled), and how it ended. Only the immediate source is named: a continuation of a
/// continuation names the run it continued, and no run before it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Continued {
    pub run: String,
    pub step: String,
    pub case: ContinuedCase,
}

impl Continued {
    /// Whether a record holds it: the run is a run's id and the step a step's.
    pub(super) fn holds(&self) -> bool {
        RunId::parse(&self.run).is_ok() && text::action_name(&self.step).is_ok()
    }
}

/// The most characters of a saved example's id: 16 lower-case hex digits.
pub const EXAMPLE_ID_LENGTH: usize = 16;

/// Where a check took its job from (plan mU, task B0c, item 5a): a run of the store, a
/// saved example, or a step of a bundle the store holds, as the door validated it at
/// admission. Written as `{"run": id}`, `{"example": id}` or `{"bundle": digest,
/// "step": n}`, exactly one of the three: a stored record holding anything more is not
/// written back as it was, and is refused.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum JobSource {
    Run { run: String },
    Example { example: String },
    Step { bundle: Digest, step: u32 },
}

impl JobSource {
    /// Whether a record holds it: a run's id, an example's id of 16 lower-case hex
    /// digits, or a step a bundle has.
    pub(super) fn holds(&self) -> bool {
        match self {
            JobSource::Run { run } => RunId::parse(run).is_ok(),
            JobSource::Example { example } => {
                example.len() == EXAMPLE_ID_LENGTH
                    && example
                        .bytes()
                        .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
            }
            JobSource::Step { step, .. } => *step < BUNDLE_STEPS_LIMIT,
        }
    }
}
