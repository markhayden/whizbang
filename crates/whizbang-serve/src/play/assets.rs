//! The playground's built interface, `ui/dist/`, embedded in the binary (plan m5, "How it
//! ships"; plan mU, task S; ADR 0043). The build names each file it makes from the sources
//! with a hash of its bytes (`assets/<name>-<hash>.<ending>`), so a browser that kept one
//! never shows it for another build (findings O1-35, O1-67); `index.html` and the files of
//! `ui/public/` keep their names. `scripts/ui.sh build` (`just ui-build`) writes the list
//! below from `ui/dist/`, between its marks, and `scripts/ui.sh check` (part of
//! `just check`) fails on a list that is not the one it would write and on a `ui/dist/`
//! that is not what the sources build. So `cargo build` needs no Node, and the bytes that
//! ship are the bytes that were reviewed and scanned.

/// One file: its path under the host's root, its type, and its bytes.
type File = (&'static str, &'static str, &'static [u8]);

macro_rules! asset {
    ($path:literal, $type:literal) => {
        (
            $path,
            $type,
            include_bytes!(concat!("../../../../ui/dist/", $path)),
        )
    };
}

/// Every file of `ui/dist/`, sorted by path.
#[rustfmt::skip]
const FILES: &[File] = &[
    // The files of ui/dist/, written by scripts/ui.sh build.
    asset!("assets/index-D1MmJii8.css", "text/css; charset=utf-8"),
    asset!("assets/index-E4YXoQVU.js", "text/javascript; charset=utf-8"),
    asset!("brand/README.md", "text/markdown; charset=utf-8"),
    asset!("brand/crew.webp", "image/webp"),
    asset!("brand/emblem.webp", "image/webp"),
    asset!("fonts/bricolage-grotesque-800.woff2", "font/woff2"),
    asset!("fonts/geist-mono-400.woff2", "font/woff2"),
    asset!("fonts/geist-mono-500.woff2", "font/woff2"),
    asset!("fonts/inter-400.woff2", "font/woff2"),
    asset!("fonts/inter-500.woff2", "font/woff2"),
    asset!("fonts/inter-600.woff2", "font/woff2"),
    asset!("fonts/inter-700.woff2", "font/woff2"),
    asset!("fonts/roboto-slab-700.woff2", "font/woff2"),
    asset!("index.html", "text/html; charset=utf-8"),
    // The end of the files.
];

/// The page itself, which the host serves at `/`.
pub const INDEX: &str = "index.html";

/// The folder the build writes every hashed file into (`ui/vite.config.ts`).
const HASHED: &str = "assets/";

/// The file at this path (without its leading `/`), when the list holds one: its type
/// and its bytes. Nothing outside the list is ever read.
pub fn find(path: &str) -> Option<(&'static str, &'static [u8])> {
    FILES
        .iter()
        .find(|(named, _, _)| *named == path)
        .map(|(_, content_type, bytes)| (*content_type, *bytes))
}

/// How long a browser may keep the file at this path, as its `Cache-Control`: a file whose
/// name holds its hash is never another file, so it is kept for a year and never asked for
/// again; the page, which names them, is asked for again every time, so a new build is
/// seen at once; any other file (the fonts and the brand's pictures, under their own
/// names) is not kept.
pub fn cache_control(path: &str) -> &'static str {
    if path.starts_with(HASHED) {
        "public, max-age=31536000, immutable"
    } else if path == INDEX {
        "no-cache"
    } else {
        "no-store"
    }
}

/// The paths of every file the list holds.
pub fn paths() -> impl Iterator<Item = &'static str> {
    FILES.iter().map(|(path, _, _)| *path)
}
