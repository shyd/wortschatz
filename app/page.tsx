"use client";
import { useEffect, useState } from "react";
import { Archive, ChevronRight, KeyRound, Plus, Library } from "lucide-react";
import { Header } from "./chrome";
import CreateRoomForm from "./create-room-form";
import { saved, teacherPath, type Saved } from "../lib/client";
export default function Home() {
  const [list, setList] = useState<Saved[]>([]),
    [code, setCode] = useState(""),
    [create, setCreate] = useState(false);
  useEffect(() => {
    const refresh = () => setList(saved());
    refresh();
    window.addEventListener("pageshow", refresh);
    return () => window.removeEventListener("pageshow", refresh);
  }, []);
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
              <CreateRoomForm />
            ) : (
              <button className="secondary" onClick={() => setCreate(true)}>
                <Plus size={18} /> Schatzkiste erstellen
              </button>
            )}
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
            <ul className="savedRooms" role="list">
              {list.map((x) => (
                <li key={x.code}>
                  <a className="savedLink" href={teacherPath(x.code, x.secret)}>
                    <img src="/icon.svg" width={44} height={44} alt="" />
                    <div className="savedRoomDetails">
                      <strong>{x.motto}</strong>
                      {x.extra && (
                        <span className="savedRoomExtra">{x.extra}</span>
                      )}
                      <small className="savedRoomCode">Code {x.code}</small>
                    </div>
                    <ChevronRight
                      className="savedRoomArrow"
                      size={20}
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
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
