"use client";
import { useRef, useState } from "react";
import { message, remember, rpc, teacherPath, type Room } from "../lib/client";

export default function CreateRoomForm({
  template,
  onCancel,
}: {
  template?: Pick<Room, "motto" | "named" | "allow_handoff">;
  onCancel?: () => void;
}) {
  const [motto, setMotto] = useState(template?.motto ?? ""),
    [extra, setExtra] = useState(""),
    [named, setNamed] = useState(template?.named ?? false),
    [handoff, setHandoff] = useState(template?.allow_handoff ?? false),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const submitting = useRef(false);
  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setErr("");
    try {
      const result = await rpc<{ code: string; secret: string }>("create", {
        motto,
        extra,
        named,
        allow_handoff: handoff,
      });
      remember({ ...result, motto: motto.trim(), extra: extra.trim() });
      void navigator.storage?.persist?.().catch(() => false);
      location.assign(teacherPath(result.code, result.secret));
    } catch (e) {
      setErr(message(e));
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={make}>
      <label htmlFor="motto">Motto der Schatzkiste</label>
      <input
        id="motto"
        autoFocus
        required
        maxLength={160}
        value={motto}
        placeholder="Welche Wörter gehören zum Wald?"
        onChange={(e) => setMotto(e.target.value)}
      />
      <label htmlFor="create-extra">Zusatz</label>
      <input
        id="create-extra"
        type="text"
        maxLength={80}
        value={extra}
        placeholder="z. B. Klasse 3a, Nr. 2 oder 12.12.2026"
        onChange={(e) => setExtra(e.target.value)}
      />
      <label className="check">
        <input
          type="checkbox"
          aria-describedby="name-mode-hint"
          checked={named}
          onChange={(e) => setNamed(e.target.checked)}
        />{" "}
        Kinder geben ihren Vornamen ein
      </label>
      <small id="name-mode-hint" className="nameModeHint">
        Mit Häkchen verwenden die Kinder ihren Vornamen. Ohne Häkchen bekommen
        sie einen Tiernamen.
      </small>
      <label className="check">
        <input
          type="checkbox"
          checked={handoff}
          onChange={(e) => setHandoff(e.target.checked)}
        />
        iPad-Weitergabe erlauben
      </label>
      <div className="tools">
        <button disabled={busy || !motto.trim()}>
          {onCancel ? "Kopie erstellen" : "Kiste öffnen"}
        </button>
        {onCancel && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Abbrechen
          </button>
        )}
      </div>
      {err && <p role="alert">{err}</p>}
    </form>
  );
}
