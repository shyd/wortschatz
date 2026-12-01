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
    seq = useRef(0),
    kidKey = "ws:kind:" + code;
  const fail = useCallback(
    (e: unknown) => {
      const msg = message(e);
      if (msg === gone || msg === "Dieser Zugang ist nicht mehr gültig.") {
        setTerminal(msg);
        if (teacher && msg === gone) forget(code);
        if (!teacher) put(kidKey, "");
      } else setError(msg);
    },
    [code, teacher, kidKey],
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
          remember({ code, motto: next.motto, secret: secret.current });
      } catch (e) {
        if (ticket === seq.current) {
          if (
            message(e) === gone ||
            message(e) === "Dieser Zugang ist nicht mehr gültig."
          )
            fail(e);
          else if (action === "open") fail(e);
          else setOffline(true);
        }
      }
    },
    [code, teacher, fail],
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
      setRoom(r);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  if (terminal)
    return (
      <>
        <Header />
        <main className="wrap narrow panel">
          <Archive />
          <h1>Schatzkiste geschlossen</h1>
          <p>{terminal}</p>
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
            <form onSubmit={join}>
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
        />
      </main>
    </>
  );
}
function Child({ room, act }: { room: Room; act: Act }) {
  const key = "ws:entwurf:" + room.code + ":" + room.me + ":" + room.round;
  const [initial] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "{}") as {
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
    [ok, setOk] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null),
    sending = useRef(false),
    me = room.members.find((x) => x.id === room.me)!;
  function saveDraft(value: string) {
    try {
      if (value) sessionStorage.setItem(key, value);
      else sessionStorage.removeItem(key);
    } catch {
      /* The text remains available in the input. */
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
    if (!body.trim() || sending.current || me.muted) return;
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
              readOnly={busy}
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
            <button disabled={!body.trim() || busy || me.muted}>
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
        onClick={() => {
          if (confirm("Kiste auf diesem iPad verlassen?")) void act("leave");
        }}
      >
        Kiste verlassen
      </button>
    </>
  );
}
