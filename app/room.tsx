"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Archive, PenLine, Send } from "lucide-react";
import { Header } from "./chrome";
import Teacher from "./teacher";
import {
  backend,
  forget,
  get,
  gone,
  label,
  message,
  put,
  remember,
  rpc,
  saved,
  type Room,
} from "../lib/client";
export type Act = (
  action: string,
  data?: Record<string, unknown>,
) => Promise<boolean>;
type Profile = { token: string; caption: string };
type SelectProfile = (profile?: Profile, name?: string) => Promise<boolean>;
const denied = "Dieser Zugang ist nicht mehr gültig.";

function savedProfiles(key: string): Profile[] {
  try {
    const value: unknown = JSON.parse(get(key) || "[]");
    return Array.isArray(value)
      ? value.filter(
          (item) =>
            typeof item?.token === "string" &&
            typeof item?.caption === "string",
        )
      : [];
  } catch {
    return [];
  }
}

function rememberProfile(key: string, token: string, room: Room) {
  const member = room.members.find((item) => item.id === room.me);
  if (!member) return;
  const profiles = savedProfiles(key);
  const caption = label(member);
  const known = profiles.find((item) => item.token === token);
  if (known?.caption === caption) return;
  put(
    key,
    JSON.stringify(
      known
        ? profiles.map((item) =>
            item.token === token ? { token, caption } : item,
          )
        : [...profiles, { token, caption }],
    ),
  );
}

function forgetProfile(key: string, token: string) {
  put(
    key,
    JSON.stringify(savedProfiles(key).filter((item) => item.token !== token)),
  );
}

export default function RoomView({
  code,
  teacher,
}: {
  code: string;
  teacher: boolean;
}) {
  const [room, setRoom] = useState<Room | null>(null),
    [info, setInfo] = useState<{ motto: string; named: boolean } | null>(null),
    [terminal, setTerminal] = useState(""),
    [error, setError] = useState(""),
    [offline, setOffline] = useState(false),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
  const secret = useRef(""),
    pendingProfile = useRef(""),
    switching = useRef(false),
    seq = useRef(0),
    kidKey = "ws:kind:" + code,
    profileKey = "ws:profile:" + code;
  const fail = useCallback(
    (e: unknown) => {
      const msg = message(e);
      if (msg === gone || msg === denied) {
        setTerminal(msg);
        if (teacher && msg === gone) forget(code);
        if (!teacher) {
          if (msg === denied) forgetProfile(profileKey, secret.current);
          put(kidKey, "");
        }
      } else setError(msg);
    },
    [code, teacher, kidKey, profileKey],
  );
  const read = useCallback(
    async (action = "read") => {
      const ticket = ++seq.current;
      try {
        const next = await rpc<Room>(action, { code, secret: secret.current });
        if (ticket !== seq.current) return;
        setRoom(next);
        setOffline(false);
        if (teacher)
          remember({
            code,
            motto: next.motto,
            extra: next.extra,
            secret: secret.current,
          });
        else rememberProfile(profileKey, secret.current, next);
      } catch (e) {
        if (ticket === seq.current) {
          if (message(e) === gone || message(e) === denied) fail(e);
          else if (action === "open") fail(e);
          else setOffline(true);
        }
      }
    },
    [code, teacher, fail, profileKey],
  );
  useEffect(() => {
    let alive = true;
    secret.current = teacher
      ? location.hash.slice(1) ||
        saved().find((x) => x.code === code)?.secret ||
        ""
      : get(kidKey);
    if (secret.current) void read("open");
    else if (teacher)
      setTerminal("Zum Öffnen brauchst du den privaten Leitungslink.");
    else
      rpc<{ motto: string; named: boolean }>("info", { code })
        .then((x) => {
          if (alive) setInfo(x);
        })
        .catch((e) => {
          if (alive) fail(e);
        });
    return () => {
      alive = false;
      ++seq.current;
    };
  }, [code, teacher, kidKey, read, fail, version]);
  const topic = room?.topic;
  useEffect(() => {
    if (!topic || terminal) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    let reading = false,
      dirty = false,
      connected = false,
      lastCheck = 0;
    const sync = () => {
      if (!alive) return;
      dirty = true;
      if (timer || reading) return;
      timer = setTimeout(async () => {
        timer = undefined;
        dirty = false;
        reading = true;
        lastCheck = Date.now();
        try {
          await read();
        } finally {
          reading = false;
          if (dirty) sync();
        }
      }, 60);
    };
    const visible = () => {
      if (document.visibilityState === "visible") sync();
    };
    const demo = process.env.NEXT_PUBLIC_WORTSCHATZ_DEMO === "1";
    const channel = demo
      ? null
      : backend()
          .channel(topic, { config: { private: true } })
          .on("broadcast", { event: "refresh" }, sync)
          .subscribe((s) => {
            if (!alive) return;
            connected = s === "SUBSCRIBED";
            if (connected) sync();
            if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setOffline(true);
          });
    const interval = setInterval(
      () => {
        if (!connected || Date.now() - lastCheck > 60000) visible();
      },
      demo ? 400 : 6000,
    );
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", visible);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", visible);
      if (channel) void backend().removeChannel(channel);
    };
  }, [topic, terminal, read]);
  const act: Act = async (action, data = {}) => {
    setError("");
    try {
      await rpc(action, { code, secret: secret.current, ...data });
      if (action === "delete") {
        setTerminal(gone);
        forget(code);
      } else if (action === "leave") {
        put(
          profileKey,
          JSON.stringify(
            savedProfiles(profileKey).filter(
              (item) => item.token !== secret.current,
            ),
          ),
        );
        put(kidKey, "");
        location.assign("/");
      } else await read();
      return true;
    } catch (e) {
      fail(e);
      await read();
      return false;
    }
  };
  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const token = secret.current || crypto.randomUUID();
    secret.current = token;
    try {
      const r = await rpc<Room>("join", { code, secret: token, name });
      put(kidKey, token);
      rememberProfile(profileKey, token, r);
      setRoom(r);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  const selectProfile: SelectProfile = async (profile, nextName) => {
    if (switching.current || (!profile && !room?.allow_handoff)) return false;
    switching.current = true;
    setError("");
    const current = secret.current;
    try {
      const token =
        profile?.token || (pendingProfile.current ||= crypto.randomUUID());
      const next = profile
        ? await rpc<Room>("open", { code, secret: token })
        : await rpc<Room>("join_shared", {
            code,
            secret: token,
            current_secret: current,
            name: nextName,
          });
      ++seq.current;
      secret.current = token;
      pendingProfile.current = "";
      put(kidKey, token);
      rememberProfile(profileKey, token, next);
      setRoom(next);
      setOffline(false);
      setTerminal("");
      return true;
    } catch (e) {
      if (profile && message(e) === denied)
        forgetProfile(profileKey, profile.token);
      setError(message(e));
      return false;
    } finally {
      switching.current = false;
    }
  };

  if (terminal)
    return (
      <>
        <Header />
        <main className="wrap narrow panel">
          <Archive />
          <h1>Schatzkiste geschlossen</h1>
          <p>{terminal}</p>
          {!teacher && terminal === denied && (
            <div className="tools">
              {savedProfiles(profileKey).map((profile) => (
                <button
                  key={profile.token}
                  className="secondary"
                  onClick={() => void selectProfile(profile)}
                >
                  {profile.caption}
                </button>
              ))}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <a className="button" href="/">
            Zur Startseite
          </a>
        </main>
      </>
    );
  if (!room)
    return (
      <>
        <Header />
        <main className="wrap narrow panel">
          <span className="tile mint">
            <Archive />
          </span>
          <h1>{info?.motto || "Schatzkiste öffnen"}</h1>
          {info ? (
            <form className="joinForm" onSubmit={join}>
              {info.named ? (
                <label>
                  Dein Vorname
                  <input
                    autoFocus
                    required
                    maxLength={40}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              ) : (
                <p>In dieser Kiste bekommst du einen eigenen Tiernamen.</p>
              )}
              <button disabled={busy}>Mitmachen</button>
            </form>
          ) : (
            !error && <p>Die Kiste wird geöffnet …</p>
          )}
          {error && (
            <div role="alert">
              {error}{" "}
              <button
                onClick={() => {
                  setError("");
                  setVersion((v) => v + 1);
                }}
              >
                Erneut versuchen
              </button>
            </div>
          )}
        </main>
      </>
    );
  const status = (
    <>
      {error && (
        <div className="notice" role="alert">
          {error}{" "}
          <button className="link" onClick={() => setError("")}>
            Schließen
          </button>
        </div>
      )}
      {offline && (
        <p className="notice" role="status">
          Verbindung unterbrochen. Wir versuchen es erneut.
        </p>
      )}
    </>
  );
  if (teacher)
    return (
      <Teacher room={room} act={act} secret={secret.current} status={status} />
    );
  return (
    <>
      <Header />
      <main className="wrap">
        {status}
        <Child
          key={code + ":" + room.round + ":" + room.me}
          room={room}
          act={act}
          profiles={savedProfiles(profileKey).filter(
            (item) => item.token !== secret.current,
          )}
          selectProfile={selectProfile}
          error={error}
        />
      </main>
    </>
  );
}
function Child({
  room,
  act,
  profiles,
  selectProfile,
  error,
}: {
  room: Room;
  act: Act;
  profiles: Profile[];
  selectProfile: SelectProfile;
  error: string;
}) {
  const key = "ws:entwurf:" + room.code + ":" + room.me + ":" + room.round;
  const [initial] = useState(() => {
    try {
      return JSON.parse(get(key) || sessionStorage.getItem(key) || "{}") as {
        body?: string;
        id?: string;
      };
    } catch {
      return {};
    }
  });
  const [body, setBody] = useState(initial.body || ""),
    [id, setId] = useState(initial.id || crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [ok, setOk] = useState(false),
    [sharing, setSharing] = useState(false),
    [renaming, setRenaming] = useState(false),
    [newName, setNewName] = useState(""),
    [nextName, setNextName] = useState(""),
    [changing, setChanging] = useState(false);
  const nameDialog = useRef<HTMLDialogElement>(null);
  async function switchProfile(profile?: Profile) {
    if (sending.current || changing) return;
    setChanging(true);
    if (await selectProfile(profile, nextName)) nameDialog.current?.close();
    setChanging(false);
  }
  const field = useRef<HTMLTextAreaElement>(null),
    sending = useRef(false),
    me = room.members.find((x) => x.id === room.me)!;
  useEffect(() => {
    const viewport = window.visualViewport;
    const resizeDialog = () => {
      const dialog = nameDialog.current;
      if (!viewport || !dialog) return;
      dialog.style.setProperty("--dialog-height", viewport.height - 24 + "px");
      dialog.style.setProperty("--dialog-top", viewport.offsetTop + "px");
      dialog.style.setProperty(
        "--dialog-bottom",
        Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height) +
          "px",
      );
    };
    resizeDialog();
    viewport?.addEventListener("resize", resizeDialog);
    viewport?.addEventListener("scroll", resizeDialog);
    return () => {
      viewport?.removeEventListener("resize", resizeDialog);
      viewport?.removeEventListener("scroll", resizeDialog);
    };
  }, []);
  function saveDraft(value: string) {
    put(key, value);
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* Older drafts may be held in session storage. */
    }
  }
  useEffect(() => {
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport || document.activeElement !== field.current) return;
      const form = field.current?.form;
      if (!form) return;
      form.style.setProperty("--keyboard-height", viewport.height + "px");
      const overflow =
        form.getBoundingClientRect().bottom -
        (viewport.offsetTop + viewport.height) +
        12;
      if (overflow > 0) window.scrollBy(0, overflow);
    };
    viewport?.addEventListener("resize", resize);
    return () => viewport?.removeEventListener("resize", resize);
  }, []);
  async function submit() {
    if (!body.trim() || sending.current || changing || me.muted) return;
    sending.current = true;
    setBusy(true);
    const success = await act("submit", { body, id, round: room.round });
    if (success) {
      setBody("");
      setId(crypto.randomUUID());
      saveDraft("");
      setOk(true);
      field.current?.focus();
    }
    sending.current = false;
    setBusy(false);
  }
  return (
    <>
      <div className="roomTitle">
        <span className="eyebrow">UNSER MOTTO</span>
        <h1>{room.motto}</h1>
      </div>
      <div className="childGrid">
        <section className="panel">
          <h2>
            <PenLine /> Dein Beitrag
          </h2>
          <p>
            Du schreibst als <strong>{label(me)}</strong>
          </p>
          {room.named && me.may_rename && (
            <button
              type="button"
              className="secondary"
              disabled={busy || changing}
              onClick={() => {
                setNewName(me.name);
                setRenaming(true);
              }}
            >
              Name ändern
            </button>
          )}
          {renaming && (
            <form
              className="joinForm"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!me.may_rename || changing || newName.trim() === me.name)
                  return;
                setChanging(true);
                if (await act("rename", { name: newName })) setRenaming(false);
                setChanging(false);
              }}
            >
              <label>
                Neuer Vorname
                <input
                  required
                  maxLength={40}
                  disabled={!me.may_rename}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </label>
              {!me.may_rename && (
                <p role="status">Die Namensänderung ist gesperrt.</p>
              )}
              <button
                disabled={
                  changing ||
                  !me.may_rename ||
                  !newName.trim() ||
                  newName.trim() === me.name
                }
              >
                Namen speichern
              </button>
              <button
                type="button"
                className="secondary"
                disabled={changing}
                onClick={() => setRenaming(false)}
              >
                Abbrechen
              </button>
            </form>
          )}
          <dialog
            ref={nameDialog}
            className="panel editDialog"
            aria-label="Neues Kind mitmachen lassen"
            onCancel={(event) => {
              if (changing) event.preventDefault();
            }}
          >
            <h2>Neues Kind mitmachen lassen</h2>
            <form
              className="joinForm"
              onSubmit={(event) => {
                event.preventDefault();
                void switchProfile();
              }}
            >
              {room.named ? (
                <label>
                  Dein Vorname
                  <input
                    required
                    maxLength={40}
                    autoFocus
                    value={nextName}
                    onChange={(event) => setNextName(event.target.value)}
                  />
                </label>
              ) : (
                <p>Du bekommst einen eigenen Tiernamen.</p>
              )}
              {error && <p role="alert">{error}</p>}
              {!room.allow_handoff && (
                <p role="status">Die iPad-Weitergabe ist ausgeschaltet.</p>
              )}
              <div className="tools">
                <button disabled={busy || changing || !room.allow_handoff}>
                  Mitmachen
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={changing}
                  onClick={() => nameDialog.current?.close()}
                >
                  Abbrechen
                </button>
              </div>
            </form>
          </dialog>
          {room.allow_handoff && (
            <div className="handoff">
              <button
                type="button"
                className="secondary"
                aria-expanded={sharing}
                disabled={busy || changing}
                onClick={() => setSharing(!sharing)}
              >
                iPad weitergeben
              </button>
              {sharing && (
                <div className="handoffOptions">
                  {profiles.map((profile) => (
                    <button
                      type="button"
                      className="secondary"
                      key={profile.token}
                      disabled={busy || changing}
                      onClick={() => void switchProfile(profile)}
                    >
                      {profile.caption}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || changing}
                    onClick={() => {
                      nameDialog.current?.showModal();
                      nameDialog.current?.querySelector("input")?.focus();
                    }}
                  >
                    Neues Kind mitmachen lassen
                  </button>
                </div>
              )}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label htmlFor="word">Dein Wort oder Satz</label>
            <textarea
              ref={field}
              id="word"
              rows={3}
              maxLength={400}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              readOnly={busy || changing}
              value={body}
              onChange={(e) => {
                const next = e.target.value,
                  newId = crypto.randomUUID();
                setId(newId);
                setBody(next);
                setOk(false);
                saveDraft(JSON.stringify({ body: next, id: newId }));
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <button disabled={!body.trim() || busy || changing || me.muted}>
              <Send size={18} /> In die Kiste legen
            </button>
          </form>
          <div aria-live="polite">
            {me.muted
              ? "Du hast gerade Schreibpause."
              : ok
                ? "Dein Beitrag ist in der Kiste!"
                : ""}
          </div>
        </section>
        <section className="panel">
          <h2>
            Meine Beiträge <small>{room.entries.length}</small>
          </h2>
          {room.entries.length ? (
            [...room.entries].reverse().map((e) => (
              <p className="word" key={e.id}>
                {e.body}
              </p>
            ))
          ) : (
            <p>Hier erscheinen deine gesammelten Wörter und Sätze.</p>
          )}
        </section>
      </div>
      <button
        className="link"
        disabled={busy || changing}
        onClick={() => {
          if (confirm("Kiste auf diesem iPad verlassen?")) void act("leave");
        }}
      >
        Kiste verlassen
      </button>
    </>
  );
}
