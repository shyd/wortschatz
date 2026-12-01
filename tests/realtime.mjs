import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

// Runs against the configured test project and removes its own room afterwards.
const makeClient = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
const teacher = makeClient(),
  children = [];
async function rpc(client, action, payload) {
  const { data, error } = await client.rpc("kiste", { action, payload });
  if (error) throw Error(error.message);
  return data;
}
async function listen(client, topic, onChange) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Keine Kanalbestätigung")),
      12000,
    );
    client
      .channel(topic, { config: { private: true } })
      .on("broadcast", { event: "refresh" }, onChange)
      .subscribe((status, error) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timeout);
          resolve();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timeout);
          reject(error ?? Error(status));
        }
      });
  });
}
const access = await rpc(teacher, "create", {
  motto: "Prüfrunde",
  named: false,
});
try {
  const room = await rpc(teacher, "open", access);
  for (let i = 0; i < 30; i++) {
    const client = makeClient(),
      payload = { code: room.code, secret: crypto.randomUUID() };
    children.push({ client, payload });
    await rpc(client, "join", payload);
  }
  await Promise.all(
    children.map(({ client }) => listen(client, room.topic, () => {})),
  );
  let complete,
    fail,
    enabled = false,
    reading = false,
    dirty = false;
  const visible = new Promise((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  await listen(teacher, room.topic, async () => {
    if (!enabled) return;
    dirty = true;
    if (reading) return;
    reading = true;
    try {
      while (dirty) {
        dirty = false;
        const snapshot = await rpc(teacher, "read", access);
        if (snapshot.entries.length === 30) {
          complete(performance.now());
          break;
        }
      }
    } catch (e) {
      fail(e);
    } finally {
      reading = false;
    }
  });
  enabled = true;
  const start = performance.now();
  await Promise.all(
    children.map(({ client, payload }, i) =>
      rpc(client, "submit", {
        ...payload,
        round: 1,
        id: crypto.randomUUID(),
        body: "Wort " + i,
      }),
    ),
  );
  let timeout;
  const end = await Promise.race([
    visible,
    new Promise((_, reject) => {
      timeout = setTimeout(
        () => reject(Error("Live-Abgleich ausgeblieben")),
        5000,
      );
    }),
  ]).finally(() => clearTimeout(timeout));
  const duration = Math.round(end - start);
  console.log(
    "30 verbundene Kinder. Alle 30 Beiträge im Lehrkraft-Abruf nach " +
      duration +
      " ms.",
  );
  assert.ok(duration <= 1000);
} finally {
  await rpc(teacher, "delete", access);
  await Promise.all(
    [teacher, ...children.map((k) => k.client)].map((c) =>
      c.removeAllChannels(),
    ),
  );
}
