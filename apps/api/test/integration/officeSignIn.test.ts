import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp } from "../helpers/buildTestApp";

// Signing in at the office (routes/officeAuth.ts). LinkedIn and Google are
// stubbed: the token exchange and the profile answer from `me` below.
process.env.LINKEDIN_CLIENT_ID = "itest-li";
process.env.LINKEDIN_CLIENT_SECRET = "itest-li-secret";
process.env.OFFICE_GOOGLE_CLIENT_ID = "itest-g";
process.env.OFFICE_GOOGLE_CLIENT_SECRET = "itest-g-secret";
process.env.OFFICE_ORIGIN = "https://office.test";
process.env.OFFICE_COMMONS_LOBBY = "commons";
import officeAuthRoutes from "../../src/routes/officeAuth";
import usersSearchRoutes from "../../src/routes/usersSearch";

const JWT_SECRET = "weered-integration-test-secret";
const stamp = Date.now().toString(36);
let me: any = null;
const asked: { token?: string } = {};
const made = new Set<string>();
let app: any;
let acting: { id: string; isGuest?: boolean } | null = null;

const fakeLinkedIn = async (url: any, init?: any) => {
  const u = String(url);
  if (u.includes("/oauth/v2/accessToken")) {
    asked.token = String(init?.body || "");
    return new Response(JSON.stringify({ access_token: "x" }));
  }
  if (u.includes("/v2/userinfo")) return new Response(JSON.stringify(me));
  return new Response("{}", { status: 404 });
};

beforeAll(async () => {
  app = await buildTestApp(async (a: any) => {
    await officeAuthRoutes(a, {
      JWT_SECRET,
      getSiteConfig: async () => null,
      authFromHeader: () => acting,
      fetchImpl: fakeLinkedIn as any,
      googleIdentity: async () => me,
    });
    await usersSearchRoutes(a);
  });
});

afterAll(async () => {
  await app?.close();
  const ids = [...made];
  await prisma.localAuth.deleteMany({ where: { userId: { in: ids } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
  await prisma.$disconnect();
});

/** Out to the provider and back, in one browser (or, with `cookie: false`, another). */
async function signIn(
  path: "/auth/linkedin" | "/auth/office/google",
  who: any,
  opts: { cookie?: boolean; next?: string } = {},
) {
  me = who;
  const out = await app.inject({
    method: "GET",
    url: `${path}${opts.next ? `?next=${encodeURIComponent(opts.next)}` : ""}`,
  });
  expect(out.statusCode).toBe(302);
  const state = new URL(String(out.headers.location)).searchParams.get("state") || "";
  const nonce = /office_oauth=([^;]+)/.exec(String(out.headers["set-cookie"]))?.[1] || "";
  const back = await app.inject({
    method: "GET",
    url: `${path}/callback?code=c&state=${encodeURIComponent(state)}`,
    headers: opts.cookie === false ? {} : { cookie: `office_oauth=${nonce}` },
  });
  expect(back.statusCode).toBe(302);
  const to = new URL(String(back.headers.location));
  const user = JSON.parse(to.searchParams.get("user") || "null");
  if (user?.id) made.add(user.id);
  return { out, to, user, cookie: String(back.headers["set-cookie"] || "") };
}

describe("signing in at the office", () => {
  it("says which ways in are on", async () => {
    const r = await app.inject({ method: "GET", url: "/office/signin" });
    expect(r.json()).toMatchObject({ ok: true, linkedin: true, google: true });
  });

  it("goes out to LinkedIn for a name and an address, and back to the office's own host", async () => {
    const out = await app.inject({ method: "GET", url: "/auth/linkedin" });
    const u = new URL(String(out.headers.location));
    expect(u.origin + u.pathname).toBe("https://www.linkedin.com/oauth/v2/authorization");
    expect(u.searchParams.get("scope")).toBe("openid profile email");
    expect(u.searchParams.get("redirect_uri")).toBe(
      "https://office.test/api/auth/linkedin/callback",
    );
    expect(String(out.headers["set-cookie"])).toContain("Path=/api/auth");
  });

  it("makes a member from a LinkedIn sign-in, with a handle and no username step", async () => {
    const sub = `li${stamp}a`;
    const { to, user, cookie } = await signIn("/auth/linkedin", {
      sub,
      name: "Jane Doe",
      email: `li1-${stamp}@example.com`,
      email_verified: true,
      picture: "https://media.licdn.com/dms/image/x.jpg",
    });
    expect(to.origin + to.pathname).toBe("https://office.test/foyer/welcome");
    expect(to.searchParams.get("to")).toBe("/lobby/commons");
    expect(to.searchParams.get("new")).toBe("1");
    expect(cookie).toContain("weered_token=");
    expect(asked.token).toContain(
      "redirect_uri=https%3A%2F%2Foffice.test%2Fapi%2Fauth%2Flinkedin%2Fcallback",
    );
    const row: any = await prisma.user.findUnique({ where: { id: user.id } });
    expect(row.linkedinId).toBe(sub);
    expect(row.name).toBe("Jane Doe");
    expect(row.usernameKey).toMatch(/^jane_doe_[0-9a-f]{4}$/);
    expect(row.email).toBe(`li1-${stamp}@example.com`);
    expect(row.signupSource).toBe("office");
    // The second time is the same account, and not new.
    const again = await signIn(
      "/auth/linkedin",
      { sub, name: "Jane Doe" },
      { next: "/lobby/ravelstone" },
    );
    expect(again.user.id).toBe(user.id);
    expect(again.to.searchParams.get("new")).toBeNull();
    expect(again.to.searchParams.get("to")).toBe("/lobby/ravelstone");
  });

  it("finishes only in the browser that started, and never sends anyone off the office", async () => {
    const sub = `li${stamp}b`;
    const other = await signIn("/auth/linkedin", { sub, name: "Nobody" }, { cookie: false });
    expect(other.to.pathname).toBe("/foyer");
    expect(other.to.searchParams.get("signin")).toBe("oauth_state");
    expect(other.user).toBeNull();
    expect(await prisma.user.findFirst({ where: { linkedinId: sub } as any })).toBeNull();
    const away = await signIn(
      "/auth/linkedin",
      { sub, name: "Somebody" },
      { next: "https://evil.example/" },
    );
    expect(away.to.searchParams.get("to")).toBe("/lobby/commons");
  });

  it("goes back to Reply All when the sign-in starts there, and only there", async () => {
    // NETWORK_ORIGIN is left at its default, https://replyall.group.
    const host = { host: "replyall.group" };
    me = { sub: `li${stamp}r`, name: "Rae Network", email: null, email_verified: false };
    const out = await app.inject({ method: "GET", url: "/auth/linkedin", headers: host });
    const u = new URL(String(out.headers.location));
    expect(u.searchParams.get("redirect_uri")).toBe(
      "https://replyall.group/api/auth/linkedin/callback",
    );
    const state = u.searchParams.get("state") || "";
    const nonce = /office_oauth=([^;]+)/.exec(String(out.headers["set-cookie"]))?.[1] || "";
    const at = `/auth/linkedin/callback?code=c&state=${encodeURIComponent(state)}`;
    // Its state is Reply All's: coming back on the office's host, it's refused.
    const wrong = await app.inject({
      method: "GET",
      url: at,
      headers: { host: "office.test", cookie: `office_oauth=${nonce}` },
    });
    expect(new URL(String(wrong.headers.location)).searchParams.get("signin")).toBe("oauth_state");
    const back = await app.inject({
      method: "GET",
      url: at,
      headers: { ...host, cookie: `office_oauth=${nonce}` },
    });
    const to = new URL(String(back.headers.location));
    expect(to.origin + to.pathname).toBe("https://replyall.group/foyer/welcome");
    expect(asked.token).toContain("redirect_uri=https%3A%2F%2Freplyall.group%2Fapi");
    const user = JSON.parse(to.searchParams.get("user") || "null");
    if (user?.id) made.add(user.id);
    expect(user?.name).toBe("Rae Network");
    // A failure there lands on Reply All's own sign-in page, not the office's door.
    const failed = await app.inject({ method: "GET", url: at, headers: host });
    const f = new URL(String(failed.headers.location));
    expect(f.origin + f.pathname).toBe("https://replyall.group/login");
    expect(f.searchParams.get("error")).toBe("oauth_state");
    // Google's saved address answers on Reply All's host too.
    const g = await app.inject({ method: "GET", url: "/auth/office/google", headers: host });
    expect(new URL(String(g.headers.location)).searchParams.get("redirect_uri")).toBe(
      "https://replyall.group/api/auth/google/callback",
    );
    const gBack = await app.inject({
      method: "GET",
      url: "/auth/google/callback?error=access_denied",
      headers: host,
    });
    expect(gBack.statusCode).toBe(302);
    expect(String(gBack.headers.location)).toBe(
      "https://replyall.group/login?lobby=commons&error=cancelled",
    );
  });

  it("makes a member from a Google sign-in with the office's own client", async () => {
    const id = `g${stamp}1`;
    const { to, user } = await signIn("/auth/office/google", {
      id,
      name: "Sam Roy",
      email: `g1-${stamp}@example.com`,
      emailVerified: true,
      picture: null,
    });
    expect(to.pathname).toBe("/foyer/welcome");
    const row: any = await prisma.user.findUnique({ where: { id: user.id } });
    expect(row.googleId).toBe(id);
    expect(row.signupSource).toBe("office");
  });

  it("asks Google for the address saved on the office's client, and answers there on its own host only", async () => {
    me = { id: `g${stamp}2`, name: "Host Bound", email: null, emailVerified: false, picture: null };
    const out = await app.inject({ method: "GET", url: "/auth/office/google" });
    const u = new URL(String(out.headers.location));
    expect(u.searchParams.get("redirect_uri")).toBe("https://office.test/api/auth/google/callback");
    const state = u.searchParams.get("state") || "";
    const nonce = /office_oauth=([^;]+)/.exec(String(out.headers["set-cookie"]))?.[1] || "";
    const at = `/auth/google/callback?code=c&state=${encodeURIComponent(state)}`;
    // On any other host this path is not the office's to answer.
    const elsewhere = await app.inject({
      method: "GET",
      url: at,
      headers: { host: "api.weered.ca", cookie: `office_oauth=${nonce}` },
    });
    expect(elsewhere.statusCode).toBe(404);
    const here = await app.inject({
      method: "GET",
      url: at,
      headers: { host: "office.test", cookie: `office_oauth=${nonce}` },
    });
    expect(here.statusCode).toBe(302);
    const to = new URL(String(here.headers.location));
    expect(to.pathname).toBe("/foyer/welcome");
    const user = JSON.parse(to.searchParams.get("user") || "null");
    if (user?.id) made.add(user.id);
    expect(user?.name).toBe("Host Bound");
  });

  it("keeps a member's card: title, firm and their own LinkedIn page", async () => {
    const { user } = await signIn("/auth/linkedin", { sub: `li${stamp}c`, name: "Card Holder" });
    acting = { id: user.id };
    const saved = await app.inject({
      method: "PATCH",
      url: "/office/profile",
      payload: {
        title: " Benefits  consultant ",
        firm: "Acme Benefits",
        link: "linkedin.com/in/card-holder",
      },
    });
    expect(saved.json().profile).toMatchObject({
      title: "Benefits consultant",
      firm: "Acme Benefits",
      link: "https://www.linkedin.com/in/card-holder",
    });
    const bad = await app.inject({
      method: "PATCH",
      url: "/office/profile",
      payload: { link: "https://evil.example/in/x" },
    });
    expect(bad.statusCode).toBe(400);
    // Anyone on the floor can read it off their badge; nothing for an id with no card.
    const badge = await app.inject({
      method: "GET",
      url: `/office/people?ids=${user.id},nobody,../x`,
    });
    expect(badge.json().people).toEqual([
      {
        id: user.id,
        name: "Card Holder",
        avatar: null,
        title: "Benefits consultant",
        firm: "Acme Benefits",
        link: "https://www.linkedin.com/in/card-holder",
        // The hover card's credentials and line of bio (lib/proProfile.ts), empty here.
        credentials: "",
        bio: "",
      },
    ]);
    acting = { id: user.id, isGuest: true };
    expect((await app.inject({ method: "GET", url: "/office/profile" })).statusCode).toBe(401);
    acting = null;
    expect((await app.inject({ method: "GET", url: "/office/profile" })).statusCode).toBe(401);
  });

  it("is found from the office, and not from Weered's own search", async () => {
    const name = `Quillfeather${stamp}`;
    await signIn("/auth/linkedin", { sub: `li${stamp}d`, name });
    const q = `/users/search?q=${encodeURIComponent(name)}`;
    const weered = await app.inject({ method: "GET", url: q, headers: { host: "api.weered.ca" } });
    expect(weered.json().users).toHaveLength(0);
    const office = await app.inject({
      method: "GET",
      url: q,
      headers: { host: "office.eastcoastemployeebenefits.com" },
    });
    expect(office.json().users).toHaveLength(1);
  });
});
