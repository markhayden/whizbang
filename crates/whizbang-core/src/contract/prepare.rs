//! Prepare (`SPEC.md` section 3, ADR 0004): can this exact call run now?
//!
//! Preparing a call checks it against its action's descriptor, finds its inputs in the
//! store, and asks which model would answer each capability it needs. It answers with a
//! [`PreparedCall`], which says whether the call is ready and carries a fingerprint of
//! everything that was seen, or with a [`Refusal`].
//!
//! It has no side effects and spends nothing, and this is so by what it is given: a read
//! of the store ([`Contents`], which has no way to write), and [`Backends`], which
//! answers what is configured and has no way to send a request or to reserve.

use std::collections::BTreeSet;
use std::sync::Arc;

use crate::artifact::{self, Artifact, ArtifactError, ArtifactId, ArtifactType, Contents};
use crate::identity::{Binding, BindingId, DecodeLimits, Digest, Encoder, Fields};

use crate::capability::Declaration;
use crate::egress::{Classes, DispatchPolicy, NotApproved, Recipient, Shape, sends};
use crate::store;

use super::plan::{Able, Plan, Planning};
use super::record::RefusalKind;
use super::{Action, Call, Capability, Count, InputPort, RequestId, RunId, Value};

/// Which model answers a capability: the backend, the model, and the model's version or
/// reported identity.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelIdentity {
    backend: String,
    model: String,
    version: String,
}

impl ModelIdentity {
    pub fn new(backend: &str, model: &str, version: &str) -> ModelIdentity {
        ModelIdentity {
            backend: backend.to_owned(),
            model: model.to_owned(),
            version: version.to_owned(),
        }
    }

    pub fn backend(&self) -> &str {
        &self.backend
    }

    pub fn model(&self) -> &str {
        &self.model
    }

    pub fn version(&self) -> &str {
        &self.version
    }
}

/// Why nothing answers a capability, as a kind a door tells apart without reading a
/// sentence (plan m5, task K1, item 1): the sentence beside it says the same in words.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MissingKind {
    /// The backend names a credential that the env file does not set.
    NoKey,
    /// A local model the catalogue holds, and no installation of it is in use.
    NotInstalled,
    /// A local model whose installation was made from another revision.
    OutOfDate,
    /// A local model whose installation is not whole, or could not be read.
    Damaged,
    /// A local model the catalogue does not hold.
    NotInCatalogue,
    /// A local model whose entry does not name this platform.
    NotForThisPlatform,
    /// A backend that is installed and keyed whose recipient, or one of the classes of
    /// data the call would send it, the dispatch policy does not approve (plan mU,
    /// task B0a): [`Missing::recipient`] and [`Missing::classes`] say which.
    NotApproved,
    /// Any other reason: the sentence says which.
    Other,
}

impl MissingKind {
    /// The kind as one word: `no_key`, `not_installed`, `out_of_date`, `damaged`,
    /// `not_in_catalogue`, `not_for_this_platform`, `not_approved` or `other`.
    pub fn word(self) -> &'static str {
        match self {
            MissingKind::NoKey => "no_key",
            MissingKind::NotInstalled => "not_installed",
            MissingKind::OutOfDate => "out_of_date",
            MissingKind::Damaged => "damaged",
            MissingKind::NotInCatalogue => "not_in_catalogue",
            MissingKind::NotForThisPlatform => "not_for_this_platform",
            MissingKind::NotApproved => "not_approved",
            MissingKind::Other => "other",
        }
    }
}

/// Why nothing answers a capability: the sentence, and its kind.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Unavailable {
    kind: MissingKind,
    why: String,
}

impl Unavailable {
    /// A reason of the kind [`MissingKind::Other`].
    pub fn new(why: &str) -> Unavailable {
        Unavailable::of(MissingKind::Other, why)
    }

    /// A reason of this kind.
    pub fn of(kind: MissingKind, why: &str) -> Unavailable {
        Unavailable {
            kind,
            why: why.to_owned(),
        }
    }

    pub fn kind(&self) -> MissingKind {
        self.kind
    }

    pub fn why(&self) -> &str {
        &self.why
    }
}

/// What prepare may ask about capabilities: which model would answer one for a call
/// that chose this backend, or chose none, with these features. It is answered from what
/// is configured, with no network; nothing is sent to a model and nothing is reserved.
/// Resolution is ADR 0006's: the call's choice, then the default, and never another
/// backend in place of one that lacks a feature
/// ([`Roster`](crate::capability::Roster) is the implementation).
pub trait Backends: Send + Sync {
    fn resolve(
        &self,
        capability: Capability,
        choice: Option<&str>,
        features: &[String],
    ) -> Result<ModelIdentity, Unavailable>;

    /// The most one call's use of this capability can cost when this model answers it:
    /// a bound the backend states, not a guess. It is answered from what is configured,
    /// as [`Backends::resolve`] is. The answer is nothing unless an implementation
    /// says otherwise.
    ///
    /// A [`Roster`](crate::capability::Roster) alone does not answer the whole of
    /// this: it answers the quote of one request from the price a backend declares,
    /// with an estimate only as the amount that is no bound, and does not know how
    /// many requests a call sends (ADR 0010, "Limits"). An implementation that an
    /// executor with a ledger reserves from covers every request the call sends.
    fn bound(&self, capability: Capability, model: &ModelIdentity) -> Estimate {
        let _ = (capability, model);
        Estimate::default()
    }
}

/// What a prepared call may cost at most: the sum of what the backends state as the
/// bound of each capability the call needs and something answers, in millionths of a US
/// dollar. A need that nothing answers adds nothing: such a call does not run.
///
/// It is what admission reserves. It is advice about the cost and a limit on the
/// reservation (`SPEC.md` section 6): what a request really costs is settled by the
/// ledger.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Estimate {
    micros: u64,
}

impl Estimate {
    /// A bound of this many millionths of a US dollar.
    pub fn of_micros(micros: u64) -> Estimate {
        Estimate { micros }
    }

    /// The largest amount there is, which is no amount: what a cost with no bound
    /// that can be counted is answered with ([`Estimate::is_unbounded`]).
    pub fn unbounded() -> Estimate {
        Estimate { micros: u64::MAX }
    }

    /// The bound, in millionths of a US dollar.
    pub fn micros(&self) -> u64 {
        self.micros
    }

    /// Whether this is the largest amount there is. A sum of bounds that passed it
    /// stops there, so it is not an amount: it says that the cost has no bound that
    /// can be counted. Nothing is reserved for it and nothing is added to it; a call
    /// with such an estimate is not admitted by an executor that reserves
    /// ([`Refusal::NoBound`]).
    pub fn is_unbounded(&self) -> bool {
        self.micros == u64::MAX
    }
}

/// What differs between a preparation a caller holds and the same call prepared again
/// at admission.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Stale {
    /// The preparation is of another call: another action, another version of it, or
    /// other arguments.
    Call,
    /// The inputs are others, or in another order.
    Inputs,
    /// The config is another: its digest changed.
    Config,
    /// Another model would answer this capability now, or none would, or none would
    /// then.
    Model { capability: Capability },
    /// The same models under the same config state another bound.
    Estimate,
    /// The action would plan the call otherwise now: a capability is ready that was
    /// not, or is not that was, or the cap of one call is another (ADR 0004, "A
    /// call's plan"). No plan is fitted at admission.
    Plan,
    /// The call is no longer one that prepares: what refuses it now.
    Refused(Box<Refusal>),
    /// The request was marked as one that runs only under a preparation
    /// ([`super::Request::needing_preparation`]), and came with none.
    Missing,
}

impl std::fmt::Display for Stale {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Stale::Call => f.write_str("it is the preparation of another call"),
            Stale::Inputs => f.write_str("its inputs are not the inputs of this call"),
            Stale::Config => f.write_str("the config changed since"),
            Stale::Model { capability } => write!(
                f,
                "another model, or none, answers {} now",
                capability.name()
            ),
            Stale::Estimate => f.write_str("what it may cost at most changed since"),
            Stale::Plan => f.write_str("the plan of the call would be another now"),
            Stale::Refused(refusal) => write!(f, "the call is refused now: {refusal}"),
            Stale::Missing => {
                f.write_str("it came with none, and runs only under the preparation it was shown")
            }
        }
    }
}

/// No backend at all: what a build has until one is configured.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoBackends;

impl Backends for NoBackends {
    fn resolve(
        &self,
        capability: Capability,
        _: Option<&str>,
        _: &[String],
    ) -> Result<ModelIdentity, Unavailable> {
        Err(Unavailable::new(&format!(
            "no backend is configured for {}",
            capability.name()
        )))
    }
}

/// One capability a call needs, the backend the call chose for it, if it chose one, and
/// the model that would answer, if one would.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Need {
    capability: Capability,
    features: Vec<String>,
    choice: Option<String>,
    model: Option<ModelIdentity>,
    /// How many requests one call may send for it, by its plan or else its
    /// requirement.
    requests: u64,
    /// The bound of one request, as the backends state it; none when nothing answers.
    each: Option<Estimate>,
}

impl Need {
    pub fn capability(&self) -> Capability {
        self.capability
    }

    pub fn features(&self) -> &[String] {
        &self.features
    }

    /// The backend the call named for this capability, when it named one: the value of
    /// the argument the descriptor says chooses it.
    pub fn choice(&self) -> Option<&str> {
        self.choice.as_deref()
    }

    /// The model that would answer, or none when nothing does.
    pub fn model(&self) -> Option<&ModelIdentity> {
        self.model.as_ref()
    }

    /// How many requests one call may send for this capability: what its plan says,
    /// or else its requirement (ADR 0010).
    pub fn requests(&self) -> u64 {
        self.requests
    }

    /// The most one of its requests may cost, as the backends state it; none when
    /// nothing answers the capability (plan m5, task K1, item 2).
    pub fn each(&self) -> Option<Estimate> {
        self.each
    }

    /// The most all of its requests may cost: [`Need::each`] times
    /// [`Need::requests`], the figure preparation adds into the estimate. A product
    /// past the largest amount is the largest amount, which is no bound. None when
    /// nothing answers the capability, which adds nothing to the estimate.
    pub fn bound(&self) -> Option<Estimate> {
        (self.each).map(|each| Estimate::of_micros(each.micros.saturating_mul(self.requests)))
    }
}

/// One capability a call needs and nothing answers, with the reason and its kind.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Missing {
    capability: Capability,
    features: Vec<String>,
    kind: MissingKind,
    why: String,
    /// Of a need [`MissingKind::NotApproved`]: the recipient its backend declares,
    /// whole, and the classes it is not approved to receive of those the call would
    /// send it.
    refused: Option<(Recipient, Classes)>,
}

impl Missing {
    /// A capability that nothing answers, for this reason, of the kind
    /// [`MissingKind::Other`].
    pub(super) fn of(capability: Capability, features: &[String], why: &str) -> Missing {
        Missing {
            capability,
            features: features.to_vec(),
            kind: MissingKind::Other,
            why: why.to_owned(),
            refused: None,
        }
    }

    /// A capability whose backend's recipient is not approved to receive these
    /// classes, of those the call would send it: the sentence names the recipient by
    /// its origin, and its account as it is shown, says "isn't approved to receive"
    /// and the classes in the glossary's words ([`sends::named`]), and, where the
    /// recipient differs from an approval of its origin, which part differs.
    pub(super) fn not_approved(
        capability: Capability,
        features: &[String],
        recipient: &Recipient,
        classes: Classes,
        why: NotApproved,
    ) -> Missing {
        let who = match recipient.account() {
            Some(account) => format!("{} (account {})", recipient.origin(), account.shown()),
            None => recipient.origin().to_string(),
        };
        let mut sentence = format!("{who} isn't approved to receive {}", sends::named(classes));
        if why != NotApproved::Classes {
            sentence = format!("{sentence}: {}", why.why());
        }
        Missing {
            capability,
            features: features.to_vec(),
            kind: MissingKind::NotApproved,
            why: sentence,
            refused: Some((recipient.clone(), classes)),
        }
    }

    /// Of a need not approved ([`MissingKind::NotApproved`]): the recipient its
    /// backend declares, whole.
    pub fn recipient(&self) -> Option<&Recipient> {
        self.refused.as_ref().map(|(recipient, _)| recipient)
    }

    /// Of a need not approved: the classes of data the call would send the recipient
    /// that it is not approved to receive. None of any other need.
    pub fn classes(&self) -> Classes {
        self.refused
            .as_ref()
            .map_or(Classes::none(), |(_, classes)| *classes)
    }

    /// Why nothing answers, as a kind; [`Missing::why`] says it in words.
    pub fn kind(&self) -> MissingKind {
        self.kind
    }

    pub fn capability(&self) -> Capability {
        self.capability
    }

    pub fn features(&self) -> &[String] {
        &self.features
    }

    pub fn why(&self) -> &str {
        &self.why
    }
}

/// Whether a call can run now, with these exact arguments.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Readiness {
    Ready,
    /// It cannot: each capability it needs that nothing answers. Never empty.
    NotReady(Vec<Missing>),
}

/// One input of a prepared call: the port, the type the port takes, the artifact, and
/// the binding the artifact belongs to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedInput {
    port: String,
    artifact: ArtifactType,
    id: ArtifactId,
    binding: BindingId,
}

impl ResolvedInput {
    pub fn port(&self) -> &str {
        &self.port
    }

    pub fn artifact(&self) -> ArtifactType {
        self.artifact
    }

    pub fn id(&self) -> ArtifactId {
        self.id
    }

    /// The identity of the binding the artifact belongs to, as it was read from the
    /// artifact. The artifact's identity names the artifact, so the fingerprint does not
    /// hash this beside it.
    pub fn binding(&self) -> BindingId {
        self.binding
    }
}

/// A call that was checked and resolved, and what was seen while doing it.
///
/// It is made by preparing a call and in no other way.
///
/// Two preparations are equal when they saw the same: the time each was made
/// ([`PreparedCall::made_ms`]) is beside what a preparation is, and is not compared.
#[derive(Debug, Clone)]
pub struct PreparedCall {
    action: String,
    version: String,
    arguments: Vec<(String, Value)>,
    inputs: Vec<ResolvedInput>,
    needs: Vec<Need>,
    outputs: Vec<String>,
    readiness: Readiness,
    config: Digest,
    estimate: Estimate,
    /// The plan of the call, for an action that plans (ADR 0004, "A call's plan").
    plan: Option<Plan>,
    fingerprint: Digest,
    /// When it was made, by the clock of the executor that made it. It is beside the
    /// fingerprint and not in it, and is not compared when a preparation is held
    /// against the same call prepared again.
    made_ms: u64,
}

impl PartialEq for PreparedCall {
    fn eq(&self, other: &PreparedCall) -> bool {
        // Every field is named, so that one added later is compared or left out here
        // on purpose.
        let PreparedCall {
            action,
            version,
            arguments,
            inputs,
            needs,
            outputs,
            readiness,
            config,
            estimate,
            plan,
            fingerprint,
            made_ms: _,
        } = self;
        *action == other.action
            && *version == other.version
            && *arguments == other.arguments
            && *inputs == other.inputs
            && *needs == other.needs
            && *outputs == other.outputs
            && *readiness == other.readiness
            && *config == other.config
            && *estimate == other.estimate
            && *plan == other.plan
            && *fingerprint == other.fingerprint
    }
}

impl PreparedCall {
    /// When this preparation was made, in milliseconds since the Unix epoch, by the
    /// clock of the executor that made it (ADR 0015). It is no part of the
    /// fingerprint, which stays as `prepared/1` gives it, and a preparation is never
    /// stale against the same call prepared at another time for the time alone.
    pub fn made_ms(&self) -> u64 {
        self.made_ms
    }

    /// The same preparation, made at this time: the executor says so once it has
    /// prepared a call, and nothing else does.
    pub(super) fn made_at(mut self, ms: u64) -> PreparedCall {
        self.made_ms = ms;
        self
    }

    /// What the call may cost at most, as the backends state it. It is not part of the
    /// fingerprint; admission compares it beside the fingerprint.
    pub fn estimate(&self) -> Estimate {
        self.estimate
    }

    /// The plan of the call, when its action plans: what the action stated while the
    /// call was prepared. The action is handed it here, with the prepared call, and
    /// never works it out again, so what runs is what was reserved for.
    pub fn plan(&self) -> Option<&Plan> {
        self.plan.as_ref()
    }

    /// The same preparation, held to this dispatch policy (plan mU, task B0a): each need
    /// a model answers, whose backend (`declared` answers it, by capability) names a
    /// recipient, is asked of the policy with the classes the call would send that
    /// recipient, which are the union over every need it answers of what its backend
    /// states for the need's shape ([`Shape::of`]). One the policy refuses is missing,
    /// of the kind [`MissingKind::NotApproved`]. A local backend names no recipient and
    /// is not asked. A backend that names one and states nothing is asked for all four
    /// classes. Nothing else of the preparation changes: its model, its estimate and
    /// its fingerprint stay, and the dispatch guard still holds every send.
    pub(super) fn approved_by<'a>(
        mut self,
        policy: &DispatchPolicy,
        declared: impl Fn(Capability) -> Option<&'a Declaration>,
    ) -> PreparedCall {
        let mut asked: Vec<(Recipient, Classes)> = Vec::new();
        let mut sending: Vec<(usize, &Recipient)> = Vec::new();
        for (at, need) in self.needs.iter().enumerate() {
            if need.model.is_none() {
                continue;
            }
            let Some(declaration) = declared(need.capability) else {
                continue;
            };
            let Some(recipient) = declaration.recipient() else {
                continue;
            };
            let shape = Shape::of(need.capability, &need.features);
            let classes = (declaration.sends(need.capability, shape)).unwrap_or(Classes::all());
            match asked.iter_mut().find(|(r, _)| r == recipient) {
                Some((_, union)) => *union = classes.iter().fold(*union, Classes::with),
                None => asked.push((recipient.clone(), classes)),
            }
            sending.push((at, recipient));
        }
        let mut refused: Vec<Missing> = Vec::new();
        for (at, recipient) in sending {
            let need = &self.needs[at];
            if refused.iter().any(|m| m.capability == need.capability) {
                continue;
            }
            let Some((_, needed)) = asked.iter().find(|(r, _)| r == recipient) else {
                continue;
            };
            let Some(why) = policy.why_not(recipient, *needed) else {
                continue;
            };
            let approved = policy.approved_for(recipient);
            let lacking = needed.iter().filter(|class| !approved.holds(*class));
            let lacking = lacking.fold(Classes::none(), Classes::with);
            refused.push(Missing::not_approved(
                need.capability,
                &need.features,
                recipient,
                lacking,
                why,
            ));
        }
        if refused.is_empty() {
            return self;
        }
        self.readiness = match self.readiness {
            Readiness::Ready => Readiness::NotReady(refused),
            Readiness::NotReady(mut missing) => {
                missing.extend(refused);
                Readiness::NotReady(missing)
            }
        };
        self
    }

    /// What differs between this preparation and `now`, the same call prepared again:
    /// the first thing found, or none when they saw the same.
    pub(super) fn stale_against(&self, now: &PreparedCall) -> Option<Stale> {
        let same_call = self.action == now.action
            && self.version == now.version
            && self.arguments == now.arguments
            && self.outputs == now.outputs;
        // The needs follow from the action and the arguments given: the same call has
        // the same needs, in the same order, and only who answers each can differ.
        let same_needs = self.needs.len() == now.needs.len()
            && self.needs.iter().zip(&now.needs).all(|(then, now)| {
                then.capability == now.capability
                    && then.features == now.features
                    && then.choice == now.choice
            });
        if !same_call {
            return Some(Stale::Call);
        }
        // The plan decides the needs, so it is looked at before them: a judge whose
        // key has gone changes the plan, and is said as that.
        if self.plan != now.plan {
            return Some(Stale::Plan);
        }
        if !same_needs {
            return Some(Stale::Call);
        }
        if self.inputs != now.inputs {
            return Some(Stale::Inputs);
        }
        if self.config != now.config {
            return Some(Stale::Config);
        }
        let other_model = self.needs.iter().zip(&now.needs);
        if let Some((then, _)) = { other_model }.find(|(then, now)| then.model != now.model) {
            return Some(Stale::Model {
                capability: then.capability,
            });
        }
        if self.estimate != now.estimate {
            return Some(Stale::Estimate);
        }
        // Everything the fingerprint holds was compared above. Were it ever to hold
        // more, a difference in it alone is still a stale preparation.
        (self.fingerprint != now.fingerprint).then_some(Stale::Call)
    }

    /// The action's name.
    pub fn action(&self) -> &str {
        &self.action
    }

    /// The action's version, as its descriptor gives it.
    pub fn version(&self) -> &str {
        &self.version
    }

    /// Every argument that has a value, in the descriptor's order: what the call gave,
    /// and the default of what it left out. An argument left out that has no default is
    /// not here.
    pub fn arguments(&self) -> &[(String, Value)] {
        &self.arguments
    }

    /// Every input, by port in the descriptor's order, and within a port in the order
    /// the call gave them. Each was found in the store as the type its port takes.
    pub fn inputs(&self) -> &[ResolvedInput] {
        &self.inputs
    }

    /// The capabilities this call needs, in the descriptor's order.
    pub fn needs(&self) -> &[Need] {
        &self.needs
    }

    /// The output ports that return something for this call, in the descriptor's order.
    pub fn outputs(&self) -> &[String] {
        &self.outputs
    }

    pub fn readiness(&self) -> &Readiness {
        &self.readiness
    }

    /// The digest of the config the preparation was made under.
    pub fn config(&self) -> Digest {
        self.config
    }

    /// The digest of everything this preparation saw: the action and its version, every
    /// argument's value, every input's identity, the config, and for each capability
    /// needed the model that would answer or that none would, and the plan of the
    /// call when its action plans. Two preparations with one
    /// fingerprint saw the same things; a preparation whose fingerprint is no longer what
    /// preparing the call again gives is stale.
    pub fn fingerprint(&self) -> Digest {
        self.fingerprint
    }
}

/// What is wrong with an input, so that a door can tell the cases apart without reading
/// a sentence.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InputFault {
    /// The store holds no artifact of the port's type with this identity.
    Missing,
    /// The store holds this identity as another type: `found` names it with its article,
    /// as in "a mask".
    WrongType { found: String },
    /// The artifact belongs to another image, or to another space, than the image at the
    /// port it must belong to.
    WrongImage { why: String },
    /// The store holds something under the artifact's name that is not that artifact:
    /// not a canonical file of the type, one over the limits it is read within, or one
    /// with another identity.
    NotTheArtifact { why: String },
}

impl std::fmt::Display for InputFault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            InputFault::Missing => f.write_str("the store does not hold it"),
            InputFault::WrongType { found } => write!(f, "this is {found}"),
            InputFault::WrongImage { why } => write!(f, "wrong image: {why}"),
            InputFault::NotTheArtifact { why } => f.write_str(why),
        }
    }
}

/// The store failed while a call was being answered. This is not a judgement of the
/// call: for content that is missing or damaged, or a file that cannot be read, the same
/// call may be answered once the store is sound. One failure is not of that kind: a
/// diagnostic reference under an artifact's own name, which the store refuses to read as
/// an output and which stays refused until the reference is another.
///
/// Its text holds no path, so it can be handed to a caller who is not on this machine:
/// a file of the store is named by its last part, a digest or a generation's number.
/// What `{:?}` prints holds none either. The whole failure, paths included, is
/// [`StoreFailure::cause`], and is given only when asked for by that name: it is not the
/// error's source, so a chain of causes printed for a caller does not reach it.
#[derive(Clone)]
pub struct StoreFailure {
    what: String,
    cause: Arc<store::Error>,
}

/// The text and nothing else: a failure that is logged with `{:?}` shows no path.
impl std::fmt::Debug for StoreFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_tuple("StoreFailure").field(&self.what).finish()
    }
}

impl StoreFailure {
    pub(super) fn new(cause: store::Error) -> StoreFailure {
        StoreFailure {
            what: cause.without_paths(),
            cause: Arc::new(cause),
        }
    }

    /// The store's own error, with the paths it names: for whoever runs the store, and
    /// never for a caller elsewhere. Of a failure that an action was handed, by the
    /// executor in its context, it names none: that failure was made without them
    /// ([`StoreFailure::pathless`]).
    pub fn cause(&self) -> &store::Error {
        &self.cause
    }

    /// The same failure with nothing behind it that holds a path: what the executor
    /// in a context hands an action, whose messages are kept in its run's record.
    pub(super) fn pathless(&self) -> StoreFailure {
        StoreFailure {
            what: self.what.clone(),
            cause: Arc::new(self.cause.pathless()),
        }
    }
}

/// Two failures are equal when they say the same thing.
impl PartialEq for StoreFailure {
    fn eq(&self, other: &StoreFailure) -> bool {
        self.what == other.what
    }
}

impl Eq for StoreFailure {}

impl std::fmt::Display for StoreFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.what)
    }
}

/// Why a call got no answer: it was refused, which is a judgement of the call, or the
/// store failed, which is not.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CallError {
    Refused(Refusal),
    Store(StoreFailure),
    /// The store gave a record the executor needed to answer, of a request id or of
    /// the run a request made, and it is not one this build reads. `what` says which
    /// record; `why` is the reader's sentence, which shows what it quotes escaped and
    /// cut. This is not a judgement of the call, and nothing ran.
    Record {
        what: &'static str,
        why: String,
    },
    /// The ledger that takes part in admission failed, or did what a ledger may not:
    /// the sentence says which. This is not a judgement of the call, and nothing was
    /// published.
    Ledger {
        why: String,
    },
    /// The run was admitted to be started, and no thread could be made for its action:
    /// `why` is the system's sentence. This is not a judgement of the call. The run is
    /// in the store, ended as an error that says the same; or, when that end could
    /// not be written, as it was admitted, and abandoned
    /// ([`super::RunState::Abandoned`]). Nothing works on it, and nobody waits for it.
    NotStarted {
        run: super::RunId,
        why: String,
    },
    /// The run was admitted, and its admission was not confirmed: on the books as
    /// they were read once the admission was durable, it does not stand (ADR 0016,
    /// "An admission is confirmed before anything runs under it"). This is no
    /// refusal of the call: a run was made. Its action did not run and nothing ran
    /// under its reservation. When `ended` is true the run is in the store, ended as
    /// an error of the kind [`super::NOT_CONFIRMED_KIND`], with its reservation
    /// closed and, for a request with an id, the id's ending made, so that a repeat
    /// of the request is answered with that run. When it is false that end could not
    /// be written: the run is as it was admitted, and abandoned
    /// ([`super::RunState::Abandoned`]).
    NotConfirmed {
        run: super::RunId,
        action: String,
        ended: bool,
    },
    /// The run executed, and a capability request it sent could not be accounted
    /// for: what stands around the request failed once its backend had been called,
    /// or the backend panicked under it (ADR 0015, "A wrapper around each request").
    /// This is not a judgement of the call. The run is not ended: it is as it was
    /// admitted, and abandoned ([`super::RunState::Abandoned`]); nothing it reserved
    /// is released, and nothing it made is committed.
    Abandoned {
        run: super::RunId,
        why: String,
    },
    /// A part of the admission ([`super::AdmissionPart`]) failed, or did what a part
    /// may not: `part` is its name, and the sentence says which. This is not a
    /// judgement of the call, and nothing was published.
    Part {
        part: &'static str,
        why: String,
    },
    /// The config's source answered no snapshot, or what a snapshot gives could not
    /// be used: the sentence says which, and quotes nothing of the config or of its
    /// env file. This is not a judgement of the call: the call was not looked at
    /// under a config, and nothing was published (ADR 0015, "One snapshot of the
    /// config").
    Config {
        why: String,
    },
}

/// Why one that takes part in an admission, a part ([`super::AdmissionPart`]) or the
/// ledger ([`super::Ledger`]), could not judge a call: the store failed, or a record
/// of the store was not one this build reads, or a sentence of its own.
///
/// It holds nothing else. A refusal of the call is not a failure, and no other error
/// of the executor's is a part's or a ledger's to give: any [`CallError`] turned into
/// this keeps a failure of the store as it is and a record that was not read as that
/// ([`CallError::Record`], which the ledger's step answers for a stored reservation),
/// and is otherwise only what it says, as a sentence. The executor takes its secrets
/// out of every sentence here, cuts it and looks for them once more, so no sentence
/// that one who takes part hands back reaches a caller as it was given; and since
/// what comes of it is never a refusal, it is returned without a second look for the
/// request's id.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotJudged(Why);

#[derive(Debug, Clone, PartialEq, Eq)]
enum Why {
    Store(StoreFailure),
    Record { what: &'static str, why: String },
    Said(String),
}

impl NotJudged {
    /// A failure that says this: not redacted, not cut and not escaped until the
    /// executor returns it.
    pub fn saying(why: &str) -> NotJudged {
        NotJudged(Why::Said(why.to_owned()))
    }

    /// The error a caller is given. The store's is as it is. Every sentence goes
    /// through `clean` first: a record's stays a record's, and `said` makes the error
    /// of any other.
    pub(super) fn into_error(
        self,
        clean: impl Fn(&str) -> String,
        said: impl FnOnce(String) -> CallError,
    ) -> CallError {
        match self.0 {
            Why::Store(failure) => CallError::Store(failure),
            Why::Record { what, why } => CallError::Record {
                what,
                why: clean(&why),
            },
            Why::Said(why) => said(clean(&why)),
        }
    }
}

impl From<StoreFailure> for NotJudged {
    fn from(failure: StoreFailure) -> NotJudged {
        NotJudged(Why::Store(failure))
    }
}

impl From<CallError> for NotJudged {
    fn from(error: CallError) -> NotJudged {
        NotJudged(match error {
            CallError::Store(failure) => Why::Store(failure),
            CallError::Record { what, why } => Why::Record { what, why },
            CallError::Ledger { why } | CallError::Part { why, .. } | CallError::Config { why } => {
                Why::Said(why)
            }
            other => Why::Said(other.to_string()),
        })
    }
}

impl CallError {
    /// The same error, a failure of the store in it made without paths
    /// ([`StoreFailure::pathless`]). No other kind holds the store's own error.
    pub(super) fn pathless(self) -> CallError {
        match self {
            CallError::Store(failure) => CallError::Store(failure.pathless()),
            other => other,
        }
    }

    /// The refusal, when the call was refused.
    pub fn refusal(&self) -> Option<&Refusal> {
        match self {
            CallError::Refused(refusal) => Some(refusal),
            CallError::Store(_)
            | CallError::Record { .. }
            | CallError::Ledger { .. }
            | CallError::NotStarted { .. }
            | CallError::NotConfirmed { .. }
            | CallError::Abandoned { .. }
            | CallError::Part { .. }
            | CallError::Config { .. } => None,
        }
    }
}

impl From<Refusal> for CallError {
    fn from(refusal: Refusal) -> CallError {
        CallError::Refused(refusal)
    }
}

impl std::fmt::Display for CallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            CallError::Refused(refusal) => refusal.fmt(f),
            CallError::Store(failure) => write!(f, "the store failed: {failure}"),
            CallError::Record { what, why } => {
                write!(
                    f,
                    "the store holds {what}, and this build does not read it: {why}"
                )
            }
            CallError::Ledger { why } => write!(f, "the ledger failed: {why}"),
            CallError::NotStarted { run, why } => write!(
                f,
                "the run {run} was admitted and could not be started: no thread could be \
                 made for its action: {why}"
            ),
            CallError::NotConfirmed { run, action, ended } => write!(
                f,
                "{action} was admitted as the run {run} and its admission was not \
                 confirmed on the ledger's books as they were read afterwards: its action \
                 was not run, and {}",
                match ended {
                    true => "the run is ended",
                    false => "the run could not be ended and is abandoned",
                }
            ),
            CallError::Abandoned { run, why } => write!(
                f,
                "the run {run} was abandoned and is not ended: a request it sent could \
                 not be accounted for: {why}"
            ),
            CallError::Part { part, why } => write!(
                f,
                "a part of the admission failed ({}): {why}",
                part.escape_debug()
            ),
            CallError::Config { why } => write!(f, "the config was not used: {why}"),
        }
    }
}

/// It has no source. A refusal is the error itself, not its cause, and naming it as one
/// would have a chain of causes say the sentence twice. The store's own error holds
/// paths, and is had from [`StoreFailure::cause`] by whoever runs the store.
impl std::error::Error for CallError {}

/// Why a call was turned away before any run existed. A refusal is not an outcome
/// (`SPEC.md` section 3).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    /// No action of this name is registered.
    UnknownAction { name: String },
    /// The call is not one the action's descriptor allows.
    Invalid { action: String, why: String },
    /// An input is not what its port takes: which artifact, of the type the port takes,
    /// and what is wrong with it.
    Input {
        action: String,
        port: String,
        artifact: ArtifactType,
        id: ArtifactId,
        fault: InputFault,
    },
    /// The call is well formed and cannot run now: what is missing.
    NotReady {
        action: String,
        missing: Vec<Missing>,
    },
    /// The call is ready, and this executor was built to read its store: it prepares
    /// calls and runs none.
    ReadOnly,
    /// A run was asked after by its id, and the store holds no run of that id: none
    /// was made, or it was deleted.
    NoSuchRun { run: super::RunId },
    /// The request was to be started ([`super::Executor::start`]), and the store's
    /// writer already has `bound` started runs that are not over: as many as this
    /// executor runs at once, each on a thread of its own. No run was made, nothing was
    /// reserved, nothing was written, and the request's id is not taken by this
    /// request. A run that is over makes room.
    TooManyStarted { bound: usize },
    /// The request's id was admitted before for another request, which made `run`. An
    /// id is one request's: nothing was prepared and nothing ran.
    Conflict { request: RequestId, run: RunId },
    /// The request came with a preparation, and preparing its call again at admission
    /// gave another: what differs. No run was made and nothing was reserved; the caller
    /// prepares again and decides again.
    Stale { action: String, why: Stale },
    /// The call is ready, and the ledger declined its reservation: it may cost up to
    /// `asked_micros`, and `left_micros` is what is left of the allowance, both in
    /// millionths of a US dollar. No run was made, nothing was reserved, and the
    /// request's id is not taken by this request.
    OverAllowance {
        action: String,
        asked_micros: u64,
        left_micros: u64,
    },
    /// The call is ready, and the ledger admits nothing: the books of `epoch`, the
    /// newest, need their owner (ADR 0016, "Epochs: what a reset bounds", and "The
    /// strand cut down"). Its turns are not those its publications took. Until the
    /// owner resets the allowance (`whizbang spend reset`), no call that may cost
    /// something is admitted; one that may cost nothing is, without the ledger. No run was made, nothing was reserved, and the
    /// request's id is not taken by this request.
    NeedsOwner { action: String, epoch: u64 },
    /// The call is ready, and what it may cost has no bound that can be counted: its
    /// estimate is the largest amount there is ([`Estimate::is_unbounded`]). An
    /// executor that reserves does not admit it, and its ledger is not asked.
    NoBound { action: String },
    /// The request's id holds something the executor was told never to write. An id is
    /// stored as it is, in a name and in two records, so it is refused, and the refusal
    /// does not show it.
    SecretInRequestId,
    /// The text given as a request's id is not one. `why` is the whole sentence, which
    /// shows the text escaped and cut.
    NotARequestId { why: String },
    /// The signal the request came with was set before the request was admitted
    /// ([`super::Request::cancelled_by`]). No run was made, nothing was reserved, and
    /// the request's id is not taken by this request.
    Cancelled { action: String },
    /// The deadline the request came with passed before the request was admitted
    /// ([`super::Request::until`]). No run was made, nothing was reserved, and the
    /// request's id is not taken by this request.
    DeadlinePassed { action: String },
    /// A call from inside an action that would run deeper than calls nest: the run
    /// that made it is at the level `levels`, the last there is (`SPEC.md` section 3,
    /// "Nested calls"; ADR 0008). No run was made.
    TooDeep { action: String, levels: usize },
    /// A call from inside an action, back into an action that is already running
    /// among the calls that led to this one: the caller's own, or one further up.
    /// Actions are compared by name. No run was made.
    CallBack { action: String },
    /// A call from inside an action that may cost up to `asked_micros`, when
    /// `left_micros` are left of what its caller may spend, both in millionths of a
    /// US dollar. A nested call draws on its caller's allowance, and the ledger is
    /// not asked. No run was made, and nothing was taken.
    OverCaller {
        action: String,
        asked_micros: u64,
        left_micros: u64,
    },
    /// A call from inside an action whose own run was over, or ending: the action had
    /// come back, and something it left behind made the call. No run was made.
    CallerOver { action: String },
    /// A call from inside an action whose run has already called `limit` others,
    /// which is as many as one run may. No run was made.
    TooManyCalls { action: String, limit: usize },
    /// A call from inside an action, when `limit` runs have been admitted under the
    /// run that nothing called, at any level, which is as many as one such run may
    /// have under it. No run was made.
    TreeFull { action: String, limit: usize },
    /// A call from inside an action to start a run, when `limit` runs that the same
    /// run started are executing, which is as many as may at once: each is a thread.
    /// No run was made; the caller waits for one of them, or runs the call itself.
    TooManyStartedUnder { action: String, limit: usize },
    /// A call from inside an action that came with a request id. A nested call is
    /// known by the run that made it and its place among that run's calls, and
    /// carries no id of its own. No run was made, and the id was not looked up.
    IdInside { action: String },
    /// A run was waited for from inside an action whose own run it is, or is under:
    /// that run is over only after the one that waits, so the wait would never end.
    /// Nothing was waited for.
    WaitAbove { run: RunId },
    /// A wait from inside an action was given up because the run that waited was
    /// cancelled, or one above it was. The run that was waited for is as it was.
    WaitCancelled { run: RunId },
    /// A call from inside an action whose run froze the actions it calls
    /// ([`super::Context::freeze_calls`], ADR 0009), of an action that is not one of
    /// them. No run was made.
    NotOffered { action: String },
    /// A call from inside an action whose run froze the actions it calls, that gives
    /// as an input an artifact the run may not read: neither an input of the run's
    /// own call nor an output that a run it called committed. Whether the store holds
    /// such an artifact is not looked at. No run was made.
    NotReadable {
        action: String,
        port: String,
        id: ArtifactId,
    },
    /// The call is ready, and a part of the admission refused it
    /// ([`super::AdmissionPart`], ADR 0015): `part` is the part's name, `kind` is
    /// what the part says a record spells the refusal as, and `why` is the part's
    /// sentence, with the executor's secrets taken out and then cut. No run was
    /// made, nothing was reserved, nothing was taken from a caller's allowance, and
    /// the request's id is not taken by this request.
    ByPart {
        action: String,
        part: &'static str,
        kind: RefusalKind,
        why: String,
    },
    /// A replay was asked of a run that is not replayed (plan m7, task R1; ADR 0049):
    /// the run, and why, in a sentence. Nothing was prepared, nothing ran, and the
    /// request's id is not taken by this request. A replay is never a call from inside
    /// an action, so no record lists this refusal; its kind is `invalid`.
    NotReplayed { run: String, why: String },
}

impl Refusal {
    /// What kind of refusal this is, as a run's record spells it.
    pub fn kind(&self) -> RefusalKind {
        match self {
            Refusal::UnknownAction { .. } => RefusalKind::UnknownAction,
            Refusal::Invalid { .. } => RefusalKind::Invalid,
            Refusal::Input { .. } => RefusalKind::Input,
            Refusal::NotReady { .. } => RefusalKind::NotReady,
            Refusal::ReadOnly => RefusalKind::ReadOnly,
            Refusal::NoSuchRun { .. } => RefusalKind::NoSuchRun,
            Refusal::Conflict { .. } => RefusalKind::Conflict,
            Refusal::Stale { .. } => RefusalKind::Stale,
            Refusal::OverAllowance { .. } => RefusalKind::OverAllowance,
            // `run/3` has no kind of its own for it (ADR 0013): nothing is left of
            // an allowance whose books need their owner, and a caller tells the two
            // apart by the refusal.
            Refusal::NeedsOwner { .. } => RefusalKind::OverAllowance,
            Refusal::NoBound { .. } => RefusalKind::NoBound,
            Refusal::SecretInRequestId => RefusalKind::SecretInRequestId,
            Refusal::NotARequestId { .. } => RefusalKind::NotARequestId,
            Refusal::Cancelled { .. } => RefusalKind::Cancelled,
            Refusal::DeadlinePassed { .. } => RefusalKind::DeadlinePassed,
            Refusal::TooDeep { .. } => RefusalKind::TooDeep,
            Refusal::CallBack { .. } => RefusalKind::CallBack,
            Refusal::OverCaller { .. } => RefusalKind::OverCaller,
            Refusal::CallerOver { .. } => RefusalKind::CallerOver,
            Refusal::TooManyCalls { .. } => RefusalKind::TooManyCalls,
            Refusal::TreeFull { .. } => RefusalKind::TreeFull,
            Refusal::TooManyStarted { .. } => RefusalKind::TooManyStarted,
            Refusal::TooManyStartedUnder { .. } => RefusalKind::TooManyStartedUnder,
            Refusal::IdInside { .. } => RefusalKind::IdInside,
            Refusal::WaitAbove { .. } => RefusalKind::WaitAbove,
            Refusal::WaitCancelled { .. } => RefusalKind::WaitCancelled,
            Refusal::NotOffered { .. } => RefusalKind::NotOffered,
            Refusal::NotReadable { .. } => RefusalKind::NotReadable,
            Refusal::ByPart { kind, .. } => *kind,
            Refusal::NotReplayed { .. } => RefusalKind::Invalid,
        }
    }
}

impl std::fmt::Display for Refusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Refusal::UnknownAction { name } => write!(f, "no action named {name} is registered"),
            Refusal::Invalid { action, why } => write!(f, "not a call of {action}: {why}"),
            Refusal::Input {
                action,
                port,
                artifact,
                id,
                fault,
            } => {
                write!(f, "{action}: the input {port}: ")?;
                match fault {
                    InputFault::Missing => write!(f, "the store holds no {artifact} {id}"),
                    InputFault::WrongType { found } => write!(
                        f,
                        "{} is required, and this is {found}",
                        artifact.with_article()
                    ),
                    InputFault::WrongImage { .. } | InputFault::NotTheArtifact { .. } => {
                        fault.fmt(f)
                    }
                }
            }
            Refusal::NotReady { action, missing } => {
                write!(f, "{action} cannot run now:")?;
                for (index, one) in missing.iter().enumerate() {
                    let comma = if index == 0 { "" } else { ";" };
                    write!(f, "{comma} it needs {}", one.capability.name())?;
                    if !one.features.is_empty() {
                        write!(f, " with {}", one.features.join(", "))?;
                    }
                    write!(f, ", and {}", one.why)?;
                }
                Ok(())
            }
            Refusal::ReadOnly => f.write_str(
                "the call is ready, and this executor only reads its store: it runs nothing",
            ),
            Refusal::NoSuchRun { run } => write!(f, "the store holds no run {run}"),
            Refusal::TooDeep { action, levels } => write!(
                f,
                "{action} was not called: its caller runs at level {levels}, and calls \
                 nest {levels} levels deep at most"
            ),
            Refusal::CallBack { action } => write!(
                f,
                "{action} was not called: it is already running among the calls that led \
                 to this one, and an action is not called back into"
            ),
            Refusal::OverCaller {
                action,
                asked_micros,
                left_micros,
            } => write!(
                f,
                "{action} was not called: it may cost up to {asked_micros} millionths of a \
                 US dollar, and {left_micros} are left of its caller's allowance"
            ),
            Refusal::CallerOver { action } => write!(
                f,
                "{action} was not called: the action that called it had come back"
            ),
            Refusal::TooManyCalls { action, limit } => write!(
                f,
                "{action} was not called: its caller has called {limit} actions, which \
                 is as many as one run may"
            ),
            Refusal::TreeFull { action, limit } => write!(
                f,
                "{action} was not called: {limit} runs were made under the run that \
                 began these calls, which is as many as one may have under it"
            ),
            Refusal::TooManyStartedUnder { action, limit } => write!(
                f,
                "{action} was not started: {limit} runs that its caller started are \
                 executing, which is as many as may at once"
            ),
            Refusal::WaitAbove { run } => write!(
                f,
                "the run {run} was not waited for: it is the run that asked, or one above \
                 it, and is over only after the run that asked"
            ),
            Refusal::WaitCancelled { run } => write!(
                f,
                "the wait for the run {run} was given up: the run that waited was cancelled"
            ),
            Refusal::IdInside { action } => write!(
                f,
                "{action} was not called: a call from inside an action carries no \
                 request id"
            ),
            Refusal::NotReplayed { run, why } => {
                write!(f, "the run {run} was not replayed: {why}")
            }
            Refusal::TooManyStarted { bound } => write!(
                f,
                "the request was not started: {bound} started runs are not over yet, and \
                 this executor runs no more than that at once"
            ),
            Refusal::Conflict { request, run } => write!(
                f,
                "the request id {request} was used for another request, which made the run \
                 {run}: an id is one request's, and this one was not run"
            ),
            Refusal::Stale { action, why } => write!(
                f,
                "{action} was not admitted: the preparation it came with is stale: {why}"
            ),
            Refusal::OverAllowance {
                action,
                asked_micros,
                left_micros,
            } => write!(
                f,
                "{action} was not admitted: it may cost up to {asked_micros} millionths of \
                 a US dollar, and {left_micros} are left of the ledger's allowance"
            ),
            Refusal::NeedsOwner { action, epoch } => write!(
                f,
                "{action} was not admitted: the ledger's books of epoch {epoch} need their \
                 owner, and nothing is admitted until the owner resets the allowance \
                 (whizbang spend reset)"
            ),
            Refusal::NoBound { action } => write!(
                f,
                "{action} was not admitted: what it may cost has no bound that can be \
                 reserved"
            ),
            Refusal::NotARequestId { why } => f.write_str(why),
            Refusal::Cancelled { action } => write!(
                f,
                "{action} was not admitted: its request was cancelled first"
            ),
            Refusal::DeadlinePassed { action } => write!(
                f,
                "{action} was not admitted: the deadline of its request passed first"
            ),
            Refusal::SecretInRequestId => f.write_str(
                "the request id holds something that must not be written: an id is stored \
                 as it is, so it cannot hold a secret",
            ),
            Refusal::NotOffered { action } => write!(
                f,
                "{action} was not admitted: the run that made the call froze the actions \
                 it calls, and this is not one of them"
            ),
            Refusal::NotReadable { action, port, id } => write!(
                f,
                "{action} was not admitted: the input {port} is {id}, which the run that \
                 made the call was not given and no run it called committed"
            ),
            Refusal::ByPart {
                action, part, why, ..
            } => write!(
                f,
                "{action}: refused at admission, by {}: {why}",
                part.escape_debug()
            ),
        }
    }
}

impl std::error::Error for Refusal {}

/// The binding an artifact belongs to.
fn binding_of(artifact: &Artifact) -> Binding {
    match artifact {
        Artifact::Mask(mask) => mask.binding().clone(),
        Artifact::Location(location) => location.binding().clone(),
        Artifact::Image(image) => image.binding(),
        Artifact::BandProfile(band) => band.binding().clone(),
        Artifact::Series(series) => series.binding().clone(),
        Artifact::Plan(plan) => plan.binding().clone(),
    }
}

/// The most bytes the text arguments of one call may hold together, as UTF-8: 64 KiB.
/// An argument's text is written in the run's record as it was given, and a record is
/// read back only under its limit ([`super::RECORD_MAX_BYTES`]), so a call over this
/// is refused where it comes in, before any run exists (ADR 0008, "What a call and a
/// run may hold").
pub const ARGUMENTS_TEXT_MAX_BYTES: usize = 64 * 1024;

/// The most artifacts one call may give as inputs, over all its ports: a record lists
/// each, and a port may take any number. A call that gives more is refused before any
/// input is read.
pub const INPUTS_LIMIT: usize = 1024;

/// How many a port takes, in words.
fn takes(count: Count) -> String {
    match (count.min(), count.max()) {
        (min, Some(max)) if min == max => format!("{min}"),
        (min, Some(max)) => format!("{min} to {max}"),
        (min, None) => format!("{min} or more"),
    }
}

/// Prepares `call` against the descriptor of `planner`, its action: the whole of
/// prepare once the action is found. `cap` is the cap of one call under the config,
/// which only an action that plans is shown.
pub(super) fn prepare(
    planner: &dyn Action,
    call: &Call,
    contents: &(dyn Contents + Send + Sync),
    backends: &dyn Backends,
    config: Digest,
    cap: Option<Estimate>,
    limits: &DecodeLimits,
) -> Result<PreparedCall, CallError> {
    let descriptor = planner.descriptor();
    let action = descriptor.name();
    let invalid = |why: String| {
        CallError::Refused(Refusal::Invalid {
            action: action.to_owned(),
            why,
        })
    };
    // Negative zero is zero: the fingerprint hashes it so, and what is prepared is what
    // is bound.
    let settled = |value: &Value| match value {
        Value::Number(number) if *number == 0.0 => Value::Number(0.0),
        other => other.clone(),
    };

    // The arguments: only declared ones, every required one, each a value of its type.
    if let Some(name) = call
        .arguments()
        .keys()
        .find(|name| descriptor.argument(name).is_none())
    {
        return Err(invalid(format!("{name} is no argument of it")));
    }
    // The texts of a call are recorded as they were given: together they are bounded.
    // The refusal gives their length and shows none of them.
    let texts = call.arguments().values().map(|value| match value {
        Value::Text(text) => text.len(),
        _ => 0,
    });
    let texts = texts.fold(0usize, usize::saturating_add);
    if texts > ARGUMENTS_TEXT_MAX_BYTES {
        return Err(invalid(format!(
            "its text arguments hold {texts} bytes together, and a call's hold \
             {ARGUMENTS_TEXT_MAX_BYTES} at most"
        )));
    }
    let mut arguments = Vec::new();
    let mut given = BTreeSet::new();
    for argument in descriptor.arguments() {
        let name = argument.name();
        match call.arguments().get(name) {
            Some(value) => {
                argument
                    .value_type()
                    .accepts(value)
                    .map_err(|why| invalid(format!("the argument {name}: {why}")))?;
                given.insert(name.to_owned());
                arguments.push((name.to_owned(), settled(value)));
            }
            None if argument.is_required() => {
                return Err(invalid(format!("the argument {name} is required")));
            }
            None => {
                if let Some(default) = argument.default() {
                    arguments.push((name.to_owned(), settled(default)));
                }
            }
        }
    }

    // The inputs: only declared ports, each with as many artifacts as it takes.
    if let Some(port) = call
        .inputs()
        .keys()
        .find(|port| descriptor.input(port).is_none())
    {
        return Err(invalid(format!("{port} is no input of it")));
    }
    // A record lists every input: a call gives so many, whatever its ports take.
    let gives = call.inputs().values().map(Vec::len);
    let gives = gives.fold(0usize, usize::saturating_add);
    if gives > INPUTS_LIMIT {
        return Err(invalid(format!(
            "it gives {gives} artifacts as inputs, and a call gives {INPUTS_LIMIT} at most"
        )));
    }
    let given_at = |port: &InputPort| -> &[ArtifactId] {
        call.inputs()
            .get(port.name())
            .map(Vec::as_slice)
            .unwrap_or_default()
    };
    for port in descriptor.inputs() {
        let count = given_at(port).len() as u64;
        let (min, max) = (port.count().min(), port.count().max());
        if count < u64::from(min) || max.is_some_and(|max| count > u64::from(max)) {
            return Err(invalid(format!(
                "the input {} takes {}, and was given {count}",
                port.name(),
                takes(port.count())
            )));
        }
    }

    // Each input, read from the store as the type its port takes.
    let mut inputs = Vec::new();
    let mut found: Vec<(&InputPort, Artifact)> = Vec::new();
    for port in descriptor.inputs() {
        for id in given_at(port) {
            let refuse = |fault: InputFault| {
                CallError::Refused(Refusal::Input {
                    action: action.to_owned(),
                    port: port.name().to_owned(),
                    artifact: port.artifact(),
                    id: *id,
                    fault,
                })
            };
            let artifact = artifact::get(contents, port.artifact(), *id, limits).map_err(
                |error| match error {
                    // The store failing is not a fault of the call.
                    ArtifactError::Store(error) => CallError::Store(StoreFailure::new(error)),
                    ArtifactError::Missing { .. } => refuse(InputFault::Missing),
                    ArtifactError::WrongType { found, .. } => {
                        refuse(InputFault::WrongType { found })
                    }
                    other => refuse(InputFault::NotTheArtifact {
                        why: other.to_string(),
                    }),
                },
            )?;
            inputs.push(ResolvedInput {
                port: port.name().to_owned(),
                artifact: port.artifact(),
                id: *id,
                binding: binding_of(&artifact).id(),
            });
            found.push((port, artifact));
        }
    }

    // What belongs to an image belongs to the image this call gives, and to no other:
    // the same pixels in the same space. A mask on another image of the same size is
    // refused here.
    for (port, artifact) in &found {
        let Some(on) = port.belongs_to() else {
            continue;
        };
        let Some(Artifact::Image(image)) = found
            .iter()
            .find(|(other, _)| other.name() == on)
            .map(|(_, artifact)| artifact)
        else {
            continue;
        };
        let (pixels, space) = (image.identity().pixels, image.space());
        let refuse = |why: String| {
            CallError::Refused(Refusal::Input {
                action: action.to_owned(),
                port: port.name().to_owned(),
                artifact: port.artifact(),
                id: artifact.id(),
                fault: InputFault::WrongImage { why },
            })
        };
        match artifact {
            Artifact::Mask(mask) => {
                mask.require_image(pixels, space)
                    .map_err(|error| match error {
                        ArtifactError::WrongImage(why) => refuse(why),
                        other => refuse(other.to_string()),
                    })?
            }
            other => {
                let binding = binding_of(other);
                if binding.source() != pixels {
                    return Err(refuse(format!(
                        "the {} belongs to the image {}, not to {pixels}, the image at {on}",
                        other.artifact_type(),
                        binding.source()
                    )));
                }
                if binding.source_space() != space {
                    return Err(refuse(format!(
                        "the {}'s image is in {:?}, not in {space:?}",
                        other.artifact_type(),
                        binding.source_space()
                    )));
                }
            }
        }
    }

    // What this call could need, and which model would answer each: the features
    // stated, and the one the call's value names where the need takes one from an
    // argument, asked of the backend here, and again at admission, where the call is
    // prepared again.
    let mut resolved = Vec::new();
    for requirement in descriptor.needs_for(&given) {
        let capability = requirement.capability();
        let features = requirement.features_for(&arguments);
        // The call's choice of backend: the text it gave for the argument the need
        // names. An argument that chooses has no default, so a value is the call's own.
        let choice = requirement.chooser().and_then(|chooser| {
            arguments.iter().find_map(|(name, value)| match value {
                Value::Text(text) if name == chooser => Some(text.clone()),
                _ => None,
            })
        });
        let model = backends.resolve(capability, choice.as_deref(), &features);
        // The bound of one request, as the backends answer it (ADR 0010).
        let one = (model.as_ref().ok()).map(|model| backends.bound(capability, model));
        resolved.push((requirement, features, choice, model, one));
    }

    // The plan of the call, for an action that plans (ADR 0004, "A call's plan"):
    // asked once, here, with what was just resolved.
    let plan = match descriptor.plans() {
        false => None,
        true => {
            let able = resolved.iter().map(|(need, _, _, model, one)| Able {
                capability: need.capability(),
                requests: need.sends(),
                bound: match (model, one) {
                    (Ok(_), Some(one)) => Ok(*one),
                    (Err(unavailable), _) => Err(unavailable.why.clone()),
                    (Ok(_), None) => Ok(Estimate::default()),
                },
            });
            let planning = Planning {
                arguments: &arguments,
                able: able.collect(),
                cap,
            };
            // The action's own code, run here and not in a run: a panic in it is
            // the action's fault and refuses the call, and nothing else is undone,
            // since preparing has changed nothing.
            let asked = std::panic::AssertUnwindSafe(|| planner.plan(&planning));
            std::panic::catch_unwind(asked)
                .map_err(|_| invalid("its action panicked while it planned the call".to_owned()))?
        }
    };
    if let Some(plan) = &plan {
        let named: Vec<Capability> = resolved.iter().map(|r| r.0.capability()).collect();
        if let Some(fault) = plan.fault(&named) {
            return Err(invalid(format!(
                "its action planned what is no plan: {fault}"
            )));
        }
    }

    // What the call needs under its plan: a capability the plan leaves out is no need
    // of the call, is not resolved for it, is not missing, and adds nothing to what
    // is reserved. The bound of a need is the bound of one request times the requests
    // the plan, or else the need, says one call may send (ADR 0010). A product or a
    // sum past the largest amount is the largest amount, which is no bound, and never
    // a small one.
    let mut needs = Vec::new();
    let mut missing = Vec::new();
    let mut estimate = Estimate::default();
    for (requirement, features, choice, model, one) in resolved {
        let capability = requirement.capability();
        let planned = plan.as_ref().and_then(|plan| plan.requests(capability));
        let sends = planned.unwrap_or(requirement.sends());
        if sends == 0 {
            continue;
        }
        let mut each = None;
        let model = match model {
            Ok(model) => {
                let one = one.unwrap_or_default();
                let bound = one.micros.saturating_mul(sends);
                estimate.micros = estimate.micros.saturating_add(bound);
                each = Some(one);
                Some(model)
            }
            Err(unavailable) => {
                missing.push(Missing {
                    capability,
                    features: features.clone(),
                    kind: unavailable.kind,
                    why: unavailable.why,
                    refused: None,
                });
                None
            }
        };
        needs.push(Need {
            capability,
            features,
            choice,
            model,
            requests: sends,
            each,
        });
    }
    let readiness = if missing.is_empty() {
        Readiness::Ready
    } else {
        Readiness::NotReady(missing)
    };
    let outputs = descriptor
        .outputs_for(&given)
        .iter()
        .map(|port| port.name().to_owned())
        .collect();

    let mut prepared = PreparedCall {
        action: action.to_owned(),
        version: descriptor.version().to_owned(),
        arguments,
        inputs,
        needs,
        outputs,
        readiness,
        config,
        estimate,
        plan,
        fingerprint: config,
        made_ms: 0,
    };
    prepared.fingerprint = fingerprint(&prepared);
    Ok(prepared)
}

/// The fingerprint, kind `prepared/1`, in the encoding ADR 0001 gives every identity: the
/// action and its version; the count of arguments, and each as its name and its value;
/// the count of inputs, and each as its port and its identity; the config's digest; the
/// count of needs, and each as its capability, the count of its features and each
/// feature, then 1 and the backend, the model and the version of the model that would
/// answer, or 0 where none would. A value is its kind (0 a number, 1 a whole number, 2 a
/// boolean, 3 a text) and then itself.
///
/// A call with a plan is of the kind `prepared/2`: everything above, and then the
/// plan: the count of capabilities it names, and each as its name and its requests;
/// then 1 and the attempts asked, the attempts allowed and whether it checks, or 0
/// where it states none; then 1 and its reason, or 0 where it gives none. A call
/// whose action plans nothing is of `prepared/1`, as it was.
fn fingerprint(prepared: &PreparedCall) -> Digest {
    let kind = match prepared.plan {
        Some(_) => "prepared/2",
        None => "prepared/1",
    };
    let mut fields = Encoder::new(kind);
    fields.bytes(prepared.action.as_bytes());
    fields.bytes(prepared.version.as_bytes());
    fields.unsigned(prepared.arguments.len() as u64);
    for (name, value) in &prepared.arguments {
        fields.bytes(name.as_bytes());
        match value {
            Value::Number(number) => {
                fields.unsigned(0);
                fields.float(*number);
            }
            Value::Integer(number) => {
                fields.unsigned(1);
                fields.unsigned(u64::from_be_bytes(number.to_be_bytes()));
            }
            Value::Boolean(boolean) => {
                fields.unsigned(2);
                fields.unsigned(u64::from(*boolean));
            }
            Value::Text(text) => {
                fields.unsigned(3);
                fields.bytes(text.as_bytes());
            }
        }
    }
    fields.unsigned(prepared.inputs.len() as u64);
    for input in &prepared.inputs {
        fields.bytes(input.port.as_bytes());
        fields.digest(&input.id.0);
    }
    fields.digest(&prepared.config);
    fields.unsigned(prepared.needs.len() as u64);
    for need in &prepared.needs {
        fields.bytes(need.capability.name().as_bytes());
        fields.unsigned(need.features.len() as u64);
        for feature in &need.features {
            fields.bytes(feature.as_bytes());
        }
        match &need.model {
            Some(model) => {
                fields.unsigned(1);
                fields.bytes(model.backend.as_bytes());
                fields.bytes(model.model.as_bytes());
                fields.bytes(model.version.as_bytes());
            }
            None => fields.unsigned(0),
        }
    }
    if let Some(plan) = &prepared.plan {
        fields.unsigned(plan.sends().len() as u64);
        for sends in plan.sends() {
            fields.bytes(sends.capability.name().as_bytes());
            fields.unsigned(sends.requests);
        }
        match plan.stated() {
            Some(attempts) => {
                fields.unsigned(1);
                fields.unsigned(u64::from(attempts.asked));
                fields.unsigned(u64::from(attempts.allowed));
                fields.unsigned(u64::from(attempts.checks));
            }
            None => fields.unsigned(0),
        }
        match plan.why() {
            Some(why) => {
                fields.unsigned(1);
                fields.bytes(why.as_bytes());
            }
            None => fields.unsigned(0),
        }
    }
    fields.finish()
}
