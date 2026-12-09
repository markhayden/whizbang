// The board's section 8 in the gallery (plan mU, task B1c-3): the components v1.0 keeps
// where they were approved, not redrawn on the board: the v0.3 board's (top bar's kit menu,
// task intro, canvas controls and layer key, drawn inputs, evidence, step chain, search and
// Send to, standard controls, status set, segmented switch, measured answer, legend), the
// mask view in every state (D1.1b), the found-things picker (D1.2), places (D1.3), a view's
// footprint on its panorama (D2.1), and Use it (05a, 05b). The samples' words are the
// frames' examples, not the app's copy; pictures are grey grounds, and masks small drawings.
import type { ComponentChildren } from "preact";
import { AnswerBar } from "../components/AnswerBar";
import { BrandArt } from "../components/BrandArt";
import { Button } from "../components/Button";
import { LayerKey, SpotPin, ViewSwitch, Zoom } from "../components/Canvas";
import { CheckMark, CHECKS } from "../components/CheckMark";
import { Checkbox, IconButton, Keys, MeasureTip, Menu, Radio, Select, Slider, Stepper, Switch } from "../components/Controls";
import { Clipped, EditBox, PlaceChip, PlaceField, type PlacedBox, ToolPalette } from "../components/DrawnInputs";
import { BlindSpot, FactTable, MeasureBar, RowChart, WorstSpots } from "../components/Evidence";
import { FoundChip, FoundPicker } from "../components/FoundPicker";
import { KitMenu } from "../components/KitMenu";
import { Legend, SpotCard, SpotMarker } from "../components/Legend";
import { MaskKey, MaskView, type MaskViewProps } from "../components/MaskView";
import { PlaceOutline, PlaceShape } from "../components/PlaceOutline";
import { SearchPanel, SendTo } from "../components/SearchPanel";
import { MARKS, Segmented } from "../components/Segmented";
import { StepChain, StepFailed } from "../components/StepChain";
import { Tabs } from "../components/Tabs";
import { TaskIntro, TaskIntroShort } from "../components/TaskIntro";
import { Thumb } from "../components/Thumb";
import { UseIt } from "../components/UseIt";
import { ViewFootprint } from "../components/ViewFootprint";
import { Wordmark } from "../components/Wordmark";

function Part({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="gallery__part">
      <h3 class="gallery__caption">{title}</h3>
      {children}
    </div>
  );
}

const noop = () => {};
const at = "#/components";

/** A mask drawn small: ellipses, each a ring when it has an inner one, as an image a mask view reads. */
function drawn(shapes: Array<[number, number, number, number, number?, number?]>, rects: Array<[number, number, number, number]> = []): string {
  const ring = ([cx, cy, rx, ry, ix, iy]: [number, number, number, number, number?, number?]) => {
    const one = (x: number, y: number) => `M${cx - x} ${cy} a${x} ${y} 0 1 0 ${2 * x} 0 a${x} ${y} 0 1 0 ${-2 * x} 0Z`;
    return one(rx, ry) + (ix !== undefined && iy !== undefined ? one(ix, iy) : "");
  };
  const body = shapes.map((shape) => `<path fill-rule='evenodd' fill='currentColor' d='${ring(shape)}'/>`).join("") + rects.map(([x, y, w, h]) => `<rect x='${x}' y='${y}' width='${w}' height='${h}' fill='currentColor'/>`).join("");
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 228 150' preserveAspectRatio='none'>${body}</svg>`)}`;
}

const THING = drawn([[114, 80, 70, 42]]);
const EDGE = drawn([[114, 80, 70, 42, 68, 40]]);

/** D1.1b's eight states, on the same thing. */
export const MASK_STATES: Array<{ title: string; tools: string; said: string; says: string; view: Omit<MaskViewProps, "label"> }> = [
  { title: "A new mask", tools: "segment · rasterize · select", said: "No before, so no gold or red: a light veil with a white edge, the rest dimmed.", says: "“Found the bicycle: 2.2% of the picture.”", view: { mask: THING, edge: EDGE } },
  { title: "Grown", tools: "grow", said: "Gold is what it added, outside the old edge.", says: "“2.2% → 4.1%: 12 px all round, 24 px more below.”", view: { mask: drawn([[114, 84, 84, 54]]), layers: { added: drawn([[114, 84, 84, 54, 70, 42]]), "edge-before": EDGE } } },
  { title: "Shrunk", tools: "shrink", said: "Red is what it took away, inside the old edge.", says: "“2.2% → 1.5%: 6 px off every edge.”", view: { mask: drawn([[114, 80, 58, 32]]), layers: { taken: drawn([[114, 80, 70, 42, 58, 32]]), "edge-before": EDGE } } },
  { title: "Gaps closed", tools: "close", said: "Gold again, but only in the thin cracks along the edge.", says: "“Closed gaps up to 10 px: +1,719 px.”", view: { mask: THING, edge: EDGE, layers: { added: drawn([], [[150, 44, 6, 14], [66, 104, 12, 5]]) } } },
  { title: "Holes plugged", tools: "plug", said: "Gold inside the shape: the gap in the frame, filled.", says: "“Filled holes up to half the shape: +1,286 px.”", view: { mask: THING, edge: EDGE, layers: { added: drawn([[96, 78, 14, 9]]) } } },
  { title: "Soft edge", tools: "feather", said: "The soft edge as a gold glow, strongest where the fill counts most.", says: "“The edge now fades out over about 18 px.”", view: { mask: THING, layers: { added: drawn([[114, 80, 80, 50, 70, 42]]) } } },
  { title: "Kept out", tools: "subtract · keep out", said: "Cyan stripes are protected; red is what that took off the mask.", says: "“Kept the drainpipe out: 2,514 px taken off.”", view: { mask: drawn([[104, 80, 70, 42]]), edge: EDGE, layers: { "kept-out": drawn([], [[170, 20, 40, 120]]), taken: drawn([], [[170, 52, 14, 56]]) } } },
  { title: "Mask only", tools: "any mask · view", said: "White is changed, black is left alone, grey blends. What Save mask writes.", says: "the “Mask only” tab, on every mask page", view: { mask: THING, only: true } },
];

const PLACE: PlacedBox = { left: 200, top: 800, width: 255, height: 195, picture: { width: 1024, height: 1024 } };

const CODE = `import os, json, httpx

BASE = "http://127.0.0.1:8080"   # whizbang serve --http
TOKEN = os.environ["WHIZBANG_TOKEN"]
H = {"Authorization": f"Bearer {TOKEN}"}

# 2  Your box as a location   (left top right bottom, in pixels)
location = call("rect", image=image, box="200 800 455 995")["location"]

# 3  Remove it, filled by Bria   (up to $0.04)
out = call("remove", image=image, location=location, backend="bria")`;

/** The board's section 8. */
export function KeptSections() {
  return (
    <section class="gallery__section">
      <h2 class="gallery__caption">8 · ALSO IN v1.0, KEPT WHERE THEY WERE APPROVED (the v0.3 board, D1.1b, D1.2, D1.3, D2.1, 05a/05b)</h2>

      <Part title="G · TOP BAR · the kit chip's menu (⌘1–⌘9, Home ⌘0), the wordmark in type until its art, the brand art's empty frame">
        <div class="gallery__row gallery__row--top">
          <KitMenu
            kits={[
              { id: "rascal", name: "Rascal", line: "edit pictures", tone: "copper" },
              { id: "squint", name: "Squint", line: "check pictures", tone: "volt" },
            ]}
            current="rascal"
            note="same picture stays open"
            mac
            onPick={noop}
            onHome={noop}
          />
          <Wordmark />
          <BrandArt kind="emblem" alt="" />
        </div>
      </Part>

      <Part title="A · STATUS SET · one shape per outcome, so it reads without colour: ✓ held, ◐ not sure, ✕ failed">
        <div class="gallery__row">
          {CHECKS.map((check) => (
            <CheckMark check={check} key={check} />
          ))}
        </div>
      </Part>

      <Part title="F · SEGMENTED SWITCH · two to four views of one thing; dark track, the active one a raised pill with a gold icon">
        <div class="gallery__narrow">
          <Segmented label="Use it" current="whizbang" segments={[{ id: "whizbang", label: "In whizbang", mark: MARKS.whizbang }, { id: "app", label: "In your app", mark: MARKS.code }]} />
        </div>
      </Part>

      <Part title="A · ANSWER · MEASURED · a measure never gives a verdict, so the badge is neutral cyan and the sentence says what the numbers show">
        <div class="gallery__stack gallery__stack--answer">
          <AnswerBar
            outcome="measured"
            facts="0.1 s · free · just now"
            said="The two sides meet on most rows. The seam still shows in the clouds and along the top of the wall."
            actions={
              <>
                <Button>Use it ▾</Button>
                <Button kind="square" label="More">
                  ⋯
                </Button>
              </>
            }
          />
        </div>
      </Part>

      <Part title="E · TASK INTRO · on the form and the result page (O1-43): plain words, when to use it, what it isn't for, a known limit">
        <div class="gallery__row gallery__row--top">
          <TaskIntro
            kit="Rascal"
            tone="copper"
            kind="Edit"
            title="Remove at a place"
            said="Draw a box around something and it's painted out, with the background filled in where it was."
            useFor="an object whose place you can point to: a bike, a sign, a bin."
            notFor="something you can only name (use Remove what you name) or a thin scratch (Repair a scratch)."
            limit="The fill is invented, not recovered. Large boxes over detailed scenes can look smeared."
          />
          <TaskIntroShort title="Remove at a place" said="Paints out what you boxed and fills the background in." about={at} />
        </div>
      </Part>

      <Part title="D · CANVAS · one view switcher, size always stated, a layer key on the canvas (O1-34, 44, 46, 50, 66, 72, 85, 87)">
        <div class="canvas-sample">
          <span class="canvas-sample__picture" />
          <span class="canvas-sample__pin">
            <SpotPin number={1} worst />
          </span>
          <div class="canvas-sample__bar">
            <ViewSwitch
              current="mask"
              views={[
                { id: "before", label: "Before" },
                { id: "after", label: "After" },
                { id: "compare", label: "Compare", more: true },
                { id: "mask", label: "Mask" },
                { id: "evidence", label: "Evidence" },
              ]}
            />
            <Zoom width={1024} height={1024} zoom={0.51} fit />
          </div>
          <LayerKey
            layers={[
              { look: "painted", label: "Painted", on: true },
              { look: "feathered", label: "Feathered edge", on: true },
              { look: "kept-out", label: "Kept out", on: false, empty: true },
              { look: "your-box", label: "Your box", on: true },
            ]}
          />
        </div>
      </Part>

      <Part title="C · DRAWN INPUTS · draw on the canvas; the field shows the shape on a small copy of its picture; numbers only as an edit fallback">
        <div class="gallery__row gallery__row--top">
          <ToolPalette current="box" />
          <div class="gallery__stack">
            <PlaceField label="Where" place={PLACE} />
            <PlaceField label="Where" />
            <Clipped width={124} height={124} />
          </div>
          <div class="gallery__stack">
            <EditBox place={PLACE} />
            <PlaceChip place={PLACE} />
          </div>
        </div>
      </Part>

      <Part title="B · EVIDENCE · the number beside its proof: metric row with threshold, a chart aligned to the picture's rows, numbered worst spots">
        <div class="gallery__row gallery__row--top">
          <div class="evidence">
            <Tabs label="Measures" current="all" tabs={[{ id: "all", label: "All" }, { id: "continuity", label: "Continuity" }, { id: "tone", label: "Tone", flagged: "off" }, { id: "texture", label: "Texture" }]} />
            <div class="evidence__part">
              <MeasureBar name="Edges line up across the seam" value="0.94" share={0.97} threshold={0.8} note="Fine: above 0.80. continuity · ratio" />
            </div>
            <div class="evidence__part">
              <MeasureBar name="Brightness jumps at the seam" value="4.8 ΔL" share={0.64} threshold={0.4} note="Off: over 3.0 in rows 120–180 (spot 1). tone_step_dL" off />
            </div>
            <div class="evidence__part">
              <RowChart title="Brightness jump, row by row" values={[0.7, 0.8, 2.0, 5.2, 4.6, 1.8, 1.1, 1.0, 1.3, 1.2, 1.6, 1.1, 1.2, 0.9]} max={6} threshold={3} spots={[{ number: 1, at: 3 }]} rows={1920} />
            </div>
            <div class="evidence__part">
              <WorstSpots
                spots={[
                  { number: 1, line: "rows 120–180 · 4.8" },
                  { number: 2, line: "rows 1410–1440 · 2.1" },
                  { number: 3, line: "rows 640–700 · 1.7" },
                ]}
              />
            </div>
          </div>
          <div class="gallery__stack">
            <FactTable
              facts={[
                { label: "Shifted", value: "144 px right", size: "large" },
                { label: "Turned", value: "0°", size: "fine" },
                { label: "Scaled", value: "1.00×", size: "fine" },
                { label: "Points that matched", value: "77%", size: "fine" },
              ]}
            />
            <BlindSpot said="change_map can't see a colour change on a flat wall; an all-black map doesn't prove nothing changed." />
          </div>
        </div>
      </Part>

      <Part title="B · LEGEND = FILTER · each series row is its colour, its on/off, its typical and worst numbers, and its (i); worst spots numbered alike">
        <div class="gallery__row gallery__row--top">
          <Legend
            series={[
              { name: "Continuity", term: "continuity", typical: "2.0", worst: "26.8", on: true, spot: 1 },
              { name: "Tone step", term: "tone step", typical: "0.4", worst: "49.9", on: true, spot: 3 },
              { name: "Edges", term: "edges", typical: "0.9×", worst: "5.4×", on: true, spot: 2 },
              { name: "Texture", term: "texture", typical: "1.1×", worst: "7.0×", on: false },
              { name: "Drift", term: "drift", typical: "0.8", worst: "0 out", on: true, noChart: true },
            ]}
          />
          <SpotCard number={2} title="The top edge of the wall" row={301} said="The coping stones jump at the line: edges 5.4× sharper than nearby and a tone step of 38." />
          <SpotMarker number={2} />
        </div>
      </Part>

      <Part title="D · STEP CHAIN · each step shows what it made and opens its own run; a failed step carries its reason (O1-68, O1-90)">
        <div class="gallery__stack">
          <StepChain
            current={3}
            steps={[
              { name: "Place", line: "your box · 0.1 s", made: <Thumb size="step" box={{ left: 0.19, top: 0.78, width: 0.25, height: 0.22 }} />, href: at },
              { name: "Shape", line: "grow, close, plug · 0.3 s", made: <span class="mini-mask" />, href: `${at}/1` },
              { name: "Soften", line: "feather 4 px · 0.1 s", made: <span class="mini-mask mini-mask--soft" />, href: `${at}/2` },
              { name: "Fill", line: "Bria · $0.04 · 16 s", made: <Thumb size="step" />, href: `${at}/3` },
            ]}
          />
          <StepFailed number={4} name="Fill" said="fal isn't approved to receive pictures. Nothing was sent or charged." action={{ label: "Approve fal", href: at }} />
        </div>
      </Part>

      <Part title="F · SEARCH · SEND TO · grouped, each kind looks different, the likely next step first (O1-10, O1-13, O1-81)">
        <div class="gallery__row gallery__row--top">
          <SearchPanel
            words="brick"
            found={{
              tasks: [{ title: "Repair a spot", tone: "copper", aside: "for a stain on brickwork", href: at }],
              pictures: { names: ["brick-house", "…no-bike (result)", "…graded"], count: 5, href: at },
              examples: [{ title: "Remove the bike from the brick house", aside: "Rascal · try it", href: `${at}/1` }],
              tools: [{ name: "tighten", aside: "snugs a brush stroke to a thin defect", href: `${at}/2` }],
            }}
          />
          <SendTo
            suggested={[
              { title: "Check this edit", line: "Squint judges it against the original", tone: "volt", href: at },
              { title: "Remove something else", line: "keeps this edit protected", tone: "copper", href: `${at}/1` },
            ]}
            kits={[
              { name: "Rascal", count: 7, some: ["Repair a spot", "Repair a scratch"], href: `${at}/2` },
              { name: "Squint", count: 6, some: ["Check by a job", "Reality check"], href: `${at}/3` },
            ]}
          />
        </div>
      </Part>

      <Part title="STANDARD CONTROLS · checkbox, radio, switch, slider, stepper, select, tabs, icon buttons, keys, badge, tooltip, menu">
        <div class="gallery__row gallery__row--top gallery__row--controls">
          <div class="gallery__stack gallery__stack--tight">
            <Checkbox label="Stop before fill (mask only)" checked />
            <Checkbox label="Keep the mask after filling" checked={false} />
            <Radio name="check" label="Check automatically" checked />
            <Radio name="check" label="Don't check" checked={false} />
            <Switch label="Show the mask" on />
            <Switch label="Show your box" on={false} />
          </div>
          <div class="gallery__stack">
            <Slider label="Soften the edge" value={4} min={0} max={12} said="4 px" ends={["crisp", "soft"]} />
            <Stepper label="Most attempts" value={3} min={1} max={5} />
            <Select label="Filler" value="Bria eraser · $0.04 a fill" options={["Bria eraser · $0.04 a fill", "LaMa · free"]} />
          </div>
          <div class="gallery__stack">
            <Tabs label="Result" current="result" tabs={[{ id: "result", label: "Result" }, { id: "steps", label: "Steps" }, { id: "attempts", label: "Attempts", count: 3 }]} />
            <div class="gallery__row">
              <IconButton label="Download" framed>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M7 2 V9 M4 6.5 L7 9.5 L10 6.5 M2.5 12 H11.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </IconButton>
              <IconButton label="Copy" framed>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <rect x="4.5" y="4.5" width="7.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" />
                  <path d="M2 9.5 V3 A1 1 0 0 1 3 2 H9.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                </svg>
              </IconButton>
              <IconButton label="Close">✕</IconButton>
              <IconButton label="More">⋯</IconButton>
            </div>
            <Keys keys={["⌘", "↵"]} said="run" />
            <MeasureTip name="Shifted" code="translation_px" said="How far the second picture had to move to line up." />
          </div>
          <Menu
            label="Run"
            lines={[
              { label: "Run again", key: "R" },
              { label: "Save as example…" },
              { label: "Bundle this run…" },
              { label: "Copy as command", key: "⌘⇧C" },
              { label: "Delete run", danger: true, apart: true },
            ]}
          />
        </div>
      </Part>

      <Part title="D1.1b · THE MASK VIEW · one language for every page with a mask: every state, on the same thing">
        <MaskKey />
        <div class="mask-states">
          {MASK_STATES.map((state) => (
            <div class="mask-state" key={state.title}>
              <MaskView label={state.title} {...state.view} />
              <span class="mask-state__head">
                {state.title}
                <span class="mask-state__tools">{state.tools}</span>
              </span>
              <p class="mask-state__said">{state.said}</p>
              <p class="mask-state__says">{state.says}</p>
            </div>
          ))}
        </div>
      </Part>

      <Part title="D1.2 · FOUND THINGS · a tick list and numbered chips; the rest stay as faint outlines · D1.3 · PLACES · dashed outline, handles · D2.1 · THE VIEW ON A PANORAMA">
        <div class="gallery__row gallery__row--top">
          <FoundPicker
            found={[
              { name: "sun lounger", sure: 0.95, share: 0.011, picked: true },
              { name: "sun lounger", sure: 0.95, share: 0.005, picked: false },
              { name: "sun lounger", sure: 0.95, share: 0.007, picked: true },
              { name: "sun lounger", sure: 0.94, share: 0.004, picked: false },
            ]}
          />
          <div class="gallery__row">
            <FoundChip number={1} picked />
            <FoundChip number={2} picked={false} />
          </div>
          <div class="picture-sample">
            <PlaceOutline box={{ left: 0.4, top: 0.36, width: 0.19, height: 0.28 }} size="72 × 84" />
            <PlaceShape
              points={[
                [0.08, 0.7],
                [0.14, 0.52],
                [0.3, 0.6],
                [0.26, 0.84],
              ]}
            />
          </div>
          <div class="picture-sample picture-sample--pano">
            <ViewFootprint look={{ facing: 180, tilt: 10, field: 90 }} label="The view faces the seam, 10° up, 90° across" />
          </div>
        </div>
      </Part>

      <Part title="05a/05b · USE IT ▾ · In whizbang: the next task, ready or what it needs · In your app: the same call as code">
        <div class="gallery__row gallery__row--top">
          <UseIt
            side="whizbang"
            counts={{ tasks: 14, tools: 34 }}
            suggested={[
              { title: "Check this edit", line: "A judge compares it with the original", tone: "volt", href: at },
              { title: "Remove something else", line: "Box another thing; this edit stays safe", tone: "copper", needs: "needs a box", href: `${at}/1` },
            ]}
            others={[
              { title: "Remove what you name", line: "Type what to remove; it's found and filled", tone: "copper", needs: "needs words", href: `${at}/2` },
              { title: "Find things", code: "segment", line: "Outline every instance of what you name", needs: "needs words", href: `${at}/3` },
            ]}
          />
          <UseIt side="app" language="Python" reach="HTTP server" code={CODE} needs="Needs whizbang serve --http with a token · costs up to $0.04 a run · sends the picture and mask to fal.run" guide={at} />
        </div>
      </Part>
    </section>
  );
}
