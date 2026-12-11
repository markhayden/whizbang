// The picture as a place to draw on (frame D1.3; O1-53, 71, 73, 76; plan mU, task B2b): the
// tools a task's fields offer, each with its key; a box dragged, a stroke painted by
// dragging like a brush (shift-click draws a straight piece from where the last one ended),
// a line, and segment's click or drag. What is drawn is in the picture's pixels, never the
// screen's; a box past the picture's edge is handed on as drawn, and the form cuts it and
// says so. carry's crop is an outline the crop's size, dragged into place.
import { useEffect, useRef, useState } from "preact/hooks";
import { PlaceOutline } from "../../../components/PlaceOutline";
import { ToolPalette, type DrawTool } from "../../../components/DrawnInputs";
import { COPY } from "../../../copy/glossary";
import type { Mark, PlaceTool } from "../places";

export interface Draw {
  tools: PlaceTool[];
  /** What is drawn now, in the picture's pixels. */
  marks: Mark[];
  /** The width a brush or a line is drawn with, in the picture's pixels. */
  width: number;
  onMark: (tool: PlaceTool, mark: Mark) => void;
}

export interface CropAsk {
  width: number;
  height: number;
  /** Where it sits, once known. */
  at: { left: number; top: number } | null;
  onPlace: (left: number, top: number) => void;
}

type P = [number, number];

const KEYS: Record<string, PlaceTool> = { b: "box", s: "brush", l: "line", ".": "point" };

/** A drag shorter than this, in screen pixels, is a click. */
const CLICK = 3;

const share = (n: number, of: number) => (of > 0 ? n / of : 0);

/** One mark as drawn over the picture. */
function Drawn({ mark, width, height }: { mark: Mark; width: number; height: number }) {
  if (mark.kind === "box") {
    const box = { left: share(Math.min(mark.x, mark.x + mark.w), width), top: share(Math.min(mark.y, mark.y + mark.h), height), width: share(Math.abs(mark.w), width), height: share(Math.abs(mark.h), height) };
    return <PlaceOutline box={box} size={COPY.form.picture.size(Math.abs(Math.round(mark.w)), Math.abs(Math.round(mark.h)))} />;
  }
  if (mark.kind === "point") return <span class="task-stage__point" style={{ left: `${share(mark.x, width) * 100}%`, top: `${share(mark.y, height) * 100}%` }} />;
  return (
    <svg class="task-stage__path" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={mark.points.map(([x, y]) => `${x},${y}`).join(" ")} stroke-width={mark.width} />
    </svg>
  );
}

export function Stage({ src, name, width, height, draw, crop }: { src: string; name: string; width: number; height: number; draw?: Draw; crop?: CropAsk }) {
  const layer = useRef<HTMLSpanElement>(null);
  const [tool, setTool] = useState<PlaceTool>(draw?.tools[0] ?? "box");
  const [live, setLive] = useState<Mark | null>(null);
  const [cropAt, setCropAt] = useState<{ left: number; top: number } | null>(null);
  const started = useRef<{ screen: P; at: P; points: P[]; shift: boolean; cropFrom?: P } | null>(null);
  const tools = draw?.tools ?? [];
  const current = tools.includes(tool) ? tool : (tools[0] ?? "box");

  useEffect(() => {
    if (tools.length === 0) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const picked = KEYS[event.key.toLowerCase()];
      if (picked && tools.includes(picked)) setTool(picked);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tools.join(",")]);

  const at = (event: PointerEvent): P => {
    const rect = layer.current!.getBoundingClientRect();
    return [Math.round(share(event.clientX - rect.left, rect.width) * width), Math.round(share(event.clientY - rect.top, rect.height) * height)];
  };
  const placed = crop ? (cropAt ?? crop.at ?? { left: Math.round((width - crop.width) / 2), top: Math.round((height - crop.height) / 2) }) : null;

  const down = (event: PointerEvent) => {
    if (!draw && !crop) return;
    event.preventDefault();
    layer.current?.setPointerCapture?.(event.pointerId);
    const point = at(event);
    started.current = { screen: [event.clientX, event.clientY], at: point, points: [point], shift: event.shiftKey, ...(crop && placed ? { cropFrom: [placed.left, placed.top] as P } : {}) };
  };
  const move = (event: PointerEvent) => {
    const begun = started.current;
    if (!begun) return;
    const point = at(event);
    if (begun.cropFrom && crop) {
      setCropAt({ left: begun.cropFrom[0] + point[0] - begun.at[0], top: begun.cropFrom[1] + point[1] - begun.at[1] });
      return;
    }
    if (current === "brush" || current === "line") {
      begun.points.push(point);
      setLive({ kind: "stroke", points: begun.points.slice(), width: draw?.width ?? 2 });
    } else setLive({ kind: "box", x: begun.at[0], y: begun.at[1], w: point[0] - begun.at[0], h: point[1] - begun.at[1] });
  };
  const up = (event: PointerEvent) => {
    const begun = started.current;
    started.current = null;
    setLive(null);
    if (!begun) return;
    const point = at(event);
    if (begun.cropFrom && crop) {
      const left = begun.cropFrom[0] + point[0] - begun.at[0];
      const top = begun.cropFrom[1] + point[1] - begun.at[1];
      setCropAt(null);
      crop.onPlace(left, top);
      return;
    }
    if (!draw) return;
    const click = Math.hypot(event.clientX - begun.screen[0], event.clientY - begun.screen[1]) < CLICK;
    if (current === "brush" || current === "line") {
      const last = [...draw.marks].reverse().find((mark) => mark.kind === "stroke");
      // Shift-click: a straight piece from where the last stroke ended.
      if (click && begun.shift && last && last.kind === "stroke") draw.onMark(current, { kind: "stroke", points: [...last.points, point], width: last.width });
      else if (!click) draw.onMark(current, { kind: "stroke", points: [...begun.points, point], width: draw.width });
      return;
    }
    if (click) {
      if (current === "point") draw.onMark("point", { kind: "point", x: point[0], y: point[1] });
      return;
    }
    draw.onMark(current, { kind: "box", x: begun.at[0], y: begun.at[1], w: point[0] - begun.at[0], h: point[1] - begun.at[1] });
  };

  const shown = [...(draw?.marks ?? []), ...(live ? [live] : [])];
  return (
    <div class="task-stage">
      {tools.length > 0 ? <ToolPalette current={current as DrawTool} tools={tools as DrawTool[]} onPick={(picked) => setTool(picked as PlaceTool)} /> : null}
      <span class="task-stage__frame">
        <img class="task-canvas__picture" src={src} alt={name} draggable={false} />
        <span class={`task-stage__marks${draw || crop ? " task-stage__marks--live" : ""}`} ref={layer} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => ((started.current = null), setLive(null))}>
          {shown.map((mark, index) => (
            <Drawn key={index} mark={mark} width={width} height={height} />
          ))}
          {crop && placed ? <PlaceOutline box={{ left: share(placed.left, width), top: share(placed.top, height), width: share(crop.width, width), height: share(crop.height, height) }} size={COPY.form.picture.size(crop.width, crop.height)} /> : null}
        </span>
      </span>
    </div>
  );
}
