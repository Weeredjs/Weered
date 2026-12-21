import { describe, it, expect, afterAll } from "vitest";
import jwt from "jsonwebtoken";
import authRoutes from "../../src/routes/auth";
import { buildTestApp, testAuthFromHeader } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";
import { issuedBeforeCutoff } from "../../src/lib/sessionCutoff";

// Sign out of every device (James 2026-12-21, after the 12-20 hardening pass):
// an account that signs in with Google, LinkedIn or Discord had no password to
// reset, so its owner couldn't end a stolen session.
const JWT_SECRET = "weered-integration-test-secret";
delete process.env.TURNSTILE_SECRET;

async function makeApp() {
  return buildTestApp((app: any) =>
    authRoutes(app, {
      authFromHeader: testAuthFromHeader,
      JWT_SECRET,
      isNameReserved: async () => false,
      getSiteConfig: async () => null,
      seedWelcomeDM: async () => {},
    } as any),
  );
}

const made: string[] = [];
const stamp = `${Date.now()}${Math.floor(performance.now())}`;

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: made } } }).catch(() => {});
  await prisma.$disconnect();
});

describe("POST /auth/logout-everywhere", () => {
  it("ends every session made before it, and drops the account's push subscriptions", async () => {
    const app = await makeApp();
    const user = await prisma.user.create({
      data: { name: "everywhere", usernameKey: `itest_everywhere_${stamp}` },
    });
    made.push(user.id);
    await prisma.pushSubscription.create({
      data: { userId: user.id, endpoint: `https://push.example/${stamp}`, p256dh: "k", auth: "a" },
    });
    await prisma.expoPushToken.create({
      data: { userId: user.id, token: `ExponentPushToken[${stamp}]` },
    });
    // A session from a minute ago: the one a thief would hold.
    const old = jwt.sign(
      { sub: user.id, name: "everywhere", iat: Math.floor(Date.now() / 1000) - 60 },
      JWT_SECRET,
    );

    const r = await app.inject({
      method: "POST",
      url: "/auth/logout-everywhere",
      headers: { authorization: `Bearer ${old}` },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().ok).toBe(true);
    // This browser's cookie is cleared too.
    expect(String(r.headers["set-cookie"] || "")).toMatch(/weered_token=;|Max-Age=0/i);

    const row = await prisma.user.findUnique({ where: { id: user.id } });
    expect(row?.tokensValidAfter).toBeTruthy();
    const oldIat = (jwt.decode(old) as any).iat;
    expect(issuedBeforeCutoff(oldIat, row!.tokensValidAfter)).toBe(true);
    // A sign-in after it still counts.
    expect(issuedBeforeCutoff(Math.floor(Date.now() / 1000) + 1, row!.tokensValidAfter)).toBe(
      false,
    );

    expect(await prisma.pushSubscription.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.expoPushToken.count({ where: { userId: user.id } })).toBe(0);
    await app.close();
  });

  it("needs a signed-in account", async () => {
    const app = await makeApp();
    const r = await app.inject({ method: "POST", url: "/auth/logout-everywhere" });
    expect(r.statusCode).toBe(401);
    await app.close();
  });
});
