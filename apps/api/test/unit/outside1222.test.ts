import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What we ask of other services, and what we keep of their replies
// (hardening 2026-12-22). Nothing here leaves the machine.

const h = vi.hoisted(() => {
  process.env.EVE_CLIENT_ID = "eve-test";
  process.env.EVE_CLIENT_SECRET = "eve-test";
  process.env.POE_CLIENT_ID = "poe-test";
  process.env.POE_CLIENT_SECRET = "poe-test";
  return {
    /** What each name answers: addresses, or an error code. */
    names: {} as Record<string, { v4: string[] | string; v6: string[] | string }>,
    system: [] as string[],
    db: {} as any,
  };
});

vi.mock("node:dns/promises", () => {
  const answer = async (host: string, kind: "v4" | "v6") => {
    const a = h.names[host]?.[kind] ?? "ENOTFOUND";
    if (typeof a === "string") throw Object.assign(new Error(a), { code: a });
    return a;
  };
  class Resolver {
    cancel() {}
    resolve4 = (host: string) => answer(host, "v4");
    resolve6 = (host: string) => answer(host, "v6");
  }
  const lookup = async (host: string) => {
    h.system.push(host);
    return [{ address: "203.0.113.9", family: 4 }];
  };
  return { Resolver, lookup, default: { Resolver, lookup } };
});
vi.mock("../../src/lib/prisma", () => ({ prisma: h.db }));
vi.mock("../../src/lib/lobbyAccess", async (real) => ({
  ...(await real<object>()),
  canManageLobby: async () => true,
}));

import { lookupHost } from "../../src/lib/hostLookup";
import { oneRead, sharedReads } from "../../src/lib/sharedRead";
import { assertSafeUrl, resolveSafeHost } from "../../src/lib/ssrfGuard";
import { MAX_BODY } from "../../src/lib/hllvRcon";
import mlbRoutes, { askedDay, askedSeason } from "../../src/routes/mlb";
import pgaRoutes from "../../src/routes/pga";
import { normRoster } from "../../src/routes/hllv";
import windroseRoutes from "../../src/routes/windrose";
import eveRoutes, { esiResting } from "../../src/routes/eve";
import poeRoutes, { byLeague } from "../../src/routes/poe";
import bungieRoutes from "../../src/routes/bungie";
import tenorRoutes from "../../src/routes/tenor";
import mtgRoutes from "../../src/routes/mtg";
import stationRoutes from "../../src/routes/stations";
import chessRoutes from "../../src/routes/chess";
import { buildTestApp, testToken } from "../helpers/buildTestApp";

/** Every address asked for, and what the other side says to each. */
let asked: string[] = [];
type Said = { status?: number; body?: any; headers?: Record<string, string> };
function outside(say: (url: string, init: any) => Said | Promise<Said>) {
  asked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any, init: any) => {
      asked.push(String(url));
      const { status = 200, body = {}, headers } = await say(String(url), init);
      return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
    }),
  );
}
const askedFor = (part: string) => asked.filter((u) => u.includes(part)).length;

const opts = (authFromHeader: any): any =>
  new Proxy(
    { authFromHeader },
    { get: (t: any, p: string) => (p in t ? t[p] : () => Promise.resolve(null)) },
  );
const appWith = (routes: any) =>
  buildTestApp((app: any, { authFromHeader }) => routes(app, opts(authFromHeader)));
const as = (id: string) => ({ authorization: `Bearer ${testToken(id)}` });

beforeEach(() => {
  for (const k of Object.keys(h.db)) delete h.db[k];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("one read for everyone", () => {
  it("shares a request, keeps a good answer, and never an outage", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const read = sharedReads(10);
    const load = vi.fn(async () => "a");
    const rules = { freshMs: 1000, staleMs: 60_000, retryMs: 5000 };
    expect(await Promise.all([read("k", rules, load), read("k", rules, load)])).toEqual(["a", "a"]);
    expect(load).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2000);
    load.mockRejectedValue(new Error("down"));
    expect(await read("k", rules, load)).toBe("a");
    // Left alone for a while after it failed.
    expect(await read("k", rules, load)).toBe("a");
    expect(load).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(120_000);
    await expect(read("k", rules, load)).rejects.toThrow("down");
  });

  it("gives the last answer at once and reads the next one behind it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const read = sharedReads(10);
    const rules = { freshMs: 1000, behindMs: 60_000 };
    await read("k", rules, async () => "old");
    vi.advanceTimersByTime(2000);
    let finish!: (v: string) => void;
    const slow = () => new Promise<string>((r) => (finish = r));
    expect(await read("k", rules, slow)).toBe("old");
    finish("new");
    await new Promise((r) => setTimeout(r, 5));
    expect(await read("k", rules, async () => "unused")).toBe("new");
  });

  it("a reply that isn't an answer counts as a failure", async () => {
    const read = sharedReads(10);
    const rules = { freshMs: 1000, good: (l: string[]) => l.length > 0 };
    await expect(read("k", rules, async () => [])).rejects.toThrow("no_answer");
  });

  it("a failed one doesn't stand in the way of the next", async () => {
    const once = oneRead();
    await expect(once("k", () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(await once("k", async () => 1)).toBe(1);
  });
});

describe("looking up a host somebody typed", () => {
  it("takes either kind of address, IPv4 first", async () => {
    h.names["one.example"] = { v4: ["203.0.113.5"], v6: "ENODATA" };
    h.names["both.example"] = { v4: ["203.0.113.6"], v6: ["2001:db8::6"] };
    expect(await lookupHost("one.example")).toEqual([{ address: "203.0.113.5", family: 4 }]);
    expect((await lookupHost("both.example")).map((a) => a.family)).toEqual([4, 6]);
    expect((await assertSafeUrl("https://one.example/feed")).hostname).toBe("one.example");
  });

  it("still refuses a name that points inside, by either kind", async () => {
    h.names["in4.example"] = { v4: ["10.0.0.4"], v6: "ENODATA" };
    h.names["in6.example"] = { v4: ["203.0.113.5"], v6: ["::1"] };
    await expect(assertSafeUrl("https://in4.example/")).rejects.toThrow("private_host");
    await expect(assertSafeUrl("https://in6.example/")).rejects.toThrow("private_host");
    await expect(resolveSafeHost("in4.example")).rejects.toThrow("private_host");
    await expect(assertSafeUrl("http://localhost/")).rejects.toThrow("private_host");
  });

  it("fails for a name nobody answers for, without the system's lookup", async () => {
    h.names["slow.example"] = { v4: "ETIMEOUT", v6: "ETIMEOUT" };
    await expect(lookupHost("slow.example")).rejects.toThrow("ETIMEOUT");
    await expect(lookupHost("none.example")).rejects.toThrow("ENOTFOUND");
    expect(h.system).toEqual([]);
    // Only when there's no name server to reach from here.
    h.names["desk.example"] = { v4: "ECONNREFUSED", v6: "ECONNREFUSED" };
    expect(await lookupHost("desk.example")).toHaveLength(1);
    expect(h.system).toEqual(["desk.example"]);
  });
});

describe("baseball and golf", () => {
  it("takes a real day and season only", () => {
    const now = Date.parse("2026-12-22T15:00:00Z");
    expect(askedDay(undefined, now)).toBe("2026-12-22");
    expect(askedDay("2026-07-04", now)).toBe("2026-07-04");
    for (const bad of ["2026-13-40", "2026-07-04&x=1", "1890-01-01", "2099-01-01", "today"])
      expect(askedDay(bad, now), bad).toBeNull();
    expect(askedSeason(undefined, 2026)).toBe("2026");
    expect(askedSeason("2027", 2026)).toBe("2027");
    for (const bad of ["2030", "20266", "x"]) expect(askedSeason(bad, 2026), bad).toBeNull();
  });

  it("a day's matchups are one request, however many look", async () => {
    outside(() => ({
      body: {
        dates: [
          {
            games: [1, 2, 3].map((gamePk) => ({
              gamePk,
              weather: { temp: "71", condition: "Clear", wind: "5 mph" },
            })),
          },
        ],
      },
    }));
    const app = await appWith(mlbRoutes);
    const url = "/mlb/matchups?date=2026-07-04";
    const all = await Promise.all([1, 2, 3].map(() => app.inject({ method: "GET", url })));
    for (const r of all) {
      expect(r.json().matchups).toHaveLength(3);
      expect(r.json().matchups[0].weather).toMatchObject({ temp: "71", condition: "Clear" });
    }
    expect(asked).toHaveLength(1);
    const bad = await app.inject({ method: "GET", url: "/mlb/matchups?date=2026-07-04%26x" });
    expect(bad.statusCode).toBe(400);
    const id = await app.inject({ method: "GET", url: "/mlb/game/1%2F..%2Fx/boxscore" });
    expect(id.statusCode).toBe(400);
    expect(asked).toHaveLength(1);
    await app.close();
  });

  it("golf's leaderboard and field share one read", async () => {
    outside(() => ({ body: { events: [{ name: "Open", competitions: [{ competitors: [] }] }] } }));
    const app = await appWith(pgaRoutes);
    await app.inject({ method: "GET", url: "/pga/leaderboard" });
    await app.inject({ method: "GET", url: "/pga/field" });
    expect(asked).toHaveLength(1);
    await app.close();
  });
});

describe("a linked game server", () => {
  it("can't fill us up with one reply", () => {
    const players = Array.from({ length: 5000 }, (_, i) => ({ name: `p${i}`, team: 1 }));
    expect(normRoster("hll", { players }, null).total).toBe(200);
    expect(MAX_BODY).toBeLessThanOrEqual(512 * 1024);
  });

  it("is changed only from the lobby that linked it, and its password is never sent", async () => {
    const rows = [
      { id: "ours", lobbyId: "windrose", ownerId: "u1" },
      { id: "theirs", lobbyId: "hll", ownerId: "u1", apiKey: "secret" },
    ];
    const pick = async ({ where }: any) =>
      rows.find((r) => r.id === where.id && (!where.lobbyId || r.lobbyId === where.lobbyId)) ||
      null;
    h.db.communityServer = {
      findFirst: vi.fn(pick),
      findUnique: vi.fn(pick),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
      delete: vi.fn(async () => ({})),
    };
    const app = await appWith(windroseRoutes);
    const send = (method: any, url: string, payload?: any) =>
      app.inject({ method, url, payload, headers: as("u1") });

    expect((await send("PATCH", "/windrose/servers/theirs", { name: "x" })).statusCode).toBe(404);
    expect((await send("DELETE", "/windrose/servers/theirs")).statusCode).toBe(404);
    expect(h.db.communityServer.update).not.toHaveBeenCalled();
    expect(h.db.communityServer.delete).not.toHaveBeenCalled();

    expect((await send("PATCH", "/windrose/servers/ours", { name: "x" })).statusCode).toBe(200);
    await send("GET", "/windrose/servers");
    await send("POST", "/windrose/servers", { name: "a", host: "b" });
    for (const call of [
      h.db.communityServer.update.mock.calls[0],
      h.db.communityServer.findMany.mock.calls[0],
      h.db.communityServer.create.mock.calls[0],
    ]) {
      expect(call[0].select.name).toBe(true);
      expect(call[0].select.apiKey).toBeUndefined();
    }

    for (const framework of ["hll-rcon", " HLLV-RCON ", "crcon"]) {
      const post = await send("POST", "/windrose/servers", { name: "a", host: "b", framework });
      expect(post.json().error, framework).toBe("bad_framework");
      const patch = await send("PATCH", "/windrose/servers/ours", { framework });
      expect(patch.json().error, framework).toBe("bad_framework");
    }
    await app.close();
  });
});

describe("EVE", () => {
  const pilot = (over: any = {}) => ({
    id: "acct",
    userId: "u1",
    externalId: "9001",
    accessToken: "old",
    refreshToken: "renew-1",
    tokenExpiry: new Date(Date.now() - 60_000),
    ...over,
  });
  function linked(row: any) {
    h.db.userGameAccount = {
      findFirst: vi.fn(async () => ({ ...row })),
      findUnique: vi.fn(async () => ({ ...row })),
      update: vi.fn(async ({ data }: any) => Object.assign(row, data)),
    };
  }

  it("renews a run-out sign-in once, for two tabs", async () => {
    const row = pilot();
    linked(row);
    outside((url, init) => {
      if (url.includes("/token"))
        return { body: { access_token: "new", refresh_token: "renew-2", expires_in: 1200 } };
      if (url.includes("/online/")) {
        expect(new Headers(init.headers).get("authorization")).toBe("Bearer new");
        return { body: { online: true } };
      }
      return { body: null };
    });
    const app = await appWith(eveRoutes);
    const get = () => app.inject({ method: "GET", url: "/eve/me/live", headers: as("u1") });
    for (const r of await Promise.all([get(), get()])) expect(r.json().live.online).toBe(true);
    expect(askedFor("/token")).toBe(1);
    expect(row).toMatchObject({ accessToken: "new", refreshToken: "renew-2" });
    await app.close();
  });

  it("says so when only linking again will do, and stops asking", async () => {
    const row = pilot();
    linked(row);
    outside(() => ({ status: 400, body: { error: "invalid_grant" } }));
    const app = await appWith(eveRoutes);
    const get = () => app.inject({ method: "GET", url: "/eve/me/live", headers: as("u1") });
    expect((await get()).json()).toMatchObject({ live: null, error: "token_expired" });
    expect(row.refreshToken).toBeNull();
    expect((await get()).json().error).toBe("token_expired");
    expect(asked).toHaveLength(1);
    await app.close();
  });

  it("a passing fault keeps the link", async () => {
    const row = pilot();
    linked(row);
    outside(() => ({ status: 503, body: {} }));
    const app = await appWith(eveRoutes);
    const r = await app.inject({ method: "GET", url: "/eve/me/live", headers: as("u1") });
    expect(r.json()).toMatchObject({ live: null, error: "unavailable" });
    expect(row.refreshToken).toBe("renew-1");
    await app.close();
  });

  it("remembers that a number is nobody, and stops when EVE says enough", async () => {
    outside(() => ({ status: 404, body: { error: "not found" } }));
    const app = await appWith(eveRoutes);
    const get = (id: number) => app.inject({ method: "GET", url: `/eve/character/${id}` });
    expect((await get(11)).statusCode).toBe(404);
    expect((await get(11)).statusCode).toBe(404);
    expect(asked).toHaveLength(1);

    // Few mistakes left before EVE shuts out everyone here: no more questions.
    outside(() => ({
      status: 404,
      headers: { "x-esi-error-limit-remain": "10", "x-esi-error-limit-reset": "60" },
    }));
    expect((await get(12)).statusCode).toBe(404);
    expect(esiResting()).toBe(true);
    expect((await get(13)).statusCode).toBe(503);
    expect(asked).toHaveLength(1);
    expect(esiResting(Date.now() + 61_000)).toBe(false);
    await app.close();
  });
});

describe("Path of Exile", () => {
  const market = (league: string, other: string, chaos: number, volume = 10) => ({
    league,
    market_id: `chaos|${other}`,
    lowest_ratio: { chaos, [other]: 1 },
    highest_ratio: { chaos, [other]: 1 },
    volume_traded: { chaos: volume },
  });

  it("prices every league from one download", () => {
    const got = byLeague([
      market("Standard", "divine", 200, 5),
      market("Standard", "divine", 210, 50),
      market("Hardcore", "divine", 90),
      { league: "Standard", market_id: "exalted|divine" },
    ]);
    expect(got.get("Standard")?.get("divine")?.chaos).toBe(210);
    expect(got.get("Hardcore")?.get("divine")?.chaos).toBe(90);
  });

  it("a made-up league costs nothing, and empty names aren't kept", async () => {
    outside((url) => {
      if (url.includes("/oauth/token"))
        return { body: { access_token: "svc", expires_in: 3600, token_type: "bearer" } };
      if (url.includes("/currency-exchange/"))
        return { body: { markets: [market("Standard", "divine", 200)] } };
      if (url.includes("/data/static")) return { body: { result: [] } };
      if (url.includes("/league?")) return { body: { leagues: [{ id: "Standard" }] } };
      return { status: 404, body: {} };
    });
    const app = await appWith(poeRoutes);
    const get = async (url: string) => (await app.inject({ method: "GET", url })).json();

    expect((await get("/poe/economy?league=Standard")).currencies).toMatchObject([
      { id: "divine", chaos: 200, name: "Divine" },
    ]);
    for (const l of ["aaa", "bbb", "ccc"])
      expect((await get(`/poe/economy?league=${l}`)).currencies).toEqual([]);
    expect(askedFor("/currency-exchange/")).toBe(1);
    // Empty: a failure, so asked for again after a minute and not after a day.
    expect(askedFor("/data/static")).toBe(1);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 60_000 });
    await get("/poe/economy?league=Standard");
    expect(askedFor("/data/static")).toBe(2);

    await get("/poe/leagues");
    for (const l of ["aaa", "bbb"])
      expect((await get(`/poe/ladder?league=${l}`)).error).toBe("no_ladder");
    expect(askedFor("/ladder")).toBe(0);
    await app.close();
  });

  it("doesn't take a sign-in from the address", async () => {
    const app = await appWith(poeRoutes);
    const inUrl = await app.inject({ method: "GET", url: `/auth/poe?token=${testToken("u1")}` });
    expect(inUrl.statusCode).toBe(401);
    const signedIn = await app.inject({ method: "GET", url: "/auth/poe", headers: as("u1") });
    expect(signedIn.statusCode).toBe(302);
    await app.close();
  });
});

describe("Bungie down for maintenance", () => {
  const away = { ErrorCode: 5, ErrorStatus: "SystemDisabled", Message: "Maintenance" };
  const HOUR = 3600_000;

  it("isn't kept as the week's news, and the last good one stands", async () => {
    process.env.BUNGIE_API_KEY = "bkey";
    let row: any = null;
    h.db.bungieCache = { findUnique: vi.fn(async () => row), upsert: vi.fn(async () => ({})) };
    outside(() => ({ body: away }));
    let app = await appWith(bungieRoutes);
    const weekly = async () =>
      (await app.inject({ method: "GET", url: "/bungie/weekly" })).json().error;
    const xur = async () => (await app.inject({ method: "GET", url: "/bungie/xur" })).json();
    expect(await weekly()).toBe("bungie_unavailable");
    expect(await xur()).toMatchObject({ available: false, error: "bungie_unavailable" });
    expect(h.db.bungieCache.upsert).not.toHaveBeenCalled();
    await app.close();

    app = await appWith(bungieRoutes);
    const good = { ErrorCode: 1, Response: { "1": { milestoneHash: 1 } } };
    row = { data: good, fetchedAt: new Date(Date.now() - 4 * HOUR), expiresAt: new Date(0) };
    expect(await weekly()).toBeUndefined();
    // The trader leaves: four hours old is too old for him.
    expect(await xur()).toMatchObject({ error: "bungie_unavailable" });
    // One already kept by mistake is not an answer either.
    row = { data: away, fetchedAt: new Date(), expiresAt: new Date(Date.now() + HOUR) };
    expect(await weekly()).toBe("bungie_unavailable");
    await app.close();
  });

  it("doesn't save an empty card over a player's own", async () => {
    process.env.BUNGIE_API_KEY = "bkey";
    h.db.userGameAccount = {
      findFirst: vi.fn(async () => ({
        displayName: "G",
        platform: "3",
        externalId: "77",
        cardData: { light: 1800 },
        cardCachedAt: new Date(0),
      })),
      updateMany: vi.fn(),
      update: vi.fn(),
    };
    outside(() => ({ body: away }));
    const app = await appWith(bungieRoutes);
    const r = await app.inject({ method: "GET", url: "/bungie/card/u1" });
    expect(r.json()).toEqual({ ok: true, light: 1800 });
    expect(h.db.userGameAccount.update).not.toHaveBeenCalled();
    expect(h.db.userGameAccount.updateMany).not.toHaveBeenCalled();
    await app.close();
  });
});

describe("a refusal isn't an answer", () => {
  it("GIFs come back once the service does", async () => {
    process.env.GIPHY_API_KEY = "g";
    let status = 403;
    outside(() => ({ status, body: { data: status === 200 ? [{ id: "1", images: {} }] : [] } }));
    const app = await appWith(tenorRoutes);
    const search = () => app.inject({ method: "GET", url: "/tenor/search?q=Hello" });
    await search();
    status = 200;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
    await search();
    expect(asked).toHaveLength(2);
    await app.inject({ method: "GET", url: "/tenor/search?q=hello" });
    expect(asked).toHaveLength(2);
    await app.close();
  });

  it("a deck is 'not found' only when the site says so", async () => {
    let status = 403;
    outside(() => ({ status, body: { name: "Elves" } }));
    const app = await appWith(mtgRoutes);
    const get = (id: string) =>
      app.inject({
        method: "GET",
        url: `/mtg/deck?url=${encodeURIComponent(`https://www.moxfield.com/decks/${id}`)}`,
      });
    expect((await get("deckAAA")).statusCode).toBe(503);
    status = 200;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 60_000 });
    expect((await get("deckAAA")).json().deck.name).toBe("Elves");
    status = 404;
    expect((await get("deckBBB")).statusCode).toBe(404);
    const before = asked.length;
    expect((await get("deckBBB")).statusCode).toBe(404);
    expect(asked).toHaveLength(before);
    await app.close();
  });
});

describe("the station board", () => {
  /** The two tables, one change at a time as the setup's own row keeps them. */
  function venue() {
    const station: any = { id: "s1", lobbyId: "l1", number: 1, label: "", state: "OPEN" };
    const rows: any[] = [];
    const fits = (r: any, w: any) => Object.entries(w).every(([k, v]) => r[k] === v);
    const line = (w: any) => rows.filter((r) => fits(r, w)).sort((a, b) => a.position - b.position);
    const withQueue = async () => ({ ...station, assignments: line({}) });
    const change = async ({ where, data }: any) => {
      const hit = !where.state || where.state === station.state;
      if (hit && data.state) station.state = data.state;
      return { count: hit ? 1 : 0 };
    };
    Object.assign(h.db, {
      station: {
        findFirst: withQueue,
        findUnique: withQueue,
        findMany: async () => [await withQueue()],
        updateMany: change,
        update: change,
      },
      stationAssignment: {
        findUnique: async ({ where }: any) =>
          rows.find((r) => r.setId === where.lobbyId_setId.setId) || null,
        findFirst: async ({ where, orderBy }: any) => {
          const l = line(where);
          return (orderBy?.position === "desc" ? l[l.length - 1] : l[0]) || null;
        },
        findMany: async ({ where }: any) => line(where),
        create: async ({ data }: any) => {
          rows.push({ id: `a${rows.length}-${data.setId}`, createdAt: new Date(), ...data });
        },
        update: async ({ where, data }: any) =>
          Object.assign(rows.find((r) => r.id === where.id)!, data),
        deleteMany: async ({ where }: any) => {
          const gone = line(where);
          for (const r of gone) rows.splice(rows.indexOf(r), 1);
          return { count: gone.length };
        },
      },
    });
    let last: Promise<unknown> = Promise.resolve();
    h.db.$transaction = (fn: any) => (last = last.catch(() => {}).then(() => fn(h.db)));
    return { station, order: () => line({}).map((r) => r.setId), rows };
  }

  it("a set picked twice keeps its place, and Done pressed twice finishes one", async () => {
    const v = venue();
    const app = await appWith(stationRoutes);
    const post = (path: string, payload: any) =>
      app.inject({
        method: "POST",
        url: `/lobbies/l1/stations/s1/${path}`,
        payload,
        headers: as("u1"),
      });

    await post("assign", { setId: "A" });
    await post("assign", { setId: "B" });
    await post("assign", { setId: "C" });
    expect((await post("assign", { setId: "A" })).statusCode).toBe(200);
    expect(v.order()).toEqual(["A", "B", "C"]);
    expect(v.station.state).toBe("PLAYING");

    await Promise.all([post("advance", { setId: "A" }), post("advance", { setId: "A" })]);
    expect(v.order()).toEqual(["B", "C"]);
    expect(v.rows.find((r) => r.setId === "B")).toMatchObject({ position: 0 });
    expect(v.rows.find((r) => r.setId === "B")!.calledAt).toBeInstanceOf(Date);

    // An older board that doesn't say which still moves on.
    await post("advance", {});
    await post("advance", {});
    expect(v.order()).toEqual([]);
    expect(v.station.state).toBe("OPEN");
    await app.close();
  });
});

describe("the chess ratings", () => {
  it("are read once for everybody, and leave out who has left", async () => {
    h.db.user = {
      findMany: vi.fn(async () => [
        { id: "1", name: "Ann", usernameKey: "ann", lichessUsername: "ann1" },
        { id: "2", name: "Bo", usernameKey: "bo", lichessUsername: "bo2" },
      ]),
    };
    outside((url) => ({
      body: {
        perfs: {
          blitz: { rating: url.endsWith("bo2") ? 1900 : 1500, games: 3 },
          rapid: { rating: 1600, games: 1 },
        },
      },
    }));
    const app = await appWith(chessRoutes);
    const get = (perf: string) =>
      app.inject({ method: "GET", url: `/chess/leaderboard?perf=${perf}` });
    const all = await Promise.all([get("blitz"), get("blitz"), get("rapid")]);
    expect(JSON.stringify(all[0].json())).toContain("bo2");
    expect(all[0].body.indexOf("bo2")).toBeLessThan(all[0].body.indexOf("ann1"));
    expect(asked).toHaveLength(2);
    for (const [q] of h.db.user.findMany.mock.calls) expect(q.where.deletedAt).toBeNull();
    await app.close();
  });
});
