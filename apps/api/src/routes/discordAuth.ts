import { adoptAvatarSoon } from "../lib/adoptPicture";
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { prisma } from "../lib/prisma";
import { log, swallow } from "../lib/logger";
import { registrationBlock } from "../lib/registration";
import { readCookie, setAuthCookie } from "../lib/authCookie";
import { accountForIdentity } from "../lib/googleLink";
import { appealPass } from "../lib/banAppeal";
import { cleanDisplayName } from "../lib/displayName";
import { discordStandIn } from "../lib/standInName";
import { appChallenge, backToApp, codeForApp } from "../lib/appSignIn";

// Sign in with Discord (2026-11-01): the people trying Weered mostly come from
// Discord, and their members can sign in with the account they already have.
//
//   GET /auth/providers          which sign-in services are switched on
//   GET /auth/discord            off to Discord, holding a nonce for this browser
//   GET /auth/discord/callback   back from Discord: link or make the account
//
// The OAuth state carries a nonce that must match a short cookie set on the
// way out, so a sign-in only finishes in the browser that started it (nobody
// can sign a visitor into an account of theirs). Accounts are matched the way
// Google's are (lib/googleLink.ts): an address links only when Discord says
// it's verified. DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET switch it on.
type Opts = {
  JWT_SECRET: string;
  getSiteConfig: (key: string) => Promise<string | null>;
  seedWelcomeDM: (userId: string) => Promise<unknown>;
  /** Tests stand in for Discord here. */
  fetchImpl?: typeof fetch;
};

const STATE_COOKIE = "weered_oauth";

export default async function discordAuthRoutes(app: FastifyInstance, opts: Opts) {
  const { JWT_SECRET, getSiteConfig, seedWelcomeDM } = opts;
  const http = opts.fetchImpl || fetch;
  const CLIENT_ID = process.env.DISCORD_CLIENT_ID || "";
  const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || "";
  const CALLBACK =
    process.env.DISCORD_CALLBACK_URL || "https://api.weered.ca/auth/discord/callback";
  const WEB_URL = process.env.APP_URL || "https://weered.ca";
  const on = !!(CLIENT_ID && CLIENT_SECRET);
  // The app hears why through the browser; the site's own page says it itself.
  const fail = (reply: any, error: string, forApp: string | null = null, appeal = "") =>
    reply.redirect(
      forApp
        ? backToApp(WEB_URL, { error, ...(appeal ? { appeal } : {}) })
        : `${WEB_URL}/login?error=${error}${appeal ? `#appeal=${appeal}` : ""}`,
    );

  app.get("/auth/providers", async () => ({
    ok: true,
    google: !!process.env.GOOGLE_CLIENT_ID,
    discord: on,
  }));

  app.get("/auth/discord", async (req, reply) => {
    // From the phone app: its hash rides along (lib/appSignIn.ts).
    const forApp = appChallenge((req as any).query?.app);
    if (!on) return fail(reply, "discord_unavailable", forApp);
    const nonce = randomBytes(16).toString("hex");
    const claims = { p: "discord", n: nonce, ...(forApp ? { a: forApp } : {}) };
    const state = jwt.sign(claims, JWT_SECRET, { expiresIn: "10m" });
    reply.header(
      "Set-Cookie",
      `${STATE_COOKIE}=${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/auth/discord; Max-Age=600`,
    );
    const u = new URL("https://discord.com/oauth2/authorize");
    u.searchParams.set("client_id", CLIENT_ID);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("redirect_uri", CALLBACK);
    u.searchParams.set("scope", "identify email");
    u.searchParams.set("state", state);
    return reply.redirect(u.toString());
  });

  app.get("/auth/discord/callback", async (req, reply) => {
    const q: any = (req as any).query || {};
    let nonce = "";
    let forApp: string | null = null;
    try {
      const d: any = jwt.verify(String(q.state || ""), JWT_SECRET);
      if (d?.p === "discord") {
        nonce = String(d.n || "");
        forApp = appChallenge(d.a);
      }
    } catch {}
    const no = (error: string, appeal = "") => fail(reply, error, forApp, appeal);
    if (q.error) return no("discord_cancelled");
    if (!nonce || readCookie(req, STATE_COOKIE) !== nonce) return no("oauth_state");
    if (!on || !q.code) return no("no_code");
    try {
      const tok = await http("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          grant_type: "authorization_code",
          code: String(q.code),
          redirect_uri: CALLBACK,
        }).toString(),
      });
      if (!tok.ok) return no("oauth_failed");
      const access = String(((await tok.json()) as any)?.access_token || "");
      const meRes = await http("https://discord.com/api/users/@me", {
        headers: { Authorization: `Bearer ${access}` },
      });
      if (!meRes.ok) return no("oauth_failed");
      const me: any = await meRes.json();
      const discordId = String(me?.id || "");
      if (!/^\d{5,25}$/.test(discordId)) return no("oauth_failed");
      const email = typeof me.email === "string" && me.email ? me.email : null;
      const avatar = /^[a-z0-9_]{1,64}$/i.test(String(me.avatar || ""))
        ? `https://cdn.discordapp.com/avatars/${discordId}/${me.avatar}.png?size=256`
        : null;
      // The profile's name, unless it would pass for Weered (lib/displayName.ts).
      const displayName =
        (await cleanDisplayName(me.global_name || me.username)) || `d_${discordId.slice(-8)}`;

      const found = await accountForIdentity(
        prisma,
        "discordId",
        { id: discordId, email, emailVerified: me.verified === true },
        avatar,
      );
      let user = found.user;
      const isNew = !user;
      if (!user) {
        const blocked = await registrationBlock(getSiteConfig);
        if (blocked) return no(blocked);
        user = await prisma.user.create({
          data: {
            name: displayName,
            usernameKey: discordStandIn(discordId),
            discordId,
            email: found.email,
            avatar,
          },
        });
        Promise.resolve(seedWelcomeDM(user.id)).catch(swallow);
      }
      if (user.banned) return no("account_suspended", appealPass(user.id));
      // A Discord picture is copied onto Weered (lib/adoptPicture.ts).
      adoptAvatarSoon(user.id).catch(swallow);
      if (forApp)
        return reply.redirect(
          backToApp(WEB_URL, { code: codeForApp({ userId: user.id, isNew }, forApp) }),
        );
      const token = jwt.sign({ sub: user.id, name: user.name }, JWT_SECRET, { expiresIn: "7d" });
      setAuthCookie(reply, token);
      // The session is the cookie; the page only needs who signed in.
      const who = encodeURIComponent(JSON.stringify({ id: user.id, name: user.name }));
      return reply.redirect(
        isNew
          ? `${WEB_URL}/onboarding?user=${who}&new=1`
          : `${WEB_URL}/auth/discord/finish?user=${who}`,
      );
    } catch (e) {
      log.error("[discord callback]", e);
      return no("oauth_failed");
    }
  });
}
