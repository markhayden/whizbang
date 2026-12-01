//! Squint in whizbang (`SPEC.md` section 3): its Rust tools, its rules and its
//! checklist.
//!
//! It holds three evidence tools for flat images, each as a function and as an action:
//! [`view`], [`resize`] and [`align`]; [`check`], the judge loop: a judge looks at images
//! through the tools its run froze, after [`details`] has handed it what the tools
//! measured, and concludes; the five use cases as one table, [`use_case`]; and the job a
//! check judges, [`job`]; and the findings a check hands its caller, [`findings`].

pub mod align;
pub mod cache;
pub mod check;
pub mod checklist;
pub mod compare;
pub mod details;
// The evidence pictures of the measuring tools (finding O1-24).
pub mod evidence_pictures;
// The inputs of the tool records' worked examples (plan E, task O1).
pub mod examples;
pub mod files;
pub mod findings;
pub mod job;
pub mod marks;
pub mod measured;
pub mod recipes;
#[cfg(feature = "baseline-replay")]
pub mod replay;
pub mod resize;
pub mod use_case;
pub mod view;
