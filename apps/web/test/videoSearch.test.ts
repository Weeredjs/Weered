import { afterEach, expect, it, vi } from "vitest";
import { searchVideos } from "../lib/videoSearch";

const answers = (status: number, body: object) =>
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));
afterEach(() => vi.unstubAllGlobals());

it("gives what was found, or says there was nothing", async () => {
  const song = { videoId: "v1", title: "Lofi" };
  answers(200, { results: [song] });
  expect(await searchVideos("lofi")).toEqual({ results: [song], say: "" });
  answers(200, { results: [] });
  expect((await searchVideos("zzz")).say).toBe('Nothing found for "zzz".');
});

it("says why it can't search, and that a link still works", async () => {
  const say = async (status: number, error?: string) => {
    answers(status, { results: [], error });
    return (await searchVideos("lofi")).say;
  };
  expect(await say(503, "used_up")).toMatch(/used up for today. Paste a YouTube link/);
  expect(await say(401, "sign_in")).toMatch(/for members. Paste/);
  expect(await say(429, "rate_limited")).toMatch(/a minute/);
  expect(await say(503, "search_unavailable")).toMatch(/isn't answering. Paste/);
  vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
  expect((await searchVideos("lofi")).say).toMatch(/isn't answering/);
});
