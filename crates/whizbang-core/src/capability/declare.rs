//! What a backend declares, and resolution (`SPEC.md` section 4; ADR 0006,
//! "Declarations" and "Resolution").
//!
//! A [`Roster`] holds the backends on offer for each capability, each under a name a
//! call can choose it by, and at most one default for each capability. Resolution is a
//! function of the roster and of what the call asks, and of nothing else: the call's
//! explicit choice, or else the default; then the features. Whatever was picked either
//! declares every feature needed or the resolution fails. No other backend is ever
//! looked for, so a model is never substituted.

use std::collections::BTreeSet;

use crate::contract::{Backends, Capability, Estimate, ModelIdentity, Unavailable, text};

use super::{Price, Quote, Shown, away_under_an_identity};
use crate::egress::{Classes, Recipient, Sends, Shape};

/// The rule of a name, as a refusal says it.
const NAME_RULE: &str = "a name is a lower-case letter, then lower-case letters, digits, _ or -, \
                         64 characters at most";

/// The features a request can need, by the names a descriptor and a declaration spell
/// them with. A request that holds what a feature is for needs that feature (ADR 0006).
pub mod feature {
    /// Segment: a request by a phrase.
    pub const PHRASE: &str = "phrase";
    /// Segment: a request by a point.
    pub const POINT: &str = "point";
    /// Segment: a request by a box.
    pub const BOX: &str = "box";
    /// Segment: a fixed-class segmenter, which labels every pixel with one of a closed
    /// list of classes and answers a phrase only when it is one of them (plan mE, task
    /// T2; ADR 0053). No request needs it by what it holds: an action that asks for
    /// every class of a picture names it as its need, so only such a model answers.
    pub const LABELS: &str = "labels";
    /// Fill: a request with a prompt.
    pub const PROMPT: &str = "prompt";
    /// Judge: a conversation with an image in it.
    pub const IMAGE: &str = "image";
    /// Judge: a request that defines tools.
    pub const TOOL: &str = "tool";
}

/// What a backend declares of itself: the model that answers, and the features it
/// supports.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Declaration {
    model: ModelIdentity,
    features: BTreeSet<String>,
    price: Option<Price>,
    recipient: Option<Recipient>,
    /// The kind's sending contract: the classes of what its requests carry, by shape
    /// (plan mU, task B0a).
    sends: Option<Sends>,
    /// The classes a fixed-class segmenter labels, in its own order, when its kind lists
    /// them (plan mU, task B0f, item 1).
    classes: Option<std::sync::Arc<[String]>>,
}

impl Declaration {
    /// A declaration of this model with these features. A feature is a name, as an
    /// action's is, and is declared once.
    ///
    /// The backend, the model and the version are each 1 to [`MODEL_NAME_LIMIT`]
    /// printable ASCII characters with no space, no `"` and no `\`: each is written
    /// in a run's record once for every request the run sends (ADR 0009).
    pub fn new(model: ModelIdentity, features: &[&str]) -> Result<Declaration, DeclarationError> {
        let named = [
            ("backend", model.backend()),
            ("model", model.model()),
            ("version", model.version()),
        ];
        for (what, name) in named {
            let plain = |b: u8| b.is_ascii_graphic() && b != b'"' && b != b'\\';
            if name.is_empty() || name.len() > MODEL_NAME_LIMIT || !name.bytes().all(plain) {
                return Err(DeclarationError::Model { what });
            }
        }
        let mut declared = BTreeSet::new();
        for feature in features {
            let feature = (*feature).to_owned();
            if text::action_name(&feature).is_err() {
                return Err(DeclarationError::Name { feature });
            }
            if declared.contains(&feature) {
                return Err(DeclarationError::Twice { feature });
            }
            declared.insert(feature);
        }
        Ok(Declaration {
            model,
            features: declared,
            price: None,
            recipient: None,
            sends: None,
            classes: None,
        })
    }

    /// The same declaration, listing the classes the model labels, in its own order
    /// (plan mU, task B0f, item 1): a fixed-class segmenter's closed list, from its
    /// catalogue entry. `labels` asks it only the names on the list, and says of every
    /// other name the closest it knows. At most [`CLASSES_LIMIT`] names, each a phrase
    /// of 1 to [`PHRASE_LIMIT`](super::PHRASE_LIMIT) bytes, none twice. Listed again,
    /// the later list is the list.
    pub fn listing_classes(mut self, classes: &[String]) -> Result<Declaration, DeclarationError> {
        if classes.len() > CLASSES_LIMIT {
            return Err(DeclarationError::Classes);
        }
        let mut seen = BTreeSet::new();
        for class in classes {
            let phrase = !class.trim().is_empty() && class.len() <= super::PHRASE_LIMIT;
            if !phrase || !seen.insert(class.as_str()) {
                return Err(DeclarationError::Classes);
            }
        }
        self.classes = Some(classes.into());
        Ok(self)
    }

    /// The classes the model labels, in its own order, when its declaration lists them:
    /// none for a backend that lists none (a tool file's segmenter, a remote host).
    pub fn classes(&self) -> Option<&[String]> {
        self.classes.as_deref()
    }

    /// The same declaration, naming who receives the backend's requests (ADR 0012).
    /// Named again, the later recipient is the recipient.
    pub fn sending_to(mut self, recipient: Recipient) -> Declaration {
        self.recipient = Some(recipient);
        self
    }

    /// The same declaration, stating the classes of data its requests carry, by the
    /// shape of a request: the kind's sending contract, declared beside its serializer
    /// and classed as that serializer classes each piece (plan mU, task B0a). A backend
    /// that names a recipient and states none is not offered ([`Roster::offer`]).
    /// Stated again, the later contract is the contract.
    pub fn declaring_sends(mut self, sends: fn(Capability, Shape) -> Classes) -> Declaration {
        self.sends = Some(Sends::new(sends));
        self
    }

    /// The classes of data a request of this shape for this capability carries to the
    /// recipient, as the backend states them; none when it states no contract.
    pub fn sends(&self, capability: Capability, shape: Shape) -> Option<Classes> {
        self.sends.map(|sends| sends.classes(capability, shape))
    }

    /// Whether the backend states its sending contract.
    pub fn states_sends(&self) -> bool {
        self.sends.is_some()
    }

    /// The same declaration, of the model as it is installed: the installation's
    /// identity in place of the version (ADR 0015, "An inventory"). It is what a run
    /// admitted for a local model over an inventory is handed its backend under, so
    /// that the lease and the run's record are told the installation the admission
    /// recorded. An identity's text is a version a declaration takes.
    pub(crate) fn installed_as(&self, installation: super::Installation) -> Declaration {
        let declared = &self.model;
        let version = installation.to_string();
        Declaration {
            model: ModelIdentity::new(declared.backend(), declared.model(), &version),
            ..self.clone()
        }
    }

    /// Who receives the backend's requests, when anything leaves the machine.
    pub fn recipient(&self) -> Option<&Recipient> {
        self.recipient.as_ref()
    }

    /// Whether the backend is local: it names no recipient, so nothing it is asked
    /// leaves the machine.
    pub fn is_local(&self) -> bool {
        self.recipient.is_none()
    }

    /// The most one request to the backend may cost (ADR 0012, "Which declarations go
    /// together"): what its price comes to, when it states one; nothing, for a local
    /// backend that states none; and for a backend that names a recipient and states
    /// no price, the amount that is no bound. Free, for a backend with a recipient, is
    /// said and never assumed.
    pub fn most(&self) -> Estimate {
        match (self.quote(), self.is_local()) {
            (Some(quote), _) => quote.most(),
            (None, true) => Estimate::default(),
            (None, false) => Estimate::unbounded(),
        }
    }

    /// The same declaration, stating this price (ADR 0010). Stated again, the later
    /// price is the price.
    pub fn priced(mut self, price: Price) -> Declaration {
        self.price = Some(price);
        self
    }

    /// The price the backend states, when it states one.
    pub fn price(&self) -> Option<&Price> {
        self.price.as_ref()
    }

    /// What one request may cost under the price stated, when one is.
    pub fn quote(&self) -> Option<Quote> {
        self.price.as_ref().map(Price::quote)
    }

    /// The backend, the model and its version.
    pub fn model(&self) -> &ModelIdentity {
        &self.model
    }

    /// Whether the feature is declared.
    pub fn has(&self, feature: &str) -> bool {
        self.features.contains(feature)
    }

    /// The declared features, in the order of their names.
    pub fn features(&self) -> impl Iterator<Item = &str> {
        self.features.iter().map(String::as_str)
    }
}

/// The most characters of the name of a backend, of a model and of a model's version.
pub const MODEL_NAME_LIMIT: usize = 128;

/// The most classes a declaration lists.
pub const CLASSES_LIMIT: usize = 1024;

/// Why a declaration could not be made.
#[derive(Clone, PartialEq, Eq)]
pub enum DeclarationError {
    /// The name of the backend, of the model or of its version (`what` says which) is
    /// not 1 to [`MODEL_NAME_LIMIT`] printable ASCII characters with no space, no `"`
    /// and no `\`. The name is not shown.
    Model { what: &'static str },
    /// The feature is not a name.
    Name { feature: String },
    /// The feature is declared twice.
    Twice { feature: String },
    /// The list of classes is over [`CLASSES_LIMIT`], names one twice, or names one that
    /// is not a phrase. No class is shown.
    Classes,
}

impl std::fmt::Display for DeclarationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DeclarationError::Model { what } => write!(
                f,
                "the name of the {what} is not 1 to {MODEL_NAME_LIMIT} printable ASCII \
                 characters with no space, no double quote and no backslash"
            ),
            DeclarationError::Name { feature } => {
                write!(
                    f,
                    "the feature {} is not a name: {NAME_RULE}",
                    Shown(feature)
                )
            }
            DeclarationError::Twice { feature } => {
                write!(f, "the feature {} is declared twice", Shown(feature))
            }
            DeclarationError::Classes => write!(
                f,
                "the classes are not at most {CLASSES_LIMIT} phrases, each named once"
            ),
        }
    }
}

impl std::fmt::Debug for DeclarationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let (kind, feature) = match self {
            DeclarationError::Model { what } => {
                return f.debug_struct("Model").field("what", what).finish();
            }
            DeclarationError::Classes => return f.write_str("Classes"),
            DeclarationError::Name { feature } => ("Name", feature),
            DeclarationError::Twice { feature } => ("Twice", feature),
        };
        f.debug_struct(kind)
            .field("feature", &Shown(feature))
            .finish()
    }
}

impl std::error::Error for DeclarationError {}

/// Why a roster could not be built as asked.
#[derive(Clone, PartialEq, Eq)]
pub enum RosterError {
    /// The name is not one a call could choose: it does not keep the rule of a name.
    Name {
        capability: Capability,
        name: String,
    },
    /// The capability already has a backend of this name.
    Twice {
        capability: Capability,
        name: String,
    },
    /// The default names a backend that is not offered for the capability.
    NotOffered {
        capability: Capability,
        name: String,
    },
    /// The backend names a recipient and states no sending contract
    /// ([`Declaration::declaring_sends`]): what it would send could not be held to the
    /// policy before a call, so it is not offered.
    NoSends {
        capability: Capability,
        name: String,
    },
}

impl std::fmt::Display for RosterError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RosterError::Name { capability, name } => write!(
                f,
                "a {} backend cannot be named {}: {NAME_RULE}",
                capability.name(),
                Shown(name)
            ),
            RosterError::Twice { capability, name } => {
                write!(f, "two {} backends are named {name}", capability.name())
            }
            RosterError::NotOffered { capability, name } => write!(
                f,
                "the default for {} is {}, which is not offered",
                capability.name(),
                Shown(name)
            ),
            RosterError::NoSends { capability, name } => write!(
                f,
                "the {} backend {} names a recipient and states no classes of what it \
                 sends, so it is not offered",
                capability.name(),
                Shown(name)
            ),
        }
    }
}

impl std::fmt::Debug for RosterError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let (kind, capability, name) = match self {
            RosterError::Name { capability, name } => ("Name", capability, name),
            RosterError::Twice { capability, name } => ("Twice", capability, name),
            RosterError::NotOffered { capability, name } => ("NotOffered", capability, name),
            RosterError::NoSends { capability, name } => ("NoSends", capability, name),
        };
        f.debug_struct(kind)
            .field("capability", capability)
            .field("name", &Shown(name))
            .finish()
    }
}

impl std::error::Error for RosterError {}

/// Why nothing answers a capability for a call. A choice and a feature are what a
/// caller typed: a sentence and `{:?}` show each escaped, and its first 64 characters at
/// most.
#[derive(Clone, PartialEq, Eq)]
pub enum Unresolved {
    /// The call chose no backend, and no default is configured for the capability.
    NoDefault { capability: Capability },
    /// The call chose a backend that is not offered for the capability. The default is
    /// not used in its place.
    UnknownChoice {
        capability: Capability,
        choice: String,
    },
    /// The backend that was chosen, or the default, does not declare a feature the call
    /// needs: the first such feature, in the order they were needed. No other backend
    /// is used in its place.
    MissingFeature {
        capability: Capability,
        name: String,
        feature: String,
    },
}

impl std::fmt::Display for Unresolved {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Unresolved::NoDefault { capability } => write!(
                f,
                "no default backend is configured for {}, and the call chose none",
                capability.name()
            ),
            Unresolved::UnknownChoice { capability, choice } => write!(
                f,
                "no {} backend is named {}",
                capability.name(),
                Shown(choice)
            ),
            // The name is one the roster offers, and so a name; the feature is the
            // caller's.
            Unresolved::MissingFeature {
                capability,
                name,
                feature,
            } => write!(
                f,
                "the {} backend {name} does not declare the feature {}",
                capability.name(),
                Shown(feature)
            ),
        }
    }
}

impl std::fmt::Debug for Unresolved {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Unresolved::NoDefault { capability } => f
                .debug_struct("NoDefault")
                .field("capability", capability)
                .finish(),
            Unresolved::UnknownChoice { capability, choice } => f
                .debug_struct("UnknownChoice")
                .field("capability", capability)
                .field("choice", &Shown(choice))
                .finish(),
            Unresolved::MissingFeature {
                capability,
                name,
                feature,
            } => f
                .debug_struct("MissingFeature")
                .field("capability", capability)
                .field("name", name)
                .field("feature", &Shown(feature))
                .finish(),
        }
    }
}

impl std::error::Error for Unresolved {}

/// The backend a resolution picked: the name it is offered under, and its declaration.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Resolved<'a> {
    name: &'a str,
    declaration: &'a Declaration,
}

impl<'a> Resolved<'a> {
    /// The name the backend is offered under.
    pub fn name(&self) -> &'a str {
        self.name
    }

    pub fn declaration(&self) -> &'a Declaration {
        self.declaration
    }
}

/// The backends on offer: for each capability, backends by name, and at most one
/// default.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Roster {
    offers: Vec<(Capability, String, Declaration)>,
    defaults: Vec<(Capability, String)>,
}

impl Roster {
    /// A roster that offers nothing.
    pub fn new() -> Roster {
        Roster::default()
    }

    /// The same roster, also offering this backend for the capability, under a name a
    /// call can choose it by. A name keeps the rule of an action's name, and names one
    /// backend of a capability. A backend that names a recipient states what it sends
    /// ([`Declaration::declaring_sends`]), or is not offered.
    pub fn offer(
        mut self,
        capability: Capability,
        name: &str,
        declaration: Declaration,
    ) -> Result<Roster, RosterError> {
        if text::action_name(name).is_err() {
            return Err(RosterError::Name {
                capability,
                name: name.to_owned(),
            });
        }
        if declaration.recipient().is_some() && declaration.sends.is_none() {
            return Err(RosterError::NoSends {
                capability,
                name: name.to_owned(),
            });
        }
        if self.find(capability, name).is_some() {
            return Err(RosterError::Twice {
                capability,
                name: name.to_owned(),
            });
        }
        self.offers.push((capability, name.to_owned(), declaration));
        Ok(self)
    }

    /// The same roster, with this backend as the capability's default: the one that
    /// answers a call that chose none. It is already offered. Setting a default again
    /// replaces it.
    pub fn default_for(
        mut self,
        capability: Capability,
        name: &str,
    ) -> Result<Roster, RosterError> {
        if self.find(capability, name).is_none() {
            return Err(RosterError::NotOffered {
                capability,
                name: name.to_owned(),
            });
        }
        self.defaults.retain(|(other, _)| *other != capability);
        self.defaults.push((capability, name.to_owned()));
        Ok(self)
    }

    /// Every backend on offer, with its capability, in the order they were offered.
    pub(super) fn offered(&self) -> impl Iterator<Item = (Capability, &Declaration)> {
        self.offers
            .iter()
            .map(|(capability, _, declaration)| (*capability, declaration))
    }

    fn find(&self, capability: Capability, name: &str) -> Option<Resolved<'_>> {
        self.offers
            .iter()
            .find(|(offered, offer, _)| *offered == capability && offer == name)
            .map(|(_, name, declaration)| Resolved { name, declaration })
    }

    /// Which backend answers the capability for a call: the one the call chose, or else
    /// the default; and it declares every feature needed. Nothing else is tried.
    pub fn resolve(
        &self,
        capability: Capability,
        choice: Option<&str>,
        features: &[String],
    ) -> Result<Resolved<'_>, Unresolved> {
        let picked = match choice {
            Some(choice) => {
                self.find(capability, choice)
                    .ok_or_else(|| Unresolved::UnknownChoice {
                        capability,
                        choice: choice.to_owned(),
                    })?
            }
            None => self
                .defaults
                .iter()
                .find(|(other, _)| *other == capability)
                .and_then(|(_, name)| self.find(capability, name))
                .ok_or(Unresolved::NoDefault { capability })?,
        };
        match features
            .iter()
            .find(|feature| !picked.declaration.has(feature))
        {
            Some(feature) => Err(Unresolved::MissingFeature {
                capability,
                name: picked.name.to_owned(),
                feature: feature.clone(),
            }),
            None => Ok(picked),
        }
    }
}

impl Backends for Roster {
    fn resolve(
        &self,
        capability: Capability,
        choice: Option<&str>,
        features: &[String],
    ) -> Result<ModelIdentity, Unavailable> {
        match Roster::resolve(self, capability, choice, features) {
            Ok(resolved) => {
                // A backend that names a recipient and declares an installation's
                // identity is resolved on no path: its run would be handed nothing.
                away_under_an_identity(capability, resolved.name, resolved.declaration)?;
                Ok(resolved.declaration.model().clone())
            }
            Err(unresolved) => Err(Unavailable::new(&unresolved.to_string())),
        }
    }

    /// The most **one request** may cost when this model answers the capability
    /// ([`Declaration::most`]; ADR 0010, ADR 0012): what the price its backend declares
    /// comes to, with an estimate only as the amount that is no bound; nothing for a
    /// local backend that states no price, and for a model that nothing offered for
    /// the capability declares; and the amount that is no bound for a backend that
    /// names a recipient and states no price.
    ///
    /// The trait asks for the most one call's use can cost, and a roster does not know
    /// how many requests a call sends: for a call that sends several, this answer is
    /// under, and whoever reserves from it adds the per-call part.
    ///
    /// The question names a model and not the backend a call chose, so two backends
    /// offered for one capability that declare one model are not told apart: the
    /// answer is the largest of theirs, and no bound when either has none.
    fn bound(&self, capability: Capability, model: &ModelIdentity) -> Estimate {
        self.offers
            .iter()
            .filter(|(offered, _, declaration)| {
                *offered == capability && declaration.model() == model
            })
            .map(|(_, _, declaration)| declaration.most().micros())
            .max()
            .map_or_else(Estimate::default, Estimate::of_micros)
    }
}
