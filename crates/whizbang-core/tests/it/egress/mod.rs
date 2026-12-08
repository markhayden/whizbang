//! Egress (`SPEC.md` section 10, "Egress"; plan 1B, task B2 and the egress strand):
//! recipients, classes of data, and the checks before data leaves. A root only, so
//! far: each task adds its module here.

mod chains;
mod checked;
mod gate;
mod hops;
mod jpeg;
mod pixels;
mod prepare;
mod recipients;
mod remote;
mod sends;
mod support;
mod ways_out;
