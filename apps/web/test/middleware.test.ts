import { describe, it, expect, vi, beforeAll } from "vitest";
import { NextRequest } from "next/server";

// A lobby's own domain serves that lobby and its rooms; sign-in and the rest of
// Weered are on weered.ca (red team 2026-11-01, finding 4). The API's
// /domains/resolve is stubbed: club.example.com is lobby "club", joe.weered.ca
// is the place "u-joe", and a flaky.* host gets the API failing.
beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const host = new URL(url).searchParams.get("host");
    if (host?.startsWith("flaky.")) return new Response("{}", { status: 502 });
    const lobbyId =
      host === "club.example.com" ? "club" : host === "joe.weered.ca" ? "u-joe" : null;
    return new Response(JSON.stringify(lobbyId ? { ok: true, lobbyId } : { ok: false }), {
      status: lobbyId ? 200 : 404,
    });
  });
});

async function visit(url: string) {
  const { middleware } = await import("../middleware");
  const u = new URL(url);
  const res = await middleware(new NextRequest(url, { headers: { host: u.host } }));
  return {
    status: res.status,
    to: res.headers.get("location"),
    next: res.headers.get("x-middleware-next") === "1",
    rewrite: res.headers.get("x-middleware-rewrite"),
    robots: res.headers.get("x-robots-tag"),
  };
}

describe("hosts in the web middleware", () => {
  it("leaves Weered's own hosts alone", async () => {
    expect((await visit("https://weered.ca/home")).next).toBe(true);
    expect((await visit("https://weered.ca/login?next=/lobby/club")).next).toBe(true);
  });

  it("opens a lobby's own domain on its lobby, and serves that lobby and rooms", async () => {
    expect(await visit("https://club.example.com/")).toMatchObject({
      status: 307,
      to: "https://club.example.com/lobby/club",
    });
    expect((await visit("https://club.example.com/lobby/club")).next).toBe(true);
    expect((await visit("https://club.example.com/room/abc123")).next).toBe(true);
  });

  it("sends sign-in to weered.ca wearing the lobby's brand, and everything else there", async () => {
    expect((await visit("https://club.example.com/login?next=/lobby/club")).to).toBe(
      "https://weered.ca/login?next=%2Flobby%2Fclub&lobby=club",
    );
    expect((await visit("https://club.example.com/login")).to).toBe(
      "https://weered.ca/login?lobby=club&next=%2Flobby%2Fclub",
    );
    expect((await visit("https://club.example.com/lobby/someone-else")).to).toBe(
      "https://weered.ca/lobby/someone-else",
    );
    expect((await visit("https://club.example.com/dm")).to).toBe("https://weered.ca/dm");
  });

  it("sends a name that isn't live to weered.ca", async () => {
    expect((await visit("https://pending.example.org/")).to).toBe("https://weered.ca/");
  });

  it("keeps a place's subdomain as Weered's own beyond its root", async () => {
    expect((await visit("https://joe.weered.ca/")).to).toBe("https://joe.weered.ca/lobby/u-joe");
    expect((await visit("https://joe.weered.ca/home")).next).toBe(true);
  });

  it("sends a <label>.weered.ca that is nobody's place to weered.ca, on any path", async () => {
    expect((await visit("https://nobody.weered.ca/")).to).toBe("https://weered.ca/");
    expect((await visit("https://nobody.weered.ca/home")).to).toBe("https://weered.ca/home");
    expect((await visit("https://nobody.weered.ca/login?next=/dm")).to).toBe(
      "https://weered.ca/login?next=/dm",
    );
  });

  it("lets a place fall through while the API can't answer, but never a club's domain", async () => {
    expect((await visit("https://flaky.weered.ca/home")).next).toBe(true);
    expect((await visit("https://flaky.example.com/")).to).toBe("https://weered.ca/");
  });

  it("gives a place's sign-in its brand, on its own subdomain", async () => {
    expect((await visit("https://joe.weered.ca/login")).to).toBe(
      "https://joe.weered.ca/login?lobby=u-joe&next=%2Flobby%2Fu-joe",
    );
    expect((await visit("https://joe.weered.ca/login?lobby=u-joe")).next).toBe(true);
  });
});

// One office: the old Weered room for it leads there from every address of ours.
// Until 2026-12-28 two of them still opened the room.
describe("the old office room", () => {
  it("goes to the host pass on the address it was asked for at", async () => {
    for (const host of [
      "office.eastcoastemployeebenefits.com",
      "weered.ca",
      "joe.weered.ca",
      "replyall.group",
    ])
      for (const room of ["mtg-eceb-office", "mtg-eceb-foyer", "mtg-eceb"])
        expect(await visit(`https://${host}/room/${room}`), `${host} ${room}`).toMatchObject({
          status: 307,
          to: `https://${host}/api/office/host-pass`,
        });
  });

  it("leaves every other room where it is", async () => {
    expect((await visit("https://weered.ca/room/mtg-abc123")).next).toBe(true);
    expect((await visit("https://joe.weered.ca/room/abc123")).next).toBe(true);
    expect((await visit("https://replyall.group/room/my-abc123")).to).toBe(
      "https://replyall.group/login?next=%2Froom%2Fmy-abc123",
    );
  });
});

// The app has no server actions, so a request that names one is a scanner
// (about 200 a week in the error log, hardening pass 2026-11-12).
describe("a request for a server action", () => {
  it("is told there's nothing here, on any host, before anything else runs", async () => {
    const { middleware } = await import("../middleware");
    for (const url of ["https://weered.ca/", "https://club.example.com/lobby/club"]) {
      const res = await middleware(
        new NextRequest(url, {
          method: "POST",
          headers: { host: new URL(url).host, "next-action": "x" },
        }),
      );
      expect(res.status).toBe(404);
      expect(res.headers.get("x-middleware-next")).toBeNull();
    }
  });

  it('and the app still has none: nothing under app, components or lib says "use server"', async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name.startsWith(".next")) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (
          /\.(ts|tsx)$/.test(name) &&
          /^\s*["']use server["']/m.test(readFileSync(p, "utf8"))
        )
          found.push(p);
      }
    };
    for (const d of ["app", "components", "lib"]) walk(join(__dirname, "..", d));
    // If one is ever added, middleware.ts must stop refusing Next-Action first.
    expect(found).toEqual([]);
  });

  it("and none of its own routes takes a body, so little of one is kept", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/^route\.tsx?$/.test(name)) routes.push(p);
      }
    };
    walk(join(__dirname, "..", "app"));
    expect(routes.length).toBeGreaterThan(5);
    // If one ever does, next.config.js has to let that much through first: past
    // its limit a body arrives cut short, with nothing said to the route.
    const takesOne = /export (?:async )?(?:function|const) (?:POST|PUT|PATCH|DELETE)\b/;
    expect(routes.filter((p) => takesOne.test(readFileSync(p, "utf8")))).toEqual([]);
    const { experimental } = (await import("../next.config.js" as string)).default;
    expect(experimental.middlewareClientMaxBodySize).toBe("64kb");
  });

  it("opens Reply All on the Commons, and a firm's subdomain on its floor there", async () => {
    // Someone not signed in gets the front page (app/net/home); a member the Commons.
    expect((await visit("https://replyall.group/")).rewrite).toBe("http://replyall.group/net/home");
    const { middleware } = await import("../middleware");
    const member = await middleware(
      new NextRequest("https://replyall.group/", {
        headers: { host: "replyall.group", cookie: "weered_token=x" },
      }),
    );
    expect(member.headers.get("location")).toBe("https://replyall.group/lobby/commons");
    // A firm's booking page keeps its short address.
    expect((await visit("https://northwind.replyall.group/book")).to).toBe(
      "https://replyall.group/lobby/northwind/book",
    );
    expect(await visit("https://www.replyall.group/lobby/ravelstone?x=1")).toMatchObject({
      status: 308,
      to: "https://replyall.group/lobby/ravelstone?x=1",
    });
    expect(await visit("https://ravelstone.replyall.group/anything")).toMatchObject({
      status: 307,
      to: "https://replyall.group/lobby/ravelstone",
    });
    // Accounts only: no session, the sign-in door from the server; a floor's
    // booking page stays open.
    expect(await visit("https://replyall.group/lobby/commons")).toMatchObject({
      status: 307,
      to: "https://replyall.group/login?next=%2Flobby%2Fcommons",
    });
    expect((await visit("https://replyall.group/room/abc123")).to).toBe(
      "https://replyall.group/login?next=%2Froom%2Fabc123",
    );
    expect((await visit("https://replyall.group/lobby/northwind/book")).next).toBe(true);
    const { middleware: mw } = await import("../middleware");
    const signedIn = await mw(
      new NextRequest("https://replyall.group/lobby/commons", {
        headers: { host: "replyall.group", cookie: "weered_token=x" },
      }),
    );
    expect(signedIn.headers.get("x-middleware-next")).toBe("1");
    // Never the ECEB Review Room's door, which stays on the ECEB host.
    expect((await visit("https://replyall.group/home")).to).toBe("https://replyall.group/");
  });

  it("opens a firm's public page at its own address, and its floor for someone signed in", async () => {
    const { middleware } = await import("../middleware");
    const signedIn = async (url: string) =>
      (
        await middleware(
          new NextRequest(url, { headers: { host: new URL(url).host, cookie: "weered_token=x" } }),
        )
      ).headers.get("location");
    const door = "https://replyall.group/firms/ravelstone?door=1";
    expect((await visit("https://ravelstone.replyall.group/")).to).toBe(door);
    expect((await visit(door)).rewrite).toBe("http://replyall.group/net/firms/ravelstone?door=1");
    expect(await signedIn(door)).toBe("https://replyall.group/lobby/ravelstone");
    // Asked for by its own name, the page is the page, signed in or not.
    expect(await signedIn("https://replyall.group/firms/ravelstone")).toBeNull();
    // Nowhere but on Reply All.
    expect((await visit("https://weered.ca/net/firms/ravel-stone")).to).toBe(
      "https://replyall.group/firms/ravel-stone",
    );
  });

  it("answers Reply All's robots.txt and sitemap with its own, and leaves others' alone", async () => {
    expect((await visit("https://replyall.group/robots.txt")).rewrite).toBe(
      "http://replyall.group/replyall-robots",
    );
    expect((await visit("https://replyall.group/sitemap.xml")).rewrite).toBe(
      "http://replyall.group/replyall-sitemap",
    );
    expect((await visit("https://ravelstone.replyall.group/robots.txt")).rewrite).toBe(
      "http://ravelstone.replyall.group/replyall-robots?firm=1",
    );
    expect((await visit("https://weered.ca/robots.txt")).next).toBe(true);
  });

  it("keeps Weered's own pages off Reply All, and everything private out of search", async () => {
    // No session: no such page, whatever Google once picked up.
    for (const p of ["/forum", "/lobby", "/about/lobby/dnd", "/media-policy"])
      expect(await visit(`https://replyall.group${p}`), p).toMatchObject({
        rewrite: "http://replyall.group/net/none",
        robots: "noindex",
      });
    expect(await visit("https://replyall.group/home")).toMatchObject({
      status: 307,
      to: "https://replyall.group/",
      robots: "noindex",
    });
    expect((await visit("https://replyall.group/lobby/anime")).robots).toBe("noindex");
    expect((await visit("https://replyall.group/login")).robots).toBe("noindex");
    for (const p of ["/", "/about", "/tools/hsa", "/firms/ravelstone"])
      expect((await visit(`https://replyall.group${p}`)).robots, p).toBeNull();
    // The second pass a rewritten page gets in production, under its inner path.
    for (const p of ["/net/home", "/net/about", "/net/tools/hsa", "/net/firms/ravelstone"])
      expect((await visit(`http://replyall.group${p}`)).robots, p).toBeNull();
    // Weered keeps them, and says nothing about them.
    expect(await visit("https://weered.ca/forum")).toMatchObject({ next: true, robots: null });
  });

  it("opens the Commons' forum for a member who asks for Weered's, and the Team tab for a crew", async () => {
    const { middleware } = await import("../middleware");
    const member = (path: string) =>
      middleware(
        new NextRequest(`https://replyall.group${path}`, {
          headers: { host: "replyall.group", cookie: "weered_token=x" },
        }),
      );
    expect((await member("/forum")).headers.get("location")).toBe(
      "https://replyall.group/lobby/commons?view=feed",
    );
    // Weered's Town Square is no page of Reply All's, signed in or not.
    expect((await member("/lobby")).headers.get("location")).toBe(
      "https://replyall.group/lobby/commons",
    );
    // A post's own page (it moves to its floor) and a floor's reports open.
    for (const p of ["/forum/abc", "/forum/mod-queue?lobbyId=commons"])
      expect((await member(p)).headers.get("x-middleware-next"), p).toBe("1");
    const team = "https://replyall.group/lobby/commons?dock=crew";
    expect((await member("/crew/abc")).headers.get("location")).toBe(team);
    // With no session the Commons asks for one, and remembers the tab.
    expect((await visit("https://replyall.group/crew/abc")).to).toBe(team);
    expect((await visit(team)).to).toBe(
      "https://replyall.group/login?next=%2Flobby%2Fcommons%3Fdock%3Dcrew",
    );
    expect((await visit("https://weered.ca/crew/abc")).next).toBe(true);
  });

  it("gives Reply All its own icon", async () => {
    for (const h of ["replyall.group", "ravelstone.replyall.group"])
      expect((await visit(`https://${h}/favicon.ico`)).rewrite).toBe(
        `http://${h}/brand/replyall/favicon.ico`,
      );
    expect((await visit("https://replyall.group/favicon.ico")).robots).toBeNull();
    expect((await visit("https://weered.ca/favicon.ico")).next).toBe(true);
    expect((await visit("https://club.example.com/favicon.ico")).next).toBe(true);
  });

  it("serves Reply All's own pages on the office's hosts, and leaves Weered's alone", async () => {
    expect((await visit("https://replyall.group/terms")).rewrite).toBe(
      "http://replyall.group/net/terms",
    );
    // ECEB's door never shows on Reply All's name.
    expect(await visit("https://replyall.group/foyer")).toMatchObject({
      status: 307,
      to: "https://replyall.group/",
    });
    // ...but Google and LinkedIn sign-in land on /foyer/welcome, which hands the
    // session to the page (12-06: it was sent to "/" and they came back signed out).
    const w = await visit("https://replyall.group/foyer/welcome?user=%7B%7D&to=%2Flobby%2Fcommons");
    expect(w.status).not.toBe(307);
    // The floor setup guide the welcome email links to, open to anyone.
    expect((await visit("https://replyall.group/help/floor")).rewrite).toBe(
      "http://replyall.group/net/help/floor",
    );
    for (const t of ["renewal", "quote", "appeal", "paycheque", "hsa"])
      expect((await visit(`https://replyall.group/tools/${t}`)).rewrite).toBe(
        `http://replyall.group/net/tools/${t}`,
      );
    expect((await visit("https://office.eastcoastemployeebenefits.com/privacy")).rewrite).toBe(
      "http://office.eastcoastemployeebenefits.com/net/privacy",
    );
    expect((await visit("https://weered.ca/terms")).next).toBe(true);
    expect(await visit("https://weered.ca/net/features")).toMatchObject({
      status: 308,
      to: "https://replyall.group/features",
    });
  });
});
