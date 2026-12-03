"use client";
import { Check } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import {
  label,
  noteColors,
  type Entry,
  type Member,
  type NoteColor,
} from "../lib/client";
import type { Act } from "./room";

export function TeacherDialog({
  entry,
  member,
  colorOnly = !!entry?.member,
  round,
  act,
  close,
}: {
  entry?: Entry;
  member?: Member;
  colorOnly?: boolean;
  round: number;
  act: Act;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef(false);
  const [id] = useState(() => entry?.id ?? crypto.randomUUID());
  const [body, setBody] = useState(entry?.body ?? "");
  const [color, setColor] = useState<NoteColor>(entry?.color ?? "yellow");
  const [withEntries, setWithEntries] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const title = member
    ? "Kind löschen"
    : colorOnly
      ? entry?.member
        ? "Zettelfarbe ändern"
        : "Kartenfarbe ändern"
      : entry
        ? "Karte bearbeiten"
        : "Eigene Karte hinzufügen";
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function perform(
    action: string,
    data: Record<string, unknown>,
    onSuccess: () => void,
  ) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(false);
    try {
      if (await act(action, data)) onSuccess();
      else setError(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function chooseColor(value: NoteColor) {
    if (!entry) {
      setColor(value);
      return;
    }
    await perform("color_entry", { id, color: value }, () => {
      setColor(value);
      if (colorOnly) dialog.current?.close();
    });
  }

  function save() {
    if (colorOnly) return;
    const action = member
      ? "remove_member"
      : deleting
        ? "remove"
        : entry
          ? "edit_card"
          : "add_card";
    const data = member
      ? { id: member.id, with_entries: withEntries }
      : { id, body, color, round };
    void perform(action, data, () => dialog.current?.close());
  }

  return (
    <dialog
      ref={dialog}
      className="panel editDialog"
      aria-label={title}
      onClose={close}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <h2>{title}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {member ? (
          <>
            <p>{label(member)} verliert den Zugang zu dieser Kiste.</p>
            <label className="check">
              <input
                type="checkbox"
                checked={withEntries}
                onChange={(event) => setWithEntries(event.target.checked)}
              />{" "}
              Auch Beiträge löschen
            </label>
          </>
        ) : deleting ? (
          <p>Diese Karte endgültig löschen?</p>
        ) : (
          <>
            {colorOnly && entry ? (
              <p className="fullword">{entry.body}</p>
            ) : (
              <label className="cardTextField">
                Kartentext
                <textarea
                  required
                  maxLength={400}
                  rows={4}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                />
              </label>
            )}
            <div className="notePalette" role="group" aria-label="Farbe">
              {(Object.entries(noteColors) as [NoteColor, string][]).map(
                ([value, name]) => (
                  <button
                    key={value}
                    type="button"
                    className={"noteColor " + value}
                    aria-pressed={color === value}
                    aria-label={name}
                    disabled={busy}
                    onClick={() => void chooseColor(value)}
                  >
                    {color === value && <Check size={18} aria-hidden="true" />}
                  </button>
                ),
              )}
            </div>
          </>
        )}
        {error && (
          <p role="alert">Das hat nicht geklappt. Bitte versuche es erneut.</p>
        )}
        <div className="tools">
          {!colorOnly && (
            <button
              className={member || deleting ? "danger" : undefined}
              disabled={busy || (!member && !deleting && !body.trim())}
            >
              {member
                ? "Kind löschen"
                : deleting
                  ? "Endgültig löschen"
                  : "Speichern"}
            </button>
          )}
          {!member && entry && !colorOnly && !deleting && (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => setDeleting(true)}
            >
              Karte löschen
            </button>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            {colorOnly ? "Schließen" : "Abbrechen"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
