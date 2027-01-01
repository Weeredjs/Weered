import { describe, it, expect, vi, afterAll, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; html: string }[] }));
vi.mock("../../src/lib/email", async (original) => ({
  ...(await original<object>()),
  sendMail: async (m: any) => {
    mail.sent.push(m);
    return { ok: true };
  },
}));
import authRoutes from "../../src/routes/auth";
import { accountForIdentity } from "../../src/lib/googleLink";
import { discordStandIn } from "../../src/lib/standInName";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";
import { prisma } from "../../src/lib/prisma";

// Signing back in (2027-01-01). Reply All asks for a name and makes a username
// from it; the sign-in form then offered the name, and only the username worked.
delete process.env.TURNSTILE_SECRET;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sign-in-names-"));
process.env.MY_OFFICES_FILE = path.join(dir, "offices.json");
process.env.FATHOM_LINKS_FILE = path.join(dir, "links.json");

const stamp = Date.now().toString(36);
const RA = { origin: "https://replyall.group" };
const PASS = "a-good-password-1";
const ids = new Set<string>();

const makeApp = () =>
  buildTestApp((app: any) =>
    authRoutes(app, {
      authFromHeader: testAuthFromHeader,
      JWT_SECRET: "weered-integration-test-secret",
      isNameReserved: async () => false,
      getSiteConfig: async () => null,
      seedWelcomeDM: async () => {},
    } as any),
  );
const post = (app: any, url: string, payload: any, o: { from?: string; headers?: any } = {}) =>
  app.inject({
    method: "POST",
    url,
    payload,
    headers: o.headers || {},
    remoteAddress: o.from || "203.0.113.5",
  });
async function join(app: any, username: string, email?: string, headers: any = RA) {
  const r = await post(app, "/auth/register", { username, password: PASS, email }, { headers });
  expect(r.statusCode).toBe(200);
  const id = r.json().user.id as string;
  ids.add(id);
  return prisma.localAuth.findUniqueOrThrow({ where: { userId: id } });
}
/** The mail goes out after the answer. */
const mailTo = (to: string) =>
  vi.waitFor(() => {
    const m = mail.sent.find((x) => x.to === to);
    expect(m).toBeTruthy();
    return m!;
  });

beforeEach(() => {
  mail.sent.length = 0;
});
afterAll(async () => {
  const where = { userId: { in: [...ids] } };
  await prisma.roomMember.deleteMany({ where }).catch(() => {});
  await prisma.notification.deleteMany({ where }).catch(() => {});
  await prisma.localAuth.deleteMany({ where }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: [...ids] } } }).catch(() => {});
  await prisma.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("signing back in", () => {
  it("opens to the name someone joined with, and every other way they'd put it", async () => {
    const app = await makeApp();
    const email = `robin-${stamp}@example.com`;
    const la = await join(app, `Robin Vale ${stamp}`, email);
    expect(la.username).toBe(`robin_vale_${stamp}`);
    for (const typed of [
      `Robin Vale ${stamp}`,
      `robin vale ${stamp}`,
      ` @${la.username} `,
      la.username.toUpperCase(),
      email.toUpperCase(),
    ]) {
      const r = await post(app, "/auth/login", { username: typed, password: PASS });
      expect([typed, r.statusCode]).toEqual([typed, 200]);
    }
    await app.close();
  });

  it("says in the mail what they sign in with", async () => {
    const app = await makeApp();
    const email = `mail-${stamp}@example.com`;
    const la = await join(app, `Mara Quill ${stamp}`, email);
    const confirm = await mailTo(email);
    expect(confirm.html).toContain(la.username);
    mail.sent.length = 0;
    await post(app, "/auth/forgot-password", { username: `Mara Quill ${stamp}` }, { headers: RA });
    const reset = await mailTo(email);
    expect(reset.subject).toContain("Reset");
    expect(reset.html).toContain(la.username);
    await app.close();
  });

  it("tells someone with no password how they do sign in", async () => {
    const app = await makeApp();
    const email = `linked-${stamp}@example.com`;
    const u = await prisma.user.create({
      data: {
        name: "Linked",
        usernameKey: `itest_linked_${stamp}`,
        email,
        linkedinId: `li-${stamp}`,
        signupSource: "office",
      },
    });
    ids.add(u.id);
    const r = await post(app, "/auth/forgot-password", { username: email }, { headers: RA });
    expect(r.json()).toEqual({ ok: true });
    const m = await mailTo(email);
    expect(m.subject).toBe("How you sign in to Reply All");
    expect(m.html).toContain("LinkedIn");
    // No such account: the same answer, and no mail.
    mail.sent.length = 0;
    const none = await post(app, "/auth/forgot-password", { username: `nobody-${stamp}` });
    expect(none.json()).toEqual({ ok: true });
    await new Promise((done) => setTimeout(done, 150));
    expect(mail.sent).toEqual([]);
    await app.close();
  });

  it("a stranger's wrong tries don't keep the member out, and a new password ends a pause", async () => {
    const app = await makeApp();
    const email = `paused-${stamp}@example.com`;
    const la = await join(app, `paused_${stamp}`, email, {});
    const tryIt = (password: string, from: string) =>
      post(app, "/auth/login", { username: la.username, password }, { from });
    for (let i = 0; i < 10; i++)
      expect((await tryIt("wrong", "198.51.100.7")).statusCode).toBe(401);
    expect((await tryIt(PASS, "198.51.100.7")).statusCode).toBe(429);
    expect((await tryIt(PASS, "203.0.113.9")).statusCode).toBe(200);

    for (let i = 0; i < 10; i++) await tryIt("wrong", "203.0.113.9");
    expect((await tryIt(PASS, "203.0.113.9")).statusCode).toBe(429);
    await prisma.localAuth.update({
      where: { userId: la.userId },
      data: {
        passwordResetToken: `tok-${stamp}`,
        passwordResetTokenExp: new Date(Date.now() + 60_000),
      },
    });
    const reset = await post(app, "/auth/reset-password", {
      token: `tok-${stamp}`,
      password: "another-good-one-2",
    });
    expect(reset.json()).toEqual({ ok: true, username: la.username });
    expect((await tryIt("another-good-one-2", "203.0.113.9")).statusCode).toBe(200);
    await app.close();
  });
});

describe("making an account", () => {
  it("two people taking one name at once: one gets it, and nothing is left of the other", async () => {
    const app = await makeApp();
    const username = `itest_twice_${stamp}`;
    const both = await Promise.all(
      ["a", "b"].map((x) =>
        post(app, "/auth/register", {
          username,
          password: PASS,
          email: `twice-${x}-${stamp}@example.com`,
        }),
      ),
    );
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const rows = await prisma.user.findMany({
      where: { email: { startsWith: "twice-", endsWith: `-${stamp}@example.com` } },
    });
    rows.forEach((u) => ids.add(u.id));
    expect(rows).toHaveLength(1);
    expect(await prisma.localAuth.count({ where: { userId: rows[0].id } })).toBe(1);
    await app.close();
  });

  it("a provider's address with a capital in it finds the account it belongs to", async () => {
    const app = await makeApp();
    const la = await join(app, `itest_caps_${stamp}`, `caps-${stamp}@example.com`, {});
    const found = await accountForIdentity(prisma, "googleId", {
      id: `g-${stamp}`,
      email: `Caps-${stamp}@Example.com`,
      emailVerified: true,
    });
    expect(found.user?.id).toBe(la.userId);
    await app.close();
  });

  it("a username is picked once, and the same press twice is fine", async () => {
    const app = await makeApp();
    const discordId = `7${Date.now()}`;
    const u = await prisma.user.create({
      data: { name: "x", usernameKey: discordStandIn(discordId), discordId },
    });
    ids.add(u.id);
    const pick = (username: string) =>
      post(
        app,
        "/auth/onboarding",
        { username },
        { headers: { authorization: `Bearer ${testToken(u.id)}` } },
      );
    const first = await pick(`itest_pick_${stamp}`);
    expect(first.statusCode).toBe(200);
    expect(first.json().token).toBeTruthy();
    const again = await pick(`itest_pick_${stamp}`);
    expect(again.statusCode).toBe(200);
    expect(again.json().token).toBeUndefined();
    expect((await pick(`itest_other_${stamp}`)).statusCode).toBe(409);
    await app.close();
  });
});

describe("an address nobody had confirmed", () => {
  it("once its owner has it, whoever helped run the office no longer does", async () => {
    const app = await makeApp();
    const la = await join(app, `itest_first_${stamp}`, `first-${stamp}@example.com`);
    const helper = await join(app, `itest_helper_${stamp}`);
    const roomId = `my-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
    fs.writeFileSync(
      process.env.MY_OFFICES_FILE!,
      JSON.stringify({ offices: { [la.userId]: { roomId, at: 1 } } }),
    );
    await prisma.room.create({ data: { id: roomId, name: "Office", ownerId: la.userId } });
    await prisma.roomMember.create({ data: { roomId, userId: helper.userId, role: "MOD" } });
    await prisma.user.update({
      where: { id: la.userId },
      data: { overlayToken: `overlay-${stamp}` },
    });
    const reset = async (headers: any) => {
      await prisma.localAuth.update({
        where: { userId: la.userId },
        data: {
          emailVerified: false,
          passwordResetToken: `own-${stamp}`,
          passwordResetTokenExp: new Date(Date.now() + 60_000),
        },
      });
      const r = await post(
        app,
        "/auth/reset-password",
        { token: `own-${stamp}`, password: PASS },
        { headers },
      );
      expect(r.statusCode).toBe(200);
    };
    const helpers = () => prisma.roomMember.count({ where: { roomId, userId: helper.userId } });

    // The browser already signed in to it: the same person, nothing changes.
    await reset({ authorization: `Bearer ${testToken(la.userId)}` });
    expect(await helpers()).toBe(1);

    await reset({});
    expect(await helpers()).toBe(0);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: la.userId } });
    expect(row.overlayToken).toBeNull();
    const told = await prisma.notification.findMany({ where: { userId: la.userId } });
    expect(told.map((n) => n.title)).toContain("This address already had an account here");
    await prisma.room.deleteMany({ where: { id: roomId } });
    await app.close();
  });
});
