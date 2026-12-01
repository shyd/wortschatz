"use client";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Ellipsis, Maximize, Minimize, LogOut } from "lucide-react";

export default function TafelMenu({
  surface,
  onLeave,
  children,
}: {
  surface: RefObject<HTMLElement | null>;
  onLeave: () => void;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const sync = () =>
      setFullscreen(document.fullscreenElement === surface.current);
    const outside = (ev: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(ev.target as Node))
        menu.current.open = false;
    };
    const escape = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        trigger.current?.focus();
      }
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [surface]);
  const supported =
    document.fullscreenEnabled &&
    typeof surface.current?.requestFullscreen === "function";
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === surface.current)
        await document.exitFullscreen();
      else await surface.current?.requestFullscreen();
      setError("");
      if (menu.current) menu.current.open = false;
      trigger.current?.focus();
    } catch {
      setError("Der Browser konnte das Vollbild nicht umschalten.");
    }
  }
  async function leave() {
    if (
      !confirm(
        "Tafelansicht verlassen? In der Verwaltung werden die Namen wieder sichtbar.",
      )
    )
      return;
    if (document.fullscreenElement === surface.current) {
      try {
        await document.exitFullscreen();
      } catch {
        setError("Bitte beende zuerst das Browser-Vollbild.");
        return;
      }
    }
    onLeave();
  }
  return (
    <details className="tafelMenu" ref={menu}>
      <summary ref={trigger} aria-label="Tafelmenü" title="Tafelmenü">
        <Ellipsis size={22} />
      </summary>
      <div className="tafelMenuPanel">
        {children}
        {supported && (
          <button className="secondary" onClick={toggleFullscreen}>
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}{" "}
            {fullscreen ? "Vollbild beenden" : "Vollbild einschalten"}
          </button>
        )}
        <button className="link" onClick={leave}>
          <LogOut size={18} /> Tafelansicht verlassen
        </button>
        {error && <p role="status">{error}</p>}
      </div>
    </details>
  );
}
