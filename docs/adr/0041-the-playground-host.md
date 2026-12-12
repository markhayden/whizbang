# 0041. The playground host

Status: accepted; its routes amended by plan m7, task U1 (2026-11-25): comparisons, saved
examples, Home's library and a choice's own refusal; and by plan m7, task U2 (2026-11-25):
bundles, a chain's steps, the replay of a run, and a bundle's upload among the two; and by
plan m7, N1's pass by hand (2026-11-25): a draft left as it is makes the call it was made
from (`job_of` from an example or a bundle's step, and `kept`), and a field's library is
Home's; and by milestone E's finding O1-24 (2026-12-01): a run's diagnostics, one by its
name, and the record's diagnostics, measurements and evidence picture; and by its finding
O1-31 (2026-12-01): a mask drawn over the image it lies on, and the record's `on` of a mask;
and by plan mU, task B1a (2026-12-08): the static files from one directory in a debug build
alone, and the rows milestone U's tasks add, each in a file of its own.
Date: 2026-11-21
Spec: sections 1, 3, 7 and 10; plan m5 (`docs/plans/archive/m5-the-playground.md`), task H1;
ADR 0008, ADR 0015, ADR 0031

## Context

Milestone 5 adds the playground, `whizbang play`: a page in Chrome that calls an API the
`whizbang` process serves. It is the first part of whizbang that listens on a socket, and the
first process meant to hold a store for days. Section 10 asks that the playground API listen
on loopback only, hand the page a token made at launch, validate Host and Origin on every
request, bound request size, image dimensions and concurrent calls, and keep tokens out of
logs, results and errors. Section 7 asks that closing the tab cancel nothing, that reopening
reconnect, and that a quit or a signal from the terminal cancel and account for running work
and let the store go. This ADR records how the host does each, and is the table of routes
every later task of milestone 5 adds to.

## Decision

**The host is written by hand, in `whizbang-serve`** (`crates/whizbang-serve/src/play/`), on
the standard library, as the stdio server (ADR 0031) and the download client (ADR 0024) are:
HTTP/1.1 over `std::net::TcpListener`, a request with a `Content-Length` body or none (no
chunked body, no upgrade, no keep-alive), one request per connection, a fixed table of
routes. It adds no crate to that library. The launch token is read from the system's
randomness through `getrandom`, which the shipped binary already holds (through `ring`).
The terminal's signals are taken in the binary alone (`crates/whizbang/src/play.rs`)
through `signal-hook`'s safe iterator, approved by the owner with the plan's open question 1,
so the workspace keeps `unsafe_code` forbidden.

**Where it listens.** `127.0.0.1:<port>`, 7341 unless `--port` says otherwise, and no other
address: there is no flag for one. The port is fixed so that the page's origin is the same
from one launch to the next, which keeps its drafts. A port in use is refused with a sentence
that names `--port`. `--port 0` asks the system for a free port; it is for tests and the
fixture host, and the address printed names the port taken.

**Who may call.** Every request goes through one function, `guard::admit`, before a route is
looked at, and the route table takes only handlers that are given what that function
returns (`Guarded`, which nothing else can make). The checks, in this order; the first that
fails answers and closes:

| Check | Refused with |
|---|---|
| The request line and headers fit in 16 KiB, read within 5 seconds of the connection | 431, or 400, or closed |
| `Host` is exactly `127.0.0.1:<port>` or `localhost:<port>` | 421 |
| For `/api/…`: `Authorization: Bearer <token>`, compared in constant time | 401 |
| For `/api/…`: an `Origin`, when sent, is exactly `http://127.0.0.1:<port>` or `http://localhost:<port>`; any method but `GET` must send one | 403 |
| `Sec-Fetch-Site`, when sent, is `same-origin` or `none` | 403 |
| The route takes no other field in the address; the body is at most 1 MiB for JSON (nested at most 16 deep, the stdio server's bound, and naming no field the route does not take), 64 MiB for a picture and 256 MiB for a bundle (a bundle's own bound, ADR 0048), and its declared type is the route's | 400, or 413, or 415 |
| A picture decodes inside the core's `DecodeLimits` | 413, naming the limit |
| A body arrives at no less than 1 MiB a second after its first 5 seconds; an answer is taken within 10 seconds | closed |

One request from another site is let through the `Sec-Fetch-Site` check: the browser
going to a static page as a top-level document (a `GET` outside `/api/`, with
`Sec-Fetch-Mode: navigate` and `Sec-Fetch-Dest: document`), which is how Chrome arrives from
the opener page, a file it calls another site. It loads only the binary's public files, and
the page acts on nothing in its address but the token after `#k=`. Nothing under `/api/` is
taken from another site.

A refusal names the check and nothing the request held. Static files (the interface) are
served to any request that passes the Host check: they are the binary's own public code, and
everything of the person's store is under `/api/`. In a debug build with the feature
`page-dir`, and only there, `--page-dir <DIR>` serves them from one directory instead, read
through a handle the host holds and never through a symbolic link, under the same headers;
the guard is the same, and a release build has neither the option nor its code (ADR 0043,
"The page from a directory, in a debug build alone"; plan mU, task B1a). No response carries a header that allows
another origin. Every response carries `Cache-Control: no-store`, `X-Content-Type-Options:
nosniff`, `Referrer-Policy: no-referrer` and `Cross-Origin-Resource-Policy: same-origin`; the
page carries the content security policy of the plan ("The playground API").

**Threads.** One acceptor, which accepts and hands over and never reads; sixteen connection
workers; one keeper, which holds each run's stated time and the grace of a quit; one
canceller, which calls `Executor::cancel`, the one call of the executor that can wait. Each is
made by the host's own counted spawner (`play::threads`), the fifth place in the workspace
that makes threads (`clippy.toml`), which refuses the 45th live thread it would make in a
process: two hosts' twenty each (the twentieth is a host's one install, plan m5, task M1:
an install's thread wakes the keeper when it ends, and the next install waits for it to
end before its own is made, so a host never holds two), and room for the binary's readers of its signals and its
input and the waiter of a Chrome started on Linux. At most two
uploads hold a worker at once, pictures and bundles together: a third is answered 429 as
soon as its headers are read. One bundle is read and imported at a time, by the core's
reader, whose memory is one artifact's and the manifest; a second waits for the first. The
bytes of a bundle being sent are held by its worker until they are read, so at most two
bundles' bytes, 512 MiB, are held at once (plan m7, task U2). Every
other request is a short read and a short answer, so polls, Stop and Quit find a free worker. A
worker that panics loses its connection, not itself. The workers are not joined when the
host stops: once the acceptor has ended, each ends after the connection it holds, which its
deadlines bound, and none holds the executor by then. The answer's deadline holds for the
whole answer, written in pieces, not for each write. A picture's size is read from its
header by the guard; it is decoded only by the route that keeps it.

**The token.** 32 bytes as 64 hex digits, made when the host starts, held in a type whose
`Debug` and `Display` print nothing, and never written to a log, an event, a record or an
error, and never on a command line, which other users of the machine can read: `whizbang
play` writes an owner-only page in the store's folder, `play-open.html`, that sends a browser
on to `http://127.0.0.1:<port>/#k=<token>`, opens that page in Chrome (in a process group of
its own, so a Ctrl-C meant for whizbang does not reach the browser), removes it when it
stops, and prints the address without the token. With `--no-open` it prints the address
with the token, which the person opens. The page keeps the token in its own storage for its origin and takes it out of
the address bar. A token of an earlier launch is refused, 401.

**Runs belong to the host.** A run the API starts is started by `Executor::start` with a
`Cancellation` and a deadline the host holds, and kept in the host's table of its runs; status,
cancel and the list of runs still going reach it there, so a page that closed holds nothing a
run needs, and a page that opens again finds it (`GET /api/runs?open=1`). One process, the
host, owns every run it starts, as ADR 0031 has it for the stdio server. At most four runs the
host started are going at once (the stdio server's `CALLS_LIMIT`), a start being admitted
among them; a fifth start is answered 429 with `Retry-After`, and no other route is held to
that limit. A place is given back once its run is seen to have ended, by the keeper or by the
route that counts or lists the places, whichever looks first. A start names a request id of
the page's making, and a repeated id is answered with its run (or, for another call, as a
conflict) before anything else is looked at; then the start is marked as needing a
preparation (`Request::needing_preparation`) and sent with the preparation the page's handle
names, when the host still holds it (at most 64, each for an hour). A quit that comes while a
start is being admitted trips its cancellation too, and a run that admission then makes is
cancelled and waited for as the others are. Two limits of the repeat's look-up, accepted: the host remembers the ids
of the runs it started (the newest 4,096, by the action and a digest of the arguments as the
page sent them); an id it does not remember that the store holds an admission under (one
of an earlier launch) is answered with the run that admission names, by the id alone,
before a place is taken and whatever is running (plan m5, task W1, its review): the host
holds no copy of what was asked then, and making the call again under a config changed
since would not give the call the id was given for, so another call sent under such an id
is answered with that run too, not as a conflict. And the host compares the arguments as
sent, not as filled in, so a retry in the same launch that writes out a default the first
request left out is answered as a conflict.

**A run's stated time.** Each run the host starts has a stated time, one hour unless
`--run-limit-s` says otherwise, at which the keeper trips its cancellation and hands it to the
canceller; cancelling a run cancels its children. The run's own deadline is a grace later, a
backstop for an action that reads its deadline and not its cancellation, so that the two do
not race and a run stopped at its stated time ends as cancelled. A cancellation is cooperative: a run that
ignores it keeps its place among the four, the page shows it as stopping, and Quit is the way
out.

**Stop.** `POST /api/runs/{id}/cancel` trips the run's held `Cancellation`, answers
"stopping" at once, and queues the run for the canceller, once a run however often Stop is
pressed. No connection worker ever calls `Executor::cancel`, which waits while a run is in
its final publication.

**Stopping the host.** Three ways, one code: `POST /api/quit`, `SIGINT`, `SIGTERM` or `SIGHUP`
in the terminal, and the end of standard input under `--stdin-quit`. The host first stops
taking requests (503 to any that arrive) and starts the grace of ten seconds; then it trips
every held cancellation, which never waits, and queues each run for the canceller. The keeper,
which holds the grace's time, only reads each run's status, which answers during a final
publication. The host waits within the grace for every run to end, and for every thread the executor
started (the runs those runs called among them) to let go of the store
(`Executor::on_threads`), then stops the pack's
worker, removes `play.json`, drops its store, which lets the writer's lock go, and exits 0. A
run that has not ended by then is left to be ended as interrupted by the next writer, and the
exit says how many. A second signal, or a second quit, during the grace ends the grace at
once, and the same steps follow.

**A fixture's script.** A request carrying `x-fixture-script` is refused, 400, by the
real host (the door's `Play::script`); the fixture host of the Chrome cases reads it to
steer its fake backends (plan m5, tasks U1 and W1). No page of the playground sends it.

**Reconnecting.** The host writes `<store>/play.json` when it starts, readable by its owner
only, with its port, its process id and the token, and removes it when it stops. A second
`whizbang play` on a store held by a live host reads it, asks that host's `/api/hello` with
its token, and on an answer naming the same store opens (or prints) its address and exits 0;
on a store held by anything else it is refused as today, naming the holder.

**Routes.** JSON unless said. H1 serves the first six; each later task adds its own rows in
a module of its own, whose table `play/routes.rs` lists by one line (`TABLES`).

| Route | What | Task |
|---|---|---|
| `GET /` and the interface's files | The built interface, embedded (`play/assets.rs`) | H1, U1 |
| `GET /api/hello` | Version, the store's folder, the backends' readiness (no probe), the allowance, what is spent and held since its reset (`spent`, the top bar's figure) and what is left | H1, then W1 adds the kits; `spent`, the m5 live fixes |
| `POST /api/quit` | Stop, as above | H1 |
| `POST /api/prepare` | A preparation of a call, kept under a handle when it is ready; its readiness and what is missing by kind, each need's bound and whether its backend is ready (`ready`, `why`; a need that is not is neither `local` nor free), a loop's attempts, and each choice of a backend prepared on its own, ready by its own capability's readiness alone; a choice whose call is refused is held against the refusal of the call as given with that argument left out, compared as values: the same refusal is the call's (an input still missing), and the choice is answered by its own readiness as hello lists it; any other is about the choice itself, kind `refused`, in the core's words. A check of a use case given `job_of` takes its job, and what it measured first (`set`), from the call that names: a run of the store by its id, an example (`{"example": <id>}`) or a step of a bundle the store holds (`{"bundle": <digest>, "step": <n>}`), read by the host, never from the page; with no brief beside it | H1 (the handle), W1 (per choice, needs, plan), the m5 live fixes, m7 U1 (the choice's own refusal), m7 N1's pass (`job_of` from an example or a step) |
| `POST /api/runs` | Start a call with its handle and a request id; with `replay` (`{"bundle": <digest>, "step": <n>}`), a step of a guided chain replay: an ordinary run of the call as given, refused when the store holds no such bundle or step, whose every run records `replayed` with the step's run, the bundle and the step, live; the step is part of the request's fingerprint (`step/1`) | H1, W1, m7 U2 |
| `GET /api/runs/{id}?after=<n>` | The run's state and its events after the `n`th, every text escaped (from its journal once it has ended), what was asked, what it spent of what it reserved, its outputs and its verdict. A typed event of a step that completed (`step_ended`) names what the step's run committed, `outputs`, each its port, type and identity (`{"port":"mask","type":"mask","id":"sha256:…"}`), so the page can show a step's result as it ends without reading the step's run; they are said whole or not at all, and a line they would take past its 512 bytes, or one kept before they were said, has none | H1, W1, mE D-01 |
| `POST /api/runs/{id}/cancel` | Stop a run | H1 |
| `GET /api/runs?open=1` | The runs the host started that are still going | H1 |
| `GET /api/runs?kit=&task=&result=&words=&action=&model=&backend=&use_case=&matrix=&since=&until=&replayed=&output=&before=&limit=` | History: the runs of the store that nothing nested, newest first, replayed families left out unless `replayed=include` or `only` (`stats::Runs::keeping`, as `runs stats --replayed`; the figures the same), at most 200 a page after the run `before` names, under `runs stats`'s filter and the page's; each with its task, words, pictures' names, result, models, time, cost, start, a picture and its outputs (port, type, identity). `output=<type>` keeps the runs that made an output of that artifact type: what the workspace's binding picker offers a mask, a location or any other port, from the store, so a reload or a restart keeps it. Read from the store's records once a generation, kept, and read again only when the store has published since (`play/history.rs`) | W3, the m5 gaps |
| `GET /api/stats?` the same filter | The figures of `runs stats` (`stats::Figures`, the one aggregation the command prints) as JSON, with the command's text | W3 |
| `GET /api/runs/{id}/report` | The run's report: one HTML document with its pictures inline as `data:` and no script, served as a download (`Content-Disposition: attachment`) under `Content-Security-Policy: default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; sandbox`, which its own `<meta>` repeats but for `sandbox`; the page shows it in `<iframe sandbox="">` by `srcdoc` | W3 |
| `GET /api/runs/{id}/export` | The run's archive, a tar file: its record, its report, each output's canonical file and a PNG of each picture or mask, under the same headers | W3 |
| `GET /api/records`, `/api/records/{name}`, `/api/records/{name}/{file}` | The names of the tool records, a record's Markdown, and its pictures: `docs/reference/tools/` embedded from a fixed list held to the folder by a test (`play/records.rs`) | W3 |
| `POST /api/pictures?name=` | A picture's bytes, decoded once, decoded within `DecodeLimits` by the route (the guard reads only its header's size) and kept as `store import --picture` keeps one, through the host's writer, with its name beside it under `play/pictures/` in the same publication | W1 |
| `GET /api/pictures?after=&limit=` | The pictures the playground kept, newest first, with their names; with `id=<identity>`, that one picture alone, or none when the playground kept no picture under it (a picture picked past the first page, or named by an address). A field's "From the library" reads Home's library instead (`/api/library`, below) | W1, the m5 gaps |
| `GET /api/artifacts/{id}/overlay?on=` | A mask drawn over the image it lies on, protected red and the core white, as the tool records draw a mask; the blend a blue laid over the image, stronger where it weighs more, so that a feather fades into the image with no edge; the rest the image dimmed; a PNG at the mask's size. The image is looked for, in order: through the mask's provenance (the inputs of each step its origin names, and of the masks and locations among them, eight steps back at most), which finds a picture imported from the command line too; then `on`, when the page names it; then the newest 256 pictures of the playground's library of the mask's size, compared by the pixel digest kept beside each name (a name kept before that was kept: the picture's file head is read instead). An image's pixel digest is read from its file's head, and no picture is decoded to find it; found nowhere, the mask is drawn on the records' dark ground. 400 for an `on` that is no identity, 415 for an artifact that is no mask. It takes one of the two places of what is shown whole | mE O1-31, mE O1-44 |
| `POST /api/locations` | A box, a polygon (at most 64 points), a stroke or a line drawn on a picture, committed as a location bound to it | W1 |
| `GET /api/artifacts/{id}` and `…/thumb?edge=` | An artifact for display: a picture as its PNG, a mask as a grey picture, a location as JSON; a thumbnail made on request; at most two thumbnails and two whole artifacts made at once (one more is answered 429 with `Retry-After`, which the page waits out), the newest 64 thumbnails kept in memory | W1 |
| `GET /api/runs/{id}/record` | A run that ended, as the result screen reads it: outcome, verdict with its reasons and places, a loop's attempts with each one's picture (a diagnostic), the cost of the run and every run it called by capability and the config's name of the backend (free local work said as free), its inputs and outputs, the drafts Send to opens and the draft Run again opens; every text escaped; 404 for no run, 409 for one with no record yet. A draft left as it is makes the call it was made from: Run again, an example's and a step's draft carry `job_of` for a check, and `kept`, what the record holds that no field shows (a recipe's `set`, `from` or `until`, and the inputs of a run from a step), which the page sends as it was; a port that takes a list of artifacts (`select`'s and `carry`'s masks) is given a list in a draft, as the page sends it; the page lets go of `from` and each `from_*` input once a picture or another input of the draft changes, and keeps `set` and `until`. And what the run kept as diagnostics (`diagnostics`: each by its name without `diagnostics/`, its kind, `image`, `json` or `text`, and its length), what its tool measured (`measurements`: the name, value and unit of each in its report `<action>.json`, the words escaped), and its evidence picture when its tool kept one (`evidence`: the diagnostic's name and what its colours mean, in the tool's words). And `painted_share`, the share of the picture a fill repainted, from 0 to 1, or null: a fill run's own (its report `fill.json`); for a run that called fill, a recipe or a loop, that of the fill run in its tree that made its output image; and when none made it but one fill ran (`seam`, which fills a window it cut and puts it back), that fill's `painted_px` over the pixels of the run's output image. Each input and output of the type mask names the image it lies on (`on`), or null: looked for as the overlay route looks, the pictures of the run and the runs it called as its hints, by one lookup for the whole view that reads each file once | W2, m7 N1's pass (`kept`), mE O1-24, mE O1-31, mE O1-47, mE D-04 |
| `GET /api/runs/{id}/diagnostics/{name}` | One diagnostic of a run that ended, by its name without `diagnostics/`: only a name a diagnostic may have (a lower-case letter or a digit, then lower-case letters, digits, `_`, `-` or `.`, 64 at most), and only one the run's record lists, 404 otherwise; served as `image/png` when its bytes are a PNG, `application/json` for a `.json`, plain text otherwise, under `Content-Security-Policy: default-src 'none'; sandbox`; 413 past 32 MiB, which the command line reads instead. It takes one of the two places of what is shown whole, with `GET /api/artifacts/{id}` (429 with `Retry-After` when both are taken). A diagnostic is never an output: the page shows it as what the run kept on the way, never as its result | mE O1-24 |
| `GET /api/runs/{id}/command` | The `whizbang` command that makes the same call, from the binary's map beside its commands (`command_of.rs`): inputs by identity, files by absolute path, defaults written out, each flag with its value as one word, held to the command line's own parser, every word quoted for a POSIX shell, and a line `: '…'` when the config's digest, or a recipe file's, is no longer the run's; 422 when no command line says the call, or its words hold a control or format character other than a new line or a tab | W2 |
| the rest of the plan's table | Models, backends, spend | M1 |
| `GET /api/compare/{baseline}/{attempt}` | Two ended root runs of one task, side by side, from their families as the result reads a run: each run's outcome, verdict, time, inputs and outputs, and its family's cost (with what no answer settled) and models, whether every run of the family was read; and rows of what was asked, what each capability resolved to (backend and model), its settings, its inputs and its outputs by port, each marked when the two differ. No winner, no score. 404 for a run the store does not hold, 409 for one not ended, 422 for two tasks or a run another run called (`play/saved.rs`) | m7 U1 |
| `GET /api/examples`, `POST /api/examples`, `PATCH /api/examples/{id}`, `DELETE /api/examples/{id}` | Saved examples (`example/1`, the store's entries `examples/<id>`, ADR 0048): every one, newest first; one saved from a root run's id with a name (1 to 80 characters) and notes (at most 2,000), its record read whole and each input's canonical file kept beside it under `examples/<id>/inputs/<n>`, refused 409 past 1,000 in a store, 422 for a run whose setting is at the record's limit (it may have been cut); a name, notes or both changed, refused 404 when a deletion was published since it was read (`Publication::replace`); one let go of whole, its run and pictures left. Every text escaped | m7 U1 |
| `POST /api/examples/{id}/open` | The draft an example opens, as Run again gives one, with which example it is; a check's `job_of` names the example. It starts nothing: an input whose name the store let go of is given back from the example's own file as an import, and each backend the example chose is prepared with the rest of the draft as the prepare route prepares a choice; one this config does not list (`not_in_config`) or whose backend is not ready now (its kind) is taken out of the draft, which then takes the config's default, and is named in `fell_back`. 422 for an example whose task this build no longer has | m7 U1 |
| `GET /api/library?show=all\|named\|inputs\|imported&after=&limit=` and `GET /api/library/{id}` | Home's library, and a picture field's (N1's pass): every picture the store holds as an input of a root run (read from the records history reads, once a generation) or an import (its mark), whatever door gave it, newest used first, at most 200 a page after the picture `after` names, with the name a person gave it in the playground or none, its count of runs and whether it was imported, and the count each chip holds; one picture's card adds its size, its bytes, when it was first used and the runs that took it, at most 50 | m7 U1 |

| `GET /api/runs/{id}/bundle`, `GET /api/runs/{id}/bundle/about` | One ended root run's bundle (`bundle/1`, ADR 0048) as a download, named for its task and run; and, before it is written, what it would hold and about how many bytes (the sum of what the store holds of the run's family) | m7 U2 |
| `POST /api/bundles/chain` | A chain's bundle from its runs in the order they ran (`runs`, 1 to 16), a download; with `"check": true`, its steps and links from the runs' records alone, nothing read of their files and nothing written (`bundle::links`), or the writer's refusal, 422 (`play/bundles.rs`). Writing a bundle, of a run or a chain, takes one of the two upload places, as a picture's upload does, so polls, Stop and Quit always find a worker | m7 U2 |
| `POST /api/bundles` | A bundle's bytes (`application/x-tar` or `application/octet-stream`, at most 256 MiB, 413 from its headers), taking one of the two upload places (429 after its headers when both are taken), read whole and checked by the core's reader before anything is published, one bundle at a time, then imported in one publication; 422 naming the first fault, and nothing kept; its steps, links, what it holds and withholds, and whether each step replays offline as this build decides it from the step's records (`replay::decide`) | m7 U2 |
| `GET /api/bundles`, `GET /api/bundles/{digest}`, `DELETE /api/bundles/{digest}` | The bundles the store holds; one, as the import answers it; one let go of, then a prune, what a run, an example, an import or another bundle names staying | m7 U2 |
| `POST /api/bundles/{digest}/steps/{n}/open` | The draft of a chain's step, as Run again gives one, from the new run of each earlier step (`runs`, each held to be that step's run of this bundle by its record's `replayed`, 422 otherwise): each input the bundle carries given the store's ordinary name as an import, each linked input bound to the new run's output at the link's port and place beside the identity recorded; a link that finds no output, or two, answers where the chain stops and why; a check's `job_of` names the bundle and the step, so its draft left as it is makes the call recorded. It starts nothing | m7 U2, N1's pass (`job_of`) |
| `POST /api/runs/{id}/replay`, `GET /api/runs/{id}/replay` | A replay of a run (`live`, a `request_id`, and for a live one the `handle` of the preparation whose cost the page showed, 409 without one the host keeps, 409 too when that preparation is not of the call this run's Run again makes (its record's draft, `kept` and `values` together, `job_of` in place of a check's brief), so a handle of another run, or of any other call, is never this run's cost (plan mU, task S), and refused, 422, when its own preparation may spend more than that one's bound): looked up by its id first, then started by `Executor::start_replay` on the host's one executor with the host's signal and stated time, holding a place among the four, so it is polled, stopped and counted as any run it starts; the engine's refusal, 422, in its words. A replayed run's report once it has ended (`replaying::report_of`), every text escaped: 409 before, 422 for a run that is not a replay | m7 U2 |

**Routes added or changed by milestone U** (plan mU; each task wrote its rows in a file of
its own while it built them, and task S, the switch-over, folded them in here):

| Route | What it does | Task |
|---|---|---|
| `POST /api/prepare` (changed) | Preparation asks the dispatch policy (O1-64): a need whose backend is installed and keyed and names a recipient that the config does not approve, or does not approve for every class of data this call would send it, is not ready, of the kind `not_approved`. The classes are those the backend's own sending contract states for the call's shape (`sends`, declared beside its serializer: the pixels the call was given are `source_images`, a mask or crop `derived_images`, words and protocol text `prompts`, what a tool returned to a judge `evidence`); a recipe's or a loop's are the union over the steps that run. Its entry in `missing`, and the choice's in `choices`, carry the sentence ("<origin> (account <cut>) isn't approved to receive …", the classes in the glossary's words, since task B0g; until then the recipient as the engine printed it and the classes as a config spells them), `classes` (those it is not approved for, as a config spells them) and `recipient`: the recipient's key, `<place>@<revision>`, its place in the list of every recipient the config names and every one a configured backend sends to (keyed or not, where its kind can read it from its table; one past 128 is not listed and has no key), or null. The revision is the digest of the config's digest and of every listed recipient whole, in order, so a key names nothing once the config or the list changed, an env file that makes another backend ready among it, and never another recipient; every other entry has both null. No handle is kept, so Run starts nothing; since task B0g admission asks the same question, so a run that would be refused is refused before it is admitted, and the checked sender still refuses at the send, as before. A local backend, and an offline replay, ask nothing | mU B0a |
| `GET /api/egress` | Where pictures go: each recipient of the config's list (`egress::Recipients`, as B0a made it: those the config names, then those its backends send to), with its `key`, its origin, its account as the engine prints it (the first four characters and `...`; the whole account is never sent), its upstreams, the classes it is `approved` for, the config's `table` with the same origin and whole account (its name, upstreams and classes) when there is one, the backends that send to it with the classes each would send at most (`sends`; none for a backend not made for want of its key), and `probe`; and `runs_going`. Every text escaped | mU B0b |
| `POST /api/egress/review` | `{"recipient": <key>}` alone (400 for any other field): the recipient that key names in the list as the config reads now, 409 for a key it does not hold (made up, of another revision, an origin or an account as text). The host keeps, under a random 128-bit id that lives ten minutes and serves once, the recipient whole (origin, whole account, upstreams), the classes an approval sets (what each backend that sends to it would send, with what the config approves it for already), the SHA-256 of the config file's bytes, and the table it would change, with that table's recipient whole. It answers the id, what the dialog shows (both upstream lists when they differ: `replaces_upstreams`) and `runs_going` | mU B0b |
| `POST /api/egress/approve`, `POST /api/egress/revoke` | `{"review": <id>}` alone (400 for any other field, the classes among them: an approval sets the review's). The id is taken whatever follows: 409 for one unknown, used or expired; 409 when a backend that declared the reviewed recipient now declares another (an upstream added), when the file's bytes are not those reviewed, or when the table the review bound no longer holds the recipient it held. Then `config::edit` writes the config: an approval changes the bound table's `classes` line, and its `upstreams` line when the reviewed ones differ, or appends one table; a revoke writes `classes = []`; every other byte stays, and a table it cannot change line by line is refused, 422, with words that say to edit the config by hand. The current file is moved aside to `<config>.replaced-<UTC>-<first 8 of the id>`, kept in every outcome and named in the answer; a save by another program found after the check is put back and the answer is 409 naming it; a file that appears at the config's place is never overwritten (409 naming every file kept). The answer names `runs_going`, which finish under the snapshot they were admitted under; a run admitted after the save is held to the new config: a preparation made after it reads the new approvals and is not ready, of the kind `not_approved`, for a recipient no longer approved, so it gives no handle; and admission refuses a handle prepared before the save (409). Admission asks the dispatch policy as preparation does (task B0g): a call whose recipient, or a class it would send, the snapshot it is admitted under does not approve is refused before a run is made, as not ready, in preparation's words; the dispatch guard still refuses at send, as the last line. A config that is a symbolic link is refused, 422, to be edited by hand; so is a save in a folder that makes no hard link, before anything is moved. When a step fails after the move and the config cannot be put back, the answer (500) says that the config is not at its place and names the file it is kept as | mU B0b |
| `POST /api/runs` (changed) | Takes `continues: {run, step}` beside the call (400 for any other field in it): the run this start continues and the step it ended at (D-02). After the call is made and before anything is admitted, the host holds it to that run, and refuses 409, with nothing admitted, unless: the run is a recipe's, nothing called, that ended by itself, of this build's text of its recipe (its `recipe.digest`), stopped where its `until` said or failed or was cancelled at a step after its recipe's first, and not a continuation whose source is gone; `step` is the step it ended at; the call's `from` is where its continue starts (moved back to a measuring step a later step takes from) and its `until` is the run's own for a failure or a cancellation and none for a stop; every `from_<step>_<port>` the call gives, and no other, holds exactly the identities the run had there, those its own steps made or, for a step it did not run, those its `Started.given` says it was given (what any step to the recipe's last takes, the run's own `until` or not; no draft where a step before its start that must make something was given nothing); and every input and argument a step before the start takes, and every override (`set`) of such a step, is the run's, a backend written out as the record route writes it. The run then records `continued: {run, step, case}` (`run/9`, ADR 0005), which is part of the request's fingerprint and of what the host keeps of the request's id. A check whose call reads its job from `job_of` (a run, an example or a bundle's step) records that source as `job_of` (`run/9`), part of the fingerprint too | mU B0c |
| `GET /api/runs/{id}/record` (changed) | Three fields more. `continue`: for a run that stopped where its `until` said, failed or was cancelled at a step, the draft that continues it, as `again` gives one (`task`, `kit`, `title`, `values`, `from`, `kept`, the last holding `from`, `until` where kept, `set` and every crossing `from_<step>_<port>`), with `continues: {run, step}` to start it with, `case` (`stopped`, `failed`, `cancelled`), `kept_steps` and `runs` (the steps before the start and those that run), `again` (each step that runs again and why: the later step that takes what it measured), `before` (the fields a step before the start takes: a change to one makes the draft an ordinary run of the whole recipe) and `dropped` (what `kept` loses then, with `continues`); null for any other run, one that failed at its recipe's first step among them, whose `again` is Run again. `continued`: the run this one continues, `{run, step, case, gone}`. `job_of`: where a check took its job from, `{run}`, `{example}` or `{bundle, step}`, with `gone`; null for a `run/8` or older record. `gone` is true once the store no longer holds that run, example or bundle's step; the check's job is unchanged. Every text escaped | mU B0c |
| `GET /api/runs/{id}/record` (changed) | Each of a loop's attempts gains `painted_share`: the share of the picture its own fill repainted, from 0 to 1, as the last fill run among the runs the attempt made and the runs they called states it in its report `fill.json`; null when no fill of the attempt kept that report | mU B0e |
| `GET /api/artifacts/{id}/data` | A band profile, a series or a plan of the store as JSON, made from the artifact's own reader (`crates/whizbang/src/play_data.rs`), each with `type`, `id` and `on` (the image's pixel digest, its width, height and projection): a band profile's `line`, `column`, `thin`, `half` (one half-width a row), `windows` and `constants`; a series' `name`, `unit`, `channels`, `rows` and `values` (one list of its channels' values a row); a plan's `strip`, `left_span` and `right_span`. Numbers as numbers, every text escaped. Bounded: a series' or a band profile's rows at most its image's height and at most 65,536, a series' channels at most 4, and the answer at most 4 MiB; over any of them, 413 naming the bound. 415 for an artifact of another type; 404 for no artifact of that identity, or an id that is none | mU H1 |
| `GET /api/artifacts/{id}/plane/{core\|blend\|protect}` | One plane of a mask as an 8-bit grey PNG; `edge` (8 to 2048) as the thumbnail route has it, the plane then at most that on its long side and still grey. Any other plane name is 404 before the store is read; 415 for an artifact that is no mask; 404 for none | mU H1 |
| `GET /api/artifacts/{id}/mask-data` | What a mask carries beside its planes, as JSON: `use_case`, `support` (left, top, right, bottom, the right and bottom one past the last; null when nothing weighs), `profile` (its `band` as the data route gives a band profile and its feather `sigma` as it gives a series; null when it has none), and `prescriptions` in order, today each `{"kind": "tone_ramp", "version", "share", "step"}` with its step a series of three channels, one entry a row, bounded as the data route bounds one. A kind of prescription this build does not know is refused by the mask's reader, so such a mask is not read (404). 415 for an artifact that is no mask | mU H1 |
| `POST /api/pictures?name=<words>&projection=flat\|equirectangular` | As before (plan m5, W1), and `projection`: the page's word of the picture's projection; any other word 400. Without it the projection is decided as `whizbang store import --picture` decides it: the file's own XMP word (`GPano:ProjectionType`), else flat, with a `note` when the picture is two to one. A panorama is stored with its space equirectangular and wrapping, named under `imports/panorama/`, so the same file sent flat and as a panorama is two pictures. A picture kept as a panorama that is not two to one is refused 422 with the import's words, naming its size, which the command line now refuses too. The answer adds `projection` and `note` (null, or the escaped sentence) | mU H2 |
| `POST /api/masks?onto=<image id>&name=<words>` | A grey PNG or JPEG dropped onto a picture the store holds, kept as `whizbang store import --mask --onto` keeps one (`import::mask_of`): 255 the core, 1 to 254 the blend, 0 nothing; use `custom`; its origin `import-mask`, whose inputs are the picture and the file's digest; bound to that picture. Committed through the host's writer, its name beside it under `play/masks/<the mask's digest>`, in one publication; 201 with `id`, `type`, `onto`, `name` (escaped), `width`, `height`. Refused, with nothing kept: `onto` missing or no identity, 400; no picture of that identity in the store (or one that is no picture), 404; a size not the picture's, by its header before a pixel is decoded, 422 naming both sizes; a pixel of colour or of any transparency, 422 naming where; a name over 200 characters, 400; a body that does not decode, 400. The guard's own, as for a picture: a body whose header is no PNG or JPEG, or another content type, 415; over 64 MiB, or a header claiming more pixels than the core decodes, 413; a third upload while two are held, 429 | mU H2 |
| `GET /api/runs/{id}/calls` | A run's call sequence in five forms (D-05; frame 05b, "Use it › In your app"), built by the host from the store's records (`crate::play_calls`), reading only. Before the run come the runs its record links it to, each while the store holds it: the run it continues (`continued`, `run/9`), the run a check took its job from (`job_of`, `run/9`) and the run it replays (`replayed`, `run/7`); then, for each input that no run already in the sequence made, took or made inside one of its steps, the one ended run of the store, called by nothing, that made that identity at an output, when exactly one did. Followed back from each in the same way, each run once, every run before the runs that take from it, at most 16; `cut_short` is true, and each form but MCP's says so in a first comment, when a run was left out at that limit. A check whose `job_of` is an example or a bundle's step has nothing before it: its job is given whole, and its pictures as given. An input no call explains is a placeholder, a variable named for its port (`IMAGE`, `MASK`) holding the identity the run was given, "a file you give"; `several` is true when more than one run made it. Answers `run`; `calls`, each `call` (from 1), `run`, `action`, `before` (null, or `{call, link}`: the later call and `continued`, `job_of`, `replayed` or `made`) and `inputs` (each `port`, `id` and `from`: `{call, port}` an earlier call's output, `{call, inside: true}` made inside an earlier call and said by its identity, or `{placeholder}`); `placeholders` (`name`, `id`, `port`, `several`); `several`; and `forms`, in order `cli`, `python`, `typescript`, `curl`, `mcp`, each `{form, text, why}`: the text, or null and why no such form says the calls (the command line of a call the binary's map cannot say, or a word it cannot say safely). No path, key or token is in any form: the command line names the store, the config, the env file and the models directory as `$WHIZBANG_STORE`, `$WHIZBANG_CONFIG`, `$WHIZBANG_ENV_FILE` and `$WHIZBANG_MODELS_DIR`, and each user's recipe file of the sequence as `$WHIZBANG_RECIPE_FILE`, then `$WHIZBANG_RECIPE_FILE_2` and on, one variable a file, each named in the form's first line; the engine API's forms name its address and token as `WHIZBANG_URL` and `WHIZBANG_TOKEN`; every text a person gave is a string literal with each character outside printable ASCII escaped. The same store gives the same answer. 404 for no such run; 422 for a run another run called, or a run of the sequence whose record does not say what it asked | mU B5b |

**Who may call: the egress routes (task B0b).** These are the first routes that write the config. The guard before them is
every route's, unchanged: the token, then the Origin, then the body's type and size.

**Who may call: the data routes (task H1).** The guard before them is every route's, unchanged: the token, then the
Origin and `Sec-Fetch-Site`. Each is GET only, takes one of the two places of what is shown
whole (a plane asked with `edge`, one of the two of the thumbnails'), as the artifact and
thumbnail routes do, and answers under `X-Content-Type-Options: nosniff` and the
diagnostic's policy, `Content-Security-Policy: default-src 'none'; sandbox`: every answer of
their handlers, a handler's refusal too. The guard's own refusals (401 and 403, a field or a
body the route does not take, and 404 or 405 for a path no route has) come before a handler
and carry `nosniff` alone. They read the store and send nothing anywhere.

**Who may call: a picture with its projection, and a mask imported onto a picture (task H2).** Both routes receive a picture from the page and store it; neither sends
anything anywhere, so neither is the spec's "a new API route that sends pictures anywhere"
(section 8). The guard before them is unchanged and is every upload's: the token, the Origin
(required, as for anything that changes something), `Sec-Fetch-Site`, the content type and
the body limits, and one of the two upload places, shared by pictures, masks and bundles.
A mask's `onto` is read as an identity (`sha256:` and 64 lower-case hex digits) before the
store is looked at, so no field is read as a path.

No route takes a file path: a run is named by its id, a bundle by its digest, and a bundle's
file goes to the host as its bytes.

**What a backend that is not ready says.** A preparation's reason for a backend whose key
the env file does not set names the variable to set, by its name alone: "the filler needs
FAL_KEY in your env file". The value is never read for this. This is an exception to ADR
0011's rule that a reason names no variable, recorded there (its amendment of
2026-11-22): a name is said only when it has the shape of one (at least two words of 1 to
12 upper-case letters or digits joined by single underscores, the first starting with a
letter, at most 64 characters, as `FAL_KEY`); any other is said as "the variable its
key_env names". The rule is `backend_status::variable_shaped`, through the door's `Play::key_variable`. A
run's record, as the result screen reads it, says a key not set the same way, in every
reason it holds (an unchecked attempt's, why the attempts ended).

**A run's cost** in its record (`GET /api/runs/{id}/record`) is every paid request of the
run and the runs below it, and `unresolved` says how much of the total no answer settled.

## Consequences

- The playground needs no web framework, no async runtime and no crate in `whizbang-serve`
  beside `getrandom`, already shipped; the binary gains `signal-hook` and
  `signal-hook-registry`.
- Only `whizbang play` handles a signal; no other command changes how it ends. The
  carry-over row on the store's lock gains that line.
- A store held for days is made safer in the same task: a writer notices that its `LOCK`
  was replaced before it publishes, and a store whose folder is another user's, or that its
  group or anyone may write, is refused when it is opened, to read or to write.
- Reversing it removes `whizbang play` and the module; nothing else reads it.

## Alternatives

- **A web framework and an async runtime.** Rejected: more code than the host has, for a
  handful of fixed routes on loopback, in a binary that has neither.
- **The token in a cookie.** Rejected: a cookie rides on a forged request from another
  page; a header set by the page's own script does not.
- **Events pushed over a held connection.** Rejected: a held connection costs a worker for
  as long as a run is open; a poll costs one short request: every 250 ms while events come,
  and twice the last wait, up to a second, while none do (the m5 live fixes; a step that runs
  for a minute was asked about 4 times a second before).
- **A random port.** Rejected: the page's origin would change at every launch and its
  drafts would be lost. `--port 0` stays, for tests.
- **Calling `Executor::cancel` from the route or on the grace's thread.** Rejected (the
  plan's review rounds 3 and 4): it waits while a run is in its final publication.
