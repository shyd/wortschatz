"use client";
import {
  Component,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  createRef,
} from "react";
import {
  Clipboard,
  Copy,
  Eye,
  EyeOff,
  Grid2X2,
  List,
  Monitor,
  Pause,
  Play,
  Palette,
  Pencil,
  Plus,
  QrCode,
  Settings,
  Share2,
  Trash2,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import QRCode from "qrcode";
import {
  type Entry,
  type Member,
  type Room,
  label,
  teacherPath,
} from "../lib/client";
import type { Act } from "./room";
import Board from "./board";
import { TeacherDialog } from "./teacher-dialogs";
import CreateRoomForm from "./create-room-form";
import TafelActions from "./tafel-actions";
import { Header } from "./chrome";
type Rows = {
  entries: Entry[];
  members: Member[];
  show: boolean;
  showNames: boolean;
  edit: (entry: Entry, colorOnly?: boolean) => void;
  act: Act;
};
function InviteRoster({ members }: { members: Member[] }) {
  return (
    <section className="inviteRoster" aria-label="Teilnehmende">
      <h3 aria-live="polite">
        {members.length} {members.length === 1 ? "Kind" : "Kinder"} dabei
      </h3>
      {members.length > 0 && (
        <ul role="list" aria-label="Kinder in der Kiste" tabIndex={0}>
          {members.map((member) => (
            <li key={member.id}>{label(member)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function InviteLink({ url }: { url: string }) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Beitrittslink kopiert.");
    } catch {
      window.prompt("Beitrittslink zum Kopieren", url);
    }
  }

  async function share() {
    setMessage("");
    try {
      await navigator.share({ title: "Zur Wortschatz-Kiste", url });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setMessage("Teilen ist hier nicht möglich. Tippe auf „Link kopieren“.");
    }
  }

  return (
    <>
      <div className="tools">
        {typeof navigator !== "undefined" &&
          typeof navigator.share === "function" && (
            <button className="secondary" onClick={share}>
              <Share2 size={18} /> Beitrittslink teilen
            </button>
          )}
        <button className="secondary" onClick={copy}>
          <Clipboard size={18} /> Link kopieren
        </button>
      </div>
      <small role="status">{message}</small>
    </>
  );
}

class WordList extends Component<Rows> {
  box = createRef<HTMLDivElement>();
  getSnapshotBeforeUpdate() {
    const el = this.box.current;
    if (!el || el.scrollTop < 2) return null;
    const row = Array.from(el.children).find(
      (n) => n.getBoundingClientRect().bottom > el.getBoundingClientRect().top,
    );
    return row ? { id: row.id, y: row.getBoundingClientRect().top } : null;
  }
  componentDidUpdate(
    _: Rows,
    __: unknown,
    anchor: { id: string; y: number } | null,
  ) {
    const el = this.box.current,
      row = anchor && document.getElementById(anchor.id);
    if (el && row && anchor)
      el.scrollTop += row.getBoundingClientRect().top - anchor.y;
  }
  render() {
    return (
      <div ref={this.box} className="words">
        {this.props.entries.map((e) => {
          const m = this.props.members.find((m) => m.id === e.member);
          return (
            <article id={"w" + e.id} key={e.id}>
              <div>
                <strong>{e.body}</strong>
                {this.props.showNames && !e.member && (
                  <small>Karte der Lehrkraft</small>
                )}
                {this.props.showNames && m && <small>{label(m)}</small>}
              </div>
              <div className="wordActions">
                <button
                  className={"noteColor " + (e.color ?? "yellow")}
                  onClick={() => this.props.edit(e, true)}
                  aria-label={
                    e.member ? "Zettelfarbe ändern" : "Kartenfarbe ändern"
                  }
                >
                  <Palette size={17} />
                </button>
                {!e.member && (
                  <button
                    className="secondary"
                    onClick={() => this.props.edit(e)}
                    aria-label="Karte bearbeiten"
                  >
                    <Pencil size={17} />
                  </button>
                )}
                {!this.props.show && e.member && (
                  <button
                    className="icon"
                    aria-label={"Beitrag entfernen: " + e.body}
                    onClick={() => {
                      if (confirm("Diesen Beitrag entfernen?"))
                        void this.props.act("remove", { id: e.id });
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    );
  }
}
export default function Teacher({
  room,
  act,
  secret,
  status,
}: {
  room: Room;
  act: Act;
  secret: string;
  status: ReactNode;
}) {
  const [tab, setTab] = useState("list"),
    [sort, setSort] = useState("time"),
    [show, setShow] = useState(false),
    [revealed, setRevealed] = useState(false),
    [presentationSort, setPresentationSort] = useState("time"),
    [frozen, setFrozen] = useState<{ round: number; ids: Set<string> } | null>(
      null,
    ),
    [tool, setTool] = useState(room.members.length ? "" : "join"),
    [qr, setQr] = useState(""),
    [motto, setMotto] = useState(room.motto),
    [extra, setExtra] = useState(room.extra ?? ""),
    [copy, setCopy] = useState(false),
    [savingDetails, setSavingDetails] = useState(false),
    [copied, setCopied] = useState(""),
    [savingHandoff, setSavingHandoff] = useState(false),
    [editor, setEditor] = useState<{
      entry?: Entry;
      member?: Member;
      colorOnly?: boolean;
    } | null>(null);
  const surface = useRef<HTMLElement>(null);
  const qrDialog = useRef<HTMLDialogElement>(null);
  const [zoomHost, setZoomHost] = useState<HTMLDivElement | null>(null);
  const link =
    typeof window === "undefined" ? "" : location.origin + "/k/" + room.code;
  useEffect(() => {
    if (link)
      QRCode.toString(link, { type: "svg", margin: 4 })
        .then((svg) =>
          setQr("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)),
        )
        .catch(() => setQr(""));
  }, [link]);
  const freeze = frozen?.round === room.round ? frozen : null;
  const entries = freeze
    ? room.entries.filter((e) => !e.member || freeze.ids.has(e.id))
    : room.entries;
  const memberName = (id: string | null) => {
    const m = room.members.find((x) => x.id === id);
    return m ? label(m) : "";
  };
  const order = show ? presentationSort : sort;
  const showNames = !show || revealed;
  const sorted = [...entries].sort((a, b) =>
    order === "word"
      ? a.body.localeCompare(b.body, "de")
      : order === "author"
        ? memberName(a.member).localeCompare(memberName(b.member), "de")
        : b.created.localeCompare(a.created),
  );
  function toggle(key: string) {
    setTool(tool === key ? "" : key);
    setMotto(room.motto);
    setExtra(room.extra ?? "");
    setCopy(false);
    setCopied("");
  }
  const sortControl = (
    <label className="sort">
      Sortieren nach{" "}
      <select value={sort} onChange={(e) => setSort(e.target.value)}>
        <option value="time">Eingang · neueste zuerst</option>
        <option value="word">Wort · A bis Z</option>
        <option value="author">Absender</option>
      </select>
    </label>
  );
  const activeMembers = room.members.filter((member) => member.active);
  const newCount =
    room.entries.filter((e) => e.member).length -
    entries.filter((e) => e.member).length;
  const freezeLabel = !freeze
    ? "Tafelbild einfrieren"
    : newCount === 0
      ? "Tafelbild freigeben"
      : newCount === 1
        ? "1 neuen Beitrag übernehmen"
        : newCount + " neue Beiträge übernehmen";
  const addCard = (
    <button
      className="secondary addCard"
      aria-label="Eigene Karte hinzufügen"
      title="Eigene Karte hinzufügen"
      onClick={() => setEditor({})}
    >
      <Plus size={18} /> <span>Eigene Karte</span>
    </button>
  );
  return (
    <>
      {!show && <Header />}
      <main ref={surface} className={show ? "project" : "wrap"}>
        {status}
        {!show && (
          <div className="roomTitle">
            <span className="eyebrow">MEINE SCHATZKISTE</span>
            <h1>{room.motto}</h1>
            {room.extra && <p className="roomExtra">{room.extra}</p>}
          </div>
        )}
        <div className="teacherGrid">
          {!show && (
            <nav aria-label="Werkzeuge">
              {(
                [
                  [QrCode, "Einladen", "join"],
                  [Users, "Kinder", "kids"],
                  [Settings, "Kiste verwalten", "settings"],
                ] as const
              ).map(([Icon, title, key]) => {
                return (
                  <button
                    key={key}
                    className={"secondary " + (tool === key ? "selected" : "")}
                    onClick={() => toggle(key)}
                  >
                    <Icon size={19} />
                    {title}
                  </button>
                );
              })}
              <button
                className="secondary"
                onClick={() => {
                  setTool("");
                  setShow(true);
                }}
              >
                <Monitor size={19} /> Tafelansicht
              </button>
            </nav>
          )}
          <div className="collection">
            {!show && tool === "join" && (
              <section className="panel control invite">
                <div>
                  <h2>Kinder einladen</h2>
                  <p>
                    Scanne den QR-Code oder öffne die Startseite und gib den
                    Beitrittscode ein.
                  </p>
                  <label>Beitrittscode</label>
                  <strong className="code">{room.code}</strong>
                  <InviteLink url={link} />
                  <InviteRoster members={activeMembers} />
                </div>
                {qr && (
                  <>
                    <button
                      className="qrPreview secondary"
                      aria-label="QR-Code vergrößern"
                      aria-haspopup="dialog"
                      onClick={() => qrDialog.current?.showModal()}
                    >
                      <img
                        alt="QR-Code zum Beitreten"
                        src={qr}
                        width="180"
                        height="180"
                      />
                      <span>
                        <ZoomIn size={18} /> Vergrößern
                      </span>
                    </button>
                    <dialog
                      ref={qrDialog}
                      className="qrDialog"
                      aria-label="Großer QR-Code zum Beitreten"
                    >
                      <div className="qrBar">
                        <div>
                          Beitrittscode <strong>{room.code}</strong>
                        </div>
                        <button
                          className="secondary"
                          onClick={() => qrDialog.current?.close()}
                        >
                          <X size={18} /> Schließen
                        </button>
                      </div>
                      <button
                        type="button"
                        className="qrDismiss"
                        aria-label="QR-Großansicht schließen"
                        onClick={() => qrDialog.current?.close()}
                      >
                        <img alt="QR-Code zum Beitreten" src={qr} />
                      </button>
                      <InviteRoster members={activeMembers} />
                    </dialog>
                  </>
                )}
              </section>
            )}
            {!show && tool === "kids" && (
              <section className="panel control">
                <h2>Kinder in der Kiste</h2>
                {!room.members.some((m) => m.active) && (
                  <p>Hier erscheinen die Kinder nach dem Beitritt.</p>
                )}
                {room.members
                  .filter((m) => m.active)
                  .map((m) => (
                    <div className="member" key={m.id}>
                      <strong>{label(m)}</strong>
                      <div
                        className={
                          room.named ? "memberActions" : "memberActions unnamed"
                        }
                      >
                        <button
                          className="secondary"
                          onClick={() =>
                            void act("mute", { id: m.id, muted: !m.muted })
                          }
                        >
                          {m.muted
                            ? "Schreibpause beenden"
                            : "Schreibpause geben"}
                        </button>
                        {room.named && (
                          <button
                            className="secondary"
                            onClick={() =>
                              void act("allow_rename", {
                                id: m.id,
                                allowed: !m.may_rename,
                              })
                            }
                          >
                            {m.may_rename
                              ? "Namensänderung sperren"
                              : "Namensänderung erlauben"}
                          </button>
                        )}
                        <button
                          className="danger"
                          onClick={() => setEditor({ member: m })}
                        >
                          Kind löschen
                        </button>
                      </div>
                    </div>
                  ))}
              </section>
            )}
            {!show && tool === "settings" && (
              <section className="panel control">
                <h2>Kiste verwalten</h2>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!room.allow_handoff}
                    disabled={savingHandoff}
                    onChange={async (event) => {
                      setSavingHandoff(true);
                      try {
                        await act("handoff_setting", {
                          allow_handoff: event.target.checked,
                        });
                      } finally {
                        setSavingHandoff(false);
                      }
                    }}
                  />
                  iPad-Weitergabe erlauben
                </label>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (savingDetails) return;
                    setSavingDetails(true);
                    try {
                      if (await act("motto", { motto, extra })) {
                        setCopy(false);
                        setTool("");
                      }
                    } finally {
                      setSavingDetails(false);
                    }
                  }}
                >
                  <label htmlFor="edit">Motto ändern</label>
                  <input
                    id="edit"
                    maxLength={160}
                    required
                    value={motto}
                    onChange={(e) => setMotto(e.target.value)}
                  />
                  <label htmlFor="edit-extra">Zusatz</label>
                  <input
                    id="edit-extra"
                    type="text"
                    maxLength={80}
                    placeholder="z. B. Klasse 3a, Nr. 2 oder 12.12.2026"
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                  />
                  <div className="tools">
                    <button disabled={savingDetails || !motto.trim()}>
                      Speichern
                    </button>
                  </div>
                </form>
                <div className="tools">
                  <button
                    className="secondary"
                    aria-expanded={copy}
                    onClick={() => setCopy(!copy)}
                  >
                    <Copy size={16} /> Kiste kopieren
                  </button>
                  <button
                    className="secondary"
                    onClick={async () => {
                      const url =
                        location.origin + teacherPath(room.code, secret);
                      try {
                        await navigator.clipboard.writeText(url);
                        setCopied("Leitungslink kopiert.");
                      } catch {
                        prompt("Privaten Leitungslink kopieren", url);
                      }
                    }}
                  >
                    <Clipboard size={16} /> Leitungslink kopieren
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      if (
                        confirm(
                          room.entries.filter((e) => e.member).length +
                            " Beiträge leeren? Alle Kinder bleiben in der Kiste.",
                        )
                      )
                        void act("clear", { round: room.round });
                    }}
                  >
                    Beiträge leeren
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (
                        confirm(
                          "Schatzkiste und alle Beiträge endgültig löschen?",
                        )
                      )
                        void act("delete");
                    }}
                  >
                    Kiste löschen
                  </button>
                </div>
                {copy && (
                  <section className="panel" aria-labelledby="copy-title">
                    <h3 id="copy-title">Kiste kopieren</h3>
                    <CreateRoomForm
                      template={room}
                      onCancel={() => setCopy(false)}
                    />
                  </section>
                )}
                <small role="status">{copied}</small>
              </section>
            )}
            <section className="panel">
              <div className="sectionHead">
                {show ? (
                  <>
                    <h1>{room.motto}</h1>
                    <TafelActions
                      surface={surface}
                      onLeave={() => {
                        setShow(false);
                        setFrozen(null);
                        setRevealed(false);
                      }}
                    >
                      {addCard}
                    </TafelActions>
                  </>
                ) : (
                  <h2>
                    Wortsammlung <small>{entries.length}</small>
                  </h2>
                )}
                <div className="collectionActions">
                  {!show && addCard}
                  <div className="switch">
                    <button
                      aria-pressed={tab === "list"}
                      onClick={() => setTab("list")}
                    >
                      <List size={18} /> <span>Liste</span>
                    </button>
                    <button
                      aria-pressed={tab === "board"}
                      onClick={() => setTab("board")}
                    >
                      <Grid2X2 size={18} /> <span>Zettelwand</span>
                    </button>
                  </div>
                  {show && (
                    <>
                      <button
                        className="secondary freezeButton"
                        aria-label={freezeLabel}
                        title={freezeLabel}
                        aria-pressed={!!freeze}
                        onClick={() =>
                          setFrozen(
                            freeze
                              ? null
                              : {
                                  round: room.round,
                                  ids: new Set(room.entries.map((e) => e.id)),
                                },
                          )
                        }
                      >
                        {freeze ? <Play size={18} /> : <Pause size={18} />}
                        <span>
                          {freeze
                            ? newCount
                              ? newCount + " neu"
                              : "Freigeben"
                            : "Einfrieren"}
                        </span>
                      </button>
                      <button
                        className="secondary"
                        disabled={tab === "board"}
                        onClick={() =>
                          setPresentationSort(
                            presentationSort === "time" ? "word" : "time",
                          )
                        }
                      >
                        {presentationSort === "time" ? "Neueste zuerst" : "A–Z"}
                      </button>
                      <button
                        className="secondary revealButton"
                        aria-pressed={revealed}
                        onClick={() => setRevealed(!revealed)}
                      >
                        {revealed ? <EyeOff size={18} /> : <Eye size={18} />}
                        {revealed ? "Namen ausblenden" : "Namen aufdecken"}
                      </button>
                      {tab === "board" && (
                        <div ref={setZoomHost} className="tafelZoom" />
                      )}
                    </>
                  )}
                </div>
              </div>
              {!entries.length ? (
                <div className="empty">
                  <Grid2X2 />
                  <p>Hier entsteht eure Wortsammlung.</p>
                  {!show && (
                    <button
                      className="secondary"
                      onClick={() => setTool("join")}
                    >
                      QR-Code zeigen
                    </button>
                  )}
                </div>
              ) : tab === "board" ? (
                <Board
                  entries={entries}
                  members={room.members}
                  zoomHost={zoomHost}
                  show={show}
                  showNames={showNames}
                  edit={(entry, colorOnly) => setEditor({ entry, colorOnly })}
                  act={act}
                />
              ) : (
                <>
                  {!show && sortControl}
                  <WordList
                    key={order}
                    entries={sorted}
                    members={room.members}
                    act={act}
                    show={show}
                    showNames={showNames}
                    edit={(entry, colorOnly) => setEditor({ entry, colorOnly })}
                  />
                </>
              )}
            </section>
          </div>
        </div>
        {editor && (
          <TeacherDialog
            {...editor}
            round={room.round}
            act={act}
            close={() => setEditor(null)}
          />
        )}
      </main>
    </>
  );
}
