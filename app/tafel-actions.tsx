"use client";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Maximize, Minimize, LogOut } from "lucide-react";

export default function TafelActions({
  surface,
  onLeave,
  children,
}: {
  surface: RefObject<HTMLElement | null>;
  onLeave: () => void;
  children: ReactNode;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const [supported, setSupported] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const sync = () =>
      setFullscreen(document.fullscreenElement === surface.current);
    setSupported(
      document.fullscreenEnabled &&
        typeof surface.current?.requestFullscreen === "function",
    );
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [surface]);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === surface.current)
        await document.exitFullscreen();
      else await surface.current?.requestFullscreen();
      setError("");
    } catch {
      setError("Der Browser konnte das Vollbild nicht umschalten.");
    }
  }
  async function leave() {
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
  const fullscreenLabel = fullscreen
    ? "Vollbild beenden"
    : "Vollbild einschalten";
  return (
    <div className="tafelActions">
      {children}
      {supported && (
        <button
          className="secondary"
          onClick={toggleFullscreen}
          aria-label={fullscreenLabel}
          title={fullscreenLabel}
        >
          {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      )}
      <button
        className="secondary"
        onClick={leave}
        aria-label="Tafelansicht verlassen"
      >
        <LogOut size={18} /> Verlassen
      </button>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
