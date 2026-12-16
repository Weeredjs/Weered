import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A firm's public page (James 2026-12-15): off until its owner writes it and
// turns it on, and nobody is named on it but by their own hand.
const USERS: Record<string, any> = {
  owner: { id: "owner", name: "Dana Whitlock", avatar: null, proTitle: "Principal", proLink: "" },
  ana: { id: "ana", name: "Ana Roy", avatar: null, proTitle: "Advisor", proLink: "" },
};
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    lobby: {
      findUnique: async (q: any) => ({
        id: q.where.id,
        name: "Harbour Benefits",
        ownerId: "owner",
        deletedAt: null,
        logoUrl: "/l.png",
        bannerUrl: null,
        accentColor: "#336699",
      }),
      findMany: async (q: any) => q.where.id.in.map((id: string) => ({ id })),
    },
    user: {
      findMany: async (q: any) => q.where.id.in.map((id: string) => USERS[id]).filter(Boolean),
    },
  },
}));

const ABOUT = "Group benefits for Nova Scotia employers with ten to two hundred people.";
const at = (d: string) => new Date(d).toISOString();

describe("a firm's public page", () => {
  let dir = "";
  let app: ReturnType<typeof Fastify>;
  let as: any = null;
  const go = (method: any, url: string, who: any = null, payload?: object) => {
    as = who;
    return app.inject({ method, url, payload });
  };
  const page = (who: any, payload?: object, id = "harbour") =>
    go(payload ? "POST" : "GET", `/floors/${id}/page`, who, payload);
  const seen = async (id = "harbour") => go("GET", `/floors/${id}/page/public`);
  const people = (p: object) =>
    writeFileSync(
      process.env.FLOOR_AFFILIATIONS_FILE!,
      JSON.stringify({ floors: { harbour: { domains: [], people: p } } }),
    );
  const OWNER = { id: "owner" };
  const ANA = { id: "ana" };
  const confirmed = { status: "approved", via: "owner", name: "Ana Roy", at: at("2026-12-01") };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "pages-"));
    process.env.FLOOR_PAGES_FILE = join(dir, "pages.json");
    process.env.FLOOR_AFFILIATIONS_FILE = join(dir, "aff.json");
    process.env.FLOOR_CALENDARS_FILE = join(dir, "cal.json");
    process.env.PRO_PROFILES_FILE = join(dir, "pro.json");
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "harbour:brokerage,ravelstone:demo,poker:space,maybe:preview";
    const routes = (await import("../../src/routes/floorPage")).default;
    app = Fastify();
    await app.register(routes, { authFromHeader: () => as });
  }, 60_000);
  beforeEach(() => {
    rmSync(process.env.FLOOR_PAGES_FILE!, { force: true });
    people({ ana: confirmed });
    process.env.FLOOR_PAGE_PEOPLE = "on";
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const k of ["FLOOR_PAGES_FILE", "FLOOR_AFFILIATIONS_FILE", "FLOOR_CALENDARS_FILE"])
      delete process.env[k];
    delete process.env.PRO_PROFILES_FILE;
    delete process.env.FLOOR_PAGE_PEOPLE;
  });

  it("is nobody's to see until the owner writes it and turns it on", async () => {
    expect((await seen()).statusCode).toBe(404);
    expect((await page(OWNER, { on: true })).json().message).toMatch(/sentence or two/);
    expect((await page(OWNER, { about: ABOUT })).statusCode).toBe(200);
    expect((await seen()).statusCode).toBe(404);
    expect((await page(OWNER, { on: true })).json().on).toBe(true);
    const p = (await seen()).json().page;
    expect(p).toMatchObject({ name: "Harbour Benefits", about: ABOUT, booking: false, people: [] });
    await page(OWNER, { on: false });
    expect((await seen()).statusCode).toBe(404);
  });

  it("is written by the owner alone", async () => {
    for (const who of [null, { id: "stranger" }, ANA, { id: "owner", guest: true }])
      expect((await page(who, { about: ABOUT, on: true })).statusCode).toBe(404);
    expect((await page({ id: "stranger" })).statusCode).toBe(404);
    expect((await page(ANA)).json()).toEqual({
      ok: true,
      owner: false,
      on: false,
      listing: true,
      me: false,
    });
  });

  it("belongs to a firm's floor only, and lists a made-up firm nowhere", async () => {
    for (const id of ["commons", "poker", "maybe", "nowhere"])
      expect((await page(OWNER, { about: ABOUT, on: true }, id)).statusCode, id).toBe(404);
    await page(OWNER, { about: ABOUT, on: true });
    await page(OWNER, { about: ABOUT, on: true }, "ravelstone");
    expect((await seen("ravelstone")).json().page.demo).toBe(true);
    const list = (await go("GET", "/office/pages")).json().pages.map((x: any) => x.id);
    expect(list).toEqual(["harbour"]);
  });

  it("keeps what's typed to plain words and real addresses", async () => {
    const bad = async (b: object) => (await page(OWNER, b)).json().message;
    expect(await bad({ website: "javascript:alert(1)" })).toMatch(/website/);
    expect(await bad({ phone: "call me" })).toMatch(/phone/);
    expect(await bad({ email: "nope" })).toMatch(/email/);
    const r = await page(OWNER, {
      about: `<b>${ABOUT}</b>`,
      places: ["NS", "XX", "BC"],
      services: ["Group benefits", "group benefits", "HSA"],
      website: "harbour.example.com",
      phone: "902-555-0148",
      email: "hello@harbour.example.com",
      on: true,
    });
    expect(r.statusCode).toBe(200);
    expect((await seen()).json().page).toMatchObject({
      about: `b${ABOUT}/b`,
      places: ["British Columbia", "Nova Scotia"],
      services: ["Group benefits", "HSA"],
      website: "https://harbour.example.com/",
      phone: "902-555-0148",
    });
  });

  describe("the people on it", () => {
    const me = (who: any, on: boolean) => go("POST", "/floors/harbour/page/me", who, { on });
    const names = async () => (await seen()).json().page.people.map((x: any) => x.name);
    beforeEach(async () => void (await page(OWNER, { about: ABOUT, on: true })));

    it("put themselves there, and take themselves off", async () => {
      expect(await names()).toEqual([]);
      expect((await me(ANA, true)).json()).toEqual({ ok: true, me: true });
      expect((await me(OWNER, true)).statusCode).toBe(200);
      expect((await names()).sort()).toEqual(["Ana Roy", "Dana Whitlock"]);
      const shown = (await seen()).json().page.people[0];
      expect(Object.keys(shown).sort()).toEqual([
        "avatar",
        "designations",
        "link",
        "name",
        "title",
      ]);
      await me(ANA, false);
      expect(await names()).toEqual(["Dana Whitlock"]);
    });

    it("work there: not a stranger, not someone still waiting, not a guest", async () => {
      expect((await me({ id: "stranger" }, true)).statusCode).toBe(404);
      expect((await me({ id: "ana", guest: true }, true)).statusCode).toBe(404);
      people({ ana: { ...confirmed, status: "requested" } });
      expect((await me(ANA, true)).statusCode).toBe(404);
    });

    it("come off when they leave, and aren't put back by being confirmed again", async () => {
      await me(ANA, true);
      expect(await names()).toEqual(["Ana Roy"]);
      people({});
      expect(await names()).toEqual([]);
      people({ ana: { ...confirmed, at: at("2999-01-01") } });
      expect(await names()).toEqual([]);
    });

    it("an owner's edit can't add anyone", async () => {
      await page(OWNER, { people: { ana: at("2026-12-10") } });
      expect(await names()).toEqual([]);
    });

    it("are nobody at all until the policy says so", async () => {
      await me(ANA, true);
      process.env.FLOOR_PAGE_PEOPLE = "";
      expect(await names()).toEqual([]);
      expect((await me(OWNER, true)).statusCode).toBe(404);
      expect((await me(ANA, false)).statusCode).toBe(200);
    });
  });
});
