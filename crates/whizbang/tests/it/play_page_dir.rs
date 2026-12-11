//! `play_page_dir::…`: the page read from one directory, `--page-dir` (plan mU, task B1a,
//! "The page-dir switch"; ADR 0043), with the switch on, as the tests' build has it (this
//! crate's development dependency on itself turns on the feature `page-dir`, and the tests
//! are a debug build). The host runs in process over a directory of the test's own, beside
//! a folder outside it whose files hold `SECRET`, which no answer may ever carry; the
//! binary is started where only a process shows it (its option, its refusal). Requests are
//! bytes on a loopback socket. That a release build has none of this is held by
//! `scripts/release-absent.sh` on the binary that ships.

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use whizbang::playing::Playground;
use whizbang::wiring::{self, Over};
use whizbang_core::contract::Registry;
use whizbang_core::store::Store;
use whizbang_serve::play::http::PAGE_POLICY;
use whizbang_serve::play::page_dir::{Moment, PageDir};
use whizbang_serve::play::{Host, Settings, Token};
use whizbang_testkit::scratch::Scratch;

/// What no answer may hold: the bytes of every file outside the page's directory.
const SECRET: &str = "SECRET-outside-the-page-directory";
const PAGE: &str = "<!doctype html><title>from the directory</title>";

/// The page's directory, `site`, and beside it `outside`, in a scratch folder:
/// `site/index.html`, `site/app.js`, `site/sub/deep.css` and `site/notes.md`; and
/// `outside/index.html`, `outside/secret.js` and `outside/sub/deep.css`, each `SECRET`.
fn folders(label: &str) -> (Scratch, PathBuf, PathBuf) {
    let scratch = Scratch::new(label);
    let site = scratch.path().join("site");
    let outside = scratch.path().join("outside");
    std::fs::create_dir_all(site.join("sub")).unwrap();
    std::fs::create_dir_all(outside.join("sub")).unwrap();
    std::fs::write(site.join("index.html"), PAGE).unwrap();
    std::fs::write(site.join("app.js"), "export const from = 'the directory';").unwrap();
    std::fs::write(site.join("sub/deep.css"), "body { margin: 0 }").unwrap();
    std::fs::write(site.join("notes.md"), "not a listed extension").unwrap();
    for name in ["index.html", "secret.js", "app.js", "sub/deep.css"] {
        std::fs::write(outside.join(name), SECRET).unwrap();
    }
    (scratch, site, outside)
}

/// A host over a store in `scratch`, serving `page` (or the embedded page when none).
struct Paged {
    host: Option<Host>,
    address: SocketAddr,
    token: Token,
    _scratch: Arc<Scratch>,
}

impl Paged {
    fn start(scratch: Arc<Scratch>, page: Option<PageDir>) -> Paged {
        let root = scratch.path().join(format!(
            "store-{}",
            if page.is_some() { "dir" } else { "embedded" }
        ));
        let store = Arc::new(Store::open(&root, Arc::new(crate::checked::Unsynced)).unwrap());
        let over = Over::nothing();
        let runner = wiring::runner(Registry::new(), store, &over).unwrap();
        let play = Playground::new(Vec::new(), Arc::new(over));
        let mut settings = Settings::new(root);
        settings.port = 0;
        settings.grace = Duration::from_millis(200);
        settings.page_dir = page.map(Arc::new);
        let token = Token::new().unwrap();
        let host = Host::start(Arc::new(runner), Arc::new(play), settings, token.clone()).unwrap();
        Paged {
            address: host.address(),
            host: Some(host),
            token,
            _scratch: scratch,
        }
    }

    fn get(&self, path: &str) -> Got {
        get(self.address, path, &[])
    }
}

impl Drop for Paged {
    fn drop(&mut self) {
        if let Some(host) = self.host.take() {
            let stopper = host.stopper();
            stopper.quit();
            stopper.quit();
            host.wait();
        }
    }
}

/// An answer: its status, its headers (names in lower case) and its body.
struct Got {
    status: u16,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Got {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(named, _)| named == name)
            .map(|(_, value)| value.as_str())
    }

    fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into_owned()
    }

    /// It is refused as not found, and holds nothing of the folder outside.
    fn not_found(&self, what: &str) {
        assert_eq!(self.status, 404, "{what}: {}", self.text());
        assert!(!self.text().contains(SECRET), "{what} served the outside");
    }
}

/// `GET path` with these headers beside `Host`, answered within 20 seconds.
fn get(address: SocketAddr, path: &str, headers: &[(&str, &str)]) -> Got {
    let mut head = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n",
        address.port()
    );
    for (name, value) in headers {
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    head.push_str("\r\n");
    send(address, head.as_bytes(), Duration::from_secs(20))
}

fn send(address: SocketAddr, bytes: &[u8], within: Duration) -> Got {
    let mut stream = TcpStream::connect(address).unwrap();
    stream.set_read_timeout(Some(within)).unwrap();
    stream.write_all(bytes).unwrap();
    let mut answer = Vec::new();
    let _ = stream.read_to_end(&mut answer);
    let end = answer
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .unwrap_or_else(|| panic!("no answer: {:?}", String::from_utf8_lossy(&answer)));
    let head = String::from_utf8_lossy(&answer[..end]).into_owned();
    let mut lines = head.split("\r\n");
    let status = lines
        .next()
        .and_then(|line| line.split(' ').nth(1))
        .and_then(|status| status.parse().ok())
        .unwrap();
    let headers = lines
        .filter_map(|line| line.split_once(':'))
        .map(|(name, value)| (name.to_ascii_lowercase(), value.trim().to_owned()))
        .collect();
    Got {
        status,
        headers,
        body: answer[end + 4..].to_vec(),
    }
}

#[cfg(unix)]
fn link(target: &Path, at: &Path) {
    std::os::unix::fs::symlink(target, at).unwrap();
}

#[test]
fn serves_index_and_assets_with_the_embedded_pages_headers() {
    let (scratch, site, _) = folders("page-dir-serves");
    let scratch = Arc::new(scratch);
    // Through the binary: `whizbang play --page-dir` serves the directory's page and says so.
    let played = crate::play::play(
        &scratch.path().join("store"),
        &["--page-dir", site.to_str().unwrap()],
    );
    let page = get(played.address(), "/", &[]);
    assert_eq!(page.status, 200, "{}", page.text());
    assert_eq!(page.text(), PAGE);
    let hello = played.api("GET", "/api/hello");
    assert_eq!(hello.status, 200, "{}", hello.text());
    let (code, _, err) = played.ended();
    assert_eq!(code, Some(0), "{err}");
    assert!(
        err.contains("a debug build: the page comes from the directory"),
        "{err}"
    );

    // The same headers as the embedded page, the length apart, and its cache: a page
    // directory's files change under one name, so none is kept, where the embedded page
    // is asked for again each time (plan mU, task S).
    let paged = Paged::start(scratch.clone(), Some(PageDir::open(&site).unwrap()));
    let embedded = Paged::start(scratch, None);
    let ours = paged.get("/");
    let theirs = embedded.get("/");
    assert_eq!((ours.status, theirs.status), (200, 200));
    let without_length = |got: &Got| -> Vec<(String, String)> {
        let mut headers: Vec<_> = got
            .headers
            .iter()
            .filter(|(name, _)| name != "content-length" && name != "cache-control")
            .cloned()
            .collect();
        headers.sort();
        headers
    };
    assert_eq!(without_length(&ours), without_length(&theirs));
    assert_eq!(ours.header("content-security-policy"), Some(PAGE_POLICY));
    assert_eq!(ours.header("x-frame-options"), Some("DENY"));
    assert_eq!(ours.header("cache-control"), Some("no-store"));
    assert_eq!(theirs.header("cache-control"), Some("no-cache"));
    assert_eq!(ours.header("x-content-type-options"), Some("nosniff"));
    assert_eq!(ours.header("referrer-policy"), Some("no-referrer"));
    assert_eq!(
        ours.header("cross-origin-resource-policy"),
        Some("same-origin")
    );
    assert_eq!(paged.get("/index.html").text(), PAGE);

    // An asset, at the top and deeper, with its type and without the page's policy, as
    // the embedded script is served.
    let script = paged.get("/app.js");
    assert_eq!(script.status, 200);
    assert_eq!(script.text(), "export const from = 'the directory';");
    let built = (whizbang_serve::play::assets::paths())
        .find(|path| path.ends_with(".js"))
        .unwrap();
    let embedded_script = embedded.get(&format!("/{built}"));
    assert_eq!(
        script.header("content-type"),
        embedded_script.header("content-type")
    );
    assert_eq!(script.header("content-security-policy"), None);
    assert_eq!(script.header("cache-control"), Some("no-store"));
    let deep = paged.get("/sub/deep.css");
    assert_eq!(deep.status, 200);
    assert_eq!(deep.header("content-type"), Some("text/css; charset=utf-8"));
    assert_eq!(deep.text(), "body { margin: 0 }");
    // What is not there, or not of a listed extension, is not found.
    paged
        .get("/missing.js")
        .not_found("a file that is not there");
    paged
        .get("/notes.md")
        .not_found("a file of an extension not listed");
    paged.get("/sub").not_found("a directory");
}

#[test]
fn refuses_dot_dot_encoded_backslash_and_absolute_paths() {
    let (scratch, site, outside) = folders("page-dir-paths");
    let paged = Paged::start(Arc::new(scratch), Some(PageDir::open(&site).unwrap()));
    let absolute = format!("/{}", outside.join("secret.js").display());
    for path in [
        "/../outside/secret.js",
        "/sub/../../outside/secret.js",
        "/sub/../app.js",
        "/./app.js",
        "/sub/./deep.css",
        "/sub/",
        "/sub//deep.css",
        "/%2e%2e/outside/secret.js",
        "/..%2foutside/secret.js",
        "/sub%2fdeep.css",
        "/app%2ejs",
        "/app.js%00",
        "/sub\\deep.css",
        "/..\\outside\\secret.js",
        absolute.as_str(),
    ] {
        paged.get(path).not_found(path);
    }
    // A request line that names no path from the root is refused before any route.
    let refused = get(paged.address, "../outside/secret.js", &[]);
    assert_eq!(refused.status, 400, "{}", refused.text());
    // A NUL in the path, as bytes.
    let mut nul = b"GET /app.js".to_vec();
    nul.push(0);
    nul.extend_from_slice(
        format!(
            ".js HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n",
            paged.address.port()
        )
        .as_bytes(),
    );
    let got = send(paged.address, &nul, Duration::from_secs(20));
    assert_ne!(got.status, 200);
    assert!(!got.text().contains(SECRET));
    // What is inside is still served.
    assert_eq!(paged.get("/sub/deep.css").status, 200);
}

#[cfg(unix)]
#[test]
fn refuses_a_symlink_at_any_depth_inside_or_leaving_the_directory() {
    let (scratch, site, outside) = folders("page-dir-links");
    // Links to files and folders inside the directory, and leaving it, at the top and deeper.
    link(Path::new("app.js"), &site.join("inside.js"));
    link(&outside.join("secret.js"), &site.join("leaving.js"));
    link(Path::new("sub"), &site.join("again"));
    link(&outside, &site.join("away"));
    link(Path::new("deep.css"), &site.join("sub/inside.css"));
    link(&outside.join("secret.js"), &site.join("sub/leaving.js"));
    link(Path::new("../../outside"), &site.join("sub/up"));
    link(Path::new("/dev/null"), &site.join("null.js"));
    let paged = Paged::start(Arc::new(scratch), Some(PageDir::open(&site).unwrap()));
    for path in [
        "/inside.js",
        "/leaving.js",
        "/again/deep.css",
        "/away/secret.js",
        "/away/sub/deep.css",
        "/sub/inside.css",
        "/sub/leaving.js",
        "/sub/up/secret.js",
        "/null.js",
    ] {
        paged.get(path).not_found(path);
    }
    assert_eq!(paged.get("/sub/deep.css").status, 200);
    // The directory itself named by a link is refused at start.
    let named = site.with_file_name("site-link");
    link(&site, &named);
    let refused = PageDir::open(&named).unwrap_err();
    assert!(refused.contains("--page-dir"), "{refused}");
}

#[cfg(unix)]
#[test]
fn a_file_with_more_than_one_hard_link_is_refused() {
    let (scratch, site, outside) = folders("page-dir-hard-links");
    // A hard link names the same file as a name outside the directory: no path shows it, so
    // the file's own link count is what refuses it, inside and leaving alike.
    std::fs::hard_link(outside.join("secret.js"), site.join("leaving.js")).unwrap();
    std::fs::hard_link(site.join("app.js"), site.join("twice.js")).unwrap();
    let paged = Paged::start(Arc::new(scratch), Some(PageDir::open(&site).unwrap()));
    for path in ["/leaving.js", "/twice.js", "/app.js"] {
        paged.get(path).not_found(path);
    }
    assert_eq!(paged.get("/sub/deep.css").status, 200);
}

#[cfg(unix)]
#[test]
fn a_directory_swapped_for_a_symlink_between_requests_is_never_followed() {
    let (scratch, site, outside) = folders("page-dir-swap");
    // Once armed, the next read of `sub/deep.css` is held after its path was split and
    // before anything of it is opened, while `sub` is swapped for a link to the folder
    // outside; then it goes on.
    let armed = Arc::new(AtomicBool::new(false));
    let swapped = Arc::new(AtomicBool::new(false));
    let pause = {
        let (armed, swapped, site, outside) = (
            armed.clone(),
            swapped.clone(),
            site.clone(),
            outside.clone(),
        );
        Arc::new(move |moment: Moment<'_>| {
            if moment == Moment::Split("sub/deep.css") && armed.swap(false, Ordering::SeqCst) {
                std::fs::rename(site.join("sub"), site.join("sub-before")).unwrap();
                link(&outside.join("sub"), &site.join("sub"));
                swapped.store(true, Ordering::SeqCst);
            }
        })
    };
    let paged = Paged::start(
        Arc::new(scratch),
        Some(PageDir::open_paused(&site, pause).unwrap()),
    );
    let before = paged.get("/sub/deep.css");
    assert_eq!(before.status, 200);
    assert_eq!(before.text(), "body { margin: 0 }");
    armed.store(true, Ordering::SeqCst);
    paged
        .get("/sub/deep.css")
        .not_found("the read held while its folder was swapped");
    assert!(swapped.load(Ordering::SeqCst), "the swap was made");
    paged
        .get("/sub/deep.css")
        .not_found("a read after the swap");
}

#[cfg(unix)]
#[test]
fn a_directory_swapped_for_a_symlink_while_the_host_starts_is_never_followed() {
    let (scratch, site, outside) = folders("page-dir-swap-start");
    // Held at start, between opening the directory and opening `index.html`, while the
    // directory's name is swapped for a link to the folder outside.
    let pause = {
        let (site, outside) = (site.clone(), outside.clone());
        Arc::new(move |moment: Moment<'_>| {
            if moment == Moment::Started {
                std::fs::rename(&site, site.with_file_name("site-before")).unwrap();
                link(&outside, &site);
            }
        })
    };
    let page = PageDir::open_paused(&site, pause).unwrap();
    assert!(std::fs::symlink_metadata(&site).unwrap().is_symlink());
    let paged = Paged::start(Arc::new(scratch), Some(page));
    // The page and the files are the directory's that was opened, through its handle.
    let index = paged.get("/");
    assert_eq!(index.status, 200);
    assert_eq!(index.text(), PAGE);
    assert_eq!(
        paged.get("/app.js").text(),
        "export const from = 'the directory';"
    );
    paged
        .get("/secret.js")
        .not_found("a file only the folder outside holds");
}

#[cfg(unix)]
#[test]
fn a_fifo_a_directory_or_a_file_over_16_mib_is_refused_by_its_handle() {
    let (scratch, site, _) = folders("page-dir-kinds");
    // A FIFO with no writer: an open that blocked would hold the request past 2 seconds.
    let made = std::process::Command::new("mkfifo")
        .arg(site.join("pipe.js"))
        .status()
        .unwrap();
    assert!(made.success());
    std::fs::create_dir(site.join("folder.js")).unwrap();
    let limit = 16 * 1024 * 1024;
    std::fs::File::create(site.join("big.js"))
        .unwrap()
        .set_len(limit + 1)
        .unwrap();
    std::fs::File::create(site.join("whole.js"))
        .unwrap()
        .set_len(limit)
        .unwrap();
    let paged = Paged::start(Arc::new(scratch), Some(PageDir::open(&site).unwrap()));
    let asked = Instant::now();
    let pipe = send(
        paged.address,
        format!(
            "GET /pipe.js HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n",
            paged.address.port()
        )
        .as_bytes(),
        Duration::from_secs(2),
    );
    assert!(
        asked.elapsed() < Duration::from_secs(2),
        "the FIFO held the read"
    );
    pipe.not_found("a FIFO");
    paged.get("/folder.js").not_found("a directory");
    paged.get("/big.js").not_found("a file over 16 MiB");
    let whole = paged.get("/whole.js");
    assert_eq!(whole.status, 200);
    assert_eq!(whole.body.len() as u64, limit);
}

#[test]
fn refuses_to_start_without_index_html_or_with_a_relative_directory() {
    let (scratch, site, _) = folders("page-dir-start");
    let relative = PageDir::open(Path::new("ui/dist")).unwrap_err();
    assert!(
        relative.contains("--page-dir") && relative.contains("absolute"),
        "{relative}"
    );
    let missing = PageDir::open(&scratch.path().join("nothing-here")).unwrap_err();
    assert!(missing.contains("--page-dir"), "{missing}");
    let file = PageDir::open(&site.join("app.js")).unwrap_err();
    assert!(file.contains("--page-dir"), "{file}");
    let empty = scratch.path().join("empty");
    std::fs::create_dir(&empty).unwrap();
    let no_index = PageDir::open(&empty).unwrap_err();
    assert!(
        no_index.contains("--page-dir") && no_index.contains("index.html"),
        "{no_index}"
    );
    #[cfg(unix)]
    {
        let linked = scratch.path().join("linked");
        std::fs::create_dir(&linked).unwrap();
        link(&site.join("index.html"), &linked.join("index.html"));
        let refused = PageDir::open(&linked).unwrap_err();
        assert!(refused.contains("index.html"), "{refused}");
    }

    // The binary refuses to start, naming the option, before the store is made.
    let store = scratch.path().join("store");
    let mut binary = whizbang_testkit::binary::command(env!("CARGO_BIN_EXE_whizbang"));
    binary.args([
        "play",
        "--store",
        store.to_str().unwrap(),
        "--no-open",
        "--port",
        "0",
        "--page-dir",
        empty.to_str().unwrap(),
    ]);
    let out = binary.output().unwrap();
    let err = String::from_utf8_lossy(&out.stderr);
    assert_eq!(out.status.code(), Some(1), "{err}");
    assert!(err.contains("--page-dir"), "{err}");
    assert!(out.stdout.is_empty());
    assert!(!store.exists(), "nothing was started");
}

#[test]
fn a_foreign_origin_and_an_api_call_without_the_token_are_still_refused() {
    let (scratch, site, _) = folders("page-dir-guard");
    let paged = Paged::start(Arc::new(scratch), Some(PageDir::open(&site).unwrap()));
    let bearer = format!("Bearer {}", paged.token.hex());
    let own = format!("http://127.0.0.1:{}", paged.address.port());
    let hello = |headers: &[(&str, &str)]| get(paged.address, "/api/hello", headers).status;
    assert_eq!(hello(&[("Authorization", &bearer), ("Origin", &own)]), 200);
    assert_eq!(
        hello(&[
            ("Authorization", &bearer),
            ("Origin", "http://evil.example")
        ]),
        403
    );
    assert_eq!(hello(&[("Origin", &own)]), 401);
    assert_eq!(hello(&[]), 401);
    // A file of the page asked for by another site, not as a page it goes to, is refused;
    // a Host that is not loopback's at the port, too.
    let fetched = get(
        paged.address,
        "/app.js",
        &[
            ("Sec-Fetch-Site", "cross-site"),
            ("Sec-Fetch-Mode", "no-cors"),
        ],
    );
    assert_eq!(fetched.status, 403, "{}", fetched.text());
    let rebound = send(
        paged.address,
        b"GET / HTTP/1.1\r\nHost: evil.example\r\n\r\n",
        Duration::from_secs(20),
    );
    assert_eq!(rebound.status, 421);
    assert_eq!(paged.get("/app.js").status, 200);
}
