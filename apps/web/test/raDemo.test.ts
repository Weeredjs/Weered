// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// The filming demo (lib/raDemo.ts): made-up people drawn into the founder's
// browser only, after ?demo=on; ?demo=show labels them; nobody else ever sees
// them.
const FOUNDER = "c611a14eda6d2f39a5408fa79";
const presence = {
  ok: true,
  count: 1,
  users: [{ id: "real-1", name: "Real Person", roomId: "JX56wz" }],
};

async function load(user: string | null, query = "") {
  vi.resetModules();
  localStorage.clear();
  if (user) localStorage.setItem("weered_user", JSON.stringify({ id: user, name: "X" }));
  history.replaceState(null, "", "/lobby/commons" + query);
  window.fetch = vi.fn(async () => new Response(JSON.stringify(presence), { status: 200 })) as any;
  const m = await import("../lib/raDemo");
  m.installRaDemo();
  return m;
}
const read = async (path: string) =>
  (await (await window.fetch("https://api.weered.ca" + path)).json()) as any;

describe("the filming demo", () => {
  beforeEach(() => localStorage.clear());

  it("draws the Commons' people and the guest for the founder after ?demo=on", async () => {
    const m = await load(FOUNDER, "?demo=on");
    expect(m.demoOn()).toBe(true);
    expect(location.search).toBe("");
    const j = await read("/lobbies/commons/presence");
    expect(j.users.map((u: any) => u.name)).toContain("Priya Raman");
    expect(j.users.filter((u: any) => String(u.id).startsWith("demo-"))).toHaveLength(6);
    expect(j.count).toBe(7);
    const card = await read("/office/card/demo-priya");
    expect(card.card.title).toBe("Senior Account Executive");
    expect(card.card.avatar).toMatch(/\/ra-demo\/priya-raman\.svg$/);
  });

  it("labels them after ?demo=show", async () => {
    await load(FOUNDER, "?demo=show");
    const card = await read("/office/card/demo-priya");
    expect(card.card.name).toBe("Priya Raman · Demo");
    expect(card.card.title).toBe("Senior Account Executive");
    expect(card.card.avatar).toMatch(/priya-raman-demo\.svg$/);
    expect(card.pro.bio).toMatch(/Not a real member/);
  });

  it("never shows for anyone else, even with the switch set", async () => {
    const m = await load("someone-else", "?demo=on");
    localStorage.setItem("ra:demo", "1");
    expect(m.demoOn()).toBe(false);
    const j = await read("/lobbies/commons/presence");
    expect(j.users).toHaveLength(1);
  });

  it("ends on ?demo=off and when signed out", async () => {
    let m = await load(FOUNDER, "?demo=on");
    localStorage.removeItem("weered_user");
    expect(m.demoOn()).toBe(false);
    m = await load(FOUNDER, "?demo=off");
    expect(m.demoOn()).toBe(false);
  });

  it("adds the guest to the office's live list", async () => {
    const m = await load(FOUNDER, "?demo=on");
    const out = m.withDemoRooms({ "my-26ed1eb3d731": [{ id: FOUNDER, name: "Robin" }] } as any);
    expect(out["my-26ed1eb3d731"].map((u: any) => u.name)).toEqual(["Robin", "Tom Brennick"]);
    expect(m.withDemoRooms({ other: [] } as any)).toEqual({ other: [] });
  });
});
