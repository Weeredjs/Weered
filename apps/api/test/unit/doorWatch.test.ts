import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { DOORS, DOORS_KNOWN, makeDoorWatch, registerDoorWatch } from "../../src/lib/doorWatch";

// One email to the GOD accounts when one address is turned away from a lot of
// different things in a day (lib/doorWatch.ts).
const HOUR = 60 * 60_000;

function watching() {
  const mails: string[] = [];
  let at = 1_000_000;
  const watch = makeDoorWatch(
    async (_subject, body) => {
      mails.push(body);
    },
    () => at,
  );
  const tries = async (address: string, n: number, from = 0) => {
    for (let i = from; i < from + n; i++) await watch.refused(address, `GET /thing/${i}`);
  };
  return { mails, watch, tries, later: (ms: number) => (at += ms) };
}

describe("the door watch", () => {
  it("mails once at the line, and nothing more however long it goes on", async () => {
    const { mails, tries } = watching();
    await tries("a", DOORS - 1);
    expect(mails).toEqual([]);
    await tries("a", 200, DOORS - 1);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toContain(`${DOORS} different things`);
  });

  it("counts different things, not a page asking for the same one again", async () => {
    const { mails, watch } = watching();
    for (let i = 0; i < 500; i++) await watch.refused("a", "GET /rooms/mine");
    expect(mails).toEqual([]);
  });

  it("counts each address by itself, a day at a time", async () => {
    const { mails, tries, later } = watching();
    await tries("a", DOORS - 1);
    await tries("b", DOORS - 1, 50);
    later(25 * HOUR);
    await tries("a", DOORS - 1, 100);
    expect(mails).toEqual([]);
    await tries("a", 1, 200);
    expect(mails).toHaveLength(1);
  });

  it("gives an address people sign in from more room, for a day after", async () => {
    const { mails, watch, tries, later } = watching();
    watch.known("home");
    await tries("home", DOORS_KNOWN - 1);
    expect(mails).toEqual([]);
    await tries("home", 1, 90);
    expect(mails).toHaveLength(1);
    later(25 * HOUR);
    await tries("home", DOORS);
    expect(mails).toHaveLength(2);
  });

  it("sends three a day at most", async () => {
    const { mails, tries, later } = watching();
    for (const a of ["a", "b", "c", "d", "e"]) await tries(a, DOORS);
    expect(mails).toHaveLength(3);
    later(25 * HOUR);
    await tries("f", DOORS);
    expect(mails).toHaveLength(4);
  });
});

describe("what counts as a door", () => {
  it("a real address that refused, whoever's; not a made-up one, nor an answer", async () => {
    const watch = { known: vi.fn(), refused: vi.fn(async () => {}) };
    const app = Fastify();
    registerDoorWatch(app as any, (h) => (h === "Bearer good" ? { id: "u" } : null), watch);
    app.get("/open", async () => ({ ok: true }));
    app.get("/mine/:id", async (_q, r) => r.code(401).send({}));
    app.post("/staff/thing", async (_q, r) => r.code(403).send({}));
    app.get("/broken", async (_q, r) => r.code(500).send({}));
    const ask = (method: any, url: string, authorization?: string) =>
      app.inject({ method, url, headers: authorization ? { authorization } : {} });
    await ask("GET", "/open");
    await ask("GET", "/broken");
    await ask("GET", "/wp-login.php");
    expect(watch.refused).not.toHaveBeenCalled();
    await ask("GET", "/mine/1?x=1");
    await ask("POST", "/staff/thing", "Bearer old");
    expect(watch.refused.mock.calls).toEqual([
      ["127.0.0.1", "GET /mine/:id"],
      ["127.0.0.1", "POST /staff/thing"],
    ]);
    expect(watch.known).not.toHaveBeenCalled();
    await ask("GET", "/open", "Bearer good");
    expect(watch.known).toHaveBeenCalledWith("127.0.0.1");
    await app.close();
  });
});
