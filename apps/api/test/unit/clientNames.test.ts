import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildTestApp } from "../helpers/buildTestApp";

// A client in someone's private office came in on a link and typed a name at
// the door. Who that is belongs to the meeting and the office's owner; every
// list outside it counts them, as the room lists do, and never names them.
const FILE = path.join(os.tmpdir(), `client-names-${process.pid}.json`);
process.env.MY_OFFICES_FILE = FILE;
vi.mock("../../src/lib/lobbyAccess", async (real) => ({
  ...((await real()) as object),
  lobbyLevelOf: async () => 0,
}));
const accounts: Record<string, any> = {
  guest1: { id: "guest1", name: "Pat Client", isGuest: true },
  hunter: { id: "hunter", name: "Hunter", isGuest: false },
};
vi.mock("../../src/lib/prisma", () => {
  const user = { findUnique: async (q: any) => accounts[q.where.id] ?? null };
  const other = new Proxy({}, { get: () => async () => [] });
  return { prisma: new Proxy({}, { get: (_t, k) => (k === "user" ? user : other) }) };
});
const { registerLobbyPresence } = await import("../../src/routes/lobbyPresence");
const { default: windroseRoutes } = await import("../../src/routes/windrose");
const { saveOffice } = await import("../../src/lib/myOffice");

const OFFICE = "my-0123456789ab";
const rooms = new Map<string, any>();
const app = Fastify();
registerLobbyPresence(app as any, {
  authFromHeader: (h?: string) => (h ? { id: h, name: h } : null),
  getGlobalRole: async (id: string) => (id === "staff" ? "GOD" : "USER"),
  canAccessStaff: (role: any) => role === "GOD",
  rooms,
});
const put = (roomId: string, users: [string, any][], over: any = {}) =>
  rooms.set(roomId, {
    roomId,
    lobbyId: "floor",
    name: roomId,
    mods: new Set(),
    users: new Map(users),
    ...over,
  });
const list = async (who?: string) => {
  const r = await app.inject({
    method: "GET",
    url: "/lobbies/floor/presence",
    headers: who ? { authorization: who } : {},
  });
  const j = r.json();
  return { count: j.count, body: r.body, names: j.users.map((u: any) => u.name) as string[] };
};

beforeEach(() => {
  rooms.clear();
  saveOffice("owner", { roomId: OFFICE, lobbyId: "floor", pinned: true, door: "open" } as any);
  put(
    OFFICE,
    [
      ["owner", { name: "Owner" }],
      ["guest1", { name: "Pat Client", isGuest: true }],
    ],
    { locked: true },
  );
});
afterAll(async () => {
  await app.close();
  fs.rmSync(FILE, { force: true });
});

describe("a client in a private office", () => {
  it.each([
    ["someone signed out", undefined],
    ["a member who isn't there", "member"],
    ["the site's own staff", "staff"],
  ])("is counted, not named, to %s", async (_who, id) => {
    const { count, body, names } = await list(id);
    expect(names).toContain("Owner");
    expect(body).not.toContain("Pat Client");
    expect(body).not.toContain("guest1");
    expect(count).toBe(2);
  });

  it("is named to the office's owner, from anywhere, and to the people in the meeting", async () => {
    expect((await list("guest1")).names).toContain("Pat Client");
    rooms.get(OFFICE).users.delete("owner");
    expect((await list("owner")).names).toContain("Pat Client");
  });

  it("stays unnamed while the office's door is open", async () => {
    rooms.get(OFFICE).locked = false;
    expect((await list()).body).not.toContain("Pat Client");
  });

  it("leaves a guest in an ordinary room as they were", async () => {
    put("lounge", [["guest2", { name: "Sam Visitor", isGuest: true }]]);
    const { count, names } = await list();
    expect(names).toContain("Sam Visitor");
    expect(count).toBe(3);
  });

  it("counts once someone who is also in an open room", async () => {
    put("lounge", [["guest1", { name: "Pat Client", isGuest: true }]]);
    const { count, names } = await list();
    expect(names.filter((n) => n === "Pat Client")).toHaveLength(1);
    expect(count).toBe(2);
  });
});

describe("a guest looked up by id", () => {
  it("has no hunter's page", async () => {
    const hunts = await buildTestApp((a) =>
      windroseRoutes(a, { authFromHeader: () => null } as any),
    );
    const ask = (id: string) => hunts.inject({ method: "GET", url: `/windrose/hunter/${id}` });
    expect((await ask("hunter")).json().user.name).toBe("Hunter");
    const guest = await ask("guest1");
    expect(guest.statusCode).toBe(404);
    expect(guest.body).not.toContain("Pat");
    await hunts.close();
  });
});
