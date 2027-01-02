import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

// A room's video search. The day's searches are the whole site's, about a
// hundred of them, so each member has a share and the page is told when they're
// gone: it said "No results found" for the rest of the day.
const google = vi.hoisted(() => ({ asked: [] as string[], answer: {} as any }));
vi.mock("../../src/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: async (url: string) => {
    google.asked.push(new URL(url).searchParams.get("q")!);
    return { json: async () => google.answer };
  },
}));
import youtubeRoutes from "../../src/routes/youtube";

let app: any;
let who: object | null;
const search = async (q: string) => {
  const r = await app.inject({ method: "GET", url: `/youtube/search?q=${encodeURIComponent(q)}` });
  return [r.statusCode, r.json().error ?? r.json().results.map((x: any) => x.videoId)];
};
beforeEach(async () => {
  vi.stubEnv("YOUTUBE_API_KEY", "k");
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T07:59:00Z") }); // 23:59 there
  google.asked = [];
  google.answer = { items: [{ id: { videoId: "v1" }, snippet: { title: "Lofi" } }] };
  who = { id: "ann" };
  app = Fastify();
  await app.register(youtubeRoutes, { authFromHeader: () => who });
});
afterEach(async () => {
  await app.close();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("GET /youtube/search", () => {
  it("is a member's, and the same words cost one search", async () => {
    expect(await search("Lofi")).toEqual([200, ["v1"]]);
    expect(await search("lofi ")).toEqual([200, ["v1"]]);
    expect(google.asked).toEqual(["lofi"]);
    for (const other of [null, { id: "g", guest: true }]) {
      who = other;
      expect(await search("lofi")).toEqual([401, "sign_in"]);
    }
  });

  it("leaves some of the day for everyone else", async () => {
    for (let i = 0; i < 25; i++) expect((await search(`song ${i}`))[0]).toBe(200);
    expect(await search("one more")).toEqual([503, "used_up"]);
    expect(await search("song 3")).toEqual([200, ["v1"]]); // already found
    who = { id: "bob" };
    expect((await search("one more"))[0]).toBe(200);
    who = { id: "ann" };
    vi.setSystemTime(new Date("2027-01-02T08:01:00Z")); // the next day there
    expect((await search("a new day"))[0]).toBe(200);
  });

  it("says the day's are gone, and doesn't ask again until they're back", async () => {
    google.answer = { error: { message: "x", errors: [{ reason: "quotaExceeded" }] } };
    expect(await search("one")).toEqual([503, "used_up"]);
    who = { id: "bob" };
    expect(await search("two")).toEqual([503, "used_up"]);
    expect(google.asked).toEqual(["one"]);
    vi.setSystemTime(new Date("2027-01-02T08:01:00Z"));
    google.answer = { items: [] };
    expect(await search("three")).toEqual([200, []]);
  });

  it("says when it isn't answering, or isn't set up", async () => {
    google.answer = { error: { message: "x", errors: [{ reason: "backendError" }] } };
    expect(await search("one")).toEqual([503, "search_unavailable"]);
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect(await search("two")).toEqual([503, "search_unavailable"]);
  });
});
