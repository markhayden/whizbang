// The gallery (plan mU, task B1c; the design file's "Components · dark · v1.0 · frozen"):
// every component of the shell and of the states every page has, in each of its states,
// from fixture objects, the board's sections 2–5 and 7 (./Board.tsx, task B1c-2) and its
// section 8 (./Kept.tsx, task B1c-3). The
// headings and the samples are the Components page's own; the
// samples' words are the frames' examples, not the app's copy.
import type { ComponentChildren } from "preact";
import { Badge, BADGE_KINDS } from "../components/Badge";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { ErrorCallout } from "../components/ErrorCallout";
import { InfoTip } from "../components/InfoTip";
import { LoadingRows } from "../components/LoadingRows";
import { NotConnected } from "../components/NotConnected";
import { NotReady } from "../components/NotReady";
import { OfflineBand } from "../components/OfflineBand";
import { PanelToggles } from "../components/PanelToggles";
import { SpendMeter } from "../components/SpendMeter";
import { StatusBar } from "../components/StatusBar";
import { TopBar } from "../components/TopBar";
import { Where } from "../components/Where";
import type { PageView } from "../pages/route-registry";
import { meterOf, type SpendAnswer } from "../shell/money";
import { BoardSections, ReportSection } from "./Board";
import { KeptSections } from "./Kept";

const sum = (usd: number) => ({ usd });

/** The books as the frames show them, and the meter's other states. */
export const SPEND: Record<string, SpendAnswer> = {
  exact: { epoch: 1, allowance: 100, counted: { exactly: true, sum: sum(0.37) }, charged: sum(0.33), held: sum(0.04), unresolved: sum(0), left: 99.63 },
  atLeast: { epoch: 1, allowance: 100, counted: { exactly: false, sum: sum(0.37) }, charged: sum(0.33), held: sum(0.04), unresolved: sum(0.007), left: 99.63 },
  none: { epoch: 0, allowance: null, counted: { exactly: true, sum: sum(0) }, charged: sum(0), held: sum(0), unresolved: sum(0), left: 0 },
  over: { epoch: 2, allowance: 10, counted: { exactly: true, sum: sum(10) }, charged: sum(9.6), held: sum(0.4), unresolved: sum(0.4), left: 0 },
};

function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="gallery__section">
      <h2 class="gallery__caption">{title}</h2>
      {children}
    </section>
  );
}

const noop = () => {};

export function Gallery() {
  return (
    <div class="gallery">
      <header class="gallery__head">
        <div>
          <h1 class="gallery__title">Components · v1.0</h1>
          <p class="gallery__lead">
            Frozen with the design freeze. v0.3's set plus everything D1–D4 added, each cloned from the approved frame it came from. A change after this is a design change: frame first, then code. Tooltip words come only from the
            glossary (v2).
          </p>
        </div>
        <span class="gallery__version">v1.0 · 2026-12-07</span>
      </header>

      <Section title="1 · STATUS BADGES · one colour per meaning; verdict colours only from checks">
        <div class="gallery__row">
          {BADGE_KINDS.map((kind) => (
            <Badge kind={kind} key={kind} />
          ))}
          <Badge kind="running" progress={0.4} />
        </div>
      </Section>

      <Section title="G · TOP BAR · 5 controls: kit ▸ task, Search ⌘K (opens the palette), History, spend meter (opens Models & spend), ⋯ (Models, Bundles, Settings, Quit)">
        <div class="gallery__stack">
          <div class="gallery__frame">
            <TopBar
              homeHref="#/components"
              where={<Where kit={{ name: "Rascal", tone: "copper" }} task="Remove at a place" />}
              links={[{ label: "History", href: "#/components" }]}
              meter={meterOf(SPEND.exact!)}
              meterHref="#/components"
              menu={[]}
              mac
            />
          </div>
          <div class="gallery__frame">
            <TopBar
              homeHref="#/components"
              where={<Where kit={{ name: "Squint", tone: "volt" }} task="Check an edit" />}
              links={[{ label: "History", href: "#/components" }]}
              toggles={<PanelToggles left={false} right={false} onLeft={noop} onRight={noop} />}
              meter={meterOf(SPEND.atLeast!)}
              meterHref="#/components"
              menu={[]}
              mac
            />
          </div>
          <div class="gallery__row">
            <SpendMeter meter={meterOf(SPEND.exact!)} href="#/components" />
            <SpendMeter meter={meterOf(SPEND.atLeast!)} href="#/components" />
            <SpendMeter meter={meterOf(SPEND.none!)} href="#/components" />
            <SpendMeter meter={meterOf(SPEND.over!)} href="#/components" />
            <SpendMeter meter={null} />
            <Where kit={{ name: "Pixel", tone: "unsure" }} />
          </div>
        </div>
      </Section>

      <Section title="G · PANELS · toggles in the top bar ([ left, ] right, ⌘\ both); drag a panel's edge to resize, below its minimum it snaps to a 44px rail; width and state remembered">
        <div class="gallery__row">
          <PanelToggles left right onLeft={noop} onRight={noop} />
          <PanelToggles left={false} right onLeft={noop} onRight={noop} />
          <PanelToggles left={false} right={false} onLeft={noop} onRight={noop} />
        </div>
      </Section>

      <Section title="STANDARD CONTROLS · E · INFO · an (i) beside any term a newcomer won't know; hover or click opens a plain-words card with one link">
        <div class="gallery__row">
          <Button kind="main">Remove it</Button>
          <Button kind="second">Models</Button>
          <Button kind="main" disabled>
            Remove it
          </Button>
          <Button kind="square" label="More">
            ⋯
          </Button>
        </div>
        <div class="gallery__row gallery__row--top">
          <span class="gallery__label">
            Fill with <InfoTip term="fill" />
          </span>
          <span class="gallery__label gallery__label--tall">
            Fill with <InfoTip term="fill" open link={{ label: "Compare fill models", href: "#/components" }} />
          </span>
        </div>
      </Section>

      <BoardSections />

      <Section title="6 · STATES · error with action, lost connection band, not ready, empty, skeleton rows (D4)">
        <div class="gallery__stack">
          <ErrorCallout
            facts="labels · 2.7 s · nothing spent"
            said="“lounge chair” isn't one of the 150 things this labeller knows, so nothing was found."
            hint="Close ones it knows: chair, armchair, swivel chair"
            details="unknown class: lounge chair"
            action={<Button kind="main">Pick from its list</Button>}
          />
          <ErrorCallout
            kind="stopped"
            facts="fill · nothing sent, nothing spent"
            said="The fill would send your picture to fal, and fal isn't approved to receive pictures."
            hint="“recipient is not approved for the classes of data”"
            details="recipient is not approved for the classes of data"
            action={<Button kind="main">Approve fal…</Button>}
          />
          <OfflineBand seconds={4} onTry={noop} />
          <div class="gallery__row gallery__row--top">
            <NotReady
              place="FORM · labels"
              title="labels needs a labeller, and this setup has none"
              said="EoMT · ADE20K is installed on this Mac (1.2 GB) but isn't in your config. Adding it is free and keeps pictures here."
              actions={
                <>
                  <Button kind="main">Add EoMT to the config</Button>
                  <Button kind="second">Models</Button>
                </>
              }
            />
            <NotReady
              place="FORM · segment · downloading"
              title="SAM 3 isn't on this Mac yet"
              progress={{ share: 0.62, said: "2.0 of 3.2 GB · about 1 min left" }}
              said="You can fill in the form now. Run turns on when the download ends."
              actions={<Button kind="second">Cancel download</Button>}
            />
          </div>
          <div class="gallery__row gallery__row--top">
            <EmptyState place="HISTORY" title="No runs yet" said="Every run you start, here or from the command line, is listed here and kept." action={{ label: "Pick a kit ›", href: "#/components" }} />
            <EmptyState place="HOME · CONTINUE" said="Nothing is running and there are no drafts. A run you start shows here until it ends." />
            <LoadingRows now doing="Reading the store · 276 runs" />
          </div>
        </div>
      </Section>

      <ReportSection />

      <KeptSections />

      <Section title="D4 · 07 · NOT CONNECTED · STATUS BAR (D3.1)">
        <div class="gallery__stack">
          <div class="gallery__frame gallery__frame--page">
            <NotConnected details="This page's key is not the host's: it is from an earlier launch, or missing. Run whizbang play again, which opens the page with a new one." />
          </div>
          <div class="gallery__frame">
            <StatusBar reach="ready" store="whizbang-try/store" version="0.1.0" backends={[{ name: "bria", ready: true }, { name: "haiku", ready: true }, { name: "sam3", ready: false }]} />
          </div>
        </div>
      </Section>
    </div>
  );
}

/** The shell of three columns with fixture panels (`#/components/shell`), as frame 04 lays them out. */
export function ShellSample(): PageView {
  const block = (title: string, lines: string[]) => (
    <div class="gallery__panel">
      <h2 class="gallery__panel-title">{title}</h2>
      {lines.map((line) => (
        <p class="gallery__panel-line" key={line}>
          {line}
        </p>
      ))}
    </div>
  );
  return {
    where: { kit: { name: "Rascal", tone: "copper" }, task: "Remove at a place" },
    left: { title: "Remove at a place", content: block("Remove at a place", ["Picture", "Where", "Fill with"]), rail: <span class="gallery__rail-title">Remove at a place</span> },
    main: <div class="gallery__canvas" data-column="main" />,
    right: { title: "What was done", content: block("What was done", ["Steps", "Cost", "Where pictures went"]), rail: <span class="gallery__rail-title">What was done</span> },
  };
}
