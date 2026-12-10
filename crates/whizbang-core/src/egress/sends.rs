//! What a backend's request sends, by class, before anything is written (plan mU, task
//! B0a; `SPEC.md` section 10, "Egress").
//!
//! Classes are relative to the call ([`DataClass`]): the pixels a call was given are
//! source images whatever made them, a mask, crop or support plane the backend is sent
//! is a derived image, words are prompts, protocol text included, and what a tool
//! returned to a judge is evidence. Each kind that sends declares, beside its
//! serializer, a function from a capability and the [`Shape`] of a request to the
//! classes that request's pieces carry ([`Sends`]); preparation asks it, and the
//! dispatch policy, before a call is said to be ready. The checked sender still holds
//! every piece to the policy when it is sent: this is what is known before.

use std::fmt;

use super::{Classes, DataClass};
use crate::capability::feature;
use crate::contract::Capability;

/// What a request will hold, as far as its classes go: words a caller or an action
/// wrote (a prompt, a phrase), a mask, tool turns, and how many pictures it opens with.
/// It says nothing of the pixels or the words themselves.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Shape {
    prompt: bool,
    mask: bool,
    tools: bool,
    pictures: u32,
}

impl Shape {
    /// A request that holds nothing.
    pub fn new() -> Shape {
        Shape::default()
    }

    /// The same, holding words a caller or an action wrote: a fill's prompt, a
    /// segment's phrase.
    pub fn with_prompt(mut self) -> Shape {
        self.prompt = true;
        self
    }

    /// The same, holding a mask: a fill's support.
    pub fn with_mask(mut self) -> Shape {
        self.mask = true;
        self
    }

    /// The same, holding tool turns: a judge's tool definitions, calls and results.
    pub fn with_tools(mut self) -> Shape {
        self.tools = true;
        self
    }

    /// The same, opening with this many pictures.
    pub fn with_pictures(mut self, pictures: u32) -> Shape {
        self.pictures = pictures;
        self
    }

    pub fn prompt(&self) -> bool {
        self.prompt
    }

    pub fn mask(&self) -> bool {
        self.mask
    }

    pub fn tools(&self) -> bool {
        self.tools
    }

    pub fn pictures(&self) -> u32 {
        self.pictures
    }

    /// The shape of one request of a need of this capability with these features, as
    /// preparation knows it: a segmenter is sent one picture, and a phrase when the
    /// need is by a phrase; a filler one picture and its mask, and a prompt when the
    /// need has one; a judge its conversation, a picture when the need is of one, and
    /// tool turns when the need defines tools. A recipe's or a loop's need of a
    /// capability carries the features of every step of it that will run, so a loop's
    /// judge has its check's.
    pub fn of(capability: Capability, features: &[String]) -> Shape {
        let has = |name: &str| features.iter().any(|feature| feature == name);
        match capability {
            Capability::Segment => {
                let shape = Shape::new().with_pictures(1);
                match has(feature::PHRASE) {
                    true => shape.with_prompt(),
                    false => shape,
                }
            }
            Capability::Fill => {
                let shape = Shape::new().with_pictures(1).with_mask();
                match has(feature::PROMPT) {
                    true => shape.with_prompt(),
                    false => shape,
                }
            }
            Capability::Judge => {
                let mut shape = Shape::new().with_prompt();
                if has(feature::IMAGE) {
                    shape = shape.with_pictures(1);
                }
                if has(feature::TOOL) {
                    shape = shape.with_tools();
                }
                shape
            }
        }
    }
}

/// A kind's sending contract: the classes of the pieces a request of this shape, for
/// this capability, carries, as the kind's serializer classes them. A kind declares one
/// beside the recipient it names ([`crate::capability::Declaration::declaring_sends`]),
/// and a roster offers no backend that names a recipient and declares none.
///
/// Two are equal when they answer alike for every capability and every shape that can
/// tell classes apart; what `{:?}` prints is that it is one.
#[derive(Clone, Copy)]
pub struct Sends(fn(Capability, Shape) -> Classes);

impl Sends {
    /// The contract this function states.
    pub fn new(sends: fn(Capability, Shape) -> Classes) -> Sends {
        Sends(sends)
    }

    /// The classes a request of this shape carries.
    pub fn classes(self, capability: Capability, shape: Shape) -> Classes {
        (self.0)(capability, shape)
    }

    /// Every capability and shape a class can depend on: each of the three flags both
    /// ways, and no, one and two pictures.
    fn asked() -> impl Iterator<Item = (Capability, Shape)> {
        let capabilities = [Capability::Segment, Capability::Fill, Capability::Judge];
        capabilities.into_iter().flat_map(|capability| {
            (0..8u32).flat_map(move |flags| {
                (0..3u32).map(move |pictures| {
                    let mut shape = Shape::new().with_pictures(pictures);
                    shape.prompt = flags & 1 != 0;
                    shape.mask = flags & 2 != 0;
                    shape.tools = flags & 4 != 0;
                    (capability, shape)
                })
            })
        })
    }
}

impl PartialEq for Sends {
    fn eq(&self, other: &Sends) -> bool {
        Sends::asked().all(|(capability, shape)| {
            self.classes(capability, shape) == other.classes(capability, shape)
        })
    }
}

impl Eq for Sends {}

impl fmt::Debug for Sends {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Sends")
    }
}

/// The classes said in the playground glossary's words (plan mU, `mU-glossary.md`,
/// "approved"): `source_images` are "your pictures", `derived_images` "pictures
/// whizbang made", `prompts` "your words" and `evidence` "the judge's evidence", joined
/// by commas and a last "and", as a sentence says them. No class is said as
/// `anything`. A config's own spelling is [`DataClass::name`], for whatever reads it.
pub fn named(classes: Classes) -> String {
    let said = |class: DataClass| match class {
        DataClass::SourceImages => "your pictures",
        DataClass::DerivedImages => "pictures whizbang made",
        DataClass::Prompts => "your words",
        DataClass::Evidence => "the judge's evidence",
    };
    let names: Vec<&str> = classes.iter().map(said).collect();
    match names.split_last() {
        None => "anything".to_owned(),
        Some((last, [])) => (*last).to_owned(),
        Some((last, rest)) => format!("{} and {last}", rest.join(", ")),
    }
}
