// The result viewer (plan mU, task B4a; frames 05a, D1.1b, D1.2–D1.5): one view switcher
// (Before, After, Swipe ▾ with Side by side and Difference in its menu, Mask; or a mask's
// and a finder's own views), the zoom with the picture's size, the stage the pictures are
// drawn on at one zoom, and the layer key on the canvas. A picture keeps its shape at fit,
// two side by side share one zoom, the swipe takes the stage's full height, and a picture
// enlarged past its pixels keeps them hard. Masks are drawn from their planes (task H1) in
// the mask view's one language (D1.1b). Every picture comes through the client's artifact
// fetches, two at once a tab (connections.spec.ts). A picture that cannot be had says so.
import { createContext } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { artifactPath, type Client } from "../../api/client";
import { LayerKey, ViewSwitch, Zoom, type Layer, type LayerLook } from "../../components/Canvas";
import { FoundChip } from "../../components/FoundPicker";
import { cssUrl } from "../../components/MaskView";
import { COPY } from "../../copy/glossary";
import type { Found, KeyItem, Pane } from "../../families/family";
import { boundsOf, type Place } from "../../families/places/answer";
import { Decoding, PaneBody } from "./Panes";
import { maskImages, type LayerImages } from "./planes";
import { COMPARES, differenceOf, drawnSize, stepZoom, swipeClip, viewsOf, zoomOf, type Compare, type Room, type Shows, type View, type ZoomAt } from "./views";

export interface ViewerProps {
  client: Client;
  shows: Shows;
  /** Masks drawn as faint outlines: what select was given and did not keep. */
  faint?: string[];
  /** A finder's masks, numbered; `picked` is the one shown, the others faint. */
  found?: Found[];
  picked?: number | null;
  /** One found thing at a time (labels), or all at once (segment). */
  one?: boolean;
  /** A place drawn over the picture. */
  place?: Place | null;
  /** What the layer key names, in its order. */
  layerKey?: KeyItem[];
  tool?: string;
  /** The room, for a test; else measured. */
  room?: Room;
  /** How a mask's layers are drawn; a test gives its own. */
  drawMask?: DrawMask;
  /** How a picture's size is read; a test gives its own. */
  decode?: (src: string) => Promise<{ width: number; height: number }>;
  /** Task B4b's views of its families, after the viewer's own, and the run they are of. */
  panes?: Pane[];
  run?: string;
  /** The view it opens on, when one of `panes`. */
  opens?: string;
}

/** The room the stage gives, measured as it changes. */
function useRoom(given?: Room): [preact.RefObject<HTMLDivElement>, Room] {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Room>(given ?? { width: 0, height: 0 });
  useLayoutEffect(() => {
    if (given) return;
    const element = ref.current;
    if (!element) return;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [given?.width, given?.height]);
  return [ref, given ?? room];
}

interface Shown {
  src: string | null;
  width: number;
  height: number;
  problem: string | null;
}

/** A picture's size, as the browser decodes it from an address the page holds. */
export function decodeSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => fail(new Error("it is not a picture this browser reads"));
    image.src = src;
  });
}

/** A picture's address and size, or why it couldn't be had (never "Loading…" for ever). */
export function usePicture(client: Client, id: string | null, decode = decodeSize): Shown {
  const [shown, setShown] = useState<Shown>({ src: null, width: 0, height: 0, problem: null });
  useEffect(() => {
    setShown({ src: null, width: 0, height: 0, problem: null });
    if (!id) return;
    const controller = new AbortController();
    const lost = (error: unknown) => !controller.signal.aborted && setShown({ src: null, width: 0, height: 0, problem: COPY.result.lost(error instanceof Error ? error.message : String(error)) });
    client.blobUrl(artifactPath(id), controller.signal).then(
      (src) => decode(src).then((size) => !controller.signal.aborted && setShown({ src, ...size, problem: null }), lost),
      lost,
    );
    return () => controller.abort();
  }, [client, id]);
  return shown;
}

/** A mask's view, drawn from its planes and those of the mask before it. */
/** How a mask's layers are drawn: from its planes, or a test's own. */
type DrawMask = typeof maskImages;
const Drawing = createContext<DrawMask>(maskImages);

function useMask(client: Client, mask: string | null, before: string | null, coreOnly = false): { images: LayerImages | null; problem: string | null } {
  const draw = useContext(Drawing);
  const [state, setState] = useState<{ images: LayerImages | null; problem: string | null }>({ images: null, problem: null });
  useEffect(() => {
    setState({ images: null, problem: null });
    if (!mask) return;
    const controller = new AbortController();
    let made: string[] = [];
    draw(client, mask, before, controller.signal, coreOnly).then(
      (images) => {
        made = images.made;
        if (controller.signal.aborted) images.made.forEach((src) => URL.revokeObjectURL(src));
        else setState({ images, problem: null });
      },
      (error: unknown) => !controller.signal.aborted && setState({ images: null, problem: COPY.result.lostMask(error instanceof Error ? error.message : String(error)) }),
    );
    return () => {
      controller.abort();
      made.forEach((src) => URL.revokeObjectURL(src));
    };
  }, [client, mask, before, coreOnly, draw]);
  return state;
}

const masked = (src: string) => ({ maskImage: cssUrl(src), WebkitMaskImage: cssUrl(src) });

/** The mask view's layers over a picture, sized by the figure they are in (D1.1b). */
function MaskLayers({ images, on, faint, dim = true, cut }: { images: LayerImages; on: Record<string, boolean>; faint?: boolean; dim?: boolean; cut?: string }) {
  // Faint, its outline alone; with `cut`, none of it inside that mask (what select kept).
  if (faint) {
    const image = cut ? `${cssUrl(images.edge)}, ${cssUrl(cut)}` : cssUrl(images.edge);
    return <span class="viewer__layer viewer__faint" data-layer="faint" style={{ maskImage: image, WebkitMaskImage: image, ...(cut ? { maskComposite: "subtract", WebkitMaskComposite: "source-out" } : {}) }} />;
  }
  return (
    <>
      {dim ? <span class="viewer__layer viewer__dim" style={{ maskImage: `linear-gradient(var(--color-canvas), var(--color-canvas)), ${cssUrl(images.mask)}`, WebkitMaskImage: `linear-gradient(var(--color-canvas), var(--color-canvas)), ${cssUrl(images.mask)}` }} /> : null}
      <span class="viewer__layer viewer__veil" style={masked(images.mask)} />
      {(["kept-out", "added", "taken", "edge-before"] as const).map((kind) => {
        const src = images.layers[kind];
        return src && on[kind] !== false ? <span class={`viewer__layer viewer__${kind}`} data-layer={kind} style={masked(src)} key={kind} /> : null;
      })}
      <span class="viewer__layer viewer__edge" data-layer="edge" style={masked(images.edge)} />
    </>
  );
}

/** A place on the picture (D1.3): a dashed outline, its size beside it; a stroke as its path, its width shaded. */
function PlaceDrawn({ place, width, height }: { place: Place; width: number; height: number }) {
  const view = `0 0 ${width} ${height}`;
  if (place.kind === "box" || place.kind === "polygon") {
    const box = place.kind === "box" ? place : boundsOf(place.points);
    const pct = (value: number, of: number) => `${(value / of) * 100}%`;
    return (
      <>
        {place.kind === "polygon" ? (
          <svg class="viewer__place-shape" viewBox={view} preserveAspectRatio="none" aria-hidden="true">
            <polygon points={place.points.map((p) => p.join(",")).join(" ")} />
          </svg>
        ) : null}
        <span class="place-outline viewer__place" style={{ left: pct(box.left, width), top: pct(box.top, height), width: pct(box.right - box.left, width), height: pct(box.bottom - box.top, height) }}>
          {place.kind === "box" ? (["nw", "ne", "sw", "se"] as const).map((corner) => <span class={`place-outline__handle place-outline__handle--${corner}`} key={corner} />) : null}
          <span class="place-outline__size">{COPY.form.picture.size(box.right - box.left, box.bottom - box.top)}</span>
        </span>
      </>
    );
  }
  if (place.kind === "stroke" || place.kind === "line") {
    const points = place.points.map((p) => p.join(",")).join(" ");
    const wide = place.kind === "stroke" ? place.radius * 2 : place.width;
    return (
      <svg class="viewer__place-shape" viewBox={view} preserveAspectRatio="none" aria-hidden="true">
        <polyline class="viewer__place-band" points={points} stroke-width={wide} />
        <polyline class="viewer__place-path" points={points} />
      </svg>
    );
  }
  return null;
}

/** The difference of two pictures, drawn on a canvas their size, opaque and four times as bright. */
function Difference({ before, after, width, height, style }: { before: string; after: string; width: number; height: number; style: Record<string, string> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    const load = (src: string) =>
      new Promise<HTMLImageElement>((done, fail) => {
        const image = new Image();
        image.onload = () => done(image);
        image.onerror = fail;
        image.src = src;
      });
    Promise.all([load(before), load(after)]).then(([a, b]) => {
      const canvas = ref.current;
      if (gone || !canvas) return;
      const read = (image: HTMLImageElement) => {
        const scratch = document.createElement("canvas");
        scratch.width = width;
        scratch.height = height;
        const context = scratch.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(image, 0, 0, width, height);
        return context.getImageData(0, 0, width, height).data;
      };
      const context = canvas.getContext("2d");
      context?.putImageData(new ImageData(differenceOf(read(a), read(b)), width, height), 0, 0);
    }, () => undefined);
    return () => {
      gone = true;
    };
  }, [before, after, width, height]);
  return <canvas ref={ref} class="viewer__difference" width={width} height={height} style={style} aria-label={COPY.result.compare.difference} />;
}

const LOOK: Record<KeyItem, LayerLook> = {
  box: "your-box",
  painted: "painted",
  before: "edge-before",
  added: "added",
  taken: "taken",
  "kept-out": "kept-out",
  kept: "kept",
  found: "found",
  place: "place",
  numbered: "found",
  showing: "kept",
  mask: "mask",
};

/** The layers a key shows from the start: all but the painted area over the pictures (05a). */
const SHOWN_FIRST: Partial<Record<KeyItem, boolean>> = { painted: false };

export function Viewer(props: ViewerProps) {
  return props.drawMask ? (
    <Drawing.Provider value={props.drawMask}>
      <ViewerBody {...props} />
    </Drawing.Provider>
  ) : (
    <ViewerBody {...props} />
  );
}

function ViewerBody(props: ViewerProps) {
  const { client, shows } = props;
  const key = props.layerKey ?? [];
  const found = props.found ?? [];
  const { views, first: own } = useMemo(() => viewsOf(shows), [shows.before, shows.after, shows.mask, shows.maskBefore, shows.kind]);
  const panes = props.panes ?? [];
  // A family of task B4b opens on its first view of its own, unless the viewer's are its answer.
  const first: string = props.opens && panes.some((one) => one.id === props.opens) ? props.opens : panes.length > 0 && (views.length === 0 || shows.kind === "other") ? panes[0]!.id : own;
  const [view, setView] = useState<string | null>(null);
  const [compare, setCompare] = useState<Compare>("swipe");
  const [menu, setMenu] = useState(false);
  const [zoom, setZoom] = useState<ZoomAt>("fit");
  const [swipe, setSwipe] = useState(50);
  const [toggled, setToggled] = useState<Partial<Record<KeyItem, boolean>>>({});
  const [stage, room] = useRoom(props.room);
  const chosen = view && (views.includes(view as View) || panes.some((one) => one.id === view)) ? view : first;
  const pane = panes.find((one) => one.id === chosen) ?? null;
  const current = (pane ? "pane" : chosen) as View;
  const on = (item: KeyItem) => toggled[item] ?? SHOWN_FIRST[item] ?? true;
  const before = usePicture(client, shows.before, props.decode);
  const after = usePicture(client, shows.after, props.decode);
  // The mask drawn: a finder's one in focus, or the run's; over a picture only in Mask or when asked.
  const focus = found.length > 0 ? (found[props.picked ?? 0] ?? found[0]!) : null;
  const maskId = focus ? focus.mask : shows.kind !== "picture" || current === "mask" || on("painted") ? shows.mask : null;
  const mask = useMask(client, maskId, current === "changes" ? shows.maskBefore : null);
  const was = useMask(client, current === "before" && shows.kind === "mask" ? shows.maskBefore : null, null);
  // The picture whose size the stage states: what the run made, or the one it was given.
  const main = shows.kind === "picture" && current !== "before" && after.src ? after : before;
  const across = current === "compare" && compare === "side" ? 2 : 1;
  const width = main.width || mask.images?.width || 0;
  const height = main.height || mask.images?.height || 0;
  const z = zoomOf(zoom, width, height, room, across);
  const size = drawnSize(width, height, z);
  const figure = { width: `${size.width}px`, height: `${size.height}px` };
  const hard = z > 1 ? " viewer__figure--hard" : "";
  const label = (one: View): string =>
    one === "compare" ? COPY.result.compare[compare] : one === "mask" ? (shows.kind === "found" ? COPY.result.views.masks : props.tool && props.tool !== "edit" && shows.kind === "picture" ? COPY.result.views.painted : COPY.result.views.mask) : COPY.result.views[one];
  const layerOn = { added: on("added"), taken: on("taken"), "edge-before": on("before"), "kept-out": on("kept-out") };
  // The mask itself, as its key names it: Kept, The mask, or a finder's things.
  const maskOn = on("kept") && on("mask") && on("numbered") && on("showing");

  const loading = (problem: string | null) => (
    <p class="viewer__nothing" role={problem ? "alert" : undefined}>
      {problem ?? COPY.result.loading}
    </p>
  );
  const picture = (shown: Shown, name: string, extra?: preact.ComponentChildren) =>
    shown.src ? (
      <figure class={`viewer__figure${hard}`} style={figure}>
        <img class="viewer__img" src={shown.src} alt={name} draggable={false} />
        {extra}
      </figure>
    ) : shown === before && !shows.before && shows.mask ? (
      // A mask with no picture under it (O1-31): the mask alone, on the page's ground.
      width > 0 ? (
        <figure class={`viewer__figure viewer__figure--alone${hard}`} style={figure} role="img" aria-label={name}>
          {extra}
        </figure>
      ) : (
        loading(mask.problem)
      )
    ) : (
      loading(shown.problem)
    );
  // Over a picture: the place, and the painted area when its key is on.
  const overlays = () => (
    <>
      {shows.kind === "picture" && key.includes("painted") && on("painted") && mask.images ? <MaskLayers images={mask.images} on={layerOn} /> : null}
      {props.place && on(key.includes("box") ? "box" : "place") ? <PlaceDrawn place={props.place} width={width} height={height} /> : null}
    </>
  );

  let body: preact.ComponentChildren;
  if (pane)
    body = (
      <Decoding.Provider value={props.decode ?? decodeSize}>
        <PaneBody key={pane.id} client={client} run={props.run ?? ""} pane={pane} room={room} />
      </Decoding.Provider>
    );
  else if (views.length === 0) body = <p class="viewer__nothing">{COPY.run.nothingToShow}</p>;
  else if (current === "compare") {
    if (!before.src || !after.src) body = loading(before.problem ?? after.problem);
    else if (compare === "side") {
      body = (
        <div class="viewer__side">
          <figure class={`viewer__figure${hard}`} style={figure}>
            <img class="viewer__img" src={before.src} alt={COPY.result.views.before} draggable={false} />
            <span class="viewer__badge">{COPY.result.badge.before}</span>
          </figure>
          <figure class={`viewer__figure${hard}`} style={figure}>
            <img class="viewer__img" src={after.src} alt={COPY.result.views.after} draggable={false} />
            <span class="viewer__badge viewer__badge--after">{COPY.result.badge.after}</span>
            {overlays()}
          </figure>
        </div>
      );
    } else if (compare === "difference") {
      body = (
        <figure class={`viewer__figure${hard}`} style={figure}>
          <Difference before={before.src} after={after.src} width={width} height={height} style={figure} />
        </figure>
      );
    } else {
      body = (
        <figure class={`viewer__figure viewer__swipe${hard}`} style={figure}>
          <img class="viewer__img" src={after.src} alt={COPY.result.views.after} draggable={false} />
          <img class="viewer__img viewer__top" src={before.src} alt={COPY.result.views.before} draggable={false} style={{ clipPath: swipeClip(swipe) }} />
          {overlays()}
          <span class="viewer__badge">{COPY.result.badge.before}</span>
          <span class="viewer__badge viewer__badge--after">{COPY.result.badge.after}</span>
          <span class="viewer__handle" style={{ left: `${swipe}%` }} aria-hidden="true">
            <span class="viewer__knob">‹›</span>
          </span>
          <input class="viewer__slider" type="range" min={0} max={100} value={swipe} aria-label={COPY.result.swipe} onInput={(event) => setSwipe(Number((event.currentTarget as HTMLInputElement).value))} />
        </figure>
      );
    }
  } else if (current === "only") {
    body = mask.images ? (
      <figure class={`viewer__figure viewer__only${hard}`} style={figure} role="img" aria-label={COPY.result.views.only}>
        <span class="viewer__layer viewer__white" style={masked(mask.images.mask)} />
      </figure>
    ) : (
      loading(mask.problem)
    );
  } else if (shows.kind === "picture" && current !== "mask") {
    body = current === "after" ? picture(after, COPY.result.views.after, overlays()) : picture(before, COPY.result.views.before, overlays());
  } else if (current === "picture" || current === "place") {
    body = picture(before, current === "place" ? COPY.result.views.place : COPY.result.views.picture, overlays());
  } else if (current === "before") {
    // A mask before it was changed: its own veil and outline.
    body = picture(before, COPY.result.views.before, was.images ? <MaskLayers images={was.images} on={layerOn} /> : was.problem ? <span class="viewer__said" role="alert">{was.problem}</span> : null);
  } else if (found.length > 0) {
    // A finder's masks: all at once, numbered, or the one picked with the others faint.
    const all = !props.one && (props.picked === null || props.picked === undefined);
    body = picture(
      before,
      label(current),
      <>
        {(maskOn ? found : []).map((thing) => (
          <FoundMask client={client} thing={thing} shown={all || thing === focus} numbered={!props.one} key={thing.mask} width={width} height={height} />
        ))}
      </>,
    );
  } else {
    // The mask view: Mask, Changes, or After of a mask; select's given masks faint beside it.
    body = picture(
      before,
      label(current),
      <>
        {mask.images && maskOn ? <MaskLayers images={mask.images} on={current === "changes" ? layerOn : { ...layerOn, "edge-before": false }} /> : null}
        {mask.problem ? (
          <span class="viewer__said" role="alert">
            {mask.problem}
          </span>
        ) : null}
        {on("found") ? (props.faint ?? []).map((id) => <FoundMask client={client} thing={{ mask: id, number: 0, name: "", figures: "" }} shown={false} numbered={false} key={id} width={width} height={height} cut={mask.images?.mask} />) : null}
        {overlays()}
      </>,
    );
  }

  const layers: Layer[] = key.map((item) => {
    const words = COPY.result.keys;
    const text =
      item === "added"
        ? shows.maskBefore
          ? words.added(props.tool ?? "")
          : words.soft
        : item === "taken"
          ? words.taken(props.tool ?? "")
          : item === "place"
            ? `${words.place} · ${words.unchanged}`
            : item === "showing"
              ? words.showing(focus?.name ?? "")
              : item === "before"
                ? words.before
                : item === "kept-out"
                  ? words.keptOut
                  : words[item];
    const drawn = mask.images;
    const empty =
      ((item === "added" || item === "taken" || item === "kept-out") && !!drawn && current === "changes" && !drawn.layers[item]) || (item === "box" && !props.place) || (item === "found" && (props.faint ?? []).length === 0);
    return { look: LOOK[item], label: text, on: on(item), ...(empty ? { empty } : {}) };
  });

  const switcher =
    views.length + panes.length > 1 ? (
      <div class="viewer__views">
        <ViewSwitch
          views={[...views.map((one) => ({ id: one as string, label: label(one), ...(one === "compare" ? { more: true } : {}) })), ...panes.map((one) => ({ id: one.id, label: one.label }))]}
          current={pane ? pane.id : current}
          onPick={(id) => {
            setMenu(id === "compare" ? (current === "compare" ? !menu : true) : false);
            setView(id);
          }}
        />
        {menu && current === "compare" ? (
          <div class="viewer__menu" role="menu" aria-label={COPY.result.compareMenu}>
            {COMPARES.map((one) => (
              <button
                type="button"
                role="menuitemradio"
                aria-checked={one === compare}
                class="viewer__menu-item"
                key={one}
                onClick={() => {
                  setCompare(one);
                  setMenu(false);
                }}
              >
                {COPY.result.compare[one]}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    ) : (
      <span />
    );

  return (
    <div class="viewer" data-view={pane ? pane.id : current} data-compare={current === "compare" ? compare : undefined}>
      <div class="viewer__bar">
        {switcher}
        {width > 0 && !pane ? <Zoom width={width} height={height} zoom={z} fit={zoom === "fit"} onOut={() => setZoom(stepZoom(z, -1))} onIn={() => setZoom(stepZoom(z, 1))} onFit={() => setZoom("fit")} onActual={() => setZoom(1)} /> : null}
      </div>
      <div class={`viewer__stage${zoom === "fit" ? " viewer__stage--fit" : ""}`} ref={stage}>
        {body}
      </div>
      {pane ? (
        pane.legend ? (
          <div class="viewer__key">
            <p class="viewer__legend">{pane.legend}</p>
          </div>
        ) : null
      ) : layers.length > 0 ? (
        <div class="viewer__key">
          <LayerKey layers={layers} onToggle={(look) => {
            const item = key.find((one) => LOOK[one] === look);
            if (item) setToggled({ ...toggled, [item]: !on(item) });
          }} />
        </div>
      ) : null}
    </div>
  );
}

/** A found thing that is not the one shown: its veil and outline with its number, or faint. */
function FoundMask({ client, thing, shown, numbered, width, height, cut }: { client: Client; thing: Found; shown: boolean; numbered: boolean; width: number; height: number; cut?: string }) {
  const { images } = useMask(client, thing.mask, null, true);
  if (!images) return null;
  return (
    <>
      <MaskLayers images={images} on={{}} faint={!shown} dim={false} cut={cut} />
      {images.bounds && numbered && thing.number > 0 ? <Chip bounds={images.bounds} width={width} height={height} number={thing.number} picked={shown} /> : null}
    </>
  );
}

/** A found thing's number on the picture, over the middle of its top edge. */
function Chip({ bounds, width, height, number, picked }: { bounds: { left: number; top: number; right: number; bottom: number }; width: number; height: number; number: number; picked: boolean }) {
  if (width <= 0 || height <= 0) return null;
  return (
    <span class="viewer__chip" style={{ left: `${(((bounds.left + bounds.right) / 2) / width) * 100}%`, top: `${(bounds.top / height) * 100}%` }}>
      <FoundChip number={number} picked={picked} />
    </span>
  );
}
