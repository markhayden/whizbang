//! The capability interfaces (`SPEC.md` section 4, ADR 0006): what a fault may say,
//! feature declarations and resolution, the checked types of each capability's request
//! and response, and the handles an action asks through.

mod charge;
mod declare;
mod fault;
pub mod fill;
mod judge;
mod price;
mod resolve;
mod segment;
pub mod written;
