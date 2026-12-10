// The words of the playground (plan mU, task B1b, item 3; spec section 5, "Copy"): every
// term the page explains, with its tooltip, and the decisions about words. Written once from
// docs/plans/mU-glossary.md (v2, 2026-12-07), which is kept as the design phase's record and
// not edited; from now on this file is the only source of tooltip and label copy. A tooltip
// shows the title and the text; the same words are used wherever the term appears.

import { bytes } from "../format";

/** The groups of terms, in the order the glossary gives them. */
export const SECTIONS = [
  "Words for the app itself",
  "Making the area to change",
  "Painting",
  "Checking",
  "Measuring a seam",
  "Money and where pictures go",
  "Keeping and sharing runs",
] as const;

export type Section = (typeof SECTIONS)[number];

export interface Term {
  /** The term as the page shows it, lower case unless it is a name. */
  term: string;
  /** The tooltip: one or two sentences. */
  text: string;
  section: Section;
}

export const GLOSSARY: readonly Term[] = [
  { term: "kit", section: "Words for the app itself", text: "A set of tasks and tools around one job: Rascal edits pictures, Squint checks them." },
  { term: "task", section: "Words for the app itself", text: "One thing you ask for in plain words, like \"Remove at a place\". A task runs tools for you, through a recipe or a loop." },
  { term: "tool", section: "Words for the app itself", text: "One small operation, like grow or fill. Tasks are made of tools; you can also run a tool on its own." },
  { term: "recipe", section: "Words for the app itself", text: "The fixed list of steps a task runs, in order. Each run records every step, so you can see what it did and replay it." },
  { term: "step", section: "Words for the app itself", text: "One tool inside a recipe. Each step's result is kept, so you can see it, and start again from it if a later step fails." },
  { term: "run", section: "Words for the app itself", text: "One time a task or tool ran: its inputs, every step, what it cost and what it made, kept in History." },
  { term: "family", section: "Words for the app itself", text: "Tools grouped by what goes in and what comes out, like Shaping masks (a mask in, a mask out). Tools of one family look and work the same." },
  { term: "draft", section: "Words for the app itself", text: "A form you've filled in but not run. Nothing runs, and nothing is spent, until you press Run." },
  { term: "example", section: "Words for the app itself", text: "A run's pictures and settings kept under a name. Opening one fills in the form as a draft." },
  { term: "experimental / unverified", section: "Words for the app itself", text: "Marks on a task or tool. Unverified: ported and measured, but its quality gate isn't cleared. Experimental: new, and may change. Neither is described as proven." },
  { term: "cancelled", section: "Words for the app itself", text: "A run that was stopped before it ended, by you or by Quit. It stays in History with what it spent." },
  { term: "place", section: "Making the area to change", text: "The spot you mark on the picture: a box, a shape, a line or a stroke. A task turns it into a mask." },
  { term: "mask", section: "Making the area to change", text: "Which pixels a fill may change. White is changed, black is left alone, and soft grey in between blends." },
  { term: "grow", section: "Making the area to change", text: "Makes the marked area a little bigger, so the fill covers the object's edges and, when asked, the shadow under it." },
  { term: "close", section: "Making the area to change", text: "Fills thin cracks and bites along the mask's edge, so the outline is solid." },
  { term: "plug", section: "Making the area to change", text: "Fills small holes inside the mask, like gaps between a bike's spokes, so the fill doesn't leave islands." },
  { term: "feather", section: "Making the area to change", text: "Softens the mask's edge outward, so the fill fades into the picture instead of stopping at a hard line." },
  { term: "keep out", section: "Making the area to change", text: "Something the fill must not touch, like a face or a sign beside what you're removing. It is protected, with a small margin." },
  { term: "found", section: "Making the area to change", text: "What a finder returned for your words or point: one mask per thing. Pick any number of them; the rest stay as faint outlines." },
  { term: "class", section: "Making the area to change", text: "One of the fixed names a labeller knows, like \"swimming pool\" or \"chair\". It finds only those names." },
  { term: "crop", section: "Making the area to change", text: "A window cut around the mask so a tool can work on it closely; what changed is put back into the whole picture." },
  { term: "view", section: "Making the area to change", text: "A flat picture looking into a panorama in one direction, like a camera. The outline on the panorama shows where it looks." },
  { term: "fill", section: "Painting", text: "A fill model paints over the masked area, inventing background that matches what's around it. Only the picture and the mask are sent to it." },
  { term: "repainted", section: "Painting", text: "The share of the picture the fill was allowed to change. Small is usual; a large share means the mask covered more than the object." },
  { term: "seam", section: "Painting", text: "Where the two ends of a 360° panorama meet. Healing it makes the wrap-around invisible." },
  { term: "band", section: "Painting", text: "The strip either side of a seam that a heal may change: wide where the surface is smooth, thin where it's detailed." },
  { term: "check", section: "Checking", text: "A judge compares an edit with the original and says whether it did what was asked, and nothing else." },
  { term: "judge", section: "Checking", text: "The model that looks at the pictures and the evidence and gives the verdict: held, not sure or failed." },
  { term: "use case", section: "Checking", text: "What kind of edit is being checked (a removal, a product shot, a seam…). It decides which questions the judge answers." },
  { term: "evidence", section: "Checking", text: "Pictures and numbers the tools measure before the judge looks, like where the edit changed things. The judge cites them; you can open them." },
  { term: "held / not sure / failed", section: "Checking", text: "Held: the judge is confident it's right. Not sure: it couldn't confirm. Failed: it found a problem." },
  { term: "measured", section: "Checking", text: "Numbers and pictures only. A measure never says pass or fail; the sentence says what the numbers show." },
  { term: "sure / fairly sure", section: "Checking", text: "How confident the judge is in one finding. A fairly sure finding on a question that matters can turn the whole check to \"not sure\"; the report shows which." },
  { term: "not checked", section: "Checking", text: "The edit was made but the judge couldn't look at it, for example because its key was refused. It isn't a verdict; you can check the same picture again without painting again." },
  { term: "attempt", section: "Checking", text: "One try at a task that checks itself: paint, then check. It tries again only while the check says the thing is still there." },
  { term: "change map", section: "Checking", text: "A grey picture of where two lined-up pictures differ in structure: bright is different. It doesn't see a change of colour alone." },
  { term: "continuity", section: "Measuring a seam", text: "How sharply the picture steps exactly at the seam line, compared with the row's usual step between neighbouring pixels. Around 1 is normal; big numbers mean a visible line." },
  { term: "tone step", section: "Measuring a seam", text: "The difference in brightness between the two sides of the seam, row by row. 0 means they match. Colour and hue steps sit under it." },
  { term: "edges", section: "Measuring a seam", text: "How much sharp detail there is inside the band compared with the rest of the row further out. Around 1 is normal; above 1, the band has edges the row doesn't." },
  { term: "texture", section: "Measuring a seam", text: "How busy the healed middle of the band is compared with the picture just beside the band. Around 1 matches; below 1 is smoother than its surroundings, above 1 is busier." },
  { term: "drift", section: "Measuring a seam", text: "How much the pixels changed from the before picture, in colour levels out of 255: in the healed middle, in the soft edge, and outside the band, where it should be 0." },
  { term: "× its usual", section: "Measuring a seam", text: "Each measure's size divided by its own reference on this picture: the 95th percentile of its sizes, or its largest when that is 0. Every measure shares one scale and spikes stand out. 1× is the reference, not a verdict; the raw numbers keep their sign." },
  { term: "spend", section: "Money and where pictures go", text: "What paid models have cost so far against your allowance. Every run says its cost before and after." },
  { term: "up to", section: "Money and where pictures go", text: "The most a run can cost. It stops before spending more; the usual cost is shown beside it." },
  { term: "where pictures go", section: "Money and where pictures go", text: "Which outside services may receive your pictures, and what of them. Nothing is sent to a service you haven't approved." },
  { term: "approved", section: "Money and where pictures go", text: "A service you allowed to receive certain things: your pictures, pictures whizbang made, your words, the judge's evidence. You can revoke it." },
  { term: "allowance", section: "Money and where pictures go", text: "The most this store may spend. A run starts only if its worst case fits in what's left." },
  { term: "counted", section: "Money and where pictures go", text: "Everything against the allowance since it was set: what is charged plus what is held." },
  { term: "charged / held / unresolved", section: "Money and where pictures go", text: "Charged: what settled calls cost, at the price their answer gave, or at their most when it gave none. Held: the rest of what is reserved: calls not settled yet, and runs a crashed process left, which stay held until the owner resets the allowance. Unresolved: calls that never answered, whether still waiting or already charged at their most, because what the service charged isn't known. It overlaps charged and held; it is not added to them." },
  { term: "report", section: "Keeping and sharing runs", text: "One run on one page: what was asked, the pictures, every step, what it cost and where pictures went. Export it as a file to read or send." },
  { term: "bundle", section: "Keeping and sharing runs", text: "A run, or a chain of runs, with its pictures in one file. Another store can import it and replay it. It never holds keys or paths." },
  { term: "chain", section: "Keeping and sharing runs", text: "Runs picked in the order they ran, where a later one used an earlier one's output. Replayed one step at a time, each waiting for you." },
  { term: "replay", section: "Keeping and sharing runs", text: "Running a finished run again and comparing. Offline answers every model call from what the run recorded: free. Live calls them again and may spend." },
  { term: "reproduced", section: "Keeping and sharing runs", text: "A replay made the same outputs as the run it came from." },
  { term: "compare", section: "Keeping and sharing runs", text: "Two runs of the same task side by side, with only what differs highlighted. It never says which is better." },
];

/** The term of this name, or none: a tooltip names a term that is here, or it is not shown. */
export function termOf(name: string): Term | undefined {
  return GLOSSARY.find((one) => one.term === name);
}

/**
 * The badge words, each in capitals as the design draws them: DONE (tools), MEASURED
 * (measures), HELD, NOT SURE and FAILED (checks), NOT CHECKED (a check that could not run),
 * ERROR, STOPPED BEFORE SENDING, RUNNING and CANCELLED.
 */
export const BADGES = ["DONE", "MEASURED", "HELD", "NOT SURE", "FAILED", "NOT CHECKED", "ERROR", "STOPPED BEFORE SENDING", "RUNNING", "CANCELLED"] as const;

/** The loop task's title (owner, 2026-12-07); the engine's title is renamed in the build (B0e). */
export const LOOP_TITLE = "Remove and check";

/** The name the page shows for a measure, by the name the code gives it. */
export const MEASURE_NAMES: Readonly<Record<string, string>> = {
  transition: "edges",
  texture_match: "texture",
  tone_step: "tone step",
};

/**
 * The rules of the words, which the page keeps:
 * - "whizbang" is always lower case, like the wordmark; a sentence is phrased so that it does
 *   not start with it.
 * - Measures never say pass or fail: their badge is MEASURED.
 * - The tone step is shown as dL, with dchroma and dhue under it.
 */
export const PRODUCT_NAME = "whizbang";

/**
 * The words of the shell and of the states every page has (plan mU, task B1c), as the
 * frames draw them: the top bar of every frame, the panels (v0.3 board, G), and D4's
 * lost connection and not connected. A sentence that holds a number is a function of it.
 */
export const COPY = {
  search: "Search",
  history: "History",
  more: "More",
  leftPanel: "Left panel",
  rightPanel: "Right panel",
  dragPanel: "Drag to resize · double-click to reset",
  spend: {
    of: (allowance: string) => `of ${allowance}`,
    atLeast: (amount: string) => `at least ${amount}`,
    none: "no allowance",
    uncounted: "more than can be counted",
    counted: "Counted",
    charged: "Charged",
    held: "Held",
    unresolved: "Unresolved",
    unresolvedNote: "beside, not added",
  },
  reach: {
    asking: "connecting",
    ready: "ready",
    offline: "not reachable",
    refused: "not connected",
    notReady: "not ready",
    store: (path: string) => `store ${path}`,
    version: (version: string) => `whizbang ${version}`,
  },
  offline: {
    said: (seconds: number) => `Can't reach whizbang on this Mac. Trying again in ${seconds} s. Runs already started keep going.`,
    trying: "Can't reach whizbang on this Mac. Trying again now. Runs already started keep going.",
    ask: ["is ", "whizbang play", " still running?"] as const,
    tryNow: "Try now",
  },
  notConnected: {
    title: "This page isn't connected to whizbang",
    said: "Open it from the link whizbang play printed in your terminal. If you closed that terminal, start it again:",
    command: "whizbang play",
    note: "Each start makes a new key, so a tab from an earlier start stops working. Nothing is lost: every run is kept in the store and listed in History.",
    details: "Details",
  },
  loadingSlow: "shown after 3 s",
  /** The marks and the words of a row's state that sit beside the badges (C1.0, 1). */
  marks: { draft: "DRAFT", unverified: "UNVERIFIED", experimental: "EXPERIMENTAL", approved: "APPROVED", keyWorks: "KEY WORKS", notApproved: "NOT APPROVED", noKey: "NO KEY" },
  infoTitle: (term: string) => `What "${term}" means`,
  /** Search's key as the top bar shows it: ⌘K on a Mac, Ctrl+K elsewhere. */
  searchKey: { mac: "⌘K", other: "Ctrl+K" },

  // The words of the v1.0 board's sections 2–5 and 7 (plan mU, task B1c-2), as the board
  // and the pages it came from (D2.3, D2.4, D3.1, D3.3, D3.4, D3.5, D3.5b, D3.6, D3.8,
  // D3b.1, D3b.3, D4.05) draw them.
  /** How sure the judge is of one finding, after its verdict: "HELD · SURE". */
  sure: { sure: "SURE", fairly: "FAIRLY" },
  runRow: { copyCommand: "Copy command", free: "free" },
  panel: { tasks: (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`, tools: (count: number) => `${count} ${count === 1 ? "tool" : "tools"}`, toolsTitle: "Tools", singleSteps: "single steps" },
  example: {
    open: "Open ›",
    replace: (task: string) => `You have an unrun ${task} draft. Replace it with this example?`,
    replaceDraft: "Replace draft",
    openDraft: "Open my draft",
  },
  bundle: { written: "written here", replay: "Replay offline", show: "Show in Finder" },
  drop: { title: "Drop a bundle anywhere on this page", said: "A .whizbang-bundle file. You see what it holds before anything is imported.", choose: "Choose a file…" },
  /** The four classes of data a recipient may receive (SPEC.md section 10, "Egress"), by the names a config gives them. */
  classes: {
    source_images: { name: "your pictures", title: "Your pictures", said: "the ones you give a task" },
    derived_images: { name: "pictures whizbang made", title: "Pictures whizbang made", said: "results, crops, masks" },
    prompts: { name: "your words", title: "Your words", said: "what to remove, briefs" },
    evidence: { name: "the judge's evidence", title: "The judge's evidence", said: "the views and measures it asks for" },
  },
  recipients: {
    title: "Where pictures go",
    said: "Nothing is sent to a place you haven't approved: a run that would is stopped before it sends. Approvals are saved to the config.",
    heads: { recipient: "RECIPIENT", address: "ADDRESS", receives: "MAY RECEIVE", usedBy: "USED BY", status: "STATUS" },
    would: (classes: string) => `would receive ${classes}`,
    anywhere: "Anywhere else",
    nothing: "nothing is sent",
    none: "—",
    revoke: "Revoke",
    approve: "Approve…",
  },
  approve: {
    title: (recipient: string) => `Send pictures to ${recipient}?`,
    address: "Address",
    usedBy: "Used by",
    receives: "IT MAY RECEIVE",
    savedTo: (file: string) => `saved to ${file}`,
    notNow: "Not now",
    approve: (recipient: string) => `Approve ${recipient}`,
  },
  dock: {
    fits: "RUN DOCK · FITS",
    over: "RUN DOCK · OVER WHAT'S LEFT",
    atMost: "At most",
    sends: "Sends",
    leftAfter: "Left after",
    left: "Left",
    of: (left: string, allowance: string) => `${left} of ${allowance}`,
    short: (left: string, by: string) => `${left} · short by ${by}`,
    run: (most: string) => `Run · up to ${most}`,
    usually: (last: string) => `It usually costs far less (the last one was ${last}), but a run is only started when its worst case fits.`,
    fewer: (attempts: number) => `Make it ${attempts} ${attempts === 1 ? "attempt" : "attempts"}`,
    change: "Change the allowance",
  },
  findings: "WHAT THE JUDGE FOUND",
  went: { title: "WHERE PICTURES WENT", here: "Stayed on this Mac", approved: "approved recipient" },
  exportMenu: {
    page: { title: "This page, as one file", said: "HTML with the pictures inside. To read or send; it can't be run again." },
    bundle: { title: "The run, as a bundle", said: "Its record, steps and pictures. Another store can import it and replay it." },
  },
  attempts: { title: "ATTEMPTS", of: (shown: number, asked: number) => `${shown} of ${asked}` },
  replay: { reproduced: "Reproduced", refused: "Can't replay offline", before: "said before it starts" },
  quit: {
    title: "IF YOU QUIT NOW",
    run: "The run",
    ends: "ends as cancelled, kept in History",
    charged: "Charged",
    asked: "Asked, no answer yet",
    held: (most: string) => `up to ${most} · held; charged at its most if it never answers`,
    drafts: "Drafts and results",
    kept: "kept; they're here when you start again",
  },

  // The words of the board's section 8, the components kept where they were approved (plan
  // mU, task B1c-3): the v0.3 board, and frames D1.1b, D1.2, D1.3, D2.1, 05a and 05b.
  kitMenu: { label: "Kits", current: "current", home: "Home" },
  /** The status set: one shape and one word per outcome of a check. */
  checks: { held: "Held", "not-sure": "Not sure", failed: "Failed" },
  intro: { useFor: "Use it for", notFor: "Not for", limit: "Limit", about: "About this task" },
  step: { didntRun: (number: number, name: string) => `${number} · ${name} didn't run` },
  draw: {
    palette: "Draw",
    tools: {
      box: { name: "Box", key: "B" },
      shape: { name: "Shape", key: "P" },
      brush: { name: "Brush", key: "S" },
      line: { name: "Line", key: "L" },
      point: { name: "Point", key: "." },
      move: { name: "Move", key: "space" },
    },
    drawn: "drawn on the picture",
    required: "required",
    box: (width: number, height: number) => `Box · ${width} × ${height}`,
    from: (left: number, top: number) => `from ${left}, ${top}`,
    edit: "Edit",
    clear: "Clear",
    empty: "Drag a box on the picture, or press B",
    editBox: "Edit box",
    edges: { left: "Left", top: "Top", width: "Width", height: "Height" },
    pixels: (width: number, height: number) => `Pixels on the ${width} × ${height} picture. The box moves as you type.`,
    clipped: "Clipped",
    trimmed: (width: number, height: number) => `Your box ran past the picture's edge; it was trimmed to ${width} × ${height}.`,
    chip: (width: number, height: number) => `Box ${width} × ${height}`,
    show: "· show on canvas",
  },
  evidence: {
    top: "row 0 (top)",
    threshold: (value: string) => `threshold ${value}`,
    row: (row: number) => `row ${row}`,
    worst: "Worst spots",
    size: { fine: "FINE", large: "LARGE" },
    blindSpot: "Blind spot",
    showOnChart: "SHOW ON THE CHART",
    typicalWorst: "typical · worst",
    noChart: "no chart",
  },
  canvas: {
    views: "View",
    zoom: "Zoom",
    size: (width: number, height: number, percent: number) => `${width} × ${height} · ${percent}%`,
    out: "Zoom out",
    in: "Zoom in",
    fit: "fit",
    layers: "Layers",
    empty: "nothing in this layer",
  },
  found: { esc: "esc", tasks: "Tasks", pictures: "Pictures", examples: "Examples", tools: "Tools" },
  sendTo: { label: "Send to", suggested: "SUGGESTED NEXT", save: "Save to pictures", copy: "Copy as command", download: "Download" },
  maskKey: { mask: "the mask", before: "its edge before", added: "added · or soft edge", taken: "taken away", "kept-out": "kept out" },
  foundThings: {
    keep: "Keep",
    all: "all",
    none: "none",
    figures: (sure: string, share: string) => `sure ${sure} · ${share}`,
    note: "Tick as many as you like. On the picture, click one to add or drop it, or drag a box to add every one inside it.",
  },
  useIt: {
    label: "Use it",
    whizbang: "In whizbang",
    app: "In your app",
    find: "Find a task or tool",
    all: "All",
    tasks: "Tasks",
    tools: "Tools",
    suggested: "Suggested",
    ready: "ready",
    language: "Language",
    guide: "Engine API guide",
    copy: "Copy code",
  },

  // The words of Home, a kit's page and search (plan mU, task B6), as frames D3.1, D3.2,
  // D6.1 and D4.01's empty examples draw them; and D6.2's sent draft's first line.
  home: {
    title: "Home",
    line: "Edit pictures and check the result, with models on your Mac or in the cloud.",
    promise: "cost shown before every run · every run recorded · any run copies as a command",
    steps: [
      { n: "01", title: "Pick a kit", line: "each kit is a set of tasks" },
      { n: "02", title: "Give it a picture", line: "say or draw what you want" },
      { n: "03", title: "Send it on", line: "check · fix · copy command" },
    ],
    crew: "The whizbang crew at their machine",
    continue: "Continue",
    nothingGoing: "Nothing is running and there are no drafts. A run you start shows here until it ends.",
    stopping: "stopping",
    noKits: "This build lists no kits yet.",
    more: (count: number, names: string) => `+${count} ${count === 1 ? "task" : "tasks"}: ${names} ›`,
    openKit: (kit: string) => `All of ${kit} ›`,
    uses: (kit: string) => `uses ${kit}`,
  },
  library: {
    title: "Pictures",
    inStore: (count: number) => `${count} in this store`,
    which: "Which pictures",
    all: "All",
    named: "Named",
    inputs: "Inputs of runs",
    imported: "Imported",
    runs: (count: number) => (count === 1 ? "1 run" : `${count} runs`),
    notRun: "imported · not run yet",
    importedOnly: "imported",
    empty: "No pictures yet. A picture a run is given, or one imported, is kept in the store and shows here, whatever gave it.",
    failed: (why: string) => `The pictures could not be listed: ${why}`,
    more: "Show more",
    shown: (shown: number, of: number) => `${shown} of ${of} shown`,
    import: "+ Import",
  },
  picked: {
    region: (name: string) => `Start a task with ${name}`,
    unknown: "A picture picked",
    looking: "Looking for the picture in the store…",
    missing: "The store holds no picture of that identity as an input of a run or an import, so no task can start with it.",
    start: "Start a task with this picture:",
    none: "No task of this build takes a picture.",
    as: (kit: string, label: string) => `${kit} · as its ${label.toLowerCase()}`,
    replacing: (task: string) => `This replaces the draft of ${task} you have not run yet.`,
    replace: "Replace it",
    openDraft: "Open my draft",
    close: "Close",
    noName: "No name given",
    first: (when: string) => `First used ${when}`,
    notRun: "Imported, not run yet",
    runs: (count: number) => (count === 1 ? "INPUT OF 1 RUN" : `INPUT OF ${count} RUNS`),
    runsLabel: "Runs that took it",
  },
  kitPage: {
    line: "Pick a recipe to start. Each one runs several tools in order and shows you every step.",
    counts: (tasks: number, tools: number, examples: number) =>
      `${tasks} ${tasks === 1 ? "task" : "tasks"} · ${tools} ${tools === 1 ? "tool" : "tools"} · ${examples} ${examples === 1 ? "example" : "examples"}`,
    runs: (kit: string) => `Runs in ${kit} ›`,
    recipes: "Start with a recipe",
    recipesNote: "opens a draft · nothing runs until you press Run",
    loop: "LOOP",
    usesKit: (kit: string) => `USES ${kit.toUpperCase()}`,
    steps: (count: number) => `${count} ${count === 1 ? "STEP" : "STEPS"}`,
    start: "Start ›",
    uses: "uses",
    examples: "Try an example",
    examplesNote: "opens filled in, as a draft",
    examplesPlace: (kit: string) => `EXAMPLES · ${kit.toUpperCase()} TASKS`,
    noExamples: (kit: string) => `No ${kit} examples yet`,
    noExamplesSaid: "Save one from any result: ⋯ › Save as an example.",
    noTasks: "This kit has no tasks in this build.",
    unknown: (kit: string) => `This build has no kit named ${kit}.`,
  },
  searchPage: {
    label: "Search tools, tasks, examples and pictures",
    found: "Found",
    lanes: {
      tools: { title: "Tools", aside: "one small operation" },
      tasks: { title: "Tasks", aside: "plain words, runs a recipe" },
      examples: { title: "Examples", aside: "opens as a draft" },
      pictures: { title: "Pictures", aside: "opens on Home, to start a task with" },
    },
    none: (lane: "tools" | "tasks" | "examples" | "pictures", query: string) => {
      const kind = { tools: "tool", tasks: "task", examples: "example", pictures: "picture's name" }[lane];
      return query.trim() ? `No ${kind} has "${query.trim()}" in it` : `No ${lane === "pictures" ? "picture" : kind} yet`;
    },
    move: "↑↓ move",
    open: "↵ open",
    order: "always in this order: tools, tasks, examples, pictures",
  },
  sentFrom: {
    from: (task: string, when: string) => `From ${task} · ${when}`,
    back: "‹ Back to the run",
  },
  sendToNone: "No task takes this result.",

  // The words of the task form (plan mU, task B2a): frame 01's form and run dock, D1.9's
  // checking forms, D4.05's cost review and D4.06's not ready.
  form: {
    readiness: {
      ready: "READY",
      noKey: "NO KEY",
      notApproved: "NOT APPROVED",
      get: (size?: number) => (size === undefined ? "GET" : `GET · ${bytes(size)}`),
      update: (size?: number) => (size === undefined ? "UPDATE" : `UPDATE · ${bytes(size)}`),
      damaged: "DAMAGED",
      checking: "CHECKING",
      notReady: "NOT READY",
    },
    error: {
      needed: "Give a value.",
      number: "A number.",
      whole: "A whole number.",
      least: (min: number) => `At least ${min}.`,
      most: (max: number) => `At most ${max}.`,
    },
    give: (labels: string) => `Give ${labels}.`,
    checking: "Checking…",
    uploading: "Uploading…",
    notPrepared: "The call could not be prepared.",
    refused: "The host refused this call.",
    cannot: "This call cannot run now.",
    prepareAgain: "Try again",
    stale: (said: string) => `${said} Nothing ran. The call is being prepared again with the values shown: look at the plan and press Run once more.`,
    bought: (capability: string, requests: number) => (capability === "fill" ? `${requests} ${requests === 1 ? "fill" : "fills"}` : `${requests} ${capability} ${requests === 1 ? "call" : "calls"}`),
    kind: { edit: "edit", check: "check", tool: "tool" },
    run: "Run",
    runKey: (mac: boolean) => (mac ? "⌘↵" : "Ctrl+↵"),
    notReadyRun: (needs: string) => `Not ready: ${needs}. See above.`,
    optional: "optional",
    keepOutHere: (count: number) => (count === 0 ? "▾" : `${count} here ▾`),
    stop: { label: "Stop before filling", said: "Just make the mask, to check it first." },
    picture: {
      choose: "Choose a picture…",
      drop: "or drop one here. PNG or JPEG.",
      remove: "Remove",
      add: "Add a picture…",
      chooseFor: (field: string) => `Choose a picture for ${field}`,
      count: (given: number, most: number) => `${given} of ${most}`,
      notPicture: "Only a PNG or a JPEG can be given here.",
      size: (width: number, height: number) => `${width} × ${height}`,
    },
    artifact: { empty: "Given from the library or an earlier run", clear: "Clear" },
    canvas: { title: "Drop a picture to start", said: "or choose one in the form. PNG or JPEG." },
    plan: {
      title: "Plan",
      free: "free",
      local: (requests: number) => `${requests} req · free`,
      paid: (requests: number, each: string) => `${requests} × ${requests > 1 ? "≤ " : ""}${each}`,
      notReady: "not ready",
      attempts: "Attempts",
      attemptWords: (asked: number, allowed: number, ready: boolean) => (!ready ? `${asked} asked` : allowed >= asked ? `${asked}` : `${allowed} of the ${asked} asked`),
      upTo: "Up to",
      none: "—",
    },
    notReady: {
      place: (task: string) => `FORM · ${task}`,
      title: (choice: string) => `${choice} isn't ready`,
      approve: "Approve…",
      models: "Models",
    },
    draft: { kept: (when: string) => `Kept ${when}`, startOver: "Start over" },
    checkingForm: {
      useCase: "Use case",
      general: "general · any pictures",
      candidate: "Edited picture",
      source: "Source picture",
      references: "References",
      brief: "What should be true",
      pictures: "Pictures",
      first: "Measure first",
      details: { align: "Align the pair", change_map: "Change map", edge_similarity: "Edges", tiles: "Tiles of the picture" } as Record<string, string>,
    },
    unknownTask: (task: string) => `This build has no task named ${task}.`,
  },

  // The words of picking inputs (plan mU, task B2b): D6.2's picture field, import, library
  // picker, list field, earlier run's output and sent draft; D1.3's places; carry's crop.
  inputs: {
    dropHere: "Drop a picture here",
    fromLibrary: "pick from the library",
    importFile: "import a file",
    change: "Change",
    sized: (width: number, height: number, projection?: string) => `${width} × ${height}${projection === "equirectangular" ? " · 360°" : projection === "flat" ? " · flat" : ""}`,
    unnamed: "a picture with no name",
    fromRun: "from the run",
    ask: {
      tag: "JUST DROPPED · 2:1",
      title: (name: string, width: number, height: number) => `${name} is ${width} × ${height}, twice as wide as tall`,
      said: "Is it a 360° panorama? Tools that cut, view or heal a seam need to know.",
      panorama: "A 360° panorama",
      flat: "A flat picture",
    },
    over: (name: string, width: number, height: number) =>
      `${name} is ${width} × ${height}, ${Math.round((width * height) / 1_000_000)} million pixels. The most whizbang takes is 50 million. Make it smaller first, then give it again.`,
    library: {
      title: (label: string) => `Pick the ${label}`,
      count: (count: number) => (count === 1 ? "1 picture" : `${count} pictures`),
      find: "Find by name",
      close: "Close",
      inField: (label: string) => `in ${label}`,
      more: "More pictures",
      empty: "No pictures in this store yet. Drop one on the field to start.",
      failed: (why: string) => `The library could not be read: ${why}`,
    },
    list: {
      count: (given: number, min: number, max: number | null) => (max === null ? `${given} · at least ${min}` : min === max ? `${given} of ${max}` : `${given} of ${min} to ${max}`),
      up: (name: string) => `Move ${name} up`,
      down: (name: string) => `Move ${name} down`,
      remove: (name: string) => `Remove ${name}`,
      add: "+ Add a picture",
      addSaid: " · drop, or from the library",
      short: (need: number, label: string) => `Add at least ${need} more to ${label}.`,
    },
    binding: {
      head: (label: string) => `${label} · from an earlier run`,
      only: (type: string, count: number) => `${type} only · ${count}`,
      given: "given to this draft",
      none: (type: string) => `No earlier run made a ${type} yet.`,
      failed: (type: string, why: string) => `Earlier ${type} outputs could not be read: ${why}`,
      more: "More",
      picked: (count: number) => `${count} picked`,
      takes: (min: number, max: number | null, type: string) => `Takes ${max === null ? `${min} or more` : min === max ? `${min}` : `${min} to ${max}`} ${type}s, in the order picked. Press one again to drop it.`,
      dropMask: "Or drop a grey mask file here, the size of the picture.",
      drawNew: "Or draw a new one on the picture.",
      dropping: "Keeping the mask…",
      noPicture: "Give the picture first: a dropped mask lies on it.",
    },
    place: {
      box: (width: number, height: number, left: number, top: number) => `a box ${width} × ${height} from ${left}, ${top}`,
      stroke: (points: number) => `a stroke of ${points} points`,
      line: (points: number) => `a line of ${points} points`,
      empty: (tools: string) => `Draw ${tools} on the picture.`,
      placing: "Keeping the place…",
      clickOrDrag: "Click the picture for a point, or drag a box.",
    },
    kept: (names: string) => `Kept from the call this draft was made from, which no field here shows, and sent as it was: ${names}. A run from a step is let go of when you change a picture or an input; settings stay.`,
    job: "The check's job is the one recorded, requirements and all, until you change its brief.",
    crop: {
      label: "Where the crop sits",
      read: (left: number, top: number) => `Read from the run that cut it: from ${left}, ${top}.`,
      dragged: (left: number, top: number) => `From ${left}, ${top}: drag the outline on the picture to move it.`,
      ask: "Drag the crop's outline into place on the picture.",
      needs: "Give the crop and the picture it was cut from.",
      run: "Place the crop on the picture.",
    },
    canvas: { mask: "The mask this draft is given, over its picture." },
  },
} as const;
