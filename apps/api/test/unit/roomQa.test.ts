import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { handleQa, cleanQuestion, QA_TEXT_MAX, QA_OPEN_PER_PERSON } from "../../src/sockets/roomQa";

// A room's Q&A (sockets/roomQa.ts): the host turns it on, anyone in the room
// asks and upvotes, only the host marks answered, the asker or host removes.

let sent: { ws: any; m: any }[];
let room: any;
const opts = () => ({
  send: (ws: any, m: any) => sent.push({ ws, m }),
  normalizeRoomId: (s: string) => s,
  rooms: new Map([["r1", room]]),
  isModOrOwner: (_r: any, id?: string) => id === "host",
});
function sock(id: string, extra: any = {}) {
  const ws = { user: { id, name: id.toUpperCase(), ...extra }, roomId: "r1" };
  room.users.set(id, {});
  room.sockets.add(ws);
  return ws;
}
function last(ws: any) {
  const mine = sent.filter((s) => s.ws === ws);
  return mine[mine.length - 1]?.m;
}
const flush = () => vi.advanceTimersByTime(300);

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  room = {
    roomId: "r1",
    users: new Map(),
    sockets: new Set(),
    banned: new Set(),
    muted: new Set(),
  };
});
afterEach(() => vi.useRealTimers());

describe("room Q&A", () => {
  it("takes no questions until the host turns it on", () => {
    const host = sock("host");
    const a = sock("ann");
    handleQa(a, { type: "qa:ask", text: "Too early?" }, opts());
    handleQa(a, { type: "qa:open", on: true }, opts()); // not the host
    flush();
    expect(room.qa?.items?.length || 0).toBe(0);
    expect(room.qa?.on || false).toBe(false);
    handleQa(host, { type: "qa:open", on: true }, opts());
    handleQa(a, { type: "qa:ask", text: "  What   does\nASO cost? " }, opts());
    flush();
    const v = last(a);
    expect(v.on).toBe(true);
    expect(v.items).toHaveLength(1);
    expect(v.items[0]).toMatchObject({
      text: "What does ASO cost?",
      votes: 1,
      voted: true,
      mine: true,
      name: "ANN",
    });
    expect(last(host).items[0]).toMatchObject({ voted: false, mine: false });
  });

  it("counts one vote a person, most votes first, answered last", () => {
    const host = sock("host");
    const a = sock("ann");
    const b = sock("bob");
    const c = sock("cat");
    handleQa(host, { type: "qa:open", on: true }, opts());
    handleQa(a, { type: "qa:ask", text: "first" }, opts());
    handleQa(b, { type: "qa:ask", text: "second" }, opts());
    flush();
    const second = last(c).items.find((q: any) => q.text === "second");
    handleQa(c, { type: "qa:vote", id: second.id }, opts());
    handleQa(c, { type: "qa:vote", id: second.id }, opts());
    flush();
    expect(last(c).items.map((q: any) => [q.text, q.votes])).toEqual([
      ["second", 2],
      ["first", 1],
    ]);
    handleQa(c, { type: "qa:answer", id: second.id }, opts()); // not the host
    flush();
    expect(last(c).items[0].answered).toBe(false);
    handleQa(host, { type: "qa:answer", id: second.id }, opts());
    flush();
    expect(last(c).items.map((q: any) => [q.text, q.answered])).toEqual([
      ["first", false],
      ["second", true],
    ]);
  });

  it("lets the asker or the host remove a question, nobody else", () => {
    const host = sock("host");
    const a = sock("ann");
    const b = sock("bob");
    handleQa(host, { type: "qa:open", on: true }, opts());
    handleQa(a, { type: "qa:ask", text: "mine" }, opts());
    flush();
    const id = last(a).items[0].id;
    handleQa(b, { type: "qa:remove", id }, opts());
    flush();
    expect(room.qa.items).toHaveLength(1);
    handleQa(a, { type: "qa:remove", id }, opts());
    flush();
    expect(room.qa.items).toHaveLength(0);
  });

  it("holds the muted, people outside the room, the fast and the many", () => {
    const host = sock("host");
    const a = sock("ann");
    const outsider = { user: { id: "out", name: "Out" }, roomId: "r1" };
    handleQa(host, { type: "qa:open", on: true }, opts());
    handleQa(outsider, { type: "qa:ask", text: "let me in" }, opts());
    room.muted.add("ann");
    handleQa(a, { type: "qa:ask", text: "muted" }, opts());
    room.muted.delete("ann");
    handleQa(a, { type: "qa:ask", text: "one" }, opts());
    handleQa(a, { type: "qa:ask", text: "two, too soon" }, opts());
    flush();
    expect(room.qa.items.map((q: any) => q.text)).toEqual(["one"]);
    for (let i = 0; i < QA_OPEN_PER_PERSON + 2; i++) {
      vi.advanceTimersByTime(16_000);
      (a as any)._budgets = {};
      handleQa(a, { type: "qa:ask", text: `q${i}` }, opts());
    }
    expect(room.qa.items.filter((q: any) => q.userId === "ann")).toHaveLength(QA_OPEN_PER_PERSON);
  });

  it("sends a burst of votes to each person once", () => {
    const host = sock("host");
    const people = Array.from({ length: 30 }, (_, i) => sock(`p${i}`));
    handleQa(host, { type: "qa:open", on: true }, opts());
    handleQa(people[0], { type: "qa:ask", text: "popular" }, opts());
    flush();
    sent = [];
    const id = room.qa.items[0].id;
    for (const p of people) handleQa(p, { type: "qa:vote", id }, opts());
    flush();
    expect(sent).toHaveLength(31);
    expect(last(host).items[0].votes).toBe(30);
  });

  it("cleans a question to one short line", () => {
    expect(cleanQuestion("a\u0000b\n\n  c")).toBe("a b c");
    expect(cleanQuestion("x".repeat(10_000))).toHaveLength(QA_TEXT_MAX);
    expect(cleanQuestion(null)).toBe("");
  });
});
