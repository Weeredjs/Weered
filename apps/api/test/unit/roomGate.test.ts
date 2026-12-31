import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SIGN_IN_FRAME_MAX,
  SOCKET_BYTES,
  frameFits,
  mayAct,
  withinBudget,
} from "../../src/lib/roomGate";
import { RELAY_MAX_CHARS } from "../../src/sockets/canvas";
import { BLOCK_FRAME_MAX } from "../../src/sockets/blockRelay";
import { makeEmptyRoom } from "../../src/lib/roomState";
import { handleYoutube } from "../../src/sockets/roomMedia";

// Mute and chat lock hold on every path, not just new messages (red team
// 2026-11-01, finding 11), and the watch-together relay is small and paced
// (finding 12).
function room() {
  const r: any = makeEmptyRoom("r1");
  r.users.set("a", { id: "a" });
  r.users.set("m", { id: "m" });
  r.mods.add("m");
  return r;
}

describe("who may act in a room", () => {
  it("is someone here, not banned, not muted", () => {
    const r = room();
    expect(mayAct(r, { id: "a" })).toBe(true);
    expect(mayAct(r, { id: "stranger" })).toBe(false);
    r.muted.add("a");
    expect(mayAct(r, { id: "a" })).toBe(false);
    r.muted.delete("a");
    r.banned.add("a");
    expect(mayAct(r, { id: "a" })).toBe(false);
  });

  it("keeps a locked chat to its moderators", () => {
    const r = room();
    r.chatLocked = true;
    expect(mayAct(r, { id: "a" }, { chat: true })).toBe(false);
    expect(mayAct(r, { id: "m" }, { chat: true })).toBe(true);
    // A lock is about chat: the canvas and blocks aren't chat.
    expect(mayAct(r, { id: "a" })).toBe(true);
  });

  it("counts a socket's messages per window", () => {
    const ws: any = {};
    let n = 0;
    for (let i = 0; i < 20; i++) if (withinBudget(ws, "x", 12, 2000)) n++;
    expect(n).toBe(12);
  });

  it("takes no more than a sign-in from someone who hasn't signed in", () => {
    const ws: any = {};
    expect(frameFits(ws, 600)).toBe(true); // a session key is a few hundred characters
    expect(frameFits(ws, SIGN_IN_FRAME_MAX)).toBe(true);
    expect(frameFits(ws, SIGN_IN_FRAME_MAX + 1)).toBe(false);
    ws.user = { id: "a" };
    expect(frameFits(ws, SIGN_IN_FRAME_MAX + 1)).toBe(true);
  });

  it("weighs what a socket sends in ten seconds, with room for the busiest page", () => {
    // Ten seconds of a game at its full pace, and a dice table's longest list
    // at every one of ten clicks, in a script of three bytes a letter.
    const busy: any = { user: { id: "a" } };
    for (let i = 0; i < 80; i++) expect(frameFits(busy, BLOCK_FRAME_MAX)).toBe(true);
    for (let i = 0; i < 10; i++) expect(frameFits(busy, RELAY_MAX_CHARS * 3)).toBe(true);
    // The largest frames the socket takes at all: a few seconds of them, no more.
    const heavy: any = { user: { id: "b" } };
    let n = 0;
    for (let i = 0; i < 200; i++) if (frameFits(heavy, 256 * 1024)) n++;
    expect(n).toBe(SOCKET_BYTES / (256 * 1024));
  });

  it("every message a socket sends is counted, before anything looks at its kind", () => {
    // The dispatcher lives in index.ts, which starts the server when loaded, so
    // this reads it: the overall allowance comes first in the message handler,
    // ahead of the sign-in branch and of every per-kind handler.
    const src = readFileSync(join(__dirname, "..", "..", "src", "index.ts"), "utf8");
    const handler = src.slice(src.indexOf('ws.on("message"'));
    const overall = handler.indexOf('withinBudget(ws, "all"');
    const signIn = handler.indexOf('if (msg.type === "auth:hello") {');
    expect(overall).toBeGreaterThan(0);
    expect(signIn).toBeGreaterThan(overall);
  });
});

describe("the watch-together relay", () => {
  const run = (r: any, ws: any, msg: any) => {
    const out: any[] = [];
    handleYoutube(ws, msg, { room: r, roomId: "r1" }, { send: (_s: any, m: any) => out.push(m) });
    return out;
  };

  it("passes on only the move, small", () => {
    const r = room();
    const other = { user: { id: "m" } };
    r.sockets.add(other);
    const ws = { user: { id: "a" } };
    const out = run(r, ws, {
      type: "youtube:load",
      videoId: "dQw4w9WgXcQ",
      junk: "x".repeat(1000),
    });
    expect(out).toEqual([
      { type: "youtube:load", roomId: "r1", _from: "a", videoId: "dQw4w9WgXcQ" },
    ]);
  });

  it("drops unknown kinds, the muted, and a flood", () => {
    const r = room();
    r.sockets.add({ user: { id: "m" } });
    expect(run(r, { user: { id: "a" } }, { type: "youtube:anything", blob: "x" })).toEqual([]);
    r.muted.add("a");
    expect(run(r, { user: { id: "a" } }, { type: "youtube:play", position: 3 })).toEqual([]);
    r.muted.delete("a");
    const ws = { user: { id: "a" } };
    let sent = 0;
    for (let i = 0; i < 40; i++) sent += run(r, ws, { type: "youtube:pause", position: i }).length;
    expect(sent).toBe(12);
  });
});
