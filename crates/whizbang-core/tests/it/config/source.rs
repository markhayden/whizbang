//! The source over the config file and its env file (ADR 0011, "The source over both
//! files"; ADR 0015, "One snapshot of the config"; plan 1B, task C4). Every test here
//! builds an executor over the source, and the source over two files the test writes
//! into its own scratch folder. The kinds are the test kit's fake, and every key is
//! made up at run time.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use whizbang_core::capability::{
    Declaration, Fault, FillRequest, Installation, Picture, Place, Price, Support,
};
use whizbang_core::config::{
    self, ConfigRefused, EnvRefused, Files, KEY_SHOWN_LIMIT, KIND_SENTENCE_WITHHELD, KindRefused,
    Kinds, LoadRefused, Setting, Table,
};
use whizbang_core::contract::record::{ArgumentValue, Handed, RunRecord};
use whizbang_core::contract::{
    Action, ActionDescriptor, AdmissionPart, Answer, Argument, Asking, Call, CallError, Capability,
    ConfigSource, Context, Engine, Estimate, Executor, Failure, Finished, Kind, Made,
    ModelIdentity, NoBackends, Outcome, PartDeclined, PartStep, PreparedCall, Produced, Readiness,
    Refusal, RefusalKind, Registry, Request, Requirement, SECRETS_KEPT_LIMIT, Secrets,
    SourceRefused, Stale, Value, ValueType,
};
use whizbang_core::egress::{
    Classes, DataClass, DispatchPolicy, Origin, Piece, Recipient, Reply, Ways,
};
use whizbang_core::identity::{CanonicalPixels, Digest};
use whizbang_core::spend::{CallCap, OVER_THE_CAP};
use whizbang_core::store::{Reader, Store};
use whizbang_testkit::around::FakeWrapper;
use whizbang_testkit::capabilities::{FakeFiller, Paint};
use whizbang_testkit::fs_shim::ShimFs;
use whizbang_testkit::inventory::FakeInventory;
use whizbang_testkit::kinds::FakeKind;
use whizbang_testkit::scratch::Scratch;
use whizbang_testkit::sending::{FakeCheck, FakeSender};

use super::made_up_key;

const API: &str = "https://api.example.com";

/// The `egress` table that approves the API for what a filler sends: its picture and
/// its mask (plan mU, task B0a: preparation asks the policy).
const FILLS_APPROVED: &str = "[egress.recipients.api]\norigin = \"https://api.example.com\"\n\
                              classes = [\"source_images\", \"derived_images\"]\n";

/// The `egress` table that approves the API for what a posting filler sends: a
/// prompt.
const PROMPTS_APPROVED: &str = "[egress.recipients.api]\norigin = \"https://api.example.com\"\n\
                                classes = [\"prompts\"]\n";

type Body = Box<dyn Fn(&PreparedCall, &Context) -> Result<Produced, Failure> + Send + Sync>;

/// An action whose run is whatever the test says.
struct Scripted(ActionDescriptor, Body);

impl Action for Scripted {
    fn descriptor(&self) -> &ActionDescriptor {
        &self.0
    }

    fn run(&self, call: &PreparedCall, context: &Context) -> Result<Produced, Failure> {
        (self.1)(call, context)
    }
}

/// An action of this name with these needs. It takes an optional text, `backend`,
/// which a need may name as the argument that chooses its backend, and another,
/// `note`, which makes a call another call.
fn action(
    name: &str,
    needs: Vec<Requirement>,
    body: impl Fn(&PreparedCall, &Context) -> Result<Produced, Failure> + Send + Sync + 'static,
) -> Arc<dyn Action> {
    let mut draft = ActionDescriptor::draft(name, "1.0.0", Kind::Primitive, "A test action.")
        .argument(Argument::optional("backend", "A backend.", ValueType::Text))
        .argument(Argument::optional("note", "A note.", ValueType::Text));
    for need in needs {
        draft = draft.needs(need);
    }
    Arc::new(Scripted(draft.build().unwrap(), Box::new(body)))
}

/// A request a filler takes: a small picture and the part of it to fill.
fn fill_request() -> FillRequest {
    let rgba = (0..24u8).flat_map(|at| [at, at, at, 255]).collect();
    let picture = Picture::new(CanonicalPixels::from_rgba(6, 4, rgba).unwrap()).unwrap();
    let mut plane = vec![0; 24];
    plane[..6].fill(255);
    FillRequest::new(picture, Support::from_plane(6, 4, plane).unwrap(), None).unwrap()
}

/// `asks`: needs a filler, which its argument `backend` may choose, and asks it once.
fn asks() -> Arc<dyn Action> {
    let needs = vec![Requirement::new(Capability::Fill).chosen_by("backend")];
    action("asks", needs, |_, context| {
        let fill = context.capabilities().fill().unwrap();
        fill.fill(&fill_request()).unwrap();
        Ok(Produced::nothing())
    })
}

/// A kind whose backends are fillers that send a prompt to their table's address,
/// name that origin as their recipient, and state the price their setting
/// `at_most_micros` gives. It keeps each filler it made.
#[derive(Default)]
struct Posts {
    made: Mutex<Vec<Arc<FakeFiller>>>,
}

impl config::Kind for Posts {
    fn name(&self) -> &str {
        "posts"
    }

    fn make(&self, table: &Table<'_>) -> Result<Made, KindRefused> {
        let Some(address) = table.backend().address() else {
            return Err(KindRefused::Table("a posting backend needs a url"));
        };
        let model = table.backend().model().unwrap_or("m");
        let mut declaration = Declaration::new(ModelIdentity::new("posts", model, "1"), &[])
            .map_err(|_| KindRefused::Table("a posting backend cannot declare that model"))?
            .sending_to(Recipient::new(address.origin().clone()))
            .declaring_sends(whizbang_testkit::capabilities::sends_prompts);
        for (key, setting) in table.backend().settings() {
            let ("at_most_micros", Setting::Integer(micros)) = (key, setting) else {
                return Err(KindRefused::Table("a posting backend takes at_most_micros"));
            };
            #[allow(clippy::cast_precision_loss)]
            let price = Price::at_most(*micros as f64)
                .map_err(|_| KindRefused::Table("a posting backend cannot state that price"))?;
            declaration = declaration.priced(price);
        }
        let prompt = vec![Piece::of(DataClass::Prompts, b"a red door".to_vec())];
        let filler = FakeFiller::new(Paint::Inverse)
            .declared_as(declaration)
            .posting(address.clone(), prompt);
        let filler = Arc::new(filler);
        self.made.lock().unwrap().push(filler.clone());
        Ok(Made::Fill(filler))
    }
}

/// A scratch folder with a config, an env file and a store in it, the source over
/// the two files with two kinds, `fake` and `posts`, and those kinds.
struct World {
    dir: Scratch,
    fs: Arc<ShimFs>,
    kind: Arc<FakeKind>,
    posts: Arc<Posts>,
    files: Arc<Files>,
}

impl World {
    /// With this config, and this env file when one is given. A world with no env
    /// file has a source that names none.
    fn new(config: &str, env: Option<&str>) -> World {
        let dir = Scratch::new("config-source");
        let kind = Arc::new(FakeKind::new("fake"));
        let posts = Arc::new(Posts::default());
        let mut kinds = Kinds::new();
        kinds.register(kind.clone()).unwrap();
        kinds.register(posts.clone()).unwrap();
        let named = env.map(|_| dir.path().join("keys.env"));
        let files = Files::new(&dir.path().join("whizbang.toml"), named.as_deref(), kinds);
        let world = World {
            dir,
            fs: Arc::new(ShimFs::new()),
            kind,
            posts,
            files: Arc::new(files),
        };
        world.config(config);
        if let Some(env) = env {
            world.env(env);
        }
        world
    }

    fn config_path(&self) -> PathBuf {
        self.dir.path().join("whizbang.toml")
    }

    fn env_path(&self) -> PathBuf {
        self.dir.path().join("keys.env")
    }

    /// Writes the config again.
    fn config(&self, text: &str) {
        std::fs::write(self.config_path(), text).unwrap();
    }

    /// Writes the env file again.
    fn env(&self, text: &str) {
        std::fs::write(self.env_path(), text).unwrap();
    }

    fn root(&self) -> PathBuf {
        self.dir.path().join("store")
    }

    /// An executor with these actions over the source, with no backend of its own.
    fn executor(&self, actions: Vec<Arc<dyn Action>>) -> Engine {
        let mut registry = Registry::new();
        for action in actions {
            registry.register(action).unwrap();
        }
        let store = Arc::new(Store::open(&self.root(), self.fs.clone()).unwrap());
        Engine::over(registry, Arc::new(NoBackends), store, Digest::of_bytes(b""))
            .with_config(self.files.clone())
    }

    /// How many runs the store holds.
    fn runs(&self) -> usize {
        let reader = Reader::open(&self.root(), self.fs.clone()).unwrap();
        reader.snapshot().unwrap().runs().len()
    }

    /// The record of a run that ended.
    fn record(&self, finished: &Finished) -> RunRecord {
        let reader = Reader::open(&self.root(), self.fs.clone()).unwrap();
        let generation = reader.snapshot().unwrap();
        let entries = generation.run(finished.run().as_str()).unwrap().entries();
        RunRecord::from_bytes(&reader.read(&entries["record"]).unwrap()).unwrap()
    }

    /// How many requests the backends made under this name were sent, over every
    /// reading of the files.
    fn requests(&self, name: &str) -> u64 {
        let made = self.kind.made();
        made.iter()
            .filter(|(_, of, _)| of == name)
            .map(|(_, _, fake)| fake.requests())
            .sum()
    }

    /// Whether any file of the store holds this text, as it is.
    fn store_holds(&self, text: &str) -> bool {
        fn every_byte_under(folder: &std::path::Path, into: &mut Vec<u8>) {
            let mut entries: Vec<_> = std::fs::read_dir(folder)
                .unwrap()
                .map(|entry| entry.unwrap().path())
                .collect();
            entries.sort();
            for path in entries {
                if path.is_dir() {
                    every_byte_under(&path, into);
                } else {
                    into.extend(std::fs::read(&path).unwrap());
                    into.push(b'\n');
                }
            }
        }
        let mut bytes = Vec::new();
        every_byte_under(&self.root(), &mut bytes);
        assert!(bytes.len() > 100, "the store holds next to nothing");
        bytes.windows(text.len()).any(|w| w == text.as_bytes())
    }

    /// Everything a failure says, and whether it holds the scratch folder's path or
    /// the name of either file.
    fn names_a_path(&self, said: &str) -> bool {
        said.contains(&self.dir.path().display().to_string())
            || said.contains("whizbang.toml")
            || said.contains("keys.env")
    }
}

fn said(error: &CallError) -> String {
    format!("{error:?} {error}")
}

fn config_failure(why: &str) -> CallError {
    CallError::Config {
        why: why.to_owned(),
    }
}

/// The model a prepared call resolved for its one need, or why it is not ready.
fn resolved(prepared: &PreparedCall) -> Result<ModelIdentity, String> {
    match prepared.readiness() {
        Readiness::Ready => Ok(prepared.needs()[0].model().unwrap().clone()),
        Readiness::NotReady(missing) => Err(missing[0].why().to_owned()),
    }
}

fn choosing(name: &str) -> Call {
    Call::new("asks").argument("backend", Value::text(name))
}

const TWO_AND_A_DEFAULT: &str = r#"
[backends.fill]
default = "one"

[backends.fill.one]
kind = "fake"
model = "first"

[backends.fill.two]
kind = "fake"
model = "second"

[backends.fill.two.settings]
features = "prompt"
"#;

// --- the roster --------------------------------------------------------------------------------

#[test]
fn two_backends_of_one_capability_and_a_default_resolve_a_choice_and_the_default_over_the_files() {
    // No env file is named: the config names no variable.
    let world = World::new(TWO_AND_A_DEFAULT, None);
    let executor = world.executor(vec![asks()]);
    let model = |name: &str| ModelIdentity::new("fake", name, "1");

    // A call that names none is answered by the default, and one that names the
    // other by the other (ADR 0006, "Resolution").
    let unnamed = executor.prepare(&Call::new("asks")).unwrap();
    assert_eq!(resolved(&unnamed), Ok(model("first")));
    assert_eq!(
        unnamed.config(),
        world.files.load().unwrap().config().digest()
    );
    let named = executor.prepare(&choosing("two")).unwrap();
    assert_eq!(resolved(&named), Ok(model("second")));
    // A name the config does not offer is answered by nothing, the default least.
    let absent = executor.prepare(&choosing("three")).unwrap();
    assert_eq!(
        resolved(&absent),
        Err("no fill backend is named \"three\"".to_owned())
    );
    assert_eq!(world.requests("one") + world.requests("two"), 0);

    // Each run is handed the backend its call resolved, and no other.
    let finished = executor.submit(&Call::new("asks")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!((world.requests("one"), world.requests("two")), (1, 0));
    let finished = executor.submit(&choosing("two")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!((world.requests("one"), world.requests("two")), (1, 1));
    let record = world.record(&finished);
    assert_eq!(record.asked().config, Some(named.config()));
    let refused = executor.submit(&choosing("three")).unwrap_err();
    assert!(matches!(
        refused,
        CallError::Refused(Refusal::NotReady { .. })
    ));
    assert_eq!(world.runs(), 2);
    assert_eq!((world.requests("one"), world.requests("two")), (1, 1));
}

#[test]
fn a_backend_whose_kind_this_build_does_not_have_is_not_ready_with_the_reason_and_never_another() {
    // The default is of a kind the build has not. Another backend is ready, and
    // declares the same model: it answers neither the default nor the choice.
    let config = r#"
[backends.fill]
default = "gone"

[backends.fill.gone]
kind = "no-such-kind"
model = "same"

[backends.fill.there]
kind = "fake"
model = "same"
"#;
    let world = World::new(config, None);
    let executor = world.executor(vec![asks()]);
    let unnamed = executor.prepare(&Call::new("asks")).unwrap();
    assert_eq!(
        resolved(&unnamed),
        Err("the default fill backend is not ready: its kind is not one this build has".to_owned())
    );
    let named = executor.prepare(&choosing("gone")).unwrap();
    assert_eq!(
        resolved(&named),
        Err(
            "the fill backend the call chose is not ready: its kind is not one this build has"
                .to_owned()
        )
    );
    for call in [Call::new("asks"), choosing("gone")] {
        let refused = executor.submit(&call).unwrap_err();
        let CallError::Refused(Refusal::NotReady { missing, .. }) = refused else {
            panic!("not refused as not ready: {refused:?}");
        };
        assert!(
            missing[0]
                .why()
                .ends_with("its kind is not one this build has")
        );
    }
    assert_eq!((world.runs(), world.requests("there")), (0, 0));
    // The one that is ready answers the call that names it.
    let finished = executor.submit(&choosing("there")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!((world.runs(), world.requests("there")), (1, 1));
}

// --- a config that changes -------------------------------------------------------------------

fn one_filler(model: &str) -> String {
    format!("[backends.fill]\nkind = \"fake\"\nmodel = \"{model}\"\n")
}

#[test]
fn a_backend_changed_in_the_file_between_prepare_and_admission_is_a_stale_config() {
    let world = World::new(&one_filler("before"), None);
    let executor = world.executor(vec![asks()]);
    let call = Call::new("asks");
    let prepared = executor.prepare(&call).unwrap();
    // The backend changes in the file. The same executor refuses what was prepared.
    world.config(&one_filler("after"));
    let refused = executor
        .request(&Request::new(call.clone()).expecting(&prepared))
        .unwrap_err();
    assert_eq!(
        refused,
        CallError::Refused(Refusal::Stale {
            action: "asks".to_owned(),
            why: Stale::Config,
        })
    );
    assert_eq!((world.runs(), world.requests("default")), (0, 0));
    // Prepared again under the file as it is now, it is admitted.
    let again = executor.prepare(&call).unwrap();
    assert_ne!(again.config(), prepared.config());
    assert_eq!(
        resolved(&again),
        Ok(ModelIdentity::new("fake", "after", "1"))
    );
    let answer = executor.request(&Request::new(call).expecting(&again));
    assert!(matches!(answer, Ok(Answer::Ran(_))), "{answer:?}");
    assert_eq!((world.runs(), world.requests("default")), (1, 1));
}

#[test]
fn a_config_that_does_not_parse_fails_the_next_call_in_fixed_words_with_no_run_and_the_call_after_it_is_put_right_is_admitted()
 {
    let good = one_filler("lama");
    let world = World::new(&good, None);
    let executor = world.executor(vec![asks()]);
    let id = executor.request_id("request-1").unwrap();
    let request = Request::new(Call::new("asks")).with_id(id);

    // A key the reader does not know, longer than a refusal shows and with a
    // letter outside ASCII in it; and text that is not TOML at all.
    let key = format!("caf\u{e9}-{}", "k".repeat(80));
    let unknown = format!("{good}\"{key}\" = 1\n");
    let cases = [
        (
            unknown.as_str(),
            "a key of the config is not known, is missing, or has a value that does not belong \
             there; the key is not named here",
        ),
        (
            "[backends.fill\nkind = \"fake\"\n",
            "the config is not TOML",
        ),
    ];
    for (broken, why) in cases {
        world.config(broken);
        let failed = config_failure(why);
        assert_eq!(executor.prepare(&Call::new("asks")), Err(failed.clone()));
        assert_eq!(executor.submit(&Call::new("asks")), Err(failed.clone()));
        assert_eq!(executor.request(&request), Err(failed.clone()));
        assert_eq!(executor.start(&request), Err(failed.clone()));
        // A failure, and no refusal of the call: the call was not looked at.
        assert_eq!(failed.refusal(), None);
        assert_eq!(
            failed.to_string(),
            format!("the config was not used: {why}")
        );
        // No path, and nothing of the file: not the key, not a word of it.
        let all = said(&failed);
        assert!(!world.names_a_path(&all), "{all}");
        assert!(!all.contains("caf") && !all.contains("kkkk") && !all.contains("fake"));
        assert_eq!((world.runs(), world.requests("default")), (0, 0));
    }

    // The key is named by the reader's own refusal, escaped and cut, with no path:
    // what loads the config directly says it.
    world.config(&unknown);
    let Err(LoadRefused::Config(ConfigRefused::Key { key: shown, .. })) = world.files.load() else {
        panic!("the reader took the key");
    };
    // The key's own part is escaped and cut; the tables above it are the reader's.
    let escaped = format!("caf\\u{{e9}}-{}", "k".repeat(80));
    let cut: String = escaped.chars().take(KEY_SHOWN_LIMIT).collect();
    assert_eq!(shown, format!("backends.fill.{cut}..."));
    let refused = world.files.load().unwrap_err();
    assert!(!world.names_a_path(&format!("{refused:?} {refused}")));

    // Put right, the same request is admitted under its id, which was not taken.
    world.config(&good);
    let Ok(Answer::Ran(finished)) = executor.request(&request) else {
        panic!("the request did not run");
    };
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!((world.runs(), world.requests("default")), (1, 1));
}

#[test]
fn an_env_file_that_cannot_be_read_as_one_fails_the_next_call_and_put_right_it_is_admitted() {
    let key = made_up_key("-env");
    // The backend names the origin of its address as its recipient, and the config
    // approves it for what the backend states it sends: a call to a recipient that no
    // approval names is refused at its admission (plan mU, task B0g).
    let config = format!(
        "[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\nurl = \"{API}/v1\"\n\
         {FILLS_APPROVED}"
    );
    let env = format!("FILL_KEY={key}\n");
    let world = World::new(&config, Some(&env));
    let executor = world.executor(vec![asks()]);
    assert_eq!(
        executor
            .submit(&Call::new("asks"))
            .unwrap()
            .outcome()
            .name(),
        "completed"
    );
    // A key pasted on a line of its own; then the file gone.
    world.env(&format!("{key}\n"));
    let failed = executor.submit(&Call::new("asks")).unwrap_err();
    assert_eq!(
        failed,
        config_failure("a line of the env file is not an assignment; the line is not shown")
    );
    assert!(!said(&failed).contains(&key) && !world.names_a_path(&said(&failed)));
    std::fs::remove_file(world.env_path()).unwrap();
    let failed = executor.submit(&Call::new("asks")).unwrap_err();
    assert_eq!(
        failed,
        config_failure("the env file cannot be read: it is not there")
    );
    assert!(!world.names_a_path(&said(&failed)));
    assert_eq!(world.runs(), 1);
    world.env(&env);
    assert_eq!(
        executor
            .submit(&Call::new("asks"))
            .unwrap()
            .outcome()
            .name(),
        "completed"
    );
    assert_eq!(world.runs(), 2);
}

/// A key of capitals and digits pasted where a variable's name belongs, under a
/// source that names no env file (ADR 0011, "When the env file is asked for"): the
/// config is used, its other backend runs a call whose argument says the key, and
/// the backend that names the key is not ready. Neither the refusal, the record nor
/// any file of the store holds the key. What `config::a_key_of_capitals_and_digits_pasted_into_key_env_is_never_said_back_without_the_env_file`
/// runs.
pub(super) fn a_pasted_key_is_never_said_back_by_a_source_with_no_env_file() {
    let pasted = format!("SK0{}", "ABCDEFGHIJ0123456789".repeat(2));
    let config = format!(
        "[backends.fill]\ndefault = \"plain\"\n\n[backends.fill.plain]\nkind = \"fake\"\n\n\
         [backends.fill.paid]\nkind = \"fake\"\nkey_env = \"{pasted}\"\n"
    );
    let world = World::new(&config, None);
    let loaded = world.files.load().unwrap();
    assert_eq!(loaded.secrets(), &Secrets::none());
    assert_eq!(loaded.kept_out(), Secrets::new([pasted.clone()]).unwrap());
    let executor = world.executor(vec![asks()]);
    let said_back = format!("the key is {pasted}");
    let finished = executor
        .submit(&Call::new("asks").argument("note", Value::text(&said_back)))
        .unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    let record = serde_json::to_string(&world.record(&finished)).unwrap();
    assert!(!record.contains(&pasted));
    let refused = executor.submit(&Call::new("asks").argument("backend", Value::text("paid")));
    let refused = format!("{refused:?}");
    assert!(
        refused.contains("not ready") || refused.contains("NotReady"),
        "{refused}"
    );
    assert!(!refused.contains(&pasted), "{refused}");
    assert!(!world.store_holds(&pasted));
}

#[test]
fn every_refusal_of_either_file_is_said_in_fixed_words_that_quote_nothing_of_it() {
    // What each refusal of the two readers holds that came from a file, or from the
    // system: a key, a variable's name, the number of a line, a limit.
    let marked = "MARKED_9731";
    let io = std::io::ErrorKind::PermissionDenied;
    let key = || marked.to_owned();
    let cases = [
        LoadRefused::Config(ConfigRefused::Unreadable(std::io::ErrorKind::NotFound)),
        LoadRefused::Config(ConfigRefused::Unreadable(std::io::ErrorKind::Interrupted)),
        LoadRefused::Config(ConfigRefused::Unreadable(io)),
        LoadRefused::Config(ConfigRefused::NotAFile),
        LoadRefused::Config(ConfigRefused::TooLarge { limit: 9731 }),
        LoadRefused::Config(ConfigRefused::NotText { line: 9731 }),
        LoadRefused::Config(ConfigRefused::HoldsSecret),
        LoadRefused::Config(ConfigRefused::NotToml { line: 9731 }),
        LoadRefused::Config(ConfigRefused::Twice {
            key: key(),
            line: 9731,
        }),
        LoadRefused::Config(ConfigRefused::Key {
            key: key(),
            why: key(),
        }),
        LoadRefused::Env(EnvRefused::Unreadable(std::io::ErrorKind::NotFound)),
        LoadRefused::Env(EnvRefused::Unreadable(std::io::ErrorKind::Interrupted)),
        LoadRefused::Env(EnvRefused::Unreadable(io)),
        LoadRefused::Env(EnvRefused::NotAFile),
        LoadRefused::Env(EnvRefused::TooLarge { limit: 9731 }),
        LoadRefused::Env(EnvRefused::NotText { line: 9731 }),
        LoadRefused::Env(EnvRefused::NotAssignment { line: 9731 }),
        LoadRefused::Env(EnvRefused::Twice { line: 9731 }),
        LoadRefused::Env(EnvRefused::Value { line: 9731 }),
        LoadRefused::Env(EnvRefused::TooMany { limit: 9731 }),
        LoadRefused::Env(EnvRefused::TooShort { variable: key() }),
        LoadRefused::Env(EnvRefused::NameIsAValue),
        LoadRefused::Env(EnvRefused::Unprotected),
    ];
    let mut sentences = Vec::new();
    for refused in &cases {
        let why = SourceRefused::from(refused).why();
        assert!(!why.contains(marked) && !why.contains("9731"), "{why}");
        // It names the file it is about, as "the config" or "the env file".
        let names = match refused {
            LoadRefused::Config(_) => "the config",
            LoadRefused::Env(_) => "the env file",
        };
        assert!(why.contains(names), "{why}");
        assert!(why.len() <= 256 && !why.contains('/') && !why.contains('`'));
        sentences.push(why);
    }
    // Each kind of refusal has its own sentence.
    sentences.sort_unstable();
    sentences.dedup();
    assert_eq!(sentences.len(), cases.len());
}

#[test]
fn a_run_that_was_admitted_goes_on_under_its_snapshot_though_the_file_changed_while_it_ran() {
    let world = Arc::new(World::new(&one_filler("one"), None));
    let changed = Arc::new(AtomicBool::new(false));
    let seen = Arc::new(Mutex::new(Vec::new()));
    let outer = {
        let (world, changed, seen) = (world.clone(), changed.clone(), seen.clone());
        let needs = vec![Requirement::new(Capability::Fill)];
        action("outer", needs, move |_, context| {
            // The config changes while the run executes, and then stops parsing.
            if !changed.swap(true, Ordering::SeqCst) {
                world.config(&one_filler("two"));
            }
            let fill = context.capabilities().fill().unwrap();
            fill.fill(&fill_request()).unwrap();
            // What the run calls is prepared and admitted under the run's snapshot.
            let prepared = context.executor().prepare(&Call::new("asks")).unwrap();
            seen.lock()
                .unwrap()
                .push((prepared.config(), resolved(&prepared)));
            context.executor().submit(&Call::new("asks")).unwrap();
            Ok(Produced::nothing())
        })
    };
    let executor = world.executor(vec![outer, asks()]);
    let one = world.files.load().unwrap().config().digest();
    let model = |name: &str| ModelIdentity::new("fake", name, "1");

    let finished = executor.submit(&Call::new("outer")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    // The files were read once, for the run nothing called: one backend was made,
    // of the first config, and it answered the run and the run it called.
    let made = world.kind.made();
    assert_eq!(made.len(), 1);
    assert_eq!(made[0].2.requests(), 2);
    assert_eq!(*seen.lock().unwrap(), [(one, Ok(model("one")))]);
    assert_eq!(world.record(&finished).asked().config, Some(one));

    // The next run is admitted under the file as it is now.
    let finished = executor.submit(&Call::new("outer")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    let two = world.files.load().unwrap().config().digest();
    assert_ne!(one, two);
    let made = world.kind.made();
    assert_eq!(made.len(), 2);
    assert_eq!((made[0].2.requests(), made[1].2.requests()), (2, 2));
    assert_eq!(seen.lock().unwrap()[1], (two, Ok(model("two"))));
    assert_eq!(world.record(&finished).asked().config, Some(two));
    assert_eq!(world.runs(), 4);
}

// --- the secrets -----------------------------------------------------------------------------

/// `tells`: fails, saying the texts it was built with.
fn tells(texts: Vec<String>) -> Arc<dyn Action> {
    action("tells", Vec::new(), move |_, _| {
        Err(Failure::error("told", &texts.join(" and ")))
    })
}

fn message(finished: &Finished) -> String {
    let Outcome::Error { message, .. } = finished.outcome() else {
        panic!("not an error");
    };
    message.clone()
}

#[test]
fn the_snapshot_brings_every_credential_of_the_config_it_read() {
    let (key, token, other) = (made_up_key("-K"), made_up_key("-T"), made_up_key("-J"));
    let config = format!(
        "[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\ntoken_env = \"FILL_TOKEN\"\n\
         url = \"{API}/v1\"\n[backends.judge]\nkind = \"fake\"\nkey_env = \"JUDGE_KEY\"\n\
         url = \"{API}/v2\"\n"
    );
    let env = format!("FILL_KEY={key}\nFILL_TOKEN={token}\nJUDGE_KEY={other}\n");
    let world = World::new(&config, Some(&env));
    let all = vec![key.clone(), token.clone(), other.clone()];
    let executor = world.executor(vec![tells(all.clone())]);
    // Before the files are read the executor knows none of them.
    assert!(executor.request_id("request-1").is_ok());
    let finished = executor.submit(&Call::new("tells")).unwrap();
    assert_eq!(
        message(&finished),
        "[redacted] and [redacted] and [redacted]"
    );
    for one in &all {
        let refused = executor.request_id(one).unwrap_err();
        assert_eq!(refused, CallError::Refused(Refusal::SecretInRequestId));
    }
    // Each backend was handed its own, as the source read them.
    let carried: Vec<(String, Option<String>, Option<String>)> = world
        .kind
        .shown()
        .iter()
        .map(|shown| {
            let value = |credential: &Option<whizbang_core::egress::Credential>| {
                credential.as_ref().map(|one| one.expose().to_owned())
            };
            (shown.name.clone(), value(&shown.key), value(&shown.token))
        })
        .collect();
    assert_eq!(
        carried,
        [
            ("default".to_owned(), Some(key), Some(token)),
            ("default".to_owned(), Some(other), None),
        ]
    );
}

#[test]
fn a_variable_taken_out_of_the_env_file_after_a_call_was_prepared_refuses_the_call_under_the_same_digest()
 {
    // The digest covers nothing of the env file (ADR 0011, "The digest"): what the
    // env file changes for a call is whether its backend is ready, and that is
    // asked again at admission, of the files as they are then.
    let key = made_up_key("-gone");
    let config = format!(
        "[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\nurl = \"{API}/v1\"\n\n\
         {FILLS_APPROVED}"
    );
    let world = World::new(&config, Some(&format!("FILL_KEY={key}\n")));
    let executor = world.executor(vec![asks()]);
    let call = Call::new("asks");
    let prepared = executor.prepare(&call).unwrap();
    assert_eq!(prepared.readiness(), &Readiness::Ready);
    world.env("");
    // What was prepared resolved a model, and nothing answers now: it is stale, by
    // its model and not by its config.
    let refused = executor
        .request(&Request::new(call.clone()).expecting(&prepared))
        .unwrap_err();
    assert_eq!(
        refused,
        CallError::Refused(Refusal::Stale {
            action: "asks".to_owned(),
            why: Stale::Model {
                capability: Capability::Fill
            },
        })
    );
    assert_eq!(executor.prepare(&call).unwrap().config(), prepared.config());
    // And the call with nothing expected of it is not ready, with the reason.
    let refused = executor.submit(&call).unwrap_err();
    let CallError::Refused(Refusal::NotReady { missing, .. }) = refused else {
        panic!("not refused as not ready: {refused:?}");
    };
    assert_eq!(
        missing[0].why(),
        "the default fill backend is not ready: the env file does not set the variable its \
         `key_env` names"
    );
    assert_eq!((world.runs(), world.requests("default")), (0, 0));
}

#[test]
fn a_config_that_holds_a_key_of_an_earlier_reading_is_not_used_and_a_kinds_sentence_that_holds_one_is_not_shown()
 {
    let (old, new) = (made_up_key("-old"), made_up_key("-new"));
    let config = |model: &str| {
        format!(
            "[backends.fill]\nkind = \"fake\"\nmodel = \"{model}\"\nkey_env = \"FILL_KEY\"\n\
             url = \"{API}/v1\"\n{FILLS_APPROVED}"
        )
    };
    let world = World::new(&config("lama"), Some(&format!("FILL_KEY={old}\n")));
    let executor = world.executor(vec![asks()]);
    executor.submit(&Call::new("asks")).unwrap();
    // The key is rotated, and the old one is pasted into the config as a model.
    // The env file as it is now does not hold it; the source read it before.
    world.env(&format!("FILL_KEY={new}\n"));
    world.config(&config(&old));
    let failed = executor.prepare(&Call::new("asks")).unwrap_err();
    assert_eq!(
        failed,
        config_failure(
            "the config holds a secret: a credential is named by its variable and is never \
             written in the file; nothing of the file is shown"
        )
    );
    assert_eq!(executor.submit(&Call::new("asks")), Err(failed));
    assert_eq!(
        world.files.load(),
        Err(LoadRefused::Config(ConfigRefused::HoldsSecret))
    );
    assert_eq!(world.runs(), 1);

    // A kind that says a key it was shown at an earlier reading: the sentence is
    // looked at with every secret the source has read, and is not shown.
    world.config(&config("lama"));
    let leaked: &'static str = Box::leak(format!("the key was {old}").into_boxed_str());
    world.kind.refuse_with(leaked);
    let prepared = executor.prepare(&Call::new("asks")).unwrap();
    assert_eq!(
        resolved(&prepared),
        Err(format!(
            "the default fill backend is not ready: its kind does not take it: \
             {KIND_SENTENCE_WITHHELD}"
        ))
    );
}

#[test]
fn a_reading_that_would_bring_more_keys_than_a_source_keeps_is_refused_and_none_is_let_go() {
    // A source that knows 4,000 secrets from the start, and a config whose two
    // backends name 96 and then 97 keys between them would be too slow to write:
    // the bound is on what readings add, so the source is told of all but two.
    assert_eq!(SECRETS_KEPT_LIMIT, 4096);
    let numbered = |from: usize, to: usize| (from..to).map(|at| format!("secret-value-{at:06}"));
    let config = format!(
        "{FILLS_APPROVED}[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\n\
         token_env = \"FILL_TOKEN\"\nurl = \"{API}/v1\"\n"
    );
    let env = |key: usize, token: usize| {
        format!("FILL_KEY=secret-value-{key:06}\nFILL_TOKEN=secret-value-{token:06}\n")
    };
    let mut world = World::new(&config, Some(&env(4094, 4095)));
    let kinds = {
        let mut kinds = Kinds::new();
        kinds.register(world.kind.clone()).unwrap();
        kinds
    };
    let files = Files::new(&world.config_path(), Some(&world.env_path()), kinds)
        .knowing(Secrets::new(numbered(0, 4094)).unwrap());
    world.files = Arc::new(files);
    let executor = world.executor(vec![asks()]);
    // Two more are 4,096, and are taken.
    executor.submit(&Call::new("asks")).unwrap();
    // One rotated would be 4,097: the reading is refused, with no run.
    world.env(&env(4094, 4096));
    let failed = executor.submit(&Call::new("asks")).unwrap_err();
    assert_eq!(
        failed,
        config_failure(
            "the env file has given more keys, over every reading, than a source of the \
             config keeps, and none is let go"
        )
    );
    assert_eq!(world.runs(), 1);
    // A reading that adds none is answered, and none was let go: a config that
    // holds the first of them, or one of the first reading, is still refused.
    world.env(&env(4095, 4094));
    executor.submit(&Call::new("asks")).unwrap();
    assert_eq!(world.runs(), 2);
    for held in ["secret-value-000000", "secret-value-004095"] {
        world.config(&format!("{config}model = \"{held}\"\n"));
        assert_eq!(
            world.files.load(),
            Err(LoadRefused::Config(ConfigRefused::HoldsSecret))
        );
    }
    // The one that was refused was not kept.
    world.config(&format!("{config}model = \"secret-value-004096\"\n"));
    assert!(world.files.load().is_ok());

    // The bound is on what readings add. A source told of more than it keeps
    // answers a reading that adds none, and refuses one that adds any.
    world.config(&config);
    let kinds = {
        let mut kinds = Kinds::new();
        kinds.register(world.kind.clone()).unwrap();
        kinds
    };
    let over = Files::new(&world.config_path(), Some(&world.env_path()), kinds)
        .knowing(Secrets::new(numbered(0, 4100)).unwrap());
    assert!(over.snapshot().is_ok());
    world.env(&env(4094, 4100));
    assert_eq!(
        over.snapshot().unwrap_err().why(),
        "the env file has given more keys, over every reading, than a source of the config \
         keeps, and none is let go"
    );
}

#[test]
fn a_source_prints_no_path_and_no_key() {
    let key = made_up_key("-printed");
    let config =
        format!("[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\nurl = \"{API}/v1\"\n");
    let world = World::new(&config, Some(&format!("FILL_KEY={key}\n")));
    world.files.snapshot().unwrap();
    let printed = format!("{:?}", world.files);
    assert_eq!(printed, "Files { env_file: true, kinds: 2, secrets: 1 }");
    assert!(!world.names_a_path(&printed) && !printed.contains(&key));
    let secrets = Secrets::new([key.clone()]).unwrap();
    assert_eq!(world.files.load().unwrap().secrets(), &secrets);
}

// --- what the snapshot carries (task C5) ---------------------------------------------------------

/// A part that refuses nothing and keeps the cap of each snapshot it was shown.
#[derive(Default)]
struct ShownCaps(Mutex<Vec<Option<Estimate>>>);

impl AdmissionPart for ShownCaps {
    fn name(&self) -> &'static str {
        "shown-caps"
    }

    fn look(&self, asking: &Asking<'_>, _: &mut PartStep<'_, '_>) -> Result<(), PartDeclined> {
        self.0.lock().unwrap().push(asking.snapshot().cap());
        Ok(())
    }
}

/// A config with one posting filler at the API's address, which names this variable
/// for its key, and whatever follows.
fn posting(rest: &str) -> String {
    format!("[backends.fill]\nkind = \"posts\"\nurl = \"{API}/v1\"\nkey_env = \"FILL_KEY\"\n{rest}")
}

/// The setting of this name in a run's record, when it holds one.
fn setting(record: &RunRecord, name: &str) -> Option<ArgumentValue> {
    let settings = &record.asked().settings;
    let found = settings.iter().find(|setting| setting.name() == name);
    found.map(|setting| setting.value().clone())
}

#[test]
fn a_cap_lowered_in_the_config_is_the_cap_the_next_admission_is_held_to_on_one_executor() {
    // The filler states that a request costs 1.5 dollars at most, so that is the
    // call's estimate. The cap is 2 dollars, then 1, then 1.5, then none.
    let key = made_up_key("-cap");
    let config = |cap: &str| {
        posting(&format!(
            "[backends.fill.settings]\nat_most_micros = 1500000\n{cap}{PROMPTS_APPROVED}"
        ))
    };
    let world = World::new(
        &config("[spend]\ncall_cap_usd = 2\n"),
        Some(&format!("FILL_KEY={key}\n")),
    );
    // The part that holds a call to the cap (task S3), after one that keeps what each
    // admission was shown.
    let part = Arc::new(ShownCaps::default());
    // `holds` needs a filler and asks it nothing.
    let needs = vec![Requirement::new(Capability::Fill)];
    let holds = action("holds", needs, |_, _| Ok(Produced::nothing()));
    let executor = world.executor(vec![holds]);
    let executor = executor
        .with_part(part.clone())
        .with_part(Arc::new(CallCap));
    let call = Call::new("holds");
    assert_eq!(
        executor.prepare(&call).unwrap().estimate(),
        Estimate::of_micros(1_500_000)
    );

    let finished = executor.submit(&call).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    let cap = |record: &RunRecord| setting(record, "spend.call_cap_micros");
    assert_eq!(
        cap(&world.record(&finished)),
        Some(ArgumentValue::Integer(2_000_000))
    );
    // The cap is lowered in the file: the next call, which is over it, is refused,
    // with no run.
    world.config(&config("[spend]\ncall_cap_usd = 1\n"));
    let refused = executor.submit(&call).unwrap_err();
    assert_eq!(
        refused,
        CallError::Refused(Refusal::ByPart {
            action: "holds".to_owned(),
            part: "cap",
            kind: RefusalKind::OverAllowance,
            why: OVER_THE_CAP.to_owned(),
        })
    );
    assert_eq!(world.runs(), 1);
    // A cap the estimate is not over, and no cap at all, admit it.
    world.config(&config("[spend]\ncall_cap_usd = 1.5\n"));
    let finished = executor.submit(&call).unwrap();
    assert_eq!(
        cap(&world.record(&finished)),
        Some(ArgumentValue::Integer(1_500_000))
    );
    world.config(&config(""));
    let finished = executor.submit(&call).unwrap();
    assert_eq!(cap(&world.record(&finished)), None);
    assert_eq!(world.runs(), 3);
    let micros = |micros| Some(Estimate::of_micros(micros));
    assert_eq!(
        *part.0.lock().unwrap(),
        [
            micros(2_000_000),
            micros(1_000_000),
            micros(1_500_000),
            None
        ]
    );
    assert!(!world.store_holds(&key) && !world.store_holds(&key[..14]));
}

fn answered() -> Result<Reply, Fault> {
    Ok(Reply::answered(200, b"{}".to_vec()).unwrap())
}

#[test]
fn a_recipient_taken_out_of_the_egress_table_is_refused_on_the_next_call_on_one_executor() {
    let key = made_up_key("-gate");
    let approving = |classes: &str| {
        posting(&format!(
            "[egress.recipients.api]\norigin = \"{API}\"\nclasses = [{classes}]\n"
        ))
    };
    let world = World::new(
        &approving("\"prompts\""),
        Some(&format!("FILL_KEY={key}\n")),
    );
    let faults = Arc::new(Mutex::new(Vec::new()));
    let sends = {
        let faults = faults.clone();
        let needs = vec![Requirement::new(Capability::Fill)];
        action("sends", needs, move |_, context| {
            let fill = context.capabilities().fill().unwrap();
            match fill.fill(&fill_request()) {
                Ok(_) => Ok(Produced::nothing()),
                Err(fault) => {
                    faults.lock().unwrap().push((fault.kind(), fault.stage()));
                    Err(Failure::error("refused", fault.sentence()))
                }
            }
        })
    };
    // The executor's own policy approves the recipient for everything: it is the
    // config's that a run is held to.
    let there = Recipient::new(Origin::of(API, &Secrets::none()).unwrap());
    let every = Classes::of(&[
        DataClass::Prompts,
        DataClass::SourceImages,
        DataClass::DerivedImages,
        DataClass::Evidence,
    ]);
    let sender = Arc::new(FakeSender::scripted(vec![answered(), answered()]));
    let ways = Ways::through(sender.clone())
        .checked_by(Arc::new(FakeCheck::approving()))
        .under(DispatchPolicy::none().approving(there, every).unwrap());
    let executor = world.executor(vec![sends]).with_ways(ways);
    let call = Call::new("sends");

    let finished = executor.submit(&call).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!(sender.requests(), 1);
    assert_eq!(world.record(&finished).egress()[0].outcome(), Handed::Sent);

    // The recipient is taken out of the table; then it is there for another class
    // than the one its backend states it sends. Each next call is refused at its
    // admission (plan mU, task B0g), in preparation's words: no run is made, and the
    // action never asks its filler.
    for taken_out in [posting(""), approving("\"source_images\"")] {
        world.config(&taken_out);
        let refused = executor.submit(&call);
        let Err(CallError::Refused(Refusal::NotReady { missing, .. })) = refused else {
            panic!("the call was not refused at its admission: {refused:?}");
        };
        assert_eq!(
            missing[0].why(),
            "Recipient(https://api.example.com) is not approved to receive prompts"
        );
        assert_eq!(sender.requests(), 1, "nothing more was handed over");
        assert_eq!(faults.lock().unwrap().len(), 0);
        assert_eq!(world.runs(), 1);
    }
    // Put back, the next call sends.
    world.config(&approving("\"prompts\", \"evidence\""));
    let finished = executor.submit(&call).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!(sender.requests(), 2);
    assert_eq!(world.posts.made.lock().unwrap().len(), 4);
    assert!(!world.store_holds(&key) && !world.store_holds(&key[..14]));
}

#[test]
fn a_credential_rotated_in_the_env_file_is_the_one_the_next_calls_backend_is_handed_and_both_are_taken_out_of_what_is_written_after()
 {
    let (old, new) = (made_up_key("-O"), made_up_key("-N"));
    let config = format!(
        "[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\nurl = \"{API}/v1\"\n\
         {FILLS_APPROVED}"
    );
    let world = World::new(&config, Some(&format!("FILL_KEY={old}\n")));
    let tells = {
        let keys = [old.clone(), new.clone()];
        let needs = vec![Requirement::new(Capability::Fill)];
        action("tells", needs, move |call, context| {
            // The first run says the key it was made with; the second says both.
            let known = if call.arguments().is_empty() { 1 } else { 2 };
            let said = keys[..known].join(" and ");
            context.events().progress(&format!("using {said}"));
            let written = context.diagnostics().write("keys.txt", said.as_bytes());
            written.map_err(|why| Failure::error("write", &why))?;
            Err(Failure::error("told", &format!("the keys are {said}")))
        })
    };
    let executor = world.executor(vec![tells]);
    let handed = |world: &World| {
        let shown = world.kind.shown();
        let last = shown.last().unwrap();
        last.key.as_ref().unwrap().expose().to_owned()
    };

    let first = executor.submit(&Call::new("tells")).unwrap();
    assert_eq!(message(&first), "the keys are [redacted]");
    assert_eq!(handed(&world), old);
    // A call is prepared, and the key is rotated in the env file. The call is not
    // stale: the digest covers nothing of the env file.
    let call = Call::new("tells").argument("note", Value::text("again"));
    let prepared = executor.prepare(&call).unwrap();
    world.env(&format!("FILL_KEY={new}\n"));
    let answer = executor.request(&Request::new(call).expecting(&prepared));
    let Ok(Answer::Ran(second)) = answer else {
        panic!("the request did not run: {answer:?}");
    };
    // The backend of that run was made with the new key, and the old one is
    // still taken out of everything the run wrote.
    assert_eq!(handed(&world), new);
    assert_eq!(message(&second), "the keys are [redacted] and [redacted]");
    assert_eq!(
        world.record(&second).asked().config,
        Some(prepared.config())
    );
    for key in [&old, &new] {
        assert!(!world.store_holds(key), "a key is in the store");
        assert!(
            !world.store_holds(&key[..14]),
            "the start of a key is in the store"
        );
        let refused = executor.request_id(key).unwrap_err();
        assert_eq!(refused, CallError::Refused(Refusal::SecretInRequestId));
    }
    assert!(world.store_holds("the keys are [redacted] and [redacted]"));
    assert!(world.store_holds("using [redacted] and [redacted]"));
}

#[test]
fn a_runs_settings_are_those_of_the_backend_its_call_resolved_and_the_cap_and_hold_no_credential_and_no_variables_name()
 {
    let (key, token, other) = (made_up_key("-K"), made_up_key("-T"), made_up_key("-J"));
    let config = |version: &str| {
        format!(
            "[backends.fill]\ndefault = \"bria\"\n\n\
             [backends.fill.bria]\nkind = \"fake\"\nmodel = \"bria-erase\"\nprovider = \"fal\"\n\
             url = \"{API}/v1\"\nkey_env = \"FILL_KEY\"\ntoken_env = \"FILL_TOKEN\"\n\n\
             [backends.fill.bria.settings]\nversion = \"{version}\"\nfeatures = \"prompt\"\n\n\
             [backends.fill.lama]\nkind = \"fake\"\nmodel = \"lama\"\n\n\
             [backends.judge]\nkind = \"fake\"\nkey_env = \"JUDGE_KEY\"\nurl = \"{API}/v2\"\n\n\
             [spend]\ncall_cap_usd = 2.5\n\n\
             [egress.recipients.fal]\norigin = \"{API}\"\naccount = \"team-1234\"\n\
             classes = [\"prompts\"]\n{FILLS_APPROVED}"
        )
    };
    let env = format!("FILL_KEY={key}\nFILL_TOKEN={token}\nJUDGE_KEY={other}\n");
    let world = World::new(&config("3"), Some(&env));
    let executor = world.executor(vec![asks()]);
    let text = |name: &str, value: &str| (name.to_owned(), ArgumentValue::Text(value.to_owned()));
    let recorded = |finished: &Finished| -> Vec<(String, ArgumentValue)> {
        let record = world.record(finished);
        let settings = record.asked().settings.iter();
        settings
            .map(|setting| (setting.name().to_owned(), setting.value().clone()))
            .collect()
    };
    let of_bria = |version: &str| {
        vec![
            text("backends.fill.bria.kind", "fake"),
            text("backends.fill.bria.model", "bria-erase"),
            text("backends.fill.bria.provider", "fal"),
            text("backends.fill.bria.settings.features", "prompt"),
            text("backends.fill.bria.settings.version", version),
            text("backends.fill.bria.url", "https://api.example.com/v1"),
            (
                "spend.call_cap_micros".to_owned(),
                ArgumentValue::Integer(2_500_000),
            ),
        ]
    };

    // The backend the call resolved, and the cap: not the other filler, not the
    // judge, nothing of the egress table.
    let finished = executor.submit(&Call::new("asks")).unwrap();
    assert_eq!(recorded(&finished), of_bria("3"));
    // A call that chose the other filler records the other's.
    let finished = executor.submit(&choosing("lama")).unwrap();
    assert_eq!(
        recorded(&finished),
        [
            text("backends.fill.lama.kind", "fake"),
            text("backends.fill.lama.model", "lama"),
            (
                "spend.call_cap_micros".to_owned(),
                ArgumentValue::Integer(2_500_000)
            ),
        ]
    );
    // A setting changed in the file is what the next run records.
    world.config(&config("4"));
    let finished = executor.submit(&Call::new("asks")).unwrap();
    assert_eq!(recorded(&finished), of_bria("4"));
    assert_eq!(world.runs(), 3);

    // No credential and no start of one, no name of a variable, and nothing of
    // the egress table is in any byte the store holds.
    for absent in [
        key.as_str(),
        token.as_str(),
        other.as_str(),
        &key[..14],
        "FILL_KEY",
        "FILL_TOKEN",
        "JUDGE_KEY",
        "key_env",
        "token_env",
        "team-1234",
    ] {
        assert!(!world.store_holds(absent), "the store holds {absent}");
    }
    assert!(world.store_holds("backends.fill.bria.settings.version"));
}

#[test]
fn a_setting_a_record_would_not_take_fails_the_admission_naming_the_setting_and_never_its_value() {
    // The cap in millionths is a number whose digits are the key. The reader does
    // not find a secret in a number (ADR 0011, "What the reader does not do"), so
    // the config is read; a record writes a number as it is, so the settings are
    // refused, and the admission fails with no run.
    let digits = "1234567890";
    let config = |cap: &str| {
        format!(
            "[backends.fill]\nkind = \"fake\"\nkey_env = \"FILL_KEY\"\nurl = \"{API}/v1\"\n\
             [spend]\ncall_cap_usd = {cap}\n{FILLS_APPROVED}"
        )
    };
    let world = World::new(
        &config("1234.567890"),
        Some(&format!("FILL_KEY={digits}\n")),
    );
    let executor = world.executor(vec![asks()]);
    let id = executor.request_id("request-1").unwrap();
    let request = Request::new(Call::new("asks")).with_id(id);
    let failed = executor.request(&request).unwrap_err();
    assert_eq!(
        failed,
        config_failure(
            "the setting spend.call_cap_micros is a number whose digits hold a secret, and a \
             record writes a number as it is; the value is not shown"
        )
    );
    assert!(!said(&failed).contains(digits));
    assert_eq!((world.runs(), world.requests("default")), (0, 0));
    // Put right, the same request runs under its id, and records the cap.
    world.config(&config("2"));
    let Ok(Answer::Ran(finished)) = executor.request(&request) else {
        panic!("the request did not run");
    };
    assert_eq!(
        setting(&world.record(&finished), "spend.call_cap_micros"),
        Some(ArgumentValue::Integer(2_000_000))
    );
    assert!(!world.store_holds(digits));
}

#[test]
fn an_upstream_that_holds_a_secret_the_source_knows_is_refused_where_the_config_is_read() {
    // A secret that can stand as a host: lower-case letters and digits.
    let secret = format!("upstream{}", "0123456789abcdef");
    let config = |upstream: &str| {
        // The backend's own recipient, and another whose upstream is the secret.
        posting(&format!(
            "{PROMPTS_APPROVED}[egress.recipients.other]\norigin = \"https://other.example.com\"\n\
             classes = [\"prompts\"]\nupstreams = [\"https://{upstream}.example\"]\n"
        ))
    };
    let env = format!("FILL_KEY={}\n", made_up_key("-up"));
    let world = World::new(&config(&secret), Some(&env));
    let needs = vec![Requirement::new(Capability::Fill)];
    let holds = action("holds", needs, |_, _| Ok(Produced::nothing()));
    // A source that was not told of the secret reads the config: the executor,
    // which was, leaves an upstream to each send (ADR 0015).
    let told = Secrets::new([secret.clone()]).unwrap();
    let executor = world.executor(vec![holds]).with_secrets(told.clone());
    assert!(executor.prepare(&Call::new("holds")).is_ok());
    assert_eq!(world.runs(), 0);
    drop(executor);

    // A source that is told of it, as the executor is, refuses the config whole.
    let mut world = world;
    let kinds = {
        let mut kinds = Kinds::new();
        kinds.register(world.posts.clone()).unwrap();
        kinds
    };
    let files = Files::new(&world.config_path(), Some(&world.env_path()), kinds).knowing(told);
    world.files = Arc::new(files);
    let needs = vec![Requirement::new(Capability::Fill)];
    let holds = action("holds", needs, |_, _| Ok(Produced::nothing()));
    let executor = world.executor(vec![holds]);
    let failed = executor.submit(&Call::new("holds")).unwrap_err();
    assert_eq!(
        failed,
        config_failure(
            "the config holds a secret: a credential is named by its variable and is never \
             written in the file; nothing of the file is shown"
        )
    );
    assert_eq!(world.runs(), 0);
    world.config(&config("storage"));
    assert_eq!(
        executor
            .submit(&Call::new("holds"))
            .unwrap()
            .outcome()
            .name(),
        "completed"
    );
}

// --- what a config offers, over an inventory (plan 1B, task W1) --------------------------------

/// A kind named `local`, whose backends are fillers that name no recipient and state
/// a bound of 70,000 millionths for a request. A backend of it declares the model its
/// table gives, of the backend `local`, at the version `declared`.
struct Local;

impl config::Kind for Local {
    fn name(&self) -> &str {
        "local"
    }

    fn make(&self, table: &Table<'_>) -> Result<Made, KindRefused> {
        let model = ModelIdentity::new("local", table.backend().model().unwrap_or("m"), "declared");
        let declaration = Declaration::new(model, &[])
            .map_err(|_| KindRefused::Table("a local backend cannot declare that model"))?
            .priced(Price::at_most(70_000.0).unwrap());
        Ok(Made::Fill(Arc::new(
            FakeFiller::new(Paint::Inverse).declared_as(declaration),
        )))
    }
}

/// Why the one filler a call of `asks` needs is not ready.
#[track_caller]
fn fill_not_ready(executor: &Engine) -> String {
    let prepared = executor.prepare(&Call::new("asks")).unwrap();
    let Readiness::NotReady(missing) = prepared.readiness() else {
        panic!("the call is ready: {prepared:?}");
    };
    assert_eq!(missing.len(), 1);
    missing[0].why().to_owned()
}

#[test]
fn what_a_config_offers_over_an_inventory_prepares_a_local_model_under_its_installation_and_its_run_is_handed_its_backend_under_it()
 {
    // The source over the files, with the models of its local backends looked up in
    // an inventory (`Files::over`): what a roster over an inventory does (ADR 0015,
    // "An inventory"), of what a config offers.
    let world = World::new("[backends.fill]\nkind = \"fake\"\nmodel = \"lama\"\n", None);
    let inventory = Arc::new(FakeInventory::new());
    let mut kinds = Kinds::new();
    kinds.register(world.kind.clone()).unwrap();
    kinds.register(Arc::new(Local)).unwrap();
    let files = Files::new(&world.config_path(), None, kinds).over(inventory.clone());
    let lease = FakeWrapper::new("lease");
    let executor = world
        .executor(vec![asks()])
        .with_config(Arc::new(files))
        .with_wrapper(Place::Lease, Arc::new(lease.clone()));
    // A model that is not installed makes its backend not ready, with the reason: the
    // call is refused at admission, with no run.
    assert_eq!(
        fill_not_ready(&executor),
        "the fill backend default is local, and its model is not ready: it is not in the \
         catalogue"
    );
    let refused = executor.submit(&Call::new("asks"));
    assert!(
        matches!(refused, Err(CallError::Refused(Refusal::NotReady { .. }))),
        "{refused:?}"
    );
    assert_eq!((world.runs(), world.requests("default")), (0, 0));
    assert_eq!(inventory.asked(), ["lama", "lama"]);
    // Installed, it is prepared under the identity of its installation, as its
    // version; its run is handed the backend its kind made, declaring that identity;
    // and the lease's place is told it.
    let installation = inventory.install("lama", b"weights");
    let prepared = executor.prepare(&Call::new("asks")).unwrap();
    assert_eq!(prepared.readiness(), &Readiness::Ready);
    let under = ModelIdentity::new("fake", "lama", &installation.to_string());
    assert_eq!(prepared.needs()[0].model(), Some(&under));
    let finished = executor.submit(&Call::new("asks")).unwrap();
    assert_eq!(finished.outcome().name(), "completed");
    assert_eq!((world.runs(), world.requests("default")), (1, 1));
    let told: Vec<String> = lease
        .requests()
        .into_iter()
        .map(|asked| asked.model.2)
        .collect();
    assert_eq!(told, [installation.to_string()]);
    let record = world.record(&finished);
    assert_eq!(record.models()[0].version, installation.to_string());
    // Installed again, the preparation a caller was shown is stale.
    let again = inventory.install("lama", b"other weights");
    assert_ne!(again, installation);
    let stale = executor.request(&Request::new(Call::new("asks")).expecting(&prepared));
    assert!(
        matches!(
            stale,
            Err(CallError::Refused(Refusal::Stale {
                why: Stale::Model { .. },
                ..
            }))
        ),
        "{stale:?}"
    );
    // A backend that is not ready for a reason of the config's keeps that reason,
    // and the inventory is not asked about it.
    let asked = inventory.asked().len();
    world.config("[backends.fill]\nkind = \"service\"\nmodel = \"lama\"\n");
    assert_eq!(
        fill_not_ready(&executor),
        "the default fill backend is not ready: its kind is not one this build has"
    );
    assert_eq!(inventory.asked().len(), asked);
    // What one request to a local backend may cost is found under the identity,
    // which no declaration holds: the estimate is its price, and not nothing.
    world.config("[backends.fill]\nkind = \"local\"\nmodel = \"lama\"\n");
    let prepared = executor.prepare(&Call::new("asks")).unwrap();
    assert_eq!(prepared.readiness(), &Readiness::Ready);
    assert_eq!(prepared.estimate().micros(), 70_000);
}

#[test]
fn a_backend_of_a_config_that_names_a_recipient_and_declares_an_identity_is_not_ready_with_or_without_an_inventory()
 {
    // One rule on every path (ADR 0015, "An inventory"): such a backend is refused
    // where it is resolved, with the reason. Here, where a config offers it.
    let identity = Installation::of(Digest::of_bytes(b"weights")).to_string();
    let config = format!(
        "[backends.fill]\nkind = \"fake\"\nurl = \"{API}/v1\"\n\n[backends.fill.settings]\n\
         version = \"{identity}\"\n"
    );
    let world = World::new(&config, None);
    let why = "the fill backend default names a recipient, and declares the identity of an \
               installation as its version";
    // With no inventory.
    let executor = world.executor(vec![asks()]);
    assert_eq!(fill_not_ready(&executor), why);
    assert!(executor.submit(&Call::new("asks")).is_err());
    assert_eq!((world.runs(), world.requests("default")), (0, 0));
    drop(executor);
    // Over one, which is not asked about it.
    let inventory = Arc::new(FakeInventory::new());
    let mut kinds = Kinds::new();
    kinds.register(world.kind.clone()).unwrap();
    let files = Files::new(&world.config_path(), None, kinds).over(inventory.clone());
    let executor = world.executor(vec![asks()]).with_config(Arc::new(files));
    assert_eq!(fill_not_ready(&executor), why);
    assert!(executor.submit(&Call::new("asks")).is_err());
    assert_eq!((world.runs(), world.requests("default")), (0, 0));
    assert!(inventory.asked().is_empty());
    // A backend that names a recipient and declares any other version is answered as
    // declared, over an inventory too, and the inventory is not asked.
    // Its recipient approved for what a filler sends, it is ready.
    world.config(&format!(
        "[backends.fill]\nkind = \"fake\"\nurl = \"{API}/v1\"\n\n{FILLS_APPROVED}"
    ));
    let prepared = executor.prepare(&Call::new("asks")).unwrap();
    assert_eq!(prepared.readiness(), &Readiness::Ready);
    assert_eq!(
        prepared.needs()[0].model(),
        Some(&ModelIdentity::new("fake", "m", "1"))
    );
    assert!(inventory.asked().is_empty());
}
