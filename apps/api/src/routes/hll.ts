import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { createNotification } from "../lib/notifications";
import { isStaffUser } from "../lib/isStaffUser";
import { assertSafeUrl, fetchSafe } from "../lib/ssrfGuard";
import { readCapped } from "../lib/htmlScan";
import { steamNewsUrl } from "../lib/steamNews";
import { awardNotoriety } from "../lib/notoriety";
import { BoundedMap } from "../lib/boundedMap";
import { sharedReads } from "../lib/sharedRead";

// Hell Let Loose. There is no official Team17 API (servers are GSP-rented) —
// the data plane is BattleMetrics (public server list: name/players/map/region)
// plus Steam (news + global player count). Phase 2 adds per-community CRCON
// links via CommunityServer. The seeding rally board lives here too: HLL's
// existential community problem is getting a server from 0 to the ~40 players
// where the game comes alive, and the fix communities actually use is a ping
// people answer. Rallies are deliberately ephemeral (in-memory, hours-long) —
// a dead rally board is worse than none.

type Opts = {
  authFromHeader?: (h?: string) => { id: string; name?: string } | null;
};

const HLL_LOBBY_ID = "hll";
const BM_BASE = "https://api.battlemetrics.com";
const STEAM_APP_ID = 686810;

type BmServer = {
  id: string;
  name: string;
  players: number;
  maxPlayers: number;
  map: string | null;
  country: string | null;
  region: string | null;
  rank: number | null;
  status: string;
};

// HLL servers do not set Steam's region field, so region comes from the way
// communities actually signal it: the server name. EU tokens first (they are
// the most distinctive); NA last because "east/west" are generic.
function guessRegion(name: string): string | null {
  const n = ` ${name.toLowerCase()} `;
  if (
    /[\s\W](eu|ger|german|uk|fr|french|pol|polski|polish|nl|dutch|esp|spain|ita|scand|nord)[\s\W]/.test(
      n,
    )
  )
    return "EU";
  if (/[\s\W](aus?|anz|oce|oceania|sydney|nz)[\s\W]/.test(n)) return "OCE";
  if (/[\s\W](asia|sea|jpn?|kr|kor|cn|chn|sgp?|hk|tha?i)[\s\W]/.test(n)) return "ASIA";
  if (/[\s\W](usa?|na|east|west|central|dallas|chicago|texas|nyc?|cali|canada|can)[\s\W]/.test(n))
    return "NA";
  return null;
}

type Rally = {
  id: string;
  bmServerId: string;
  serverName: string;
  note: string;
  target: number;
  armedById: string;
  armedByName: string;
  createdAt: number;
  expiresAt: number;
  joiners: Map<string, { name: string; at: number }>;
  // Verified seeding — armed only when the rally's server has a linked CRCON.
  // seen counts poll hits per user; two sightings ≥1 poll apart = present, not
  // a drive-by. awarded is the in-memory mirror of the refId-deduped ledger.
  verify?: {
    seen: Map<string, number>;
    awarded: Set<string>;
    timer: ReturnType<typeof setInterval>;
  };
};

export default async function hllRoutes(app: FastifyInstance, opts: Opts = {}) {
  const authFromHeader = opts.authFromHeader;

  const cache = new BoundedMap<string, { data: any; expiresAt: number }>(500);
  function cacheGet(key: string) {
    const c = cache.get(key);
    if (c && c.expiresAt > Date.now()) return c.data;
    return null;
  }
  function cacheSet(key: string, data: any, ttlMs: number) {
    cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  }

  async function jget(
    url: string,
    headers: Record<string, string> = {},
    timeoutMs = 8000,
  ): Promise<any | null> {
    try {
      // Bounded upstream call; expected failures (rate-limit / 5xx / network)
      // degrade to null and the route serves stale/empty cache.
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Weered/1.0 (https://weered.ca)",
          ...headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429) {
        log.warn("[hll] rate limited", url.split("?")[0]);
        return null;
      }
      if (!res.ok) {
        if (res.status !== 404) log.warn(`[hll] upstream ${res.status} ${url.split("?")[0]}`);
        return null;
      }
      return await res.json();
    } catch (e) {
      log.warn(`[hll] fetch failed: ${(e as any)?.message || e}`);
      return null;
    }
  }

  function mapBmServer(row: any): BmServer | null {
    const a = row?.attributes;
    if (!row?.id || !a?.name) return null;
    const name = String(a.name).slice(0, 120);
    return {
      id: String(row.id),
      name,
      players: Number(a.players) || 0,
      maxPlayers: Number(a.maxPlayers) || 100,
      map: a.details?.map ? String(a.details.map) : null,
      country: a.country ? String(a.country) : null,
      region: guessRegion(name),
      rank: typeof a.rank === "number" ? a.rank : null,
      status: String(a.status || "online"),
    };
  }

  // Primary source: Steam's own server browser (first-party, same API key that
  // already serves the player-count chip). BattleMetrics 403s datacenter IPs
  // anonymously, so it is the fallback now, not the front door.
  async function fetchSteamServers(): Promise<BmServer[]> {
    const key = process.env.STEAM_API_KEY || "";
    if (!key) return [];
    // 25s, not the default 8s: the full list is a slow call and an 8s abort was
    // silently emptying the browser (observed 2026-09-08 — every request logged
    // "fetch failed: aborted due to timeout" and the lobby showed 0 servers).
    const j = await jget(
      `https://api.steampowered.com/IGameServersService/GetServerList/v1/?key=${key}&filter=%5Cappid%5C${STEAM_APP_ID}&limit=1000`,
      {},
      25_000,
    );
    const rows: any[] = Array.isArray(j?.response?.servers) ? j.response.servers : [];
    return rows
      .map((s: any): BmServer | null => {
        if (!s?.name) return null;
        const name = String(s.name).slice(0, 120);
        return {
          id: String(s.steamid || s.addr || ""),
          name,
          players: Number(s.players) || 0,
          maxPlayers: Number(s.max_players) || 100,
          map: s.map ? String(s.map) : null,
          country: null,
          region: guessRegion(name),
          rank: null,
          status: "online",
        };
      })
      .filter((s): s is BmServer => !!s && !!s.id)
      .sort((a, b) => b.players - a.players)
      .slice(0, 120);
  }

  // Top HLL servers by population. One upstream call per 60s serves everyone.
  // Steam takes up to 25 seconds to answer: everyone who asks meanwhile shares
  // that call, and the last list is shown while a new one is fetched.
  const getServers = (): Promise<BmServer[]> =>
    readServers(
      "servers",
      {
        freshMs: 60_000,
        behindMs: 10 * 60_000,
        staleMs: 30 * 60_000,
        good: (rows: BmServer[]) => rows.length > 0,
      },
      loadServers,
    ).catch(() => []);
  const readServers = sharedReads(1);

  async function loadServers(): Promise<BmServer[]> {
    let rows = await fetchSteamServers();
    if (!rows.length) {
      // Fall back to OUR OWN history rather than BattleMetrics, which now 403s
      // every route behind a subscription and was a fallback in name only. The
      // aggregate is at most one poll (10 min) behind and never refuses us.
      try {
        const own = await prisma.gameServer.findMany({
          where: { appId: STEAM_APP_ID, online: true },
          orderBy: { players: "desc" },
          take: 120,
          select: {
            id: true,
            name: true,
            players: true,
            maxPlayers: true,
            map: true,
            region: true,
            country: true,
          },
        });
        rows = own.map((s) => ({
          id: s.id,
          name: s.name,
          players: s.players,
          maxPlayers: s.maxPlayers,
          map: s.map,
          country: s.country,
          region: s.region as any,
          rank: null,
          status: "online",
        })) as BmServer[];
        if (rows.length) log.info(`[hll] steam empty — served ${rows.length} from the aggregate`);
      } catch (e) {
        swallow(e);
      }
    }
    return rows;
  }

  // A rally can point at a server outside the cached window: check the live
  // list first (refreshing it if stale), then fall back to a BM point lookup.
  async function getServerById(bmId: string): Promise<BmServer | null> {
    const key = `server:${bmId}`;
    const hit = cacheGet(key);
    if (hit) return hit;
    const listed = (await getServers()).find((s) => s.id === bmId);
    if (listed) return listed;
    if (/^\d+$/.test(bmId) && bmId.length < 12) {
      const j = await jget(`${BM_BASE}/servers/${encodeURIComponent(bmId)}`);
      const s = j?.data ? mapBmServer(j.data) : null;
      if (s) cacheSet(key, s, 60_000);
      return s;
    }
    return null;
  }

  // ---- linked community server (CRCON) ---------------------------------------
  // A community links its CRCON instance (the de-facto HLL admin tool). Keyless
  // link = status board only (get_public_info is CRCON's one public endpoint);
  // an API key unlocks player lists + match history → verified seeding. The
  // base URL and key NEVER leave the server.

  type Linked = {
    id: string;
    name: string;
    baseUrl: string;
    apiKey: string | null;
    bmServerId: string | null;
    status: string;
    lastSeenAt: Date | null;
    note: string;
  };
  const MAX_GARRISONS = 12;
  let linkedCache: { rows: Linked[]; expiresAt: number } | null = null;

  async function loadLinkedServers(): Promise<Linked[]> {
    if (linkedCache && linkedCache.expiresAt > Date.now()) return linkedCache.rows;
    try {
      const rows = await prisma.communityServer.findMany({
        where: { lobbyId: HLL_LOBBY_ID, framework: "crcon" },
        orderBy: { createdAt: "asc" },
        take: MAX_GARRISONS,
      });
      const mapped: Linked[] = rows.map((row) => ({
        id: row.id,
        name: row.name,
        baseUrl: row.host,
        apiKey: (row as any).apiKey ?? null,
        bmServerId: (row as any).bmServerId ?? null,
        status: row.status,
        lastSeenAt: row.lastSeenAt,
        note: row.description || "",
      }));
      linkedCache = { rows: mapped, expiresAt: Date.now() + 5 * 60_000 };
      return mapped;
    } catch (e) {
      swallow(e);
      return [];
    }
  }
  function invalidateLinked() {
    linkedCache = null;
    for (const k of Array.from(cache.keys())) if (k.startsWith("crcon:")) cache.delete(k);
  }

  // CRCON wraps every response as { result, command, failed, error }.
  async function crconGet(linked: Linked, cmd: string): Promise<any | null> {
    try {
      // Re-validate the stored base URL against the SSRF guard on every call.
      // It was checked when the server was linked, but re-resolving here closes
      // the DNS-rebind window (host later pointing at an internal IP) and keeps
      // the guard directly on the request path. cmd is a fixed internal literal.
      const parsed = await assertSafeUrl(linked.baseUrl);
      const base = `${parsed.protocol}//${parsed.host}`;
      const headers: Record<string, string> = { Accept: "application/json" };
      if (linked.apiKey) headers.Authorization = `Bearer ${linked.apiKey}`;
      // redirect: "manual" — a redirect is treated as a failure (a 3xx is not ok).
      // Following it skipped the check above: a public "CRCON" could 302 this
      // request to loopback or the metadata address and have fields of the reply
      // echoed back (found 2026-09-26). A real CRCON API does not redirect, and
      // the Bearer key must never be carried to a second host.
      // fetchSafe connects only to an address it checked (no DNS rebinding),
      // re-checks any redirect and drops the key if one leaves the host. The
      // reply is read no further than 1 MB (fan-out audit, 2026-11-13).
      const res = await fetchSafe(`${base}/api/${encodeURIComponent(cmd)}`, { headers }, 8000);
      if (!res.ok) return null;
      const j = JSON.parse(await readCapped(res, 1_000_000));
      if (j && typeof j === "object" && "result" in j) {
        if (j.failed) return null;
        return j.result;
      }
      return j;
    } catch (e) {
      swallow(e);
      return null;
    }
  }

  // get_public_info (CRCON's public read): current_map.map, player_count,
  // max_player_count, player_count_by_team{allied,axis}, score{allied,axis},
  // time_remaining, name.name — with fallbacks for older/newer variants.
  function normalizePublicInfo(r: any): any | null {
    if (!r || typeof r !== "object") return null;
    const mapRaw =
      (typeof r.current_map === "object"
        ? r.current_map?.map?.pretty_name || r.current_map?.map?.id || r.current_map?.map
        : r.current_map) ||
      r.map ||
      null;
    const name = (typeof r.name === "object" ? r.name?.name : r.name) || r.server_name || null;
    return {
      serverName: name ? String(name).slice(0, 120) : null,
      map: mapRaw ? String(mapRaw) : null,
      players: Number(r.player_count ?? r.nb_players ?? 0) || 0,
      maxPlayers: Number(r.max_player_count ?? r.max_players ?? 100) || 100,
      allied: Number(r.player_count_by_team?.allied ?? 0) || 0,
      axis: Number(r.player_count_by_team?.axis ?? 0) || 0,
      scoreAllied: Number(r.score?.allied ?? 0) || 0,
      scoreAxis: Number(r.score?.axis ?? 0) || 0,
      timeRemaining: Number(r.time_remaining ?? r.raw_time_remaining ?? 0) || 0,
    };
  }

  // Player-id extraction across CRCON versions: get_playerids returns
  // [name, id] pairs; get_players returns rich objects. Accept both.
  function extractPlayerIds(r: any): Set<string> {
    const out = new Set<string>();
    const rows = Array.isArray(r) ? r : Array.isArray(r?.players) ? r.players : [];
    for (const row of rows) {
      if (Array.isArray(row) && row[1]) out.add(String(row[1]));
      else if (row && typeof row === "object") {
        const id = row.player_id || row.steam_id_64 || row.steamId || row.id;
        if (id) out.add(String(id));
      }
    }
    return out;
  }

  async function fetchLivePlayerIds(linked: Linked): Promise<Set<string> | null> {
    const a = await crconGet(linked, "get_playerids");
    if (a) {
      const ids = extractPlayerIds(a);
      if (ids.size) return ids;
    }
    const b = await crconGet(linked, "get_players");
    if (b) return extractPlayerIds(b);
    return a ? new Set<string>() : null; // null = endpoint unreachable (don't count a miss)
  }

  // ---- rallies (in-memory; ephemeral by design) ------------------------------
  const rallies = new Map<string, Rally>();
  let lastArmAt = 0; // lobby-wide arm cooldown (staff exempt)
  let _raSeq = 0;

  function stopVerify(r: Rally) {
    if (r.verify) {
      clearInterval(r.verify.timer);
      r.verify.timer = undefined as any;
    }
  }

  function sweepRallies() {
    const now = Date.now();
    for (const [id, r] of rallies)
      if (r.expiresAt < now) {
        stopVerify(r);
        rallies.delete(id);
      }
  }

  // The verification loop: every 3 minutes during a rally, read who is actually
  // on the server and credit joiners whose linked SteamID64 shows up twice.
  function armVerification(rally: Rally, linked: Linked) {
    const seen = new Map<string, number>();
    const awarded = new Set<string>();
    const timer = setInterval(async () => {
      try {
        if (rally.expiresAt < Date.now()) {
          stopVerify(rally);
          return;
        }
        const ids = await fetchLivePlayerIds(linked);
        if (!ids) return; // upstream unreachable this cycle — no penalty, no credit
        const joinerIds = Array.from(rally.joiners.keys());
        if (!joinerIds.length) return;
        const users = await prisma.user.findMany({
          where: { id: { in: joinerIds } },
          select: { id: true, steamId: true } as any,
        });
        for (const u of users as any[]) {
          if (!u.steamId || !ids.has(String(u.steamId))) continue;
          const n = (seen.get(u.id) || 0) + 1;
          seen.set(u.id, n);
          if (n >= 2 && !awarded.has(u.id)) {
            awarded.add(u.id);
            awardNotoriety(u.id, "HLL_SEEDED", rally.id).catch(swallow);
          }
        }
      } catch (e) {
        swallow(e);
      }
    }, 3 * 60_000);
    rally.verify = { seen, awarded, timer };
  }

  async function canArmRally(userId: string): Promise<boolean> {
    try {
      if (await isStaffUser(userId)) return true;
      const lobby = await prisma.lobby.findUnique({
        where: { id: HLL_LOBBY_ID },
        select: { ownerId: true },
      });
      if (lobby?.ownerId === userId) return true;
      const m = await prisma.lobbyMember.findUnique({
        where: { lobbyId_userId: { lobbyId: HLL_LOBBY_ID, userId } },
        select: { roleLevel: true },
      });
      return (m?.roleLevel || 0) >= 3; // Moderator+
    } catch (e) {
      swallow(e);
      return false;
    }
  }

  async function rallyView(r: Rally): Promise<any> {
    const server = await getServerById(r.bmServerId);
    return {
      id: r.id,
      bmServerId: r.bmServerId,
      serverName: r.serverName,
      note: r.note,
      target: r.target,
      armedByName: r.armedByName,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      players: server?.players ?? null,
      maxPlayers: server?.maxPlayers ?? null,
      map: server?.map ?? null,
      verifiedMode: !!r.verify,
      joiners: Array.from(r.joiners.entries()).map(([id, v]) => ({
        id,
        name: v.name,
        verified: r.verify ? r.verify.awarded.has(id) : false,
      })),
    };
  }

  // ---- routes ----------------------------------------------------------------

  app.get("/hll/servers", { schema: { tags: ["hll"] } }, async (_req, reply) => {
    const servers = await getServers();
    return reply.send({ ok: true, servers, fetchedAt: Date.now() });
  });

  app.get("/hll/intel", { schema: { tags: ["hll"] } }, async (_req, reply) => {
    const hit = cacheGet("intel");
    if (hit) return reply.send(hit);
    const [playersJ, newsJ] = await Promise.all([
      jget(
        `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${STEAM_APP_ID}`,
      ),
      jget(steamNewsUrl(STEAM_APP_ID, { count: 8, maxlength: 400 })),
    ]);
    const playingNow =
      playersJ?.response?.result === 1 ? Number(playersJ.response.player_count) : null;
    const news = Array.isArray(newsJ?.appnews?.newsitems)
      ? newsJ.appnews.newsitems.map((n: any) => ({
          id: String(n.gid || n.url),
          title: String(n.title || "").slice(0, 200),
          url: String(n.url || ""),
          date: Number(n.date) * 1000 || null,
          feed: String(n.feedlabel || ""),
          snippet: String(n.contents || "")
            .replace(/\[[^[\]]*\]/g, " ") // strip bbcode
            .replace(/https?:\/\/\S+/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 220),
        }))
      : [];
    const out = { ok: true, playingNow, news };
    cacheSet("intel", out, 10 * 60_000);
    return reply.send(out);
  });

  app.get("/hll/rallies", { schema: { tags: ["hll"] } }, async (req, reply) => {
    sweepRallies();
    const u = authFromHeader?.((req as any).headers?.authorization);
    const views = await Promise.all(Array.from(rallies.values()).map(rallyView));
    views.sort((a, b) => b.createdAt - a.createdAt);
    let canArm = false;
    let joinedIds: string[] = [];
    let meSteamLinked = false;
    if (u) {
      canArm = await canArmRally(u.id);
      joinedIds = views.filter((v) => rallies.get(v.id)?.joiners.has(u.id)).map((v) => v.id);
      const row = await prisma.user
        .findUnique({ where: { id: u.id }, select: { steamId: true } as any })
        .catch(() => null);
      meSteamLinked = !!(row as any)?.steamId;
    }
    return reply.send({ ok: true, rallies: views, canArm, joinedIds, meSteamLinked });
  });

  app.post(
    "/hll/rallies",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (!(await canArmRally(u.id)))
        return reply.code(403).send({ ok: false, error: "mods_only" });

      const body: any = (req as any).body || {};
      const bmServerId = String(body.bmServerId || "")
        .trim()
        .slice(0, 32);
      if (!/^\d+$/.test(bmServerId))
        return reply.code(400).send({ ok: false, error: "bad_server" });
      const note = String(body.note || "")
        .trim()
        .slice(0, 180);
      const target = Math.min(100, Math.max(10, Number(body.target) || 45));

      sweepRallies();
      for (const r of rallies.values())
        if (r.bmServerId === bmServerId)
          return reply.code(409).send({ ok: false, error: "rally_exists" });

      const staff = await isStaffUser(u.id).catch(() => false);
      if (!staff && Date.now() - lastArmAt < 60 * 60_000)
        return reply.code(429).send({ ok: false, error: "cooldown" });

      const server = await getServerById(bmServerId);
      if (!server) return reply.code(404).send({ ok: false, error: "server_not_found" });

      const armer = await prisma.user.findUnique({
        where: { id: u.id },
        select: { name: true },
      });
      const armedByName = armer?.name || "A moderator";

      const rally: Rally = {
        id: `ra_${Date.now().toString(36)}_${++_raSeq}`,
        bmServerId,
        serverName: server.name,
        note,
        target,
        armedById: u.id,
        armedByName,
        createdAt: Date.now(),
        expiresAt: Date.now() + 3 * 60 * 60_000,
        joiners: new Map([[u.id, { name: armedByName, at: Date.now() }]]),
      };
      rallies.set(rally.id, rally);
      lastArmAt = Date.now();

      // Verified seeding: if this rally's server is one of the linked garrisons,
      // start the presence loop — joiners with a linked SteamID64 who actually
      // show up get credited (refId-deduped, once per rally).
      const garrisons = await loadLinkedServers();
      const match = garrisons.find((g) => g.bmServerId && g.bmServerId === bmServerId);
      if (match) armVerification(rally, match);

      // Ping the lobby: the whole point is a call people actually receive.
      // In-app notification + (via createNotification) web/Expo push if offline.
      // Capped fan-out; fire-and-forget so the armer isn't held on N writes.
      void (async () => {
        try {
          const members = await prisma.lobbyMember.findMany({
            where: { lobbyId: HLL_LOBBY_ID, userId: { not: u.id } },
            select: { userId: true },
            take: 300,
          });
          await Promise.allSettled(
            members.map((m) =>
              createNotification({
                userId: m.userId,
                type: "SYSTEM",
                title: `Seeding rally: ${server.name.slice(0, 60)}`,
                body: note || `Help seed to ${target} players — the fight starts when you show up.`,
                actionUrl: "/lobby/hll",
                actorId: u.id,
                actorName: armedByName,
                meta: { kind: "hll_seed_rally", rallyId: rally.id, bmServerId },
              }),
            ),
          );
        } catch (e) {
          swallow(e);
        }
      })();

      return reply.send({ ok: true, rally: await rallyView(rally) });
    },
  );

  app.post(
    "/hll/rallies/:id/join",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      sweepRallies();
      const rally = rallies.get(String((req as any).params?.id || ""));
      if (!rally) return reply.code(404).send({ ok: false, error: "not_found" });
      if (!rally.joiners.has(u.id)) {
        const row = await prisma.user.findUnique({ where: { id: u.id }, select: { name: true } });
        rally.joiners.set(u.id, { name: row?.name || "Someone", at: Date.now() });
      }
      return reply.send({ ok: true, rally: await rallyView(rally) });
    },
  );

  app.post(
    "/hll/rallies/:id/leave",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const rally = rallies.get(String((req as any).params?.id || ""));
      if (!rally) return reply.code(404).send({ ok: false, error: "not_found" });
      rally.joiners.delete(u.id);
      return reply.send({ ok: true, rally: await rallyView(rally) });
    },
  );

  app.post(
    "/hll/rallies/:id/cancel",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const rally = rallies.get(String((req as any).params?.id || ""));
      if (!rally) return reply.code(404).send({ ok: false, error: "not_found" });
      if (rally.armedById !== u.id && !(await canArmRally(u.id)))
        return reply.code(403).send({ ok: false, error: "forbidden" });
      stopVerify(rally);
      rallies.delete(rally.id);
      return reply.send({ ok: true });
    },
  );

  // ---- the Garrisons: linked community servers -------------------------------

  async function garrisonLive(linked: Linked): Promise<any> {
    const key = `crcon:live:${linked.id}`;
    const hit = cacheGet(key);
    if (hit) return hit;
    const [info, rotation] = await Promise.all([
      crconGet(linked, "get_public_info"),
      linked.apiKey ? crconGet(linked, "get_map_rotation") : Promise.resolve(null),
    ]);
    const norm = normalizePublicInfo(info);
    const live = {
      info: norm,
      rotation: Array.isArray(rotation)
        ? rotation
            .slice(0, 12)
            .map((m: any) =>
              String(typeof m === "object" ? m?.pretty_name || m?.id || m?.map || "" : m),
            )
            .filter(Boolean)
        : [],
      reachable: !!norm,
    };
    cacheSet(key, live, 60_000);
    if (norm) {
      prisma.communityServer
        .update({
          where: { id: linked.id },
          data: { lastSeenAt: new Date(), status: "connected", lastState: norm },
        })
        .catch(swallow);
    }
    return live;
  }

  app.get(
    "/hll/garrisons",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      const canManage = u ? await canArmRally(u.id) : false;
      const linked = await loadLinkedServers();
      const servers = await Promise.all(
        linked.map(async (l) => {
          const live = await garrisonLive(l);
          return {
            id: l.id,
            name: l.name,
            note: l.note,
            bmServerId: l.bmServerId,
            status: live.reachable ? "connected" : l.status,
            lastSeenAt: l.lastSeenAt,
            hasKey: !!l.apiKey,
            live: live.info,
            rotation: live.rotation,
          };
        }),
      );
      return reply.send({ ok: true, canManage, servers });
    },
  );

  app.post(
    "/hll/server/link",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (!(await canArmRally(u.id)))
        return reply.code(403).send({ ok: false, error: "mods_only" });

      const body: any = (req as any).body || {};
      const name = String(body.name || "")
        .trim()
        .slice(0, 80);
      const baseUrlRaw = String(body.baseUrl || "")
        .trim()
        .slice(0, 200);
      const apiKey =
        String(body.apiKey || "")
          .trim()
          .slice(0, 200) || null;
      const bmServerId = /^\d+$/.test(String(body.bmServerId || "").trim())
        ? String(body.bmServerId).trim()
        : null;
      if (!name || !baseUrlRaw) return reply.code(400).send({ ok: false, error: "missing_fields" });

      // User-supplied URL → SSRF guard (resolves DNS, blocks private ranges).
      let baseUrl: string;
      try {
        const parsed = await assertSafeUrl(baseUrlRaw);
        baseUrl = `${parsed.protocol}//${parsed.host}`;
      } catch {
        return reply.code(400).send({ ok: false, error: "bad_url" });
      }

      // Probe: public info (keyless), then authed reads if a key was given.
      const probeLinked: Linked = {
        id: "probe",
        name,
        baseUrl,
        apiKey,
        bmServerId,
        status: "pending",
        lastSeenAt: null,
        note: "",
      };
      const [info, version, playersProbe] = await Promise.all([
        crconGet(probeLinked, "get_public_info"),
        crconGet(probeLinked, "get_version"),
        apiKey ? fetchLivePlayerIds(probeLinked) : Promise.resolve(null),
      ]);
      const norm = normalizePublicInfo(info);
      if (!norm)
        return reply
          .code(422)
          .send({ ok: false, error: "not_crcon", detail: "get_public_info did not respond" });

      const capabilities = {
        publicInfo: true,
        version: version ? String(version).slice(0, 40) : null,
        authedReads: !!(apiKey && playersProbe),
      };

      const all = await loadLinkedServers();
      const existing = all.find((l) => l.baseUrl === baseUrl);
      if (!existing && all.length >= MAX_GARRISONS)
        return reply.code(409).send({ ok: false, error: "garrisons_full" });
      const note = String(body.note || "")
        .trim()
        .slice(0, 140);
      const data: any = {
        lobbyId: HLL_LOBBY_ID,
        ownerId: u.id,
        name,
        host: baseUrl,
        queryUrl: baseUrl,
        description: note,
        framework: "crcon",
        status: "connected",
        lastSeenAt: new Date(),
        lastState: { info: norm, capabilities },
        apiKey,
        bmServerId,
      };
      if (existing) await prisma.communityServer.update({ where: { id: existing.id }, data });
      else await prisma.communityServer.create({ data });
      invalidateLinked();

      return reply.send({ ok: true, capabilities, live: norm });
    },
  );

  app.post(
    "/hll/garrisons/:id/unlink",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      if (!(await canArmRally(u.id)))
        return reply.code(403).send({ ok: false, error: "mods_only" });
      await prisma.communityServer
        .deleteMany({
          where: {
            id: String((req as any).params?.id || ""),
            lobbyId: HLL_LOBBY_ID,
            framework: "crcon",
          },
        })
        .catch(swallow);
      invalidateLinked();
      return reply.send({ ok: true });
    },
  );

  // War Record — recent completed matches off a garrison's CRCON history.
  // Endpoint names vary by CRCON version; try the known ones, normalize hard.
  app.get(
    "/hll/garrisons/:id/warrecord",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const all = await loadLinkedServers();
      const linked = all.find((l) => l.id === String((req as any).params?.id || ""));
      if (!linked) return reply.send({ ok: true, linked: false, matches: [] });
      if (!linked.apiKey)
        return reply.send({ ok: true, linked: true, needsKey: true, matches: [] });

      const wrKey = `crcon:warrecord:${linked.id}`;
      const hit = cacheGet(wrKey);
      if (hit) return reply.send(hit);

      const raw =
        (await crconGet(linked, "get_scoreboard_maps")) ??
        (await crconGet(linked, "get_map_history"));
      const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.maps) ? raw.maps : [];
      const matches = rows
        .slice(0, 15)
        .map((m: any) => {
          const mapRaw =
            (typeof m?.map === "object" ? m.map?.pretty_name || m.map?.id : m?.map) ||
            m?.map_name ||
            m?.name ||
            null;
          const allied = Number(
            m?.result?.allied ?? m?.allied_score ?? m?.score?.allied ?? Number.NaN,
          );
          const axis = Number(m?.result?.axis ?? m?.axis_score ?? m?.score?.axis ?? Number.NaN);
          const start = m?.start ? new Date(m.start).getTime() : null;
          const end = m?.end ? new Date(m.end).getTime() : null;
          if (!mapRaw) return null;
          return {
            map: String(mapRaw),
            allied: Number.isFinite(allied) ? allied : null,
            axis: Number.isFinite(axis) ? axis : null,
            start,
            end,
          };
        })
        .filter(Boolean);

      const out = { ok: true, linked: true, matches };
      if (matches.length) cacheSet(wrKey, out, 5 * 60_000);
      return reply.send(out);
    },
  );

  // ---- Fire Mission drill leaderboard ----------------------------------------

  app.get("/hll/fire-mission/leaderboard", { schema: { tags: ["hll"] } }, async (req, reply) => {
    const u = authFromHeader?.((req as any).headers?.authorization);
    const top = await prisma.hllArtyScore.findMany({
      orderBy: { score: "desc" },
      take: 20,
      select: { userId: true, name: true, score: true, shots: true },
    });
    let me: any = null;
    if (u) {
      const mine = await prisma.hllArtyScore.findUnique({ where: { userId: u.id } });
      if (mine) {
        const above = await prisma.hllArtyScore.count({ where: { score: { gt: mine.score } } });
        me = { score: mine.score, shots: mine.shots, rank: above + 1 };
      }
    }
    return reply.send({ ok: true, top, me });
  });

  app.post(
    "/hll/fire-mission/score",
    { schema: { tags: ["hll"] }, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader?.((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body: any = (req as any).body || {};
      const score = Math.floor(Number(body.score));
      const shots = Math.floor(Number(body.shots));
      // 60s drill, ~15 shots ceiling at 120 max per shot. Trust-based; the fence
      // keeps the board sane, not tamper-proof.
      if (!Number.isFinite(score) || score < 0 || score > 6000)
        return reply.code(400).send({ ok: false, error: "bad_score" });
      if (!Number.isFinite(shots) || shots < 0 || shots > 60)
        return reply.code(400).send({ ok: false, error: "bad_shots" });
      const user = await prisma.user.findUnique({ where: { id: u.id }, select: { name: true } });
      const name = (user?.name || "Gunner").slice(0, 40);
      const existing = await prisma.hllArtyScore.findUnique({ where: { userId: u.id } });
      if (!existing || score > existing.score) {
        await prisma.hllArtyScore.upsert({
          where: { userId: u.id },
          update: { score, shots, name },
          create: { userId: u.id, score, shots, name },
        });
      }
      const best = Math.max(score, existing?.score || 0);
      const above = await prisma.hllArtyScore.count({ where: { score: { gt: best } } });
      return reply.send({
        ok: true,
        best,
        rank: above + 1,
        improved: !existing || score > existing.score,
      });
    },
  );
}
