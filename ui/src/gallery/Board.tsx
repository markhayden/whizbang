// The v1.0 board's sections 2–5 and 7 in the gallery (plan mU, task B1c-2): the answer bar,
// the list rows and panels, examples and bundles, where pictures go and the run dock's cost,
// and the report's, replay's and Quit's parts, each in the states the board draws, from
// fixture objects. The headings and the samples are the board's own; the samples' words are
// the frames' examples, not the app's copy.
import type { ComponentChildren } from "preact";
import { AnswerBar } from "../components/AnswerBar";
import { ApproveDialog } from "../components/ApproveDialog";
import { AttemptsPanel } from "../components/AttemptsPanel";
import { BundleRow } from "../components/BundleRow";
import { Button } from "../components/Button";
import { DropZone } from "../components/DropZone";
import { ExampleCard } from "../components/ExampleCard";
import { ExportMenu } from "../components/ExportMenu";
import { Findings, type Finding } from "../components/Findings";
import { InfoTip } from "../components/InfoTip";
import { ListPanel } from "../components/ListPanel";
import { PicturesWent } from "../components/PicturesWent";
import { QuitAccounting } from "../components/QuitAccounting";
import { Recipients, type Recipient } from "../components/Recipients";
import { ReplayResult } from "../components/ReplayResult";
import { RunDockCost } from "../components/RunDockCost";
import { RunRow } from "../components/RunRow";

function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="gallery__section">
      <h2 class="gallery__caption">{title}</h2>
      {children}
    </section>
  );
}

const noop = () => {};

/** Where pictures go, as D3.5 draws it. */
export const RECIPIENTS: Recipient[] = [
  { name: "fal", address: "https://fal.run", classes: ["source_images", "derived_images"], usedBy: "fill (Bria eraser)", approved: true },
  { name: "Anthropic", address: "https://api.anthropic.com", classes: ["source_images", "derived_images", "prompts", "evidence"], usedBy: "every check (Claude Haiku)", approved: true },
  { name: "Google", address: "https://generativelanguage.googleapis.com", classes: ["source_images", "prompts", "evidence"], usedBy: "judge “gemini” in the config", approved: false },
];

/** What the judge found, as D3.4 draws it. */
export const FINDINGS: Finding[] = [
  { verdict: "held", sure: "sure", said: "The bicycle is no longer visible." },
  { verdict: "held", sure: "fairly", said: "Nothing else changed.", quote: "Outside the former bicycle area the picture appears unchanged." },
  { verdict: "held", sure: "fairly", said: "The fill looks like its surroundings.", quote: "Brick courses continue, the plinth is continuous. Slight softening on the plinth and ground is minor." },
];

const KIT_ROWS = [
  { label: "Remove what you name", aside: "image + words → image", href: "#/components" },
  { label: "Remove and check · uses Squint", aside: "image + words → image", href: "#/components/1" },
  { label: "Repair a scratch", aside: "image + stroke → image", href: "#/components/2" },
  { label: "Repair a spot", aside: "image + place → image", href: "#/components/3" },
];

const TOOL_ROWS = [
  { label: "Making and shaping masks", aside: "10", href: "#/components" },
  { label: "Geometry and views", aside: "7", href: "#/components/1" },
  { label: "Measuring", aside: "6", href: "#/components/2" },
  { label: "Painting", aside: "4", href: "#/components/3" },
];

/** Sections 2 to 5 of the board. */
export function BoardSections() {
  return (
    <>
      <Section title="2 · ANSWER BAR · badge, time and cost, one sentence, the main button for that outcome (from D2.3 and D2.4)">
        <div class="gallery__stack gallery__stack--answer">
          <AnswerBar
            outcome="not-checked"
            facts="68 s · $0.04 · just now"
            said="Removed the bicycle, but it isn't checked: the judge's key was refused, so attempts 2 and 3 didn't run."
            actions={
              <>
                <Button kind="main">Check this attempt</Button>
                <Button>Use it ▾</Button>
                <Button kind="square" label="More">
                  ⋯
                </Button>
              </>
            }
          />
          <AnswerBar
            outcome="not-sure"
            facts="61 s · $0.04 · just now"
            said="Removed the bicycle. The judge is sure it's gone, but only fairly sure nothing else changed and the fill blends in."
            actions={
              <>
                <Button kind="main">Use it ▾</Button>
                <Button>Check again</Button>
                <Button kind="square" label="More">
                  ⋯
                </Button>
              </>
            }
          />
        </div>
      </Section>

      <Section title="3 · LIST ROWS AND PANELS · run row (rest, hover with Copy command), kit panel, tools panel (D3.1, D3.3)">
        <div class="runs">
          <RunRow task="Remove and check" tone="copper" asked="bicycle · brick-house-original" outcome="not-sure" said="removed; sure it's gone · 1 of 3 attempts" ms={60200} cost={0.043} when="just now" href="#/components" selected />
          <RunRow task="Remove and check" tone="copper" asked="bicycle · brick-house-original" outcome="not-checked" said="removed; the judge's key was refused" ms={67900} cost={0.04} when="2h ago" href="#/components/1" />
        </div>
        <div class="gallery__row gallery__row--top gallery__row--panels">
          <ListPanel title="Rascal" line="edit pictures" count="8 tasks" tone="copper" rows={KIT_ROWS} more={{ label: "+4 tasks: at a place, a rectangle, a seam, protect ›", href: "#/components" }} />
          <ListPanel title="Tools" line="single steps" count="35 tools" rows={TOOL_ROWS} more={{ label: "+ places, finding things, seam bands ›", href: "#/components" }} />
        </div>
      </Section>

      <Section title="4 · EXAMPLE CARD (rest, replace-draft confirm) · BUNDLE ROW · DROP ZONE (D3b.1, D3.6)">
        <div class="gallery__row gallery__row--top">
          <ExampleCard name="change_map · added" line="change_map · 2 pictures" />
          <ExampleCard name="change_map · added" line="change_map · 2 pictures" asking="change_map" />
          <div class="gallery__stack gallery__stack--bundles">
            <BundleRow name="seam-courtyard.whizbang-bundle" line="Heal a panorama seam · 1 run, 8 steps · 13 files · 42.4 MB · nothing withheld" from="written here" when="just now" />
            <DropZone onFiles={noop} />
          </div>
        </div>
      </Section>

      <Section title="5 · WHERE PICTURES GO (table, approve dialog) · RUN DOCK COST (fits, over what's left) (D3.5, D3.5b, D4)">
        <Recipients recipients={RECIPIENTS} />
        <div class="gallery__row gallery__row--top">
          <ApproveDialog
            recipient="Google"
            said="The judge “gemini” in your config runs at Google. Approving lets whizbang send it what a check needs. Nothing goes there until you approve."
            address="https://generativelanguage.googleapis.com"
            usedBy="checks, when the judge is gemini"
            classes={[
              { name: "source_images", on: true },
              { name: "derived_images", on: true },
              { name: "prompts", on: true },
              { name: "evidence", on: true },
            ]}
            note="A check needs all four. Untick one and checks with gemini will stop before sending."
            file="session.toml"
          />
          <div class="gallery__stack gallery__stack--dock">
            <RunDockCost atMost={0.04} what="1 fill" sends="picture + mask to fal" left={99.63} allowance={100} />
            <RunDockCost atMost={0.46} what="3 fills, 48 judge calls" left={0.42} allowance={100} last={0.043} fewer={1} />
          </div>
        </div>
      </Section>
    </>
  );
}

/** Section 7 of the board. */
export function ReportSection() {
  return (
    <Section title="7 · JUDGE FINDINGS · WHERE PICTURES WENT · EXPORT MENU · ATTEMPTS PANEL · REPLAY REPORT · QUIT ACCOUNTING (D3.4, D2.4, D3.8, D3b.3)">
      <div class="gallery__row gallery__row--top gallery__row--report">
        <div class="gallery__column">
          <Findings findings={FINDINGS} />
        </div>
        <div class="gallery__column gallery__column--grow">
          <PicturesWent
            places={[
              { tools: "find, shape", what: "SAM 3 and the mask tools" },
              { recipient: "fal", tools: "fill", what: "the picture and the mask" },
              { recipient: "Anthropic", tools: "check", what: "both pictures, the words, the judge's views" },
            ]}
          />
        </div>
        <ExportMenu onPick={noop} />
      </div>
      <div class="gallery__row gallery__row--top gallery__row--report">
        <AttemptsPanel
          ran={1}
          asked={3}
          lines={[
            { title: "Attempt 1 · kept", said: "not sure · 4 runs · $0.04", tone: "unsure" },
            { title: "Attempts 2 and 3", said: "not run: the judge is sure the bicycle is gone, so another fill can't help", tone: "muted" },
            { title: "Gone · sure", said: "no bicycle left in the filled area", tone: "pass" },
            { title: "Unchanged · blends in", said: "both fairly sure: \"slight softening on the plinth and ground\"", tone: "unsure", info: <InfoTip term="sure / fairly sure" /> },
          ]}
        />
        <div class="gallery__stack gallery__stack--replay">
          <ReplayResult kind="reproduced" facts="offline · 2.5 s · $0.00" said="All 8 steps matched the 37.0 s original: the same panorama and mask came out. The fill's answer was the one the run recorded." />
          <ReplayResult kind="refused" said="Remove and check, 00:53: this setup has no judge under the name the run used, so its recorded answers can't be matched. Nothing ran." />
        </div>
        <QuitAccounting charged={0.002} calls="2 judge calls" outstanding={0.007} />
      </div>
    </Section>
  );
}
