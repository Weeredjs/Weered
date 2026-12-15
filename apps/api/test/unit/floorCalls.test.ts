import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// "I'd like a call" (James 2026-12-15): a guest asks, and only the floor's
// owner and admins ever see who did.
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    lobby: { findUnique: async () => ({ ownerId: "owner", deletedAt: null }) },
    lobbyMember: {
      findUnique: async (q: any) => {
        const id = q.where.lobbyId_userId.userId;
        return id === "admin" ? { roleLevel: 4 } : id === "teammate" ? { roleLevel: 1 } : null;
      },
    },
    room: {
      findUnique: async (q: any) =>
        q.where.id === "town-hall"
          ? { lobbyId: "ravelstone" }
          : q.where.id === "elsewhere"
            ? { lobbyId: "corrievale" }
            : null,
    },
  },
}));

const GUEST = (id: string, lobby = "ravelstone") => ({ id, guest: true, scope: { lobby } });
const ASK = { room: "town-hall", name: "Sam Ortiz", reach: "902-555-0148", about: ["life"] };

describe("asking a floor for a call", () => {
  let dir = "";
  let app: ReturnType<typeof Fastify>;
  let as: any = null;
  const go = (method: any, url: string, who: any, payload?: object) => {
    as = who;
    return app.inject({ method, url: `/floors/ravelstone/calls${url}`, payload });
  };
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "calls-"));
    process.env.FLOOR_CALLS_FILE = join(dir, "calls.json");
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "ravelstone:demo:brokerage,corrievale:demo:mga";
    const routes = (await import("../../src/routes/floorCalls")).default;
    app = Fastify();
    await app.register(routes, { authFromHeader: () => as });
  }, 60_000);
  beforeEach(() => rmSync(process.env.FLOOR_CALLS_FILE!, { force: true }));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.FLOOR_CALLS_FILE;
  });
  const offer = (on = true) => go("POST", "/offer", { id: "owner" }, { room: "town-hall", on });

  it("is offered to guests only in a room where the host turned it on", async () => {
    const see = async () => (await go("GET", "/offer?room=town-hall", GUEST("g1"))).json();
    expect((await see()).on).toBe(false);
    expect((await go("POST", "", GUEST("g1"), ASK)).statusCode).toBe(409);
    expect((await offer()).statusCode).toBe(200);
    expect(await see()).toEqual({ ok: true, on: true, asked: false });
    expect((await go("POST", "", GUEST("g1"), ASK)).json()).toEqual({ ok: true });
    expect((await see()).asked).toBe(true);
    await offer(false);
    expect((await see()).on).toBe(false);
  });

  it("shows the list to the owner and admins, and to nobody else", async () => {
    await offer();
    await go("POST", "", GUEST("g1"), ASK);
    for (const id of ["owner", "admin"]) {
      const j = (await go("GET", "", { id })).json();
      expect(j.calls).toHaveLength(1);
      expect(j.calls[0]).toMatchObject({ name: "Sam Ortiz", reach: "902-555-0148" });
      expect(j.calls[0]).not.toHaveProperty("by");
    }
    const others = [null, { id: "teammate" }, { id: "stranger" }, GUEST("g2"), GUEST("owner")];
    for (const who of others) {
      const r = await go("GET", "", who);
      expect(r.statusCode).toBe(404);
      expect(r.body).not.toContain("Sam");
      const o = await go("POST", "/offer", who, { room: "town-hall", on: true });
      expect(o.statusCode).toBe(404);
    }
    // Another guest learns nothing from asking whether it's offered.
    expect((await go("GET", "/offer?room=town-hall", GUEST("g2"))).json()).toEqual({
      ok: true,
      on: true,
      asked: false,
    });
  });

  it("takes it only from a guest of this floor", async () => {
    await offer();
    for (const who of [null, { id: "member" }, GUEST("g1", "corrievale")])
      expect((await go("POST", "", who, ASK)).statusCode).toBe(403);
    // A host can't offer it in another floor's room.
    const r = await go("POST", "/offer", { id: "owner" }, { room: "elsewhere", on: true });
    expect(r.statusCode).toBe(400);
  });

  it("needs a name, a way to reach them and a subject, and keeps one each", async () => {
    await offer();
    const bad = [
      { name: " " },
      { reach: "call me" },
      { reach: "123" },
      { about: [] },
      { about: ["x"] },
    ];
    for (const b of bad)
      expect((await go("POST", "", GUEST("g1"), { ...ASK, ...b })).statusCode).toBe(400);
    await go("POST", "", GUEST("g1"), ASK);
    await go("POST", "", GUEST("g1"), { ...ASK, reach: "sam@example.com", about: ["critical"] });
    const j = (await go("GET", "", { id: "owner" })).json();
    expect(j.calls).toHaveLength(1);
    expect(j.calls[0]).toMatchObject({ reach: "sam@example.com", about: ["critical"] });
  });

  it("can be marked called, and taken off for good", async () => {
    await offer();
    await go("POST", "", GUEST("g1"), ASK);
    const id = (await go("GET", "", { id: "owner" })).json().calls[0].id;
    const done = (await go("POST", `/${id}`, { id: "owner" }, { done: true })).json();
    expect(done.calls[0].doneAt).toBeTruthy();
    expect((await go("DELETE", `/${id}`, GUEST("g1"))).statusCode).toBe(404);
    expect((await go("DELETE", `/${id}`, { id: "admin" })).json().calls).toEqual([]);
    expect(readFileSync(process.env.FLOOR_CALLS_FILE!, "utf8")).not.toContain("Sam");
  });

  it("never writes over a list it couldn't read", async () => {
    writeFileSync(process.env.FLOOR_CALLS_FILE!, "{ broken");
    expect((await offer()).statusCode).toBe(500);
    expect(readFileSync(process.env.FLOOR_CALLS_FILE!, "utf8")).toBe("{ broken");
  });
});
