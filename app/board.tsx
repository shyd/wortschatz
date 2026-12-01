"use client";
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Scan } from "lucide-react";
import { type Entry, type Member, label } from "../lib/client";
import type { Act } from "./room";

type Point = { x: number; y: number };
type Camera = Point & { scale: number };
type NotePosition = Point & { id: string };
type Gesture =
  | { kind: "note"; start: Point; note: NotePosition; moved: boolean }
  | { kind: "pan"; start: Point; camera: Camera }
  | { kind: "pinch"; center: Point; distance: number; camera: Camera };

const initialCamera = { x: 0, y: 0, scale: 1 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const limit = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

// Preserve the board coordinate beneath the fingers as their midpoint moves.
function zoomAround(
  camera: Camera,
  from: Point,
  to: Point,
  scale: number,
): Camera {
  const factor = scale / camera.scale;
  return {
    scale,
    x: to.x - (from.x - camera.x) * factor,
    y: to.y - (from.y - camera.y) * factor,
  };
}

export default function Board({
  entries,
  members,
  show,
  showNames,
  zoomHost,
  act,
}: {
  entries: Entry[];
  members: Member[];
  show: boolean;
  showNames: boolean;
  zoomHost: HTMLElement | null;
  act: Act;
}) {
  const view = useRef<HTMLDivElement>(null);
  const cameraRef = useRef(initialCamera);
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const fingers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<NotePosition | null>(null);
  const [pending, setPending] = useState<Record<string, NotePosition>>({});
  const saves = useRef(Promise.resolve());
  const [detail, setDetail] = useState("");
  const autoFit = useRef(false);
  const firstFrame = useRef(true);
  const minZoom = useRef(0.25);

  function position(next: Camera) {
    cameraRef.current = next;
    setCamera(next);
  }
  function zoom(factor: number) {
    const el = view.current;
    if (!el) return;
    const center = { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    const current = cameraRef.current;
    autoFit.current = false;
    position(
      zoomAround(
        current,
        center,
        center,
        limit(current.scale * factor, minZoom.current, 4),
      ),
    );
  }

  const left = Math.min(...entries.map((e) => e.x)),
    top = Math.min(...entries.map((e) => e.y));
  const right = Math.max(...entries.map((e) => e.x + 192)),
    bottom = Math.max(...entries.map((e) => e.y + 144));
  function fit() {
    const el = view.current;
    if (!el) return;
    const scale = Math.min(
      1,
      (el.clientWidth - 32) / (right - left),
      (el.clientHeight - 32) / (bottom - top),
    );
    minZoom.current = Math.min(0.25, scale);
    position({
      scale,
      x: (el.clientWidth - (left + right) * scale) / 2,
      y: (el.clientHeight - (top + bottom) * scale) / 2,
    });
  }
  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (autoFit.current) fit();
    });
    observer.observe(el);
    if (autoFit.current || firstFrame.current) fit();
    firstFrame.current = false;
    return () => observer.disconnect();
  }, [left, right, top, bottom]);

  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      if (fingers.current.size) return;
      autoFit.current = false;
      const current = cameraRef.current;
      const unit =
        ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? el.clientHeight : 1;
      if (ev.ctrlKey || ev.metaKey) {
        const rect = el.getBoundingClientRect(),
          anchor = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
        position(
          zoomAround(
            current,
            anchor,
            anchor,
            limit(
              current.scale * Math.exp(-ev.deltaY * unit * 0.012),
              minZoom.current,
              4,
            ),
          ),
        );
      } else
        position({
          ...current,
          x: current.x - ev.deltaX * unit,
          y: current.y - ev.deltaY * unit,
        });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  function point(ev: PointerEvent<HTMLDivElement>): Point {
    const rect = ev.currentTarget.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }
  function startNavigation() {
    const [a, b] = fingers.current.values(),
      current = cameraRef.current;
    if (b)
      gesture.current = {
        kind: "pinch",
        camera: current,
        center: middle(a, b),
        distance: Math.max(1, distance(a, b)),
      };
    else
      gesture.current = a ? { kind: "pan", camera: current, start: a } : null;
  }
  function down(ev: PointerEvent<HTMLDivElement>) {
    if (ev.button !== 0) return;
    const at = point(ev);
    fingers.current.set(ev.pointerId, at);
    ev.currentTarget.setPointerCapture(ev.pointerId);
    autoFit.current = false;
    const id = (ev.target as Element).closest<HTMLElement>("[data-note]")
      ?.dataset.note;
    const note = id && (pending[id] ?? entries.find((e) => e.id === id));
    if (fingers.current.size === 1 && note) {
      gesture.current = {
        kind: "note",
        start: at,
        note: { id: note.id, x: note.x, y: note.y },
        moved: false,
      };
    } else {
      setPreview(null);
      startNavigation();
    }
  }
  function destination(
    g: Extract<Gesture, { kind: "note" }>,
    at: Point,
  ): NotePosition {
    const scale = cameraRef.current.scale;
    return {
      id: g.note.id,
      x: limit(
        Math.round(g.note.x + (at.x - g.start.x) / scale),
        -100000,
        100000,
      ),
      y: limit(
        Math.round(g.note.y + (at.y - g.start.y) / scale),
        -100000,
        100000,
      ),
    };
  }
  function move(ev: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || !fingers.current.has(ev.pointerId)) return;
    const at = point(ev);
    fingers.current.set(ev.pointerId, at);
    const [a, b] = fingers.current.values();
    if (g.kind === "pinch") {
      const scale = limit(
        (g.camera.scale * distance(a, b)) / g.distance,
        minZoom.current,
        4,
      );
      position(zoomAround(g.camera, g.center, middle(a, b), scale));
    } else if (g.kind === "pan") {
      position({
        ...g.camera,
        x: g.camera.x + at.x - g.start.x,
        y: g.camera.y + at.y - g.start.y,
      });
    } else if (g.moved || distance(at, g.start) >= 5) {
      g.moved = true;
      setPreview(destination(g, at));
    }
  }
  function save(at: NotePosition) {
    setPending((previous) => ({ ...previous, [at.id]: at }));
    // A second quick drag may finish before the first write is acknowledged.
    saves.current = saves.current.then(async () => {
      try {
        await act("move", { ...at });
      } finally {
        setPending((previous) => {
          if (previous[at.id] !== at) return previous;
          const next = { ...previous };
          delete next[at.id];
          return next;
        });
      }
    });
  }
  function finish(ev: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    if (!fingers.current.delete(ev.pointerId)) return;
    const g = gesture.current;
    if (!cancelled && g?.kind === "note") {
      const at = point(ev);
      if (g.moved || distance(at, g.start) >= 5) save(destination(g, at));
      else setDetail(g.note.id);
    }
    setPreview(null);
    startNavigation();
  }

  const selected = entries.find((e) => e.id === detail);
  const zoomControls = (
    <div className="zoomControls">
      <button
        className="secondary"
        aria-label="Verkleinern"
        disabled={camera.scale <= minZoom.current}
        onClick={() => zoom(1 / 1.25)}
      >
        <Minus size={18} />
      </button>
      <button
        className="link zoomValue"
        aria-label="Originalgröße wiederherstellen"
        title="Originalgröße wiederherstellen"
        onClick={() => zoom(1 / camera.scale)}
      >
        {Math.round(camera.scale * 100)} %
      </button>
      <button
        className="secondary"
        aria-label="Vergrößern"
        disabled={camera.scale >= 4}
        onClick={() => zoom(1.25)}
      >
        <Plus size={18} />
      </button>
    </div>
  );
  const controls = (
    <div className="boardtools">
      {zoomControls}
      <button
        className="secondary"
        onClick={() => {
          autoFit.current = true;
          fit();
        }}
      >
        <Scan size={17} />
        Alles zeigen
      </button>
    </div>
  );
  return (
    <>
      {show ? zoomHost && createPortal(controls, zoomHost) : controls}
      <div
        className="board"
        ref={view}
        aria-label="Zettelwand"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(ev) => finish(ev, false)}
        onPointerCancel={(ev) => finish(ev, true)}
        onLostPointerCapture={(ev) => finish(ev, true)}
        style={{
          backgroundPosition: camera.x + "px " + camera.y + "px",
          backgroundSize: 16 * camera.scale + "px " + 16 * camera.scale + "px",
        }}
      >
        <div
          className="boardWorld"
          style={{
            transform:
              "translate(" +
              camera.x +
              "px," +
              camera.y +
              "px) scale(" +
              camera.scale +
              ")",
          }}
        >
          {entries.map((e) => {
            const at = preview?.id === e.id ? preview : (pending[e.id] ?? e);
            const author = members.find((m) => m.id === e.member);
            return (
              <button
                key={e.id}
                data-note={e.id}
                className={"note n" + (e.id.charCodeAt(0) % 4)}
                style={{
                  left: at.x,
                  top: at.y,
                  zIndex: preview?.id === e.id ? 2 : 1,
                }}
                onClick={(ev) => {
                  if (ev.detail === 0) setDetail(e.id);
                }}
              >
                <span>{e.body}</span>
                {showNames && author && <small>{label(author)}</small>}
              </button>
            );
          })}
        </div>
      </div>
      {selected && (
        <div className="overlay">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Wortzettel"
            className="panel dialog"
          >
            <p className="fullword">{selected.body}</p>
            <button autoFocus onClick={() => setDetail("")}>
              Schließen
            </button>
          </section>
        </div>
      )}
    </>
  );
}
