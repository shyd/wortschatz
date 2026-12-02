"use client";
import { useEffect, useState } from "react";
import { Archive, KeyRound, Plus, Library, FolderOpen } from "lucide-react";
import { Header } from "./chrome";
import {
  rpc,
  saved,
  remember,
  teacherPath,
  message,
  type Saved,
} from "../lib/client";
export default function Home() {
  const [list, setList] = useState<Saved[]>([]),
    [code, setCode] = useState(""),
    [create, setCreate] = useState(false),
    [motto, setMotto] = useState(""),
    [named, setNamed] = useState(false),
    [handoff, setHandoff] = useState(false),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  useEffect(() => {
    const refresh = () => setList(saved());
    refresh();
    window.addEventListener("pageshow", refresh);
    return () => window.removeEventListener("pageshow", refresh);
  }, []);
  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const result = await rpc<{ code: string; secret: string }>("create", {
        motto,
        named,
        allow_handoff: handoff,
      });
      remember({ ...result, motto });
      void navigator.storage?.persist?.().catch(() => false);
      location.assign(teacherPath(result.code, result.secret));
    } catch (e) {
      setErr(message(e));
      setBusy(false);
    }
  }
  return (
    <>
      <Header home />
      <main className="wrap home">
        <section className="hero">
          <div>
            <h1>
              Eine Schatzkiste
              <br />
              <em>für eure Wörter.</em>
            </h1>
            <p>
              Öffne eine Schatzkiste und sammle mit deiner Klasse Wörter und
              Sätze zu einem Motto.
            </p>
          </div>
          <img
            src="/schatzkiste.svg"
            width="360"
            height="230"
            alt="Offene Schatzkiste mit bunten Wortkarten"
          />
        </section>
        <div className="actions">
          <section className="panel">
            <span className="tile mint">
              <Archive />
            </span>
            <h2>Neue Schatzkiste</h2>
            <p>
              Lege als Lehrkraft das Motto fest und lade die Kinder mit einem
              QR-Code ein.
            </p>
            {create ? (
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
                  Mit Häkchen verwenden die Kinder ihren Vornamen. Ohne Häkchen
                  bekommen sie einen Tiernamen.
                </small>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={handoff}
                    onChange={(e) => setHandoff(e.target.checked)}
                  />
                  iPad-Weitergabe erlauben
                </label>
                <button disabled={busy || !motto.trim()}>Kiste öffnen</button>
              </form>
            ) : (
              <button className="secondary" onClick={() => setCreate(true)}>
                <Plus size={18} /> Schatzkiste erstellen
              </button>
            )}
            {err && <p role="alert">{err}</p>}
          </section>
          <section className="panel">
            <span className="tile peach">
              <KeyRound />
            </span>
            <h2>Kiste beitreten</h2>
            <p>
              Scanne den QR-Code deiner Lehrkraft oder gib hier deinen Code ein.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                location.assign("/k/" + code.trim().toUpperCase());
              }}
            >
              <label htmlFor="code">Beitrittscode</label>
              <div className="row">
                <input
                  id="code"
                  placeholder="8-stelliger Code"
                  value={code}
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={8}
                  pattern="[A-Fa-f0-9]{8}"
                  required
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
                <button>Beitreten</button>
              </div>
            </form>
          </section>
        </div>
        <section id="meine-kisten" className="saved">
          <h2>
            <Library /> Meine Schatzkisten
          </h2>
          {list.length ? (
            list.map((x) => (
              <a
                className="savedLink"
                key={x.code}
                href={teacherPath(x.code, x.secret)}
              >
                <FolderOpen />
                {x.motto}
              </a>
            ))
          ) : (
            <p>
              Hier findest du die Schatzkisten, die du auf diesem Gerät leitest.
            </p>
          )}
        </section>
      </main>
    </>
  );
}
