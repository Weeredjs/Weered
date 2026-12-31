import { beforeEach, describe, expect, it, vi } from "vitest";

// The pirate community's weekly recap is written from the week's own numbers.
// A week with none has no story, so there is nothing to ask for.
const week = vi.hoisted(() => ({ lfg: [] as any[] }));
vi.mock("../../src/lib/prisma", () => {
  const none = { findMany: async () => [] };
  return {
    prisma: {
      windroseBounty: none,
      crew: none,
      communityServer: none,
      lfgPost: { findMany: async () => week.lfg },
    },
  };
});
import windroseRoutes from "../../src/routes/windrose";
import { buildTestApp } from "../helpers/buildTestApp";

let asked: any[] = [];
const recap = async () => {
  const create = async (q: any) => {
    asked.push(q);
    return { content: [{ type: "text", text: "Calm seas, one flag up." }] };
  };
  const opts = { isAIAvailable: () => true, getAI: async () => ({ messages: { create } }) };
  const app = await buildTestApp((a) => windroseRoutes(a, opts as any));
  const res = await app.inject("/windrose/captains-log");
  await app.close();
  return res.json();
};

beforeEach(() => {
  asked = [];
  week.lfg = [];
});

describe("the weekly recap", () => {
  it("has nothing to say about an empty week, and asks nobody", async () => {
    expect(await recap()).toEqual({ ok: false, error: "quiet_week", summary: null });
    expect(asked).toHaveLength(0);
  });

  it("is written once something happened", async () => {
    week.lfg = [{ gameMode: "co-op", region: "NA", createdAt: new Date() }];
    const r = await recap();
    expect(r).toMatchObject({
      ok: true,
      summary: "Calm seas, one flag up.",
      stats: { lfgPosts: 1 },
    });
    expect(asked).toHaveLength(1);
    // Its limit is all for the recap, none of it for thinking.
    expect(asked[0]).toMatchObject({ max_tokens: 500, thinking: { type: "disabled" } });
  });
});
