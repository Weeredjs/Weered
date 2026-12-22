import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { prisma } from "../lib/prisma";
import crypto from "node:crypto";
import { BoundedMap } from "../lib/boundedMap";
import { linkCookie, linkCookieName } from "../lib/oauthState";
import { readCookie } from "../lib/authCookie";
import { sharedReads } from "../lib/sharedRead";

const POE_CLIENT_ID = process.env.POE_CLIENT_ID || "";
const POE_CLIENT_SECRET = process.env.POE_CLIENT_SECRET || "";
const POE_CONTACT = process.env.POE_CONTACT_EMAIL || "oauth@weered.ca";
const SITE_URL = process.env.SITE_URL || "https://weered.ca";

const OAUTH_AUTHORIZE = "https://www.pathofexile.com/oauth/authorize";
const OAUTH_TOKEN = "https://www.pathofexile.com/oauth/token";
const POE_API = "https://api.pathofexile.com";
const POE_REDIRECT = process.env.POE_REDIRECT_URI || "https://weered.ca/auth/poe/callback";

const POE_SCOPES = "account:characters";

// PoE1 vs PoE2 select the same GGG service API via the realm axis: PoE1 uses the
// platform realm (pc), PoE2 uses realm=poe2. Leagues + ladder honor this. (The
// cxapi currency-exchange feed is PoE1-only; PoE2 economy is sourced separately.)
// Query param ?game=poe2 flips it; anything else stays PoE1/pc.
function gameRealm(game: unknown): "pc" | "poe2" {
  return String(game) === "poe2" ? "poe2" : "pc";
}

function userAgent(): string {
  const id = POE_CLIENT_ID || "weered";
  return `OAuth ${id}/1.0.0 (contact: ${POE_CONTACT})`;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

async function poeAuthedGet<T = any>(path: string, token: string): Promise<T | null> {
  try {
    const r = await fetchWithTimeout(`${POE_API}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": userAgent(),
        Accept: "application/json",
      },
    });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

async function poeFetch(path: string, token: string): Promise<{ status: number; body: any }> {
  try {
    const r = await fetchWithTimeout(`${POE_API}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": userAgent(),
        Accept: "application/json",
      },
    });
    const body = await r.json().catch(() => null);
    return { status: r.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

async function ensureToken(acct: any): Promise<string | null> {
  if (!acct) return null;
  const exp = acct.tokenExpiry ? new Date(acct.tokenExpiry).getTime() : 0;
  if (acct.accessToken && exp > Date.now() + 60_000) return acct.accessToken;
  if (!acct.refreshToken || !POE_CLIENT_ID || !POE_CLIENT_SECRET) return acct.accessToken || null;
  try {
    const form = new URLSearchParams({
      client_id: POE_CLIENT_ID,
      client_secret: POE_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: acct.refreshToken,
    });
    const r = await fetchWithTimeout(OAUTH_TOKEN, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": userAgent(),
        Accept: "application/json",
      },
      body: form.toString(),
    });
    const t: any = await r.json().catch(() => ({}));
    if (!t.access_token) return acct.accessToken || null;
    await prisma.userGameAccount.update({
      where: { id: acct.id },
      data: {
        accessToken: t.access_token,
        refreshToken: t.refresh_token || acct.refreshToken,
        tokenExpiry: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
      },
    });
    return t.access_token;
  } catch {
    return acct.accessToken || null;
  }
}

const pkceStore = new Map<string, { userId: string; verifier: string; exp: number }>();
function putPkce(state: string, userId: string, verifier: string) {
  pkceStore.set(state, { userId, verifier, exp: Date.now() + 10 * 60_000 });
  if (pkceStore.size > 500) {
    for (const [k, v] of pkceStore) if (v.exp < Date.now()) pkceStore.delete(k);
  }
}
function takePkce(state: string): { userId: string; verifier: string } | null {
  const v = pkceStore.get(state);
  if (!v) return null;
  pkceStore.delete(state);
  if (v.exp < Date.now()) return null;
  return { userId: v.userId, verifier: v.verifier };
}

const POE_SERVICE_SCOPES = "service:leagues service:leagues:ladder service:cxapi";
let _appToken: { token: string; exp: number } | null = null;
async function getAppToken(): Promise<string | null> {
  if (_appToken && _appToken.exp > Date.now()) return _appToken.token;
  if (!POE_CLIENT_ID || !POE_CLIENT_SECRET) return null;
  try {
    const form = new URLSearchParams({
      client_id: POE_CLIENT_ID,
      client_secret: POE_CLIENT_SECRET,
      grant_type: "client_credentials",
      scope: POE_SERVICE_SCOPES,
    });
    const r = await fetchWithTimeout(OAUTH_TOKEN, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": userAgent(),
        Accept: "application/json",
      },
      body: form.toString(),
    });
    const t: any = await r.json().catch(() => ({}));
    if (!t.access_token) return null;
    const ttlMs = (typeof t.expires_in === "number" ? t.expires_in : 3000) * 1000;
    _appToken = { token: t.access_token, exp: Date.now() + Math.max(60_000, ttlMs - 60_000) };
    return t.access_token;
  } catch {
    return null;
  }
}

async function serviceGet(path: string): Promise<{ status: number; body: any }> {
  const token = await getAppToken();
  if (!token) return { status: 0, body: null };
  try {
    const r = await fetchWithTimeout(`${POE_API}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": userAgent(),
        Accept: "application/json",
      },
    });
    const body = await r.json().catch(() => null);
    return { status: r.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

const read = sharedReads(200);
const MIN = 60_000;
const HOUR = 60 * MIN;
const most = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute" } } });

/** The leagues a list we've read holds, in lower case. Empty until it's read. */
const knownLeagues: Record<string, Set<string>> = {};
/** Standard and Hardcore are always there; anything else is checked against the
 *  list, once there is one, before we go and ask about it. */
export function leagueUnknown(list: string, league: string): boolean {
  const l = league.toLowerCase();
  if (l === "standard" || l === "hardcore") return false;
  const known = knownLeagues[list];
  return !!known?.size && !known.has(l);
}
const learnLeagues = (list: string, names: unknown[]) => {
  knownLeagues[list] = new Set(names.map((n) => String(n || "").toLowerCase()).filter(Boolean));
};

type CurrencyNames = Record<string, { name: string; icon: string; cat: string }>;

// GGG public trade static data: maps currency codes (chaos/divine/...) -> name + icon.
// An empty one is never kept: every currency went without a name or picture for
// a day after one failed call.
const currencyStatic = (): Promise<CurrencyNames> =>
  read<CurrencyNames>(
    "currency-names",
    {
      freshMs: 24 * HOUR,
      behindMs: 7 * 24 * HOUR,
      staleMs: 30 * 24 * HOUR,
      retryMs: MIN,
      good: (m) => Object.keys(m).length > 0,
    },
    loadCurrencyStatic,
  ).catch(() => ({}));

async function loadCurrencyStatic(): Promise<CurrencyNames> {
  const map: CurrencyNames = {};
  const r = await fetchWithTimeout("https://www.pathofexile.com/api/trade/data/static", {
    headers: { "User-Agent": userAgent(), Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`trade data answered ${r.status}`);
  const j: any = await r.json();
  for (const cat of j?.result || []) {
    for (const e of cat.entries || []) {
      if (e && e.id && e.text) {
        // Divination cards carry no image in trade-static; fall back to the card back.
        const isCard = cat.id === "Cards";
        let img = e.image
          ? String(e.image).startsWith("http")
            ? String(e.image)
            : "https://web.poecdn.com" + e.image
          : "";
        if (!img && isCard)
          img = "https://web.poecdn.com/image/Art/2DItems/Divination/InventoryIcon.png";
        map[e.id] = { name: e.text, icon: img, cat: cat.id };
      }
    }
  }
  return map;
}

type Priced = { id: string; chaos: number; volume: number };

/** The latest hour of the currency exchange, worked out for every league at
 *  once. It's one download for them all, so a league's name never causes
 *  another (hardening 2026-12-22). */
const exchange = () =>
  read(
    "exchange",
    { freshMs: 30 * MIN, behindMs: 3 * HOUR, staleMs: 12 * HOUR, retryMs: 2 * MIN },
    async () => {
      const baseHour = Math.floor(Date.now() / 3600000) * 3600;
      for (const h of [baseHour - 3600, baseHour - 7200, baseHour - 10800]) {
        const res = await serviceGet(`/currency-exchange/${h}`);
        if (res.status === 200 && Array.isArray(res.body?.markets))
          return { asOf: h, leagues: byLeague(res.body.markets) };
      }
      throw new Error("exchange_unavailable");
    },
  );

export function byLeague(markets: any[]): Map<string, Map<string, Priced>> {
  const mid = (lo: any, hi: any, k: string) =>
    ((Number(lo && lo[k]) || 0) + (Number(hi && hi[k]) || 0)) / 2;
  const leagues = new Map<string, Map<string, Priced>>();
  for (const m of markets) {
    const parts = String(m.market_id || "").split("|");
    if (parts.length !== 2 || parts.indexOf("chaos") === -1) continue;
    const other = parts[0] === "chaos" ? parts[1] : parts[0];
    if (other === "chaos") continue;
    const rc = mid(m.lowest_ratio, m.highest_ratio, "chaos");
    const ro = mid(m.lowest_ratio, m.highest_ratio, other);
    if (!rc || !ro) continue;
    const volume = Number(m.volume_traded && m.volume_traded.chaos) || 0;
    const league = String(m.league || "");
    if (!leagues.has(league)) leagues.set(league, new Map());
    const table = leagues.get(league)!;
    const have = table.get(other);
    if (!have || volume > have.volume) table.set(other, { id: other, chaos: rc / ro, volume });
  }
  return leagues;
}

// ── Passive Skill Tree (GGG official export) ────────────────────────────────
// Node placement uses GGG's orbit geometry. Most orbits are evenly spaced; the
// 16- and 40-skill orbits use fixed angle tables (same as Path of Building).
const ANGLES_16 = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
const ANGLES_40 = [
  0, 10, 20, 30, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 135, 140, 150, 160, 170, 180, 190,
  200, 210, 220, 225, 230, 240, 250, 260, 270, 280, 290, 300, 310, 315, 320, 330, 340, 350,
];
const passiveTree = () =>
  read(
    "tree",
    { freshMs: 7 * 24 * HOUR, behindMs: 14 * 24 * HOUR, staleMs: 60 * 24 * HOUR },
    buildPassiveTree,
  );

async function buildPassiveTree(): Promise<any> {
  const r = await fetchWithTimeout(
    "https://raw.githubusercontent.com/grindinggear/skilltree-export/master/data.json",
    {
      headers: { "User-Agent": userAgent(), Accept: "application/json" },
    },
  );
  if (!r.ok) throw new Error(`the tree answered ${r.status}`);
  const t: any = await r.json();
  const groups = t.groups || {};
  const spo: number[] = (t.constants && t.constants.skillsPerOrbit) || [1, 6, 16, 16, 40, 72, 72];
  const radii: number[] = (t.constants && t.constants.orbitRadii) || [
    0, 82, 162, 335, 493, 662, 846,
  ];
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const nodeAngle = (orbit: number, idx: number) => {
    const n = spo[orbit] || 1;
    let deg: number;
    if (n === 16) deg = ANGLES_16[idx] != null ? ANGLES_16[idx] : (360 * idx) / n;
    else if (n === 40) deg = ANGLES_40[idx] != null ? ANGLES_40[idx] : (360 * idx) / n;
    else deg = (360 * idx) / n;
    return rad(deg);
  };

  const nodes: any[] = [];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const nid of Object.keys(t.nodes)) {
    if (nid === "root") continue;
    const n: any = t.nodes[nid];
    if (n.isProxy) continue;
    const icon: string = n.icon || "";
    if (icon.indexOf("Atlas") !== -1) continue; // drop atlas-tree nodes
    if (n.group == null || n.orbit == null) continue;
    const g = groups[n.group];
    if (!g) continue;
    const a = nodeAngle(n.orbit, n.orbitIndex || 0);
    const x = g.x + radii[n.orbit] * Math.sin(a);
    const y = g.y - radii[n.orbit] * Math.cos(a);

    let kind = 0; // 0 normal
    if (n.isNotable) kind = 1;
    if (n.isKeystone) kind = 2;
    if (n.isMastery) kind = 3;
    if (n.isJewelSocket) kind = 6;
    if (n.classStartIndex != null) kind = 5;

    const node: any = {
      h: Number(nid),
      x: Math.round(x),
      y: Math.round(y),
      k: kind,
      n: n.name || "",
      st: n.stats || [],
      ic: n.icon || "",
      o: (n.out || []).map((z: string) => Number(z)),
      gi: n.group,
      ob: n.orbit,
      cx: Math.round(g.x),
      cy: Math.round(g.y),
      ang: Math.round((a - Math.PI / 2) * 1000) / 1000,
    };
    if (n.ascendancyName) node.asc = n.ascendancyName;
    if (n.classStartIndex != null) node.cls = n.classStartIndex;
    nodes.push(node);
    if (!n.ascendancyName && n.classStartIndex == null) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  const classes = (t.classes || []).map((c: any, i: number) => ({
    i,
    name: c.name,
    base: c.base_str ?? undefined,
    ascendancies: (c.ascendancies || []).map((a: any) => a.name),
  }));

  // Merge GGG sprite coords (one sheet per state) at a mid-res zoom level.
  const Z = "0.5";
  const sp = t.sprites || {};
  const mergeSprite = (...grps: string[]) => {
    let url = "";
    const coords: any = {};
    for (const g of grps) {
      const lv = sp[g] && sp[g][Z];
      if (lv) {
        if (lv.filename) url = lv.filename;
        Object.assign(coords, lv.coords || {});
      }
    }
    return { url, coords };
  };
  const sprites = {
    zoom: Number(Z),
    active: mergeSprite("normalActive", "notableActive", "keystoneActive"),
    inactive: mergeSprite("normalInactive", "notableInactive", "keystoneInactive"),
    masteryActive: mergeSprite("masteryActiveSelected", "mastery"),
    masteryInactive: mergeSprite("masteryInactive"),
  };

  return {
    nodes,
    bounds: {
      minX: Math.round(minX),
      minY: Math.round(minY),
      maxX: Math.round(maxX),
      maxY: Math.round(maxY),
    },
    classes,
    sprites,
    orbitRadii: radii,
    ver: t.tree || "",
  };
}
const _charCache = new BoundedMap<string, { data: any; exp: number }>(300);

// PoE2 economy — poe2scout.com (GGG's cxapi currency-exchange feed is PoE1-only).
// Prices are denominated in Exalted Orbs (PoE2's base currency); we also pull the
// exalted-per-divine cross-rate so the UI shows a Divine banner + divine column,
// matching the PoE1 economy response shape. Cached 15 min.
const POE2_BASE = "https://api.poe2scout.com/poe2";
const poe2Leagues = (): Promise<any[]> =>
  read<any[]>(
    "poe2:leagues",
    { freshMs: 15 * MIN, behindMs: 2 * HOUR, staleMs: 24 * HOUR, good: (l) => l.length > 0 },
    async () => {
      const r = await fetchWithTimeout(`${POE2_BASE}/Leagues`, {
        headers: { "User-Agent": userAgent(), Accept: "application/json" },
      });
      if (!r.ok) throw new Error(`poe2scout ${r.status}`);
      const j: any = await r.json();
      const list: any[] = Array.isArray(j) ? j : j?.Leagues || j?.leagues || [];
      learnLeagues(
        "poe2scout",
        list.map((l) => l?.Value || l?.value),
      );
      return list;
    },
  ).catch(() => []);

async function poe2Economy(league: string): Promise<any> {
  const list = await poe2Leagues();
  if (leagueUnknown("poe2scout", league)) throw new Error("no_league");
  return read(`poe2:${league}`, { freshMs: 15 * MIN, behindMs: 2 * HOUR, staleMs: 12 * HOUR }, () =>
    loadPoe2Economy(league, list),
  );
}

async function loadPoe2Economy(league: string, list: any[]): Promise<any> {
  const ua = userAgent();
  const base = POE2_BASE;
  const cleanIcon = (it: any): string =>
    (it && it.ItemMetadata && it.ItemMetadata.icon) ||
    String((it && it.IconUrl) || "").replace("//gen", "/gen") ||
    "";
  // exalted-per-divine cross rate, from the league list.
  const row = list.find((l: any) => (l.Value || l.value) === league);
  const divinePrice = Number(row && row.DivinePrice) || 0;
  const url = `${base}/Leagues/${encodeURIComponent(league)}/Currencies/ByCategory?category=currency&perPage=250&referenceCurrency=exalted`;
  const r = await fetchWithTimeout(url, {
    headers: { "User-Agent": ua, Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`poe2scout ${r.status}`);
  const j: any = await r.json();
  const items: any[] = (j && j.Items) || [];
  const exIcon = cleanIcon(items.find((it) => it.ApiId === "exalted"));
  const divIcon = cleanIcon(items.find((it) => it.ApiId === "divine"));
  const currencies = items
    .filter((it) => Number(it.CurrentPrice) > 0)
    .map((it: any) => {
      const ex = Number(it.CurrentPrice) || 0; // price in exalted (the PoE2 quote)
      return {
        id: it.ApiId,
        name: it.Text || it.ApiId,
        icon: cleanIcon(it),
        chaos: Math.round(ex * 100) / 100,
        divine: divinePrice ? Math.round((ex / divinePrice) * 1000) / 1000 : null,
        volume: Number(it.CurrentQuantity) || 0,
        cat: it.CategoryApiId || "currency",
      };
    })
    .sort((a, b) => b.chaos - a.chaos);
  return {
    asOf: new Date().toISOString(),
    divineChaos: Math.round(divinePrice * 100) / 100, // 1 Divine = divinePrice exalted
    chaosIcon: exIcon, // quote-currency icon = Exalted Orb
    divineIcon: divIcon,
    baseName: "Divine Orb",
    quoteSymbol: "ex",
    currencies,
  };
}

type Opts = {
  authFromHeader: (h?: string) => { id: string } | null;
  awardNotoriety: (userId: string, action: string) => Promise<number | null>;
};

export default async function poeRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, awardNotoriety } = opts;

  app.get("/auth/poe", async (req, reply) => {
    // The browser's own cookie says who this is. A sign-in in the address would
    // stay in the history, and in the logs of anything on the way.
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    if (!POE_CLIENT_ID || !POE_CLIENT_SECRET)
      return reply.code(500).send({ error: "PoE OAuth not configured" });

    const state = b64url(crypto.randomBytes(24));
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
    putPkce(state, u.id, verifier);
    // Finished only in this browser (lib/oauthState.ts linkCookie).
    reply.header("Set-Cookie", linkCookie("poe", state));

    const redirectUri = POE_REDIRECT;
    const url =
      `${OAUTH_AUTHORIZE}?client_id=${encodeURIComponent(POE_CLIENT_ID)}` +
      `&response_type=code` +
      `&scope=${encodeURIComponent(POE_SCOPES)}` +
      `&state=${encodeURIComponent(state)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&code_challenge=${encodeURIComponent(challenge)}` +
      `&code_challenge_method=S256`;
    return reply.redirect(url);
  });

  app.get("/auth/poe/callback", async (req, reply) => {
    const code = String((req as any).query?.code || "");
    const state = String((req as any).query?.state || "");
    const err = String((req as any).query?.error || "");
    if (err) return reply.redirect(`${SITE_URL}/lobby/poe?poe=denied`);
    const pk = readCookie(req, linkCookieName("poe")) === state ? takePkce(state) : null;
    if (!pk || !code) return reply.redirect(`${SITE_URL}/lobby/poe?poe=error`);
    const userId = pk.userId;

    try {
      const redirectUri = POE_REDIRECT;
      const form = new URLSearchParams({
        client_id: POE_CLIENT_ID,
        client_secret: POE_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        scope: POE_SCOPES,
        code_verifier: pk.verifier,
      });
      const tokenRes = await fetchWithTimeout(OAUTH_TOKEN, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": userAgent(),
          Accept: "application/json",
        },
        body: form.toString(),
      });
      const tokens: any = await tokenRes.json().catch(() => ({}));
      if (!tokens.access_token) {
        log.error("[poe oauth] token error", tokens);
        return reply.redirect(`${SITE_URL}/lobby/poe?poe=error`);
      }

      const profile: any = await poeAuthedGet("/profile", tokens.access_token);
      const uuid = profile?.uuid || tokens.sub || tokens.username || null;
      const name = profile?.name || tokens.username || "Exile";
      const realm = profile?.realm || "pc";
      if (!uuid) return reply.redirect(`${SITE_URL}/lobby/poe?poe=profile_error`);

      const card = { uuid, name, realm, linkedAt: new Date().toISOString() };

      await prisma.userGameAccount.upsert({
        where: { userId_gameType: { userId, gameType: "POE" } },
        update: {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token || null,
          tokenExpiry: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
          externalId: String(uuid),
          displayName: name,
          platform: realm,
          cardData: card,
          cardCachedAt: new Date(),
        },
        create: {
          userId,
          gameType: "POE",
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token || null,
          tokenExpiry: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
          externalId: String(uuid),
          displayName: name,
          platform: realm,
          cardData: card,
          cardCachedAt: new Date(),
        },
      });

      awardNotoriety(userId, "POE_LINKED").catch(swallow);
      return reply.redirect(`${SITE_URL}/lobby/poe?poe=success`);
    } catch (e) {
      log.error("[poe oauth callback]", e);
      return reply.redirect(`${SITE_URL}/lobby/poe?poe=error`);
    }
  });

  app.get("/poe/me", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const acct = await prisma.userGameAccount.findFirst({
      where: { userId: u.id, gameType: "POE" },
    });
    if (!acct) return reply.send({ ok: true, linked: false });
    return reply.send({
      ok: true,
      linked: true,
      account: acct.cardData,
      cachedAt: acct.cardCachedAt,
    });
  });

  app.get("/poe/me/characters", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const acct = await prisma.userGameAccount.findFirst({
      where: { userId: u.id, gameType: "POE" },
    });
    if (!acct) return reply.send({ ok: true, linked: false, characters: [] });

    // Characters are per-game (per realm). GGG's legacy get-characters ignores
    // realm=poe2 and returns the PC (PoE1) list, and the account character cache
    // is shared across both games -- so we filter the OUTPUT by realm: the PoE2
    // lobby shows only realm=poe2 characters (empty until GGG exposes them via
    // the API), never PoE1 ones; PoE1 shows everything that isn't poe2.
    const forGame = (list: any): any[] => {
      const arr = Array.isArray(list) ? list : [];
      return gameRealm((req as any).query?.game) === "poe2"
        ? arr.filter((c: any) => String(c?.realm) === "poe2")
        : arr.filter((c: any) => String(c?.realm) !== "poe2");
    };

    const card: any = acct.cardData || {};
    const cachedAt = card.charsCachedAt ? new Date(card.charsCachedAt).getTime() : 0;
    if (Array.isArray(card.characters) && Date.now() - cachedAt < 5 * 60_000) {
      return reply.send({
        ok: true,
        linked: true,
        characters: forGame(card.characters),
        cached: true,
      });
    }

    const accountName = acct.displayName || "";
    const realms =
      gameRealm((req as any).query?.game) === "poe2" ? ["poe2"] : ["pc", "xbox", "sony"];
    let chars: any[] = [];
    let forbidden = false;
    for (const realm of realms) {
      const qs = new URLSearchParams({ accountName, realm }).toString();
      try {
        const r = await fetchWithTimeout(
          `https://www.pathofexile.com/character-window/get-characters?${qs}`,
          {
            headers: { "User-Agent": userAgent(), Accept: "application/json" },
          },
        );
        const body: any = await r.json().catch(() => null);
        if (Array.isArray(body)) {
          if (body.length) {
            chars = body;
            break;
          }
        } else if (body?.error?.code === 6) forbidden = true;
      } catch (e) {
        swallow(e);
      }
    }

    if (chars.length === 0) {
      const token = await ensureToken(acct);
      if (token) {
        const res = await poeFetch("/character", token);
        if (Array.isArray(res.body?.characters)) chars = res.body.characters;
      }
    }

    if (chars.length === 0 && forbidden) {
      return reply.send({
        ok: true,
        linked: true,
        private: true,
        characters: forGame(card.characters || []),
      });
    }
    await prisma.userGameAccount
      .update({
        where: { id: acct.id },
        data: { cardData: { ...card, characters: chars, charsCachedAt: new Date().toISOString() } },
      })
      .catch(swallow);
    return reply.send({ ok: true, linked: true, characters: forGame(chars) });
  });

  app.delete("/poe/me", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    await prisma.userGameAccount.deleteMany({ where: { userId: u.id, gameType: "POE" } });
    return reply.send({ ok: true });
  });

  app.get("/poe/leagues", async (req, reply) => {
    const realm = gameRealm((req as any).query?.game);
    const leagues = await read(
      `leagues:${realm}`,
      { freshMs: HOUR, behindMs: 24 * HOUR, staleMs: 7 * 24 * HOUR },
      async () => {
        const { status, body } = await serviceGet(`/league?type=main&realm=${realm}`);
        if (status !== 200) throw new Error("leagues_unavailable");
        const arr: any[] = Array.isArray(body) ? body : body?.leagues || [];
        learnLeagues(
          realm,
          arr.map((l) => l?.id),
        );
        return arr.map((l: any) => ({
          id: l.id,
          realm: l.realm || realm,
          description: l.description || "",
          current: !!(l.category && l.category.current),
        }));
      },
    ).catch(() => []);
    return reply.send({ ok: true, leagues });
  });

  app.get("/poe/ladder", most(30), async (req, reply) => {
    const league = String((req as any).query?.league || "Standard").slice(0, 60);
    const realm = gameRealm((req as any).query?.game);
    const none = (error: string) => ({ ok: true, league, total: 0, entries: [], error });
    if (leagueUnknown(realm, league)) return reply.send(none("no_ladder"));
    try {
      const data = await read<any>(
        `ladder:${realm}|${league}`,
        {
          // "No such league" is remembered too: it used to be asked every time.
          freshMs: (d) => (d ? 5 * MIN : HOUR),
          behindMs: 30 * MIN,
          staleMs: 6 * HOUR,
        },
        () => loadLadder(realm, league),
      );
      return reply.send(data ? { ok: true, league, ...data } : none("no_ladder"));
    } catch {
      return reply.send(none("unavailable"));
    }
  });

  async function loadLadder(realm: string, league: string) {
    const { status, body } = await serviceGet(
      `/league/${encodeURIComponent(league)}/ladder?realm=${realm}&limit=50`,
    );
    if (status === 404) return null;
    if (status !== 200) throw new Error("ladder_unavailable");
    const entriesRaw: any[] = (body && body.ladder && body.ladder.entries) || [];
    const entries = entriesRaw.map((e: any) => ({
      rank: e.rank,
      dead: !!e.dead,
      name: e.character?.name || "",
      level: e.character?.level ?? null,
      cls: e.character?.class || "",
      experience: e.character?.experience ?? null,
      account: e.account?.name || "",
      challenges: e.account?.challenges?.completed ?? null,
      twitch: e.account?.twitch?.name || null,
    }));
    return { total: (body && body.ladder && body.ladder.total) ?? entries.length, entries };
  }

  // Official Currency Exchange economy (service:cxapi). Pulls the latest
  // completed hourly digest, normalizes every chaos-paired market to a chaos
  // price + volume, enriches names/icons. Cached 30 min (data is hourly).
  app.get("/poe/economy", most(60), async (req, reply) => {
    const league = String((req as any).query?.league || "Standard").slice(0, 60);
    // PoE2 economy is sourced from poe2scout (GGG's cxapi feed is PoE1-only).
    if (gameRealm((req as any).query?.game) === "poe2") {
      try {
        const data = await poe2Economy(league);
        return reply.send({ ok: true, league, ...data });
      } catch {
        return reply.send({
          ok: true,
          league,
          currencies: [],
          divineChaos: 0,
          error: "unavailable",
        });
      }
    }
    const latest = await exchange().catch(() => null);
    if (!latest)
      return reply.send({ ok: true, league, currencies: [], divineChaos: 0, error: "unavailable" });

    const statics = await currencyStatic();
    const prices = latest.leagues.get(league) || new Map<string, Priced>();
    const divineChaos = prices.get("divine")?.chaos || 0;
    const currencies = [...prices.values()]
      .map((c) => ({
        id: c.id,
        name: (statics[c.id] && statics[c.id].name) || c.id.charAt(0).toUpperCase() + c.id.slice(1),
        icon: (statics[c.id] && statics[c.id].icon) || "",
        chaos: Math.round(c.chaos * 100) / 100,
        divine: divineChaos ? Math.round((c.chaos / divineChaos) * 1000) / 1000 : null,
        volume: c.volume,
        cat: (statics[c.id] && statics[c.id].cat) || "",
      }))
      .sort((a, b) => b.chaos - a.chaos);
    const data = {
      asOf: new Date(latest.asOf * 1000).toISOString(),
      divineChaos: Math.round(divineChaos * 100) / 100,
      chaosIcon: (statics["chaos"] && statics["chaos"].icon) || "",
      divineIcon: (statics["divine"] && statics["divine"].icon) || "",
      currencies,
    };
    return reply.send({ ok: true, league, ...data });
  });

  // Full passive tree geometry (cached 7d; GGG changes it ~per league).
  app.get("/poe/tree", async (_req, reply) => {
    try {
      const d = await passiveTree();
      reply.header("Cache-Control", "public, max-age=3600");
      return reply.send({ ok: true, ...d });
    } catch (e: any) {
      return reply.send({ ok: false, error: String((e && e.message) || e) });
    }
  });

  // A linked character's allocated passive hashes (for overlaying on the tree).
  app.get("/poe/tree/character", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const acct = await prisma.userGameAccount.findFirst({
      where: { userId: u.id, gameType: "POE" },
    });
    if (!acct) return reply.send({ ok: false, error: "not linked" });
    const accountName = acct.displayName || "";
    const q: any = (req as any).query || {};
    const name = String(q.name || "").slice(0, 80);
    const realm =
      ["pc", "xbox", "sony", "poe2"].indexOf(String(q.realm)) !== -1 ? String(q.realm) : "pc";
    if (!name) return reply.send({ ok: false, error: "character required" });
    try {
      const qs = new URLSearchParams({ accountName, character: name, realm }).toString();
      const r = await fetchWithTimeout(
        `https://www.pathofexile.com/character-window/get-passive-skills?${qs}`,
        {
          headers: { "User-Agent": userAgent(), Accept: "application/json" },
        },
      );
      if (!r.ok) return reply.send({ ok: false, error: `poe ${r.status}` });
      const pdata: any = await r.json().catch(() => null);
      if (!pdata || pdata.error) return reply.send({ ok: false, error: "unavailable" });
      return reply.send({
        ok: true,
        character: name,
        hashes: pdata.hashes || [],
        ascendancy: pdata.ascendancy || null,
        masteryEffects: pdata.mastery_effects || {},
      });
    } catch (e: any) {
      return reply.send({ ok: false, error: String((e && e.message) || e) });
    }
  });

  app.get("/poe/character", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const name = String((req as any).query?.name || "");
    const realm = String((req as any).query?.realm || "pc");
    if (!name) return reply.code(400).send({ ok: false, error: "name_required" });
    const acct = await prisma.userGameAccount.findFirst({
      where: { userId: u.id, gameType: "POE" },
    });
    if (!acct) return reply.send({ ok: true, linked: false, items: [] });
    const accountName = acct.displayName || "";

    const cacheKey = `${accountName}|${realm}|${name}`;
    const hit = _charCache.get(cacheKey);
    if (hit && hit.exp > Date.now()) return reply.send({ ok: true, cached: true, ...hit.data });

    const qs = new URLSearchParams({ accountName, character: name, realm }).toString();
    try {
      const r = await fetchWithTimeout(
        `https://www.pathofexile.com/character-window/get-items?${qs}`,
        {
          headers: { "User-Agent": userAgent(), Accept: "application/json" },
        },
      );
      if (r.status !== 200) {
        return reply.send({
          ok: true,
          items: [],
          error: r.status === 403 ? "private" : "unavailable",
        });
      }
      const body: any = await r.json().catch(() => null);
      const items = ((body && body.items) || []).map((it: any) => ({
        name: it.name || "",
        typeLine: it.typeLine || it.baseType || "",
        slot: it.inventoryId || "",
        frame: it.frameType ?? 0,
        icon: it.icon || "",
        w: it.w || 1,
        h: it.h || 1,
        corrupted: !!it.corrupted,
        ilvl: it.ilvl ?? null,
      }));
      const data = {
        character: {
          name,
          realm,
          class: body?.character?.class || "",
          level: body?.character?.level ?? null,
        },
        items,
      };
      _charCache.set(cacheKey, { data, exp: Date.now() + 5 * 60_000 });
      return reply.send({ ok: true, ...data });
    } catch {
      return reply.send({ ok: true, items: [], error: "fetch_failed" });
    }
  });
}
