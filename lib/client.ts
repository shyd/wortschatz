import { createClient } from "@supabase/supabase-js";

export type Member = {
  id: string;
  name: string;
  animal: number;
  name_number?: number | null;
  may_rename?: boolean;
  muted: boolean;
  active: boolean;
};
export const noteColors = {
  yellow: "Gelb",
  mint: "Mint",
  pink: "Rosa",
  lavender: "Lavendel",
  green: "Grün",
  red: "Rot",
} as const;
export type NoteColor = keyof typeof noteColors;
export type Entry = {
  id: string;
  member: string | null;
  color?: NoteColor;
  positioned?: boolean;
  body: string;
  created: string;
  x: number;
  y: number;
};
export type Room = {
  code: string;
  motto: string;
  extra?: string;
  named: boolean;
  allow_handoff: boolean;
  round: number;
  topic: string;
  me: string | null;
  teacher: boolean;
  members: Member[];
  entries: Entry[];
};
export type Saved = {
  code: string;
  secret: string;
  motto: string;
  extra?: string;
};
export const gone =
  "Diese Schatzkiste gibt es nicht mehr. Bitte frage deine Lehrkraft nach dem neuen QR-Code.";
const messages: Record<string, string> = {
  GONE: gone,
  DENIED: "Dieser Zugang ist nicht mehr gültig.",
  ROUND:
    "Eine neue Runde hat begonnen. Der Beitrag aus der alten Runde wurde nicht übernommen.",
  MUTED: "Du hast gerade Schreibpause.",
  HANDOFF_OFF: "Die iPad-Weitergabe ist für diese Kiste ausgeschaltet.",
  EXTRA: "Der Zusatz darf höchstens 80 Zeichen lang sein.",
  RENAME_LOCKED: "Deine Namensänderung ist gerade nicht freigegeben.",
  NAME: "Bitte gib deinen Vornamen ein.",
  TEXT: "Bitte schreibe ein Wort oder einen Satz mit höchstens 400 Zeichen.",
};
type Database = {
  public: {
    Tables: Record<never, never>;
    Views: Record<never, never>;
    Functions: {
      kiste: {
        Args: { action: string; payload: Record<string, unknown> };
        Returns: unknown;
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
let client: ReturnType<typeof createClient<Database>>;
export function backend() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key)
    throw Error("Die Verbindung zur Schatzkiste ist noch nicht eingerichtet.");
  return (client ??= createClient<Database>(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }));
}
export async function rpc<T = unknown>(
  action: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await backend().rpc("kiste", { action, payload });
  if (error)
    throw Error(
      messages[error.message] ||
        "Die Verbindung hat nicht geklappt. Bitte versuche es noch einmal.",
    );
  return data as T;
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Bitte versuche es erneut.";
}
const memory = new Map<string, string>();
export function get(key: string) {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}
export function put(key: string, value: string) {
  memory.set(key, value);
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* Temporary fallback for restricted Safari storage. */
  }
}
export function saved(): Saved[] {
  try {
    const items: unknown = JSON.parse(get("ws:kisten") || "[]");
    return Array.isArray(items)
      ? items.filter(
          (item) =>
            item &&
            typeof item.code === "string" &&
            typeof item.motto === "string" &&
            typeof item.secret === "string",
        )
      : [];
  } catch {
    return [];
  }
}
export function remember(item: Saved) {
  const previous = saved();
  const known = previous.find((x) => x.code === item.code);
  if (
    known?.motto === item.motto &&
    known.secret === item.secret &&
    (known.extra ?? "") === (item.extra ?? "")
  )
    return;
  put(
    "ws:kisten",
    JSON.stringify([item, ...previous.filter((x) => x.code !== item.code)]),
  );
}
export function forget(code: string) {
  put("ws:kisten", JSON.stringify(saved().filter((x) => x.code !== code)));
}
export function teacherPath(code: string, secret: string) {
  return "/leitung/" + code + "#" + secret;
}
export const animals = [
  "🦊 Fuchs",
  "🐻 Bär",
  "🐼 Panda",
  "🐰 Hase",
  "🦉 Eule",
  "🐨 Koala",
  "🐧 Pinguin",
  "🐯 Tiger",
  "🐘 Elefant",
  "🐢 Schildkröte",
  "🦁 Löwe",
  "🐸 Frosch",
  "🐱 Katze",
  "🐶 Hund",
  "🦔 Igel",
  "🦝 Waschbär",
  "🦩 Flamingo",
  "🐬 Delfin",
  "🦒 Giraffe",
  "🦄 Einhorn",
  "🐿️ Eichhörnchen",
  "🦦 Otter",
  "🦓 Zebra",
  "🐙 Krake",
  "🐳 Wal",
  "🦋 Falter",
  "🦡 Dachs",
  "🦥 Faultier",
  "🐝 Biene",
  "🐞 Marienkäfer",
  "🦌 Hirsch",
  "🐭 Maus",
];
export function label(m: Member) {
  if (m.name)
    return m.name_number && m.name_number > 1
      ? m.name + " " + m.name_number
      : m.name;
  return (
    animals[m.animal % animals.length] +
    (m.animal >= animals.length
      ? " " + (1 + Math.floor(m.animal / animals.length))
      : "")
  );
}
