import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./db.mjs";
test("Unterrichtsrunde mit 30 Kindern, Rollen, Wiederverbindung und Löschung", async () => {
  const { db, call } = await database();
  try {
    const teacher = await call("create", { motto: "Im Wald", named: false });
    const { code } = teacher;
    const kids = Array.from({ length: 30 }, () => ({
      code,
      secret: crypto.randomUUID(),
    }));
    const members = await Promise.all(kids.map((k) => call("join", k)));
    assert.equal(new Set(members.map((r) => r.members[0].animal)).size, 30);
    const send = kids.map((k, i) => ({
      ...k,
      body: "Wald " + i,
      id: crypto.randomUUID(),
      round: 1,
    }));
    await Promise.all(send.map((p) => call("submit", p)));
    await call("submit", send[0]);
    const room = await call("read", teacher);
    assert.equal(room.entries.length, 30);
    assert.equal(new Set(room.entries.map((e) => e.x + "," + e.y)).size, 30);
    assert.equal((await call("read", kids[0])).entries.length, 1);
    assert.equal((await call("read", kids[0])).members.length, 1);
    await assert.rejects(call("delete", kids[0]), /DENIED/);
    await assert.rejects(call("read", { code }), /DENIED/);
    assert.deepEqual(await call("info", { code }), {
      motto: "Im Wald",
      named: false,
    });
    await call("mute", { ...teacher, id: members[0].me, muted: true });
    await assert.rejects(
      call("submit", { ...send[0], id: crypto.randomUUID() }),
      /MUTED/,
    );
    await call("move", { ...teacher, id: send[1].id, x: -600, y: -300 });
    assert.equal((await call("read", kids[1])).entries[0].x, -600);
    await call("remove", { ...teacher, id: send[1].id });
    assert.equal((await call("read", kids[1])).entries.length, 0);
    await call("motto", { ...teacher, motto: "Am See" });
    await call("clear", { ...teacher, round: 1 });
    const next = await call("read", teacher);
    assert.equal(next.round, 2);
    assert.equal(next.motto, "Am See");
    assert.equal(next.entries.length, 0);
    assert.equal(next.members.length, 30);
    const firstChild = next.members.find(
      (member) => member.id === members[0].me,
    );
    assert.equal(firstChild.muted, true);
    assert.equal(firstChild.animal, members[0].members[0].animal);
    await assert.rejects(call("submit", send[1]), /ROUND/);
    await call("leave", kids[1]);
    await assert.rejects(call("read", kids[1]), /DENIED/);
    await call("delete", teacher);
    await assert.rejects(call("open", kids[0]), /GONE/);
    const named = await call("create", { named: true, motto: "Reime" });
    const kid = { code: named.code, secret: crypto.randomUUID() };
    await assert.rejects(call("join", kid), /NAME/);
    const first = await call("join", { ...kid, name: "Mia" });
    assert.equal((await call("join", { ...kid, name: "Mia" })).me, first.me);
    await db.query(
      "update wortschatz.rooms set touched=now()-interval '91 days'",
    );
    await assert.rejects(call("info", named), /GONE/);
  } finally {
    await db.close();
  }
});

test("Jede Kiste verlost alle 32 Tiere einmal pro Durchgang", async () => {
  const { db, call } = await database();
  try {
    const orders = [];
    for (let room = 0; room < 2; room++) {
      const { code } = await call("create", { motto: "Tiere", named: false });
      const order = [];
      for (let i = 0; i < 64; i++) {
        const kid = { code, secret: crypto.randomUUID() };
        const joined = await call("join", kid);
        order.push(joined.members[0].animal);
        if (i === 0) {
          assert.equal((await call("join", kid)).members[0].animal, order[0]);
          await call("leave", kid);
        }
      }
      for (const start of [0, 32]) {
        assert.deepEqual(
          order.slice(start, start + 32).sort((a, b) => a - b),
          Array.from({ length: 32 }, (_, i) => start + i),
        );
      }
      orders.push(order.slice(0, 32));
    }
    assert.notDeepEqual(orders[0], orders[1]);
  } finally {
    await db.close();
  }
});

test("Weitergabe ist optional, geschützt und wiederholbar", async () => {
  const { db, call } = await database();
  try {
    const teacher = await call("create", {
      motto: "Geteiltes iPad",
      named: false,
    });
    const first = { code: teacher.code, secret: crypto.randomUUID() };
    const second = {
      ...first,
      secret: crypto.randomUUID(),
      current_secret: first.secret,
    };
    const original = await call("join", first);
    assert.equal(original.allow_handoff, false);
    await assert.rejects(call("join_shared", second), /HANDOFF_OFF/);
    await assert.rejects(
      call("handoff_setting", { ...first, allow_handoff: true }),
      /DENIED/,
    );
    await call("handoff_setting", { ...teacher, allow_handoff: true });
    await assert.rejects(
      call("join_shared", { ...second, current_secret: teacher.secret }),
      /DENIED/,
    );
    const joined = await call("join_shared", second);
    assert.notEqual(joined.me, original.me);
    assert.notEqual(joined.members[0].animal, original.members[0].animal);
    assert.equal((await call("join_shared", second)).me, joined.me);
    assert.equal((await call("read", teacher)).members.length, 2);
    assert.equal((await call("read", first)).me, original.me);
  } finally {
    await db.close();
  }
});

test("Zusatz ist optional, änderbar und nur über den Leitungszugang sichtbar", async () => {
  const { db, call } = await database();
  try {
    const teacher = await call("create", {
      motto: "Wald",
      named: false,
      extra: " 3a ",
    });
    const child = { code: teacher.code, secret: crypto.randomUUID() };
    assert.deepEqual(await call("info", child), {
      motto: "Wald",
      named: false,
    });
    assert.equal(Object.hasOwn(await call("join", child), "extra"), false);
    assert.equal(Object.hasOwn(await call("read", child), "extra"), false);
    assert.equal((await call("read", teacher)).extra, "3a");
    await assert.rejects(
      call("motto", { ...child, motto: "Wald", extra: "3b" }),
      /DENIED/,
    );
    await assert.rejects(
      call("motto", { ...teacher, motto: "Wald", extra: "x".repeat(81) }),
      /EXTRA/,
    );
    await call("motto", { ...teacher, motto: "Neue Wörter" });
    assert.equal((await call("read", teacher)).extra, "3a");
    await call("motto", { ...teacher, motto: "Neue Wörter", extra: "" });
    assert.equal((await call("read", teacher)).extra, "");
    const empty = await call("create", { motto: "Neue Wörter", named: false });
    assert.equal((await call("read", empty)).extra, "");
  } finally {
    await db.close();
  }
});

test("Namensfreigabe ist einmalig und Lehrkraftkarten bleiben beim Leeren erhalten", async () => {
  const { db, call } = await database();
  try {
    const teacher = await call("create", { motto: "Tafelprobe", named: true });
    const first = { code: teacher.code, secret: crypto.randomUUID() };
    const second = { code: teacher.code, secret: crypto.randomUUID() };
    const original = await call("join", { ...first, name: "Mia" });
    const other = await call("join", { ...second, name: "Mia" });
    const entry = crypto.randomUUID();
    await call("submit", { ...first, id: entry, round: 1, body: "Laub" });
    await assert.rejects(
      call("rename", { ...first, name: "Mila" }),
      /RENAME_LOCKED/,
    );
    await call("allow_rename", { ...teacher, id: original.me, allowed: true });
    await assert.rejects(
      call("rename", { ...second, name: "Mila" }),
      /RENAME_LOCKED/,
    );
    await assert.rejects(call("rename", { ...first, name: "Mia" }), /NAME/);
    const outcomes = await Promise.allSettled(
      ["Mila", "Mira"].map((name) => call("rename", { ...first, name })),
    );
    assert.equal(
      outcomes.filter((item) => item.status === "fulfilled").length,
      1,
    );
    const renamed = await call("read", first);
    assert.equal(renamed.me, original.me);
    assert.equal(renamed.members[0].may_rename, false);
    assert.equal(renamed.entries[0].id, entry);
    assert.equal((await call("read", second)).members[0].name_number, 2);
    await call("remove_member", { ...teacher, id: original.me });
    await assert.rejects(call("read", first), /DENIED/);
    assert.equal((await call("read", teacher)).entries.length, 1);
    await call("submit", {
      ...second,
      id: crypto.randomUUID(),
      round: 1,
      body: "Baum",
    });
    await call("remove_member", {
      ...teacher,
      id: other.me,
      with_entries: true,
    });
    assert.equal((await call("read", teacher)).entries.length, 1);
    await call("color_entry", { ...teacher, id: entry, color: "red" });
    const card = crypto.randomUUID();
    await call("add_card", {
      ...teacher,
      id: card,
      round: 1,
      body: "Pflanzen",
      color: "green",
    });
    await call("edit_card", {
      ...teacher,
      id: card,
      body: "Bäume",
      color: "mint",
    });
    await call("move", { ...teacher, id: card, x: 30, y: 600 });
    await call("clear", { ...teacher, round: 1 });
    const remaining = (await call("read", teacher)).entries;
    assert.equal(remaining.length, 1);
    assert.deepEqual(
      [remaining[0].id, remaining[0].body, remaining[0].color, remaining[0].y],
      [card, "Bäume", "mint", 600],
    );
    await call("remove", { ...teacher, id: card });
    assert.equal((await call("read", teacher)).entries.length, 0);
  } finally {
    await db.close();
  }
});
