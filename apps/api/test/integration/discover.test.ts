import { describe, it, expect, beforeAll, afterAll } from "vitest";
import lobbiesRoutes from "../../src/routes/lobbies";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// Who can find a lobby (lib/discoverability.ts, James 2026-11-28): the owner
// picks public, on Weered only, or link only; featured lobbies stay public;
// coming back from link only, a free account's lobby is held again.
const stamp = Date.now().toString(36);
const L = `itest-disc-${stamp}`;
const F = `itest-disc-feat-${stamp}`;
let owner = "";
let app: any;

beforeAll(async () => {
  owner = (
    await prisma.user.create({
      data: { usernameKey: `itest_disc_${stamp}`, name: "disc owner", tier: "INNOCENT" },
      select: { id: true },
    })
  ).id;
  await prisma.lobby.create({ data: { id: L, name: "Disc", ownerId: owner } });
  await prisma.lobby.create({ data: { id: F, name: "Disc feat", ownerId: owner, featured: true } });
  const verify = (t: string) => testAuthFromHeader(`Bearer ${t}`);
  app = await buildTestApp(async (a: any) => {
    await lobbiesRoutes(a, {
      authFromHeader: testAuthFromHeader,
      verifyToken: verify,
      getGlobalRole: async () => "USER",
      canAccessStaff: () => false,
      getLobbyRole: async () => null,
      applyWindroseReel: (x: any) => x,
      // The owner, at owner level, on whichever lobby the route names.
      lobbyAdminAccess: async (req: any) => {
        const lobby = await prisma.lobby.findUnique({ where: { id: String(req.params.id) } });
        return {
          user: { id: owner, name: "disc owner" },
          lobby,
          member: { userId: owner, roleLevel: 5, name: "disc owner" },
          globalRole: "USER",
          overrideRole: null,
        };
      },
      globalAudit: async () => {},
      rooms: new Map(),
      isNameReserved: async () => false,
      awardNotoriety: async () => 0,
      send: () => {},
    } as any);
  });
});

afterAll(async () => {
  await app?.close();
  await prisma.lobbyAudit.deleteMany({ where: { lobbyId: { in: [L, F] } } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: { in: [L, F] } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: owner } }).catch(() => {});
  await prisma.$disconnect();
});

const pick = (lid: string, mode: string) =>
  app.inject({
    method: "PATCH",
    url: `/lobbies/${lid}/admin/discover`,
    headers: { authorization: `Bearer ${testToken(owner)}` },
    payload: { mode },
  });
const page = async (lid: string) => (await app.inject({ url: `/lobbies/${lid}` })).json().lobby;
const browse = async () => (await app.inject({ url: "/lobbies" })).json().lobbies as any[];

describe("who can find a lobby", () => {
  it("on Weered only: still listed, but marked for search engines to stay out", async () => {
    const r = await pick(L, "weered");
    expect(r.json()).toMatchObject({ ok: true, discover: "weered" });
    expect((await page(L)).indexable).toBe(false);
    const row = (await browse()).find((l) => l.id === L);
    expect(row?.searchHidden).toBe(true);
  });

  it("link only: off the listings too", async () => {
    expect((await pick(L, "link")).json()).toMatchObject({ ok: true, discover: "link" });
    expect((await browse()).some((l) => l.id === L)).toBe(false);
    expect((await page(L)).indexable).toBe(false);
  });

  it("back to public, a free account's lobby waits on three members again", async () => {
    const j = (await pick(L, "public")).json();
    expect(j).toMatchObject({ ok: true, discover: "public", discoverHeld: true });
    const row = await prisma.lobby.findUnique({ where: { id: L } });
    expect(row).toMatchObject({ unlisted: true, listingHeld: true, searchHidden: false });
  });

  it("a featured lobby stays public", async () => {
    const r = await pick(F, "link");
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe("placed_by_weered");
    expect((await page(F)).indexable).toBe(true);
  });

  it("refuses a made-up choice", async () => {
    expect((await pick(L, "secret")).statusCode).toBe(400);
  });
});
