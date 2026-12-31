import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

// The phone app's sign-in, all the way round (lib/appSignIn.ts): out through
// Google or Discord in the phone's browser, back as a one-time code, and only
// the app that started it gets the session. Both services are stubbed.
const g = vi.hoisted(() => ({ payload: null as any }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    generateAuthUrl(o: any) {
      return `https://accounts.google.com/o/oauth2/auth?state=${encodeURIComponent(o.state)}`;
    }
    async getToken() {
      return { tokens: { id_token: "stub" } };
    }
    setCredentials() {}
    async verifyIdToken() {
      return { getPayload: () => g.payload };
    }
  },
}));
process.env.DISCORD_CLIENT_ID = "itest-client";
process.env.DISCORD_CLIENT_SECRET = "itest-secret";
delete process.env.TURNSTILE_SECRET;
import authRoutes from "../../src/routes/auth";
import discordAuthRoutes from "../../src/routes/discordAuth";
import appSessionRoutes from "../../src/routes/appSession";
import { buildTestApp, testAuthFromHeader } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

const JWT_SECRET = "weered-integration-test-secret";
const stamp = Date.now().toString(36);
const digits = String(Date.now());
let discordMe: any = null;
let app: any;

beforeAll(async () => {
  const shared = {
    JWT_SECRET,
    getSiteConfig: async () => null,
    seedWelcomeDM: async () => {},
  };
  app = await buildTestApp(async (a: any) => {
    await a.register(authRoutes, {
      ...shared,
      authFromHeader: testAuthFromHeader,
      isNameReserved: async () => false,
    } as any);
    await a.register(discordAuthRoutes, {
      ...shared,
      fetchImpl: (async (url: any) =>
        new Response(
          JSON.stringify(String(url).includes("token") ? { access_token: "x" } : discordMe),
        )) as any,
    });
    await a.register(appSessionRoutes, { JWT_SECRET });
  });
});

afterAll(async () => {
  await app?.close();
  await prisma.user.deleteMany({
    where: { OR: [{ googleId: { endsWith: `ap${stamp}` } }, { discordId: `9${digits}` }] },
  });
  await prisma.$disconnect();
});

const appKeys = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** Out and back in the phone's browser. */
async function round(service: "google" | "discord", challenge: string, code = "&code=c") {
  const out = await app.inject({ method: "GET", url: `/auth/${service}?app=${challenge}` });
  const state = new URL(String(out.headers.location)).searchParams.get("state") || "";
  const cookie = String(out.headers["set-cookie"]).split(";")[0];
  return app.inject({
    method: "GET",
    url: `/auth/${service}/callback?state=${encodeURIComponent(state)}${code}`,
    headers: { cookie },
  });
}
const carried = (r: any) => {
  const to = new URL(String(r.headers.location));
  expect(to.pathname).toBe("/auth/app");
  expect(to.search).toBe("");
  return new URLSearchParams(to.hash.slice(1));
};
const redeem = (payload: any) => app.inject({ method: "POST", url: "/auth/app-session", payload });

describe("signing in to the phone app", () => {
  for (const service of ["google", "discord"] as const)
    it(`works through ${service}, and the browser it went through stays signed out`, async () => {
      g.payload = { sub: `1ap${stamp}`, email: null, email_verified: false, name: "App Person" };
      discordMe = { id: `9${digits}`, username: "app_person", verified: false };
      const { verifier, challenge } = appKeys();
      const back = await round(service, challenge);
      expect(String(back.headers["set-cookie"] || "")).not.toContain("weered_token=");
      const code = carried(back).get("code");
      expect(String(back.headers.location)).not.toContain("eyJ");

      const r = await redeem({ code, verifier });
      expect(r.statusCode).toBe(200);
      expect(r.json().isNew).toBe(true);
      expect(r.json().token).toBeUndefined();
      const token = /weered_token=([^;]+)/.exec(String(r.headers["set-cookie"]))?.[1] || "";
      expect((jwt.verify(token, JWT_SECRET) as any).sub).toBe(r.json().user.id);
      // Once.
      expect((await redeem({ code, verifier })).statusCode).toBe(400);
      // The second time round it's the same account, and not a new one.
      const again = appKeys();
      const r2 = await redeem({
        code: carried(await round(service, again.challenge)).get("code"),
        verifier: again.verifier,
      });
      expect(r2.json()).toMatchObject({ isNew: false, user: { id: r.json().user.id } });
    });

  it("is no use to another app that catches the code", async () => {
    g.payload = { sub: `2ap${stamp}`, email: null, email_verified: false, name: "Two" };
    const { challenge } = appKeys();
    const code = carried(await round("google", challenge)).get("code");
    const r = await redeem({ code, verifier: appKeys().verifier });
    expect(r.statusCode).toBe(400);
    expect(r.headers["set-cookie"]).toBeUndefined();
  });

  it("lets nobody in who was suspended in between", async () => {
    g.payload = { sub: `3ap${stamp}`, email: null, email_verified: false, name: "Three" };
    const { verifier, challenge } = appKeys();
    const code = carried(await round("google", challenge)).get("code");
    await prisma.user.updateMany({ where: { googleId: `3ap${stamp}` }, data: { banned: true } });
    const r = await redeem({ code, verifier });
    expect(r.statusCode).toBe(403);
    expect(r.headers["set-cookie"]).toBeUndefined();
    // And the next try says so, with the pass to the appeal form.
    const next = carried(await round("google", appKeys().challenge));
    expect(next.get("error")).toBe("account_suspended");
    expect(next.get("appeal")).toBeTruthy();
  });

  it("tells the app when it was cancelled", async () => {
    const r = carried(await round("discord", appKeys().challenge, "&error=access_denied"));
    expect(r.get("error")).toBe("discord_cancelled");
  });

  it("never sends anyone, or a session, to an address in the link", async () => {
    g.payload = { sub: `4ap${stamp}`, email: null, email_verified: false, name: "Four" };
    for (const to of ["weered://signed-in", "exp://1.2.3.4/--/x", "https://x.weered.ca/"]) {
      const out = await app.inject({
        method: "GET",
        url: `/auth/google?redirect=${encodeURIComponent(to)}`,
      });
      const state = new URL(String(out.headers.location)).searchParams.get("state") || "";
      const back = await app.inject({
        method: "GET",
        url: `/auth/google/callback?code=c&state=${encodeURIComponent(state)}`,
        headers: { cookie: String(out.headers["set-cookie"]).split(";")[0] },
      });
      const loc = new URL(String(back.headers.location));
      expect(loc.origin).toBe("https://weered.ca");
      expect(loc.searchParams.get("token")).toBeNull();
    }
  });
});
