//! `whizbang squint check <use-case>` (`SPEC.md` section 11; plan 2A, task S2; plan 2C,
//! task A1): wiring from arguments to the door (`whizbang::door::check_job`), which runs
//! the use case's recipe through the executor under a job (plan m3, task Q1: `details`,
//! then `check` as the judge's step), and says its verdict.
//!
//! And a command for each of squint's tools, and for `check` itself (plan mE, O1-04: the
//! owner's decision of 2026-11-30 that every tool has a command line): `whizbang squint
//! align`, `view`, `details`, `resize`, `change-map` and `edge-similarity`, each a root run
//! of its action by the door rascal's operations go through (`whizbang::door::operation`),
//! with a flag for each argument and input of its descriptor; and `whizbang squint check
//! run`, a root run of `check` with its own settings, not a use case's recipe.

use std::path::PathBuf;

use clap::{Args, Subcommand};
use whizbang::door::{self, CheckAsked, OperationAsked};
use whizbang::wiring::{Platform, Uses};
use whizbang_core::contract::{Capability, Recovery, Value};
use whizbang_rascal::operation::Asked;

use crate::rascal::{EXIT_CODES as RUN_EXIT_CODES, Op, Said, Under, executor_caching};
use crate::store::Where;

/// The actions of squint's tools that have a command of their own under `whizbang squint`,
/// by the action's name: the command is the name with `-` for `_`.
pub(crate) const TOOLS: [&str; 6] = [
    whizbang_squint::align::NAME,
    whizbang_squint::view::NAME,
    whizbang_squint::measured::NAME,
    whizbang_squint::resize::NAME,
    whizbang_squint::compare::CHANGE_MAP,
    whizbang_squint::compare::EDGE_SIMILARITY,
];

/// The words of the command that runs `check` itself: `whizbang squint check run`.
pub(crate) const CHECK_ITSELF: [&str; 3] = ["squint", "check", "run"];

const EXIT_CODES: &str = "Exit codes:
  0  the run completed: its verdict, pass, fail or unsure, is printed with its reason
  1  nothing ran, or the run did not complete: the complaint says which, and names the run
  2  the command line was not understood
  3  what was to be printed could not be written
  101  the command itself failed (a panic outside an action): one fixed line is printed";

#[derive(Subcommand)]
pub enum Command {
    /// Register one flat image onto another of the same scene and viewpoint (`align`): the
    /// image warped into the other's grid is committed to the store when the pair
    /// registers, and its identity printed. The status, the transform and every
    /// measurement are in the run's diagnostic align.json (`whizbang runs show <run>
    /// --diagnostic diagnostics/align.json`). It spends nothing.
    #[command(after_help = RUN_EXIT_CODES)]
    Align(Op<AlignArgs>),
    /// Show a region of an image closer (`view`): a crop by a box in fractions of the
    /// image, or a square perspective view into a whole panorama by yaw, pitch and field
    /// of view; and the same region of a second image with --also. Each crop is committed
    /// to the store, the first image's first, and its identity printed. It spends nothing.
    #[command(after_help = RUN_EXIT_CODES, allow_negative_numbers = true)]
    View(Op<ViewArgs>),
    /// Measure the details of a use case's images before a judge looks (`details`), as
    /// `check` does under `--details first`: align and the comparisons that run after it,
    /// on each pair the use case relates, or the candidate in four tiles. The images it
    /// made (aligned frames, maps and tiles) are committed to the store and their
    /// identities printed; what each tool found is in the run's diagnostics. It spends
    /// nothing.
    #[command(after_help = RUN_EXIT_CODES)]
    Details(Op<DetailsArgs>),
    /// Scale an image down to a long edge (`resize`), so the whole picture can be seen at
    /// once. The result is committed to the store, and its identity printed. It spends
    /// nothing.
    #[command(after_help = RUN_EXIT_CODES)]
    Resize(Op<ResizeArgs>),
    /// Show where two images in one grid differ in structure (`change_map`): a grey map,
    /// bright where they differ, committed to the store and its identity printed; then the
    /// share of pixels that differ, changed_fraction, as its run's diagnostic
    /// change_map.json states it. No align step: the two must be in one grid already
    /// (`whizbang try` aligns first). Unverified. It spends nothing.
    #[command(after_help = RUN_EXIT_CODES)]
    ChangeMap(Op<ChangeMapArgs>),
    /// Score how much two images in one grid share the same edges (`edge_similarity`): 1
    /// for the same structure, near 0 for unrelated ones. It commits no image: it prints
    /// the run, then edge_similarity and edge_energy, as its run's diagnostic
    /// edge_similarity.json states them. No align step: the two must be in one grid already
    /// (`whizbang try` aligns first, and align refuses an unrelated scene). Unverified. It
    /// spends nothing.
    #[command(after_help = RUN_EXIT_CODES)]
    EdgeSimilarity(Op<EdgeSimilarityArgs>),
    /// Have the configured judge check a picture under a use case: `source-fidelity`,
    /// whether an edit kept what mattered in its source; `reference-consistency`,
    /// whether a subject of the references appears faithfully; `reality-checks`,
    /// mistakes no real photograph would make; `brief-compliance`, whether it holds
    /// what the brief asked for and nothing it forbade; `product-fidelity`, whether a
    /// product shot keeps the exact product. The judge disposes of each item of the use
    /// case's checklist; the verdict is worked out from those, and printed with its
    /// reason and the run.
    ///
    /// `whizbang squint check run` runs `check` itself instead, under its own settings:
    /// see its help.
    #[command(
        after_help = EXIT_CODES,
        args_conflicts_with_subcommands = true,
        subcommand_negates_reqs = true
    )]
    Check(Box<Case>),
}

/// What `whizbang squint check <use-case>` takes, or the subcommand that runs `check` itself.
#[derive(Args)]
pub struct Case {
    /// The use case.
    #[arg(value_parser = whizbang_squint::use_case::NAMES, required = true)]
    use_case: Option<String>,
    /// The picture that is judged, by its identity in the store: sha256: and 64 hex
    /// digits, as `whizbang store import` prints it.
    #[arg(
        long,
        required_unless_present_any = ["job", "job_json"],
        conflicts_with_all = ["job", "job_json"]
    )]
    candidate: Option<String>,
    /// What the candidate was edited from, by its identity in the store: for
    /// source-fidelity.
    #[arg(long, conflicts_with_all = ["job", "job_json"])]
    source: Option<String>,
    /// What the candidate is held to, by its identity in the store: for
    /// reference-consistency and product-fidelity. Up to 8, each labelled by its
    /// place: reference 1, reference 2, and so on.
    #[arg(long = "reference", value_name = "ID", conflicts_with_all = ["job", "job_json"])]
    references: Vec<String>,
    /// The judge, by its name in the config's `[backends.judge]` tables. With
    /// none, the config's default judge answers.
    #[arg(long, value_name = "NAME")]
    judge: Option<String>,
    /// The job's requirements in words, such as "change only the sky; the parrot's
    /// tail keeps its colour". The judge holds the picture to it. brief-compliance
    /// needs one; with none, nothing is named as kept or as asked for.
    #[arg(long, value_name = "TEXT", conflicts_with_all = ["job", "job_json"])]
    brief: Option<String>,
    /// A squint job file, read whole: its brief, its requirements with their ids,
    /// scopes and evidence, and its images with their roles and labels, each
    /// brought into the store from the file it names, relative to the job file's
    /// folder, and checked against the SHA-256 the job pins.
    #[arg(long, value_name = "FILE", conflicts_with = "job_json")]
    job: Option<PathBuf>,
    /// A job of the contract job/1 as JSON, as a stored run holds it (the argument
    /// `job` of a check's record): its brief, its requirements and its images by role,
    /// whose pictures are given by --image, by their identities in the store, once
    /// each in the job's order. The command the playground copies from a check says
    /// its whole job this way. Held as a job file is: at most 1 MiB, no picture given
    /// inline, and a pinned SHA-256 must be the file the store imported that picture
    /// from.
    #[arg(long, value_name = "JSON", requires = "images")]
    job_json: Option<String>,
    /// With --job-json: each of the job's images, by its identity in the store, in
    /// the job's order.
    #[arg(long = "image", value_name = "ID", requires = "job_json")]
    images: Vec<String>,
    /// The store's directory.
    // Not `Where`, whose store the parse would ask for under `check run` too: a
    // subcommand lifts the requirements of the arguments of its parent, not of a field
    // flattened into it.
    #[arg(long, value_name = "DIR", required = true)]
    store: Option<PathBuf>,
    #[command(flatten)]
    under: Under,
    /// What is measured before the judge looks. `none` (the default): nothing is
    /// measured first, the judge is told of view and align and calls them, and a call
    /// of align is answered with its pictures alone; this is the control arm of the
    /// gate of details first, which rejected details first. `first`: align registers
    /// the candidate onto the source, and the aligned picture, what it found and every
    /// measurement open the conversation, each labelled with the tool and its mark; the
    /// judge may still call view, align and resize, and a call of align is answered in
    /// full.
    #[arg(long, value_name = "WHEN", value_parser = door::Details::NAMES)]
    details: Option<String>,
    /// The tools whose details are measured first, by name, separated by commas:
    /// align, and the unverified change_map and edge_similarity, which compare the
    /// source with the frame align returned (align is then run first, named or not):
    /// where the picture changed in structure, and how much of its edges it kept.
    /// Or `tiles`, for a job with one image (reality-checks; brief-compliance with no
    /// reference): the experimental candidate cut by view into four overlapping tiles
    /// at full resolution, each labelled with its place. Without it, align alone.
    /// Taken only with `--details first`: nothing is measured first otherwise.
    #[arg(long, value_name = "TOOLS")]
    detail: Option<String>,
    /// How a call of align by the judge is answered: `full`, everything it found,
    /// or `visual_only`, its pictures and a fixed sentence. Without it, `visual_only`
    /// under `--details none` and `full` under `--details first`, as each arm of the
    /// gate was measured.
    #[arg(long, value_name = "WHICH", value_parser = ["full", "visual_only"])]
    projection: Option<String>,
    /// `on`: when the judge's submission leaves a mandatory item tentative, so that the
    /// verdict would be unsure, it is given one more turn, inside the run's turns and
    /// spend, with crops at full resolution of what it cited for those items, to settle
    /// them alone; the verdict is still worked out from the dispositions. `off` (the
    /// default) runs as before. `strict`: the same, but an item is settled toward pass
    /// only with a location cited for it, and stays tentative otherwise. Experimental.
    #[arg(long, value_name = "WHEN", default_value = "off", value_parser = ["off", "on", "strict"])]
    second_look: String,
    /// The form the judge answers in: `v1`, the default; `v2`, whose items are keyed by
    /// checklist id; or `v3`, v1's list of items with each finding on an item written
    /// inside it, so that it cites the item's own obligations. v2 and v3 read
    /// near-misses that have one reading, record them, and name every problem in
    /// their one repair (ADR 0042). Experimental.
    #[arg(long, value_name = "FORM", value_parser = ["v1", "v2", "v3"])]
    submission: Option<String>,
    /// A tool file the config lists under `[tools] paths`, offered to the judge with
    /// the schema its declaration gives; give it again for more. An experimental tool
    /// is offered only to a run that names it.
    #[arg(long = "tool", value_name = "NAME")]
    tools: Vec<String>,
    /// An id for this request, of your choosing: 1 to 128 letters, digits, `_`, `-`,
    /// `.` and `:`. The same request sent again under it is answered with the run
    /// it made the first time, and nothing runs again.
    #[arg(long, value_name = "ID")]
    request_id: Option<String>,
    #[command(subcommand)]
    itself: Option<Itself>,
}

/// What `whizbang squint check` runs beside a use case.
#[derive(Subcommand)]
pub enum Itself {
    /// Run `check` itself, as a root run of the action and not of a use case's recipe: the
    /// configured judge looks at the images through the evidence tools --tools names and
    /// concludes, pass, fail or unsure, and the verdict is printed with its reason and the
    /// run. Its own use case is `general`, where no checklist is given and the second look
    /// does not apply; --use-case names one of the table's, whose job --job then gives.
    /// It spends: the run is admitted against the store's allowance and the config's cap
    /// of one call, as every judge's call is. Every flag, --store and the files among them,
    /// goes after `run`; --images is given once for each image.
    #[command(after_help = EXIT_CODES)]
    Run(Box<Op<CheckArgs>>),
}

/// What `whizbang squint align` takes.
#[derive(Args, Debug)]
pub struct AlignArgs {
    /// The image to register, usually the candidate, by its identity in the store: sha256:
    /// and 64 hex digits, as `whizbang store import` prints it.
    #[arg(long, value_name = "ID")]
    image: String,
    /// The image to register onto, usually the source, by its identity in the store: the
    /// aligned frame shares its grid. Not the same picture as --image.
    #[arg(long, value_name = "ID")]
    against: String,
}

impl Asked for AlignArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::align::NAME
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        Vec::new()
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        vec![
            ("image", "--image", self.image.as_str()),
            ("against", "--against", self.against.as_str()),
        ]
    }
}

/// What `whizbang squint view` takes: a box, or the three angles, and not both.
#[derive(Args, Debug)]
#[command(group(clap::ArgGroup::new("box").multiple(true).args(["left", "top", "right", "bottom"]).conflicts_with("angles")))]
#[command(group(clap::ArgGroup::new("angles").multiple(true).args(["yaw", "pitch", "fov"])))]
pub struct ViewArgs {
    /// The image to look into, by its identity in the store: flat or a panorama.
    #[arg(long, value_name = "ID")]
    image: String,
    /// A second image to show the same region of, by its identity in the store: of the
    /// projection of --image, and not the same picture.
    #[arg(long, value_name = "ID")]
    also: Option<String>,
    /// The left edge of the region, as a fraction of the width, from 0 to 1.
    #[arg(long, value_name = "FRACTION")]
    left: Option<f64>,
    /// The top edge of the region, as a fraction of the height, from 0 to 1.
    #[arg(long, value_name = "FRACTION")]
    top: Option<f64>,
    /// The right edge of the region, as a fraction of the width, from 0 to 1.
    #[arg(long, value_name = "FRACTION")]
    right: Option<f64>,
    /// The bottom edge of the region, as a fraction of the height, from 0 to 1.
    #[arg(long, value_name = "FRACTION")]
    bottom: Option<f64>,
    /// A perspective view's degrees from the panorama's middle column, growing to the
    /// right, from -180 to 180; with --pitch and --fov.
    #[arg(long, value_name = "DEGREES")]
    yaw: Option<f64>,
    /// A perspective view's degrees above the horizon, from -90 to 90.
    #[arg(long, value_name = "DEGREES")]
    pitch: Option<f64>,
    /// A perspective view's field of view across and down, from 10 to 120 degrees.
    #[arg(long, value_name = "DEGREES")]
    fov: Option<f64>,
}

impl Asked for ViewArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::view::NAME
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        let given = [
            ("left", self.left),
            ("top", self.top),
            ("right", self.right),
            ("bottom", self.bottom),
            ("yaw", self.yaw),
            ("pitch", self.pitch),
            ("fov", self.fov),
        ];
        (given.into_iter())
            .filter_map(|(name, value)| Some((name, Value::Number(value?))))
            .collect()
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        let mut inputs = vec![("image", "--image", self.image.as_str())];
        if let Some(also) = &self.also {
            inputs.push(("also", "--also", also.as_str()));
        }
        inputs
    }
}

/// What `whizbang squint details` takes.
#[derive(Args, Debug)]
pub struct DetailsArgs {
    /// The job's images, each by its identity in the store, in the job's order: once for
    /// each, 1 to 10.
    #[arg(long = "images", value_name = "ID", required = true)]
    images: Vec<String>,
    /// The use case of the table whose pairs are measured.
    #[arg(long, value_name = "USE_CASE", value_parser = whizbang_squint::use_case::NAMES)]
    use_case: String,
    /// The job in the contract job/1, as JSON, as a stored run holds it: its images in the
    /// order of --images, with their roles. Held as `squint check --job-json` holds one: at
    /// most 1 MiB, no picture inline, and a pinned SHA-256 the file the store imported.
    #[arg(long, value_name = "JSON")]
    job: String,
    /// `none`, which measures nothing and is the default, or `first`.
    #[arg(long, value_name = "WHEN", value_parser = whizbang_squint::details::Details::NAMES)]
    details: Option<String>,
    /// The details measured, separated by commas: align and the two comparisons that run
    /// align first (change_map, edge_similarity), for each pair; or tiles, for a job with
    /// one image. align when not given.
    #[arg(long, value_name = "TOOLS")]
    detail: Option<String>,
}

impl Asked for DetailsArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::measured::NAME
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        let mut arguments = vec![
            ("use_case", Value::text(&self.use_case)),
            ("job", Value::text(&self.job)),
        ];
        if let Some(details) = &self.details {
            arguments.push(("details", Value::text(details)));
        }
        if let Some(detail) = &self.detail {
            arguments.push(("detail", Value::text(detail)));
        }
        arguments
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        (self.images.iter())
            .map(|id| ("images", "--images", id.as_str()))
            .collect()
    }
}

/// What `whizbang squint resize` takes.
#[derive(Args, Debug)]
pub struct ResizeArgs {
    /// The image to scale down, by its identity in the store.
    #[arg(long, value_name = "ID")]
    image: String,
    /// The longer side of the result in pixels, from 64 to 1024, and under the image's own.
    #[arg(long, value_name = "PX")]
    long_edge: i64,
}

impl Asked for ResizeArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::resize::NAME
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        vec![("long_edge", Value::Integer(self.long_edge))]
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        vec![("image", "--image", self.image.as_str())]
    }
}

/// What `whizbang squint change-map` takes.
#[derive(Args, Debug)]
pub struct ChangeMapArgs {
    /// The image whose grid the comparison is made in, usually the source, by its identity
    /// in the store.
    #[arg(long, value_name = "ID")]
    frame: String,
    /// The image compared with it, usually the candidate aligned onto it by `squint
    /// align`, by its identity in the store.
    #[arg(long, value_name = "ID")]
    against: String,
}

impl Asked for ChangeMapArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::compare::CHANGE_MAP
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        Vec::new()
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        vec![
            ("frame", "--frame", self.frame.as_str()),
            ("against", "--against", self.against.as_str()),
        ]
    }
}

/// What `whizbang squint edge-similarity` takes.
#[derive(Args, Debug)]
pub struct EdgeSimilarityArgs {
    /// The image whose grid the comparison is made in, usually the source, by its identity
    /// in the store.
    #[arg(long, value_name = "ID")]
    frame: String,
    /// The image compared with it, usually the candidate aligned onto it by `squint
    /// align`, by its identity in the store.
    #[arg(long, value_name = "ID")]
    against: String,
}

impl Asked for EdgeSimilarityArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::compare::EDGE_SIMILARITY
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        Vec::new()
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        vec![
            ("frame", "--frame", self.frame.as_str()),
            ("against", "--against", self.against.as_str()),
        ]
    }
}

/// What `whizbang squint check run` takes: a flag for each argument of `check`'s
/// descriptor but those a recipe's runner hands a step (`measured`, `recipe_digest`,
/// `cell`, and the images an earlier step measured), and for its images. An argument not
/// given takes the descriptor's default.
#[derive(Args, Debug)]
pub struct CheckArgs {
    /// The images the judge is shown and may look into, each by its identity in the
    /// store, in the job's order: --images once for each image, 1 to 10.
    #[arg(long = "images", value_name = "ID", required = true)]
    images: Vec<String>,
    /// `general`, the default, where no checklist is given; or a use case of the table:
    /// source-fidelity, reference-consistency, reality-checks, brief-compliance or
    /// product-fidelity, whose job --job gives.
    #[arg(long, value_name = "USE_CASE", value_parser = whizbang_squint::check::USE_CASES)]
    use_case: Option<String>,
    /// Under a use case of the table, the job in the contract job/1, as JSON, as a stored
    /// run holds it: its brief, its requirements, and its images in the order of
    /// --images, with their roles. Held as `squint check --job-json` holds one: at most 1
    /// MiB, no picture inline, and a pinned SHA-256 the file the store imported.
    #[arg(long, value_name = "JSON")]
    job: Option<String>,
    /// The evidence tools the judge may call, by name, separated by commas: view when not
    /// given. A tool file the config lists under `[tools] paths` may be named too.
    #[arg(long, value_name = "TOOLS")]
    tools: Option<String>,
    /// The judge, by its name in the config's `[backends.judge]` tables. With none, the
    /// config's default judge answers.
    #[arg(long, value_name = "NAME")]
    judge: Option<String>,
    /// What is measured before the judge's first turn: `none`, the default, or `first`,
    /// the tools --detail names on each pair of images the use case relates.
    #[arg(long, value_name = "WHEN", value_parser = whizbang_squint::details::Details::NAMES)]
    details: Option<String>,
    /// The details measured first, separated by commas: align, and change_map and
    /// edge_similarity, which run align first, for a pair; or tiles, for one image. align
    /// when not given.
    #[arg(long, value_name = "TOOLS")]
    detail: Option<String>,
    /// How a call of align by the judge is answered: `full`, the default, or
    /// `visual_only`, its pictures and a fixed sentence.
    #[arg(long, value_name = "WHICH", value_parser = whizbang_squint::details::Projection::NAMES)]
    projection: Option<String>,
    /// `off`, the default; `on`: one more turn, in the run's budget, to settle items a
    /// submission left tentative; `strict`: the same, settling toward pass only with a
    /// cited location. Under a use case of the table.
    #[arg(long, value_name = "WHEN", value_parser = whizbang_squint::check::SECOND_LOOK)]
    second_look: Option<String>,
    /// The form the judge answers in under a use case of the table: `v1`, the default;
    /// `v2`, its items keyed by checklist id; `v3`, each finding inside its item.
    #[arg(long, value_name = "FORM", value_parser = whizbang_squint::check::SUBMISSIONS)]
    submission: Option<String>,
    /// The method each tool file named runs with, as tool:method separated by commas,
    /// frozen for the run.
    #[arg(long, value_name = "TOOL:METHOD")]
    methods: Option<String>,
    /// The output tokens asked of each of the judge's turns: the descriptor's 1024 when
    /// not given. `squint check <use-case>` asks 2048 of each turn; give
    /// --max-output-tokens 2048 to match it.
    #[arg(long, value_name = "N", value_parser = clap::value_parser!(i64).range(1..=1_073_741_823))]
    max_output_tokens: Option<i64>,
}

impl Asked for CheckArgs {
    fn action(&self) -> &'static str {
        whizbang_squint::check::NAME
    }

    fn arguments(&self) -> Vec<(&'static str, Value)> {
        let texts = [
            ("tools", &self.tools),
            ("judge", &self.judge),
            ("use_case", &self.use_case),
            ("job", &self.job),
            ("details", &self.details),
            ("detail", &self.detail),
            ("projection", &self.projection),
            ("second_look", &self.second_look),
            ("submission", &self.submission),
            ("methods", &self.methods),
        ];
        let mut arguments: Vec<(&'static str, Value)> = (texts.into_iter())
            .filter_map(|(name, value)| Some((name, Value::text(value.as_deref()?))))
            .collect();
        if let Some(tokens) = self.max_output_tokens {
            arguments.push(("max_output_tokens", Value::Integer(tokens)));
        }
        arguments
    }

    fn inputs(&self) -> Vec<(&'static str, &'static str, &str)> {
        (self.images.iter())
            .map(|id| ("images", "--images", id.as_str()))
            .collect()
    }
}

/// What the command of one of squint's tools, or of `check` itself, asks, as its own parse
/// reads it: what the playground's copied command is held to (`command_of.rs`). None for a
/// command of a use case.
pub(crate) fn operation_of(command: &Command) -> Option<Said> {
    match command {
        Command::Align(op) => Some(op.said()),
        Command::View(op) => Some(op.said()),
        Command::Details(op) => Some(op.said()),
        Command::Resize(op) => Some(op.said()),
        Command::ChangeMap(op) => Some(op.said()),
        Command::EdgeSimilarity(op) => Some(op.said()),
        // A use case's command is said by `command_of::use_case`; `check run` by its flags.
        Command::Check(case) => case.itself.as_ref().map(|Itself::Run(op)| op.said()),
    }
}

/// What a comparison's command prints: its run and outputs, then each measurement its run
/// states in its diagnostic `report`, a line each, `<name> <value> <unit>`, as `whizbang
/// try` prints them (plan mE, O1-20: `edge_similarity` commits no image, so its
/// measurements are all it says).
fn measured<T: clap::Args>(printed: String, op: &Op<T>, report: &str) -> (String, Option<String>) {
    let run = (printed.lines().next())
        .and_then(|line| line.strip_prefix("run "))
        .and_then(|rest| rest.split(' ').next())
        .and_then(|run| whizbang_core::contract::RunId::parse(run).ok());
    let Some(run) = run else {
        return (
            printed,
            Some("the output names no run whose measurements can be read".to_owned()),
        );
    };
    // The run completed and its outputs are in the store: a failure to read what it
    // measured is said after the run's lines.
    let read = door::diagnostic(op.common.at.root(), &run, report)
        .and_then(|bytes| whizbang::trying::measurements(&bytes));
    match read {
        Ok(measurements) => {
            let mut text = printed;
            for (name, value, unit) in measurements {
                let (name, unit) = (door::printable(&name), door::printable(&unit));
                text.push_str(&format!("{name} {value} {unit}\n"));
            }
            (text, None)
        }
        Err(why) => (
            printed,
            Some(format!("its measurements cannot be read: {why}")),
        ),
    }
}

/// Runs `check` itself: a root run of the action, under the judge it names or the config's
/// default, through admission and spend as every judge's call is; then its verdict.
fn check_itself(
    op: &Op<CheckArgs>,
    recovery: Recovery,
    platform: Option<Platform>,
) -> Result<String, String> {
    let common = &op.common;
    let root = common.at.root().to_path_buf();
    // A job is held as `--job-json` holds one, before the config or a judge is looked at.
    if let Some(job) = &op.asked.job {
        door::job_held(job, &op.asked.images, &root)?;
    }
    let uses = Uses::One(Capability::Judge, op.asked.judge.as_deref());
    let (executor, _) = executor_caching(&common.at, &common.under, recovery, platform, uses)?;
    let asked = OperationAsked {
        action: op.asked.action(),
        arguments: op.asked.arguments(),
        inputs: op.asked.inputs(),
        request_id: common.request_id.as_deref(),
    };
    let read = |run: &_| door::verdict(&root, run);
    door::check_itself(&executor, &asked, &read)
}

/// Runs a squint command: what to print on success, or the complaint.
///
/// A comparison whose run completed and whose measurements cannot be read gives what it
/// printed and the complaint: the binary prints the one, then says the other and fails.
pub fn run(command: &Command, platform: Platform) -> Result<(String, Option<String>), String> {
    run_measuring(command, whizbang::wiring::recovery(), Some(platform))
}

/// The same, with the store recovered by this, on a machine with no data folder: what a
/// test of this crate runs.
#[cfg(test)]
pub fn run_with(command: &Command, recovery: Recovery) -> Result<(String, Option<String>), String> {
    run_measuring(command, recovery, None)
}

fn run_measuring(
    command: &Command,
    recovery: Recovery,
    platform: Option<Platform>,
) -> Result<(String, Option<String>), String> {
    use whizbang_squint::compare::{CHANGE_MAP_REPORT, EDGE_SIMILARITY_REPORT};
    match command {
        Command::ChangeMap(op) => Ok(measured(op.run(recovery, platform)?, op, CHANGE_MAP_REPORT)),
        Command::EdgeSimilarity(op) => {
            let printed = op.run(recovery, platform)?;
            Ok(measured(printed, op, EDGE_SIMILARITY_REPORT))
        }
        _ => run_at(command, recovery, platform).map(|text| (text, None)),
    }
}

fn run_at(
    command: &Command,
    recovery: Recovery,
    platform: Option<Platform>,
) -> Result<String, String> {
    match command {
        Command::Align(op) => op.run(recovery, platform),
        Command::View(op) => op.run(recovery, platform),
        Command::Details(op) => {
            // Its job is held as `--job-json` holds one, before anything runs.
            door::job_held(&op.asked.job, &op.asked.images, op.common.at.root())?;
            op.run(recovery, platform)
        }
        Command::Resize(op) => op.run(recovery, platform),
        // Run by `run_measuring`, which says what they measured.
        Command::ChangeMap(op) => op.run(recovery, platform),
        Command::EdgeSimilarity(op) => op.run(recovery, platform),
        Command::Check(case) => match &**case {
            Case {
                itself: Some(Itself::Run(op)),
                ..
            } => check_itself(op, recovery, platform),
            Case {
                use_case,
                candidate,
                source,
                references,
                judge,
                brief,
                job,
                job_json,
                images,
                details,
                detail,
                projection,
                second_look,
                submission,
                tools,
                store,
                under,
                request_id,
                itself: None,
            } => {
                // The parse holds a use case and a store to be given when no subcommand is.
                let use_case = use_case.as_deref().unwrap_or_default();
                let at = &Where::at(store.as_deref().unwrap_or(std::path::Path::new("")));
                let root = at.root().to_path_buf();
                // What is measured first, by its name or the door's default; the projection
                // stated, or the arm's own.
                let measuring = door::Measuring {
                    tools,
                    second_look: second_look.as_str(),
                    submission: submission.as_deref(),
                    ..door::Measuring::stated(details.as_deref(), projection.as_deref())?
                        .measuring(detail.as_deref())?
                };
                // What the command line states is checked, and a job file read and its
                // pictures brought in, before anything runs.
                let (job, images) = match (job, job_json) {
                    (Some(file), _) => door::job_file(file, use_case, &root, &recovery)?,
                    (None, Some(text)) => door::job_json(text, images, use_case, &root)?,
                    (None, None) => {
                        let references: Vec<&str> = references.iter().map(String::as_str).collect();
                        door::shorthand(&CheckAsked {
                            use_case,
                            candidate: candidate.as_deref().unwrap_or_default(),
                            source: source.as_deref(),
                            references: &references,
                            judge: judge.as_deref(),
                            brief: brief.as_deref(),
                            request_id: request_id.as_deref(),
                            details: measuring.details,
                            detail: None,
                            projection: measuring.projection,
                        })?
                    }
                };
                // Tiles are of a job with one image: one that relates a pair is refused here,
                // naming its use case, before the config or a judge is looked at.
                let tiles = (detail.as_deref().unwrap_or_default().split(','))
                    .any(|d| d.trim() == whizbang_squint::details::TILES);
                let paired = (job.images.iter())
                    .any(|image| image.role != whizbang_squint::job::Role::Candidate);
                if tiles && paired {
                    return Err(whizbang_squint::details::tiles_refused(use_case));
                }
                let uses = Uses::One(Capability::Judge, judge.as_deref());
                let (executor, _) = executor_caching(at, under, recovery, platform, uses)?;
                let read = |run: &_| door::verdict(&root, run);
                door::check_job(
                    &executor,
                    &job,
                    &images,
                    judge.as_deref(),
                    request_id.as_deref(),
                    &measuring,
                    &read,
                )
            }
        },
    }
}
