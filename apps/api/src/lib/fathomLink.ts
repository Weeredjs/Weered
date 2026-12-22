// Reply All ↔ Fathom (James 2026-12-05: "SSO with Fathom... a link right from
// inside replyall to their fathom desk... Only subscribers", and Fathom cases
// pulled into rooms). Fathom is the identity provider: a member links once by
// signing in to Fathom (OAuth 2.1 code flow, PKCE S256; Fathom Build's spec,
// 4d8a1e66). A Reply All session never signs anyone in to Fathom; the desk link
// opens Fathom under Fathom's own session.
//
// Each link keeps that member's own Fathom tokens, encrypted (AES-256-GCM,
// FATHOM_LINK_KEY), in a file beside the floors file; there is no key that acts
// for anyone. Fathom rotates the refresh token on every use and revokes the
// whole link if an old one comes back, so a refresh is one at a time per member
// and the new token is written before it's used.
import fs from "node:fs";
import { writeJsonFile } from "./jsonStore";
import crypto from "node:crypto";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { log } from "./logger";

// A local filming copy points at Fathom's own local copy (FATHOM_ORIGIN, an
// http(s) origin); production never sets it.
export const FATHOM_ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(
  String(process.env.FATHOM_ORIGIN || ""),
)
  ? String(process.env.FATHOM_ORIGIN)
  : "https://fathom.scotiablue.com";
export const FATHOM_RESOURCE = `${FATHOM_ORIGIN}/api/replyall`;
const CLIENT_ID = () => String(process.env.FATHOM_CLIENT_ID || "").trim();
const CLIENT_SECRET = () => String(process.env.FATHOM_CLIENT_SECRET || "").trim();
const LINKS_FILE = () => process.env.FATHOM_LINKS_FILE || "/opt/weered/fathom-links.json";

export function fathomLinkOn(): boolean {
  return Boolean(CLIENT_ID() && CLIENT_SECRET() && linkKey());
}

function linkKey(): Buffer | null {
  const hex = String(process.env.FATHOM_LINK_KEY || "").trim();
  return /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, "hex") : null;
}

export function seal(plain: string, key = linkKey()): string {
  if (!key) throw new Error("no link key");
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function unseal(sealed: string, key = linkKey()): string {
  if (!key) throw new Error("no link key");
  const [iv, tag, body] = String(sealed || "")
    .split(".")
    .map((p) => Buffer.from(p, "base64url"));
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

export type FathomMe = {
  fathomUserId: string;
  name: string;
  email: string;
  role: string;
  tenantId: string;
  tenantName: string;
  subscriber: boolean;
  canHostClients: boolean;
  deskUrl: string;
  linkedAt?: string;
};

export type FathomLink = FathomMe & {
  /** Sealed tokens. */
  refresh: string;
  access: string;
  accessExp: number;
  checkedAt: number;
};

type Store = { links: Record<string, FathomLink> };

function readStore(): Store {
  try {
    const j = JSON.parse(fs.readFileSync(LINKS_FILE(), "utf8"));
    return j && typeof j.links === "object" ? j : { links: {} };
  } catch {
    return { links: {} };
  }
}

function writeStore(s: Store) {
  writeJsonFile(LINKS_FILE(), s);
}

export function linkOf(userId: string): FathomLink | null {
  return readStore().links[userId] || null;
}

export function dropLink(userId: string) {
  const s = readStore();
  if (s.links[userId]) {
    delete s.links[userId];
    writeStore(s);
  }
}

function saveLink(userId: string, link: FathomLink) {
  const s = readStore();
  s.links[userId] = link;
  writeStore(s);
}

/** What the browser may know about a link: never a token. */
export function publicLink(l: FathomLink | null) {
  if (!l) return { linked: false as const };
  return {
    linked: true as const,
    name: l.name,
    tenantName: l.tenantName,
    role: l.role,
    canHostClients: !!l.canHostClients,
    deskUrl: l.deskUrl || `${FATHOM_ORIGIN}/desk`,
  };
}

// ---- PKCE and the hand-off -------------------------------------------------

export function pkcePair() {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function authorizeUrl(o: {
  redirectUri: string;
  challenge: string;
  state: string;
  /** The member's verified address: Fathom skips Approve when its signed-in
   *  login is the same (Fathom Build deead3c9, James: "Sign in once, no
   *  Approve"). Never an address they only typed. */
  loginHint?: string | null;
}): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID(),
    redirect_uri: o.redirectUri,
    code_challenge: o.challenge,
    code_challenge_method: "S256",
    scope: "replyall",
    state: o.state,
    resource: FATHOM_RESOURCE,
  });
  if (o.loginHint) q.set("login_hint", o.loginHint);
  return `${FATHOM_ORIGIN}/oauth/authorize?${q.toString()}`;
}

const basic = () =>
  "Basic " +
  Buffer.from(`${encodeURIComponent(CLIENT_ID())}:${encodeURIComponent(CLIENT_SECRET())}`).toString(
    "base64",
  );

type Tokens = { access_token: string; refresh_token: string; expires_in: number };

/** No tokens: `gone` when Fathom says the grant itself is no good any more. A
 *  timeout, a restart or a busy minute isn't that. */
type NoTokens = { gone: boolean };
const got = (t: Tokens | NoTokens): t is Tokens => "access_token" in t;

async function tokenCall(form: Record<string, string>): Promise<Tokens | NoTokens> {
  const r = await fetchWithTimeout(
    `${FATHOM_ORIGIN}/api/oauth/token`,
    {
      method: "POST",
      headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    },
    15_000,
  ).catch(() => null);
  if (!r || !r.ok) {
    const why: any = r ? await r.json().catch(() => null) : null;
    const error = String(why?.error || "").slice(0, 40);
    log.warn("[fathom] token call refused", { status: r?.status, error, grant: form.grant_type });
    return { gone: error === "invalid_grant" };
  }
  const j: any = await r.json().catch(() => null);
  return j?.access_token && j?.refresh_token ? j : { gone: false };
}

async function meWith(access: string): Promise<{ status: number; me: FathomMe | null }> {
  const r = await fetchWithTimeout(
    `${FATHOM_ORIGIN}/api/replyall/me`,
    { headers: { Authorization: `Bearer ${access}`, Accept: "application/json" } },
    15_000,
  ).catch(() => null);
  if (!r) return { status: 0, me: null };
  if (!r.ok) return { status: r.status, me: null };
  const j: any = await r.json().catch(() => null);
  return { status: 200, me: j?.fathomUserId ? j : null };
}

/** Finish a link: the code for tokens, then who it is. */
export async function completeLink(
  userId: string,
  o: { code: string; redirectUri: string; verifier: string },
): Promise<{ ok: true; link: FathomLink } | { ok: false; reason: string }> {
  const t = await tokenCall({
    grant_type: "authorization_code",
    code: o.code,
    redirect_uri: o.redirectUri,
    code_verifier: o.verifier,
  });
  if (!got(t)) return { ok: false, reason: "token" };
  const { status, me } = await meWith(t.access_token);
  if (!me) return { ok: false, reason: status === 403 ? "contributor" : "me" };
  if (!me.subscriber) return { ok: false, reason: "subscriber" };
  const link: FathomLink = {
    ...me,
    refresh: seal(t.refresh_token),
    access: seal(t.access_token),
    accessExp: Date.now() + Math.max(60, Number(t.expires_in || 3600)) * 1000,
    checkedAt: Date.now(),
  };
  saveLink(userId, link);
  return { ok: true, link };
}

/** A token to call with, or why there's none: "gone" (the link has ended) or
 *  "away" (Fathom didn't answer; the link stands and the next call tries again). */
type Access = { token: string } | "gone" | "away";

// One refresh at a time per member (a reused refresh token revokes the link).
const refreshing = new Map<string, Promise<Access>>();

async function refreshAccess(userId: string): Promise<Access> {
  const running = refreshing.get(userId);
  if (running) return running;
  const p = (async () => {
    const cur = linkOf(userId);
    if (!cur) return "gone";
    let refresh: string;
    try {
      refresh = unseal(cur.refresh);
    } catch {
      dropLink(userId);
      return "gone";
    }
    const t = await tokenCall({ grant_type: "refresh_token", refresh_token: refresh });
    if (!got(t)) {
      // Any failure at all used to drop the link, so a Fathom deploy unlinked
      // whoever came by during it (hardening 2026-12-22).
      if (!t.gone) return "away";
      dropLink(userId);
      return "gone";
    }
    // The rotated pair is on disk before anything uses it.
    saveLink(userId, {
      ...cur,
      refresh: seal(t.refresh_token),
      access: seal(t.access_token),
      accessExp: Date.now() + Math.max(60, Number(t.expires_in || 3600)) * 1000,
    });
    return { token: t.access_token };
  })().finally(() => refreshing.delete(userId));
  refreshing.set(userId, p);
  return p;
}

async function accessFor(userId: string): Promise<Access> {
  const l = linkOf(userId);
  if (!l) return "gone";
  if (l.accessExp - Date.now() > 60_000) {
    try {
      return { token: unseal(l.access) };
    } catch {
      /* falls through to a refresh */
    }
  }
  return refreshAccess(userId);
}

/** A call to Fathom's Reply All API as this member: one refresh on a 401, and
 *  the link dropped if that fails too. */
export async function fathomCall(
  userId: string,
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<{ status: number; json: any }> {
  // What a caller hears with no token: 401 when the link has ended, 0 (the same
  // as no answer) when Fathom can't be asked just now.
  const without = (a: "gone" | "away") => ({ status: a === "gone" ? 401 : 0, json: null });
  let access = await accessFor(userId);
  if (typeof access === "string") return without(access);
  const go = (tok: string) =>
    fetchWithTimeout(
      `${FATHOM_ORIGIN}${path}`,
      {
        method: init.method || "GET",
        headers: {
          Authorization: `Bearer ${tok}`,
          Accept: "application/json",
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      },
      init.timeoutMs || 15_000,
    ).catch(() => null);
  let r = await go(access.token);
  if (r && r.status === 401) {
    access = await refreshAccess(userId);
    if (typeof access === "string") return without(access);
    r = await go(access.token);
    if (r && r.status === 401) {
      dropLink(userId);
      return { status: 401, json: null };
    }
  }
  if (!r) return { status: 0, json: null };
  return { status: r.status, json: await r.json().catch(() => null) };
}

/** Still linked, still a subscriber: Fathom asked at most every ten minutes. */
export async function checkedLink(userId: string): Promise<FathomLink | null> {
  const l = linkOf(userId);
  if (!l) return null;
  if (Date.now() - (l.checkedAt || 0) < 10 * 60_000) return l;
  const { status, json } = await fathomCall(userId, "/api/replyall/me");
  if (status === 401 || status === 403 || (status === 200 && json && !json.subscriber)) {
    dropLink(userId);
    return null;
  }
  if (status !== 200 || !json?.fathomUserId) return l; // Fathom unreachable: keep what we know
  const fresh = linkOf(userId);
  if (!fresh) return null;
  const next = { ...fresh, ...json, checkedAt: Date.now() };
  saveLink(userId, next);
  return next;
}
