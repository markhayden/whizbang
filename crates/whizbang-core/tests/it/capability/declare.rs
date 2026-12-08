//! `declare::…`: what a backend declares beside its recipient (plan mU, task B0a): the
//! classes of what its requests carry, which preparation holds to the policy. A kind
//! that sends and states none is not offered.

use std::sync::Arc;

use whizbang_core::capability::{Declaration, Roster, RosterError};
use whizbang_core::config::{
    Config, Credentials, Kind, KindRefused, Kinds, NotReady, Offers, Table,
};
use whizbang_core::contract::{Capability, Made, ModelIdentity, Secrets};
use whizbang_core::egress::{Classes, DataClass, Recipient, Shape};
use whizbang_testkit::capabilities::{FakeFiller, Paint};

fn bare() -> Declaration {
    Declaration::new(ModelIdentity::new("fake", "m", "1"), &[]).unwrap()
}

fn away() -> Recipient {
    Recipient::at("https://api.example.com", &Secrets::none()).unwrap()
}

/// What a filler of the test sends: its picture and its mask.
fn pictures(_: Capability, _: Shape) -> Classes {
    Classes::of(&[DataClass::SourceImages, DataClass::DerivedImages])
}

/// A kind whose filler names the address of its table as its recipient, and states
/// what it sends only when told to.
struct Sending {
    states: bool,
}

impl Kind for Sending {
    fn name(&self) -> &str {
        if self.states { "stating" } else { "silent" }
    }

    fn make(&self, table: &Table<'_>) -> Result<Made, KindRefused> {
        let address = table
            .backend()
            .address()
            .ok_or(KindRefused::Table("a url"))?;
        let mut declaration = bare().sending_to(Recipient::new(address.origin().clone()));
        if self.states {
            declaration = declaration.declaring_sends(pictures);
        }
        let filler = FakeFiller::new(Paint::Inverse).declared_as(declaration);
        Ok(Made::Fill(Arc::new(filler)))
    }
}

#[test]
fn a_sending_kind_without_sends_does_not_register() {
    // A roster offers no backend that names a recipient and states nothing of what it
    // sends; it offers one that states it, and a local one, which sends nothing.
    let silent = bare().sending_to(away());
    let refused = Roster::new().offer(Capability::Fill, "away", silent.clone());
    assert_eq!(
        refused.unwrap_err(),
        RosterError::NoSends {
            capability: Capability::Fill,
            name: "away".to_owned(),
        }
    );
    let stating = silent.declaring_sends(pictures);
    assert!(stating.states_sends());
    let shape = Shape::new().with_pictures(1).with_mask();
    assert_eq!(
        stating.sends(Capability::Fill, shape),
        Some(Classes::of(&[
            DataClass::SourceImages,
            DataClass::DerivedImages
        ]))
    );
    let roster = Roster::new()
        .offer(Capability::Fill, "away", stating)
        .unwrap();
    let roster = roster.offer(Capability::Fill, "here", bare()).unwrap();
    assert_eq!(bare().sends(Capability::Fill, shape), None);
    assert!(roster.resolve(Capability::Fill, Some("here"), &[]).is_ok());

    // A config's backend of such a kind is not ready, and nothing answers in its
    // place; the same table of a kind that states it is ready.
    let text = "[backends.fill]\ndefault = \"silent\"\n\n\
                [backends.fill.silent]\nkind = \"silent\"\nurl = \"https://fill.example.org/v1\"\n\n\
                [backends.fill.stating]\nkind = \"stating\"\nurl = \"https://fill.example.org/v1\"\n";
    let config = Config::parse(text.as_bytes(), &Secrets::none()).unwrap();
    let mut kinds = Kinds::new();
    kinds.register(Arc::new(Sending { states: false })).unwrap();
    kinds.register(Arc::new(Sending { states: true })).unwrap();
    let offers = Offers::of(&config, &Credentials::none(), &kinds).unwrap();
    assert_eq!(
        offers.not_ready(Capability::Fill, "silent"),
        Some(&NotReady::NoSends)
    );
    let unanswered = offers.resolve(Capability::Fill, None, &[]).unwrap_err();
    assert_eq!(
        unanswered.to_string(),
        "the default fill backend is not ready: its kind made a backend that names a \
         recipient and states no classes of what it sends"
    );
    assert_eq!(offers.not_ready(Capability::Fill, "stating"), None);
    assert!(
        offers
            .resolve(Capability::Fill, Some("stating"), &[])
            .is_ok()
    );
}
