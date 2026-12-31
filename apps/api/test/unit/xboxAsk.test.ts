import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

// xbl.io gives our plan 150 requests an hour. Asking about everyone every
// minute ran out ten minutes before each hour with three people linked:
// statuses blanked, and linking an account said the gamertag didn't exist
// (2026-12-29). So: two a minute, each in turn, and no answer is not "offline".
const h = vi.hoisted(() => ({
  asked: [] as string[],
  answer: (_path: string): { status: number; body?: unknown } => ({ status: 200, body: {} }),
  people: [] as any[],
  saved: [] as { id: string; livePresence: any }[],
}));

vi.mock("https", () => ({
  default: {
    get: (opts: any, cb: (res: any) => void) => {
      h.asked.push(opts.path);
      const { status, body } = h.answer(opts.path);
      const req: any = new EventEmitter();
      req.setTimeout = () => req;
      req.destroy = () => {};
      queueMicrotask(() => {
        if (status === 0) return req.emit("error", new Error("no line"));
        const res: any = new EventEmitter();
        res.statusCode = status;
        cb(res);
        if (body !== undefined) res.emit("data", Buffer.from(JSON.stringify(body)));
        res.emit("end");
      });
      return req;
    },
  },
}));
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: async () => h.people,
      update: async ({ where, data }: any) => {
        h.saved.push({ id: where.id, livePresence: data.livePresence });
      },
    },
  },
}));
vi.mock("../../src/lib/roomState", () => ({ rooms: new Map(), broadcast: () => {} }));

const person = (n: number, minutesAgo = 1) => ({
  id: `u${n}`,
  steamId: null,
  twitchLogin: null,
  xboxXuid: `x${n}`,
  presenceCheckedAt: new Date(Date.now() - minutesAgo * 60_000),
});
const playing = {
  state: "Online",
  devices: [{ titles: [{ name: "Halo", placement: "Full", state: "Active" }] }],
};

describe("asking Xbox", () => {
  let p: typeof import("../../src/lib/presence");
  beforeEach(async () => {
    vi.resetModules();
    process.env.OPENXBL_API_KEY = "test";
    p = await import("../../src/lib/presence");
    h.asked = [];
    h.saved = [];
    h.people = [person(1), person(2), person(3)];
    h.answer = () => ({ status: 200, body: playing });
  });

  it("stays well inside the hour's allowance, whoever is linked", async () => {
    h.people = Array.from({ length: 40 }, (_, i) => person(i));
    for (let minute = 0; minute < 60; minute++) await p.runPresencePoll();
    expect(h.asked.length).toBeLessThanOrEqual(120);
    expect(new Set(h.asked).size).toBe(40);
  });

  it("gives each person a turn", async () => {
    await p.runPresencePoll();
    await p.runPresencePoll();
    await p.runPresencePoll();
    const turns = h.asked.map((path) => path.split("/")[3]);
    expect(turns).toEqual(["x1", "x2", "x3", "x1", "x2", "x3"]);
  });

  it("keeps what it last saw when Xbox doesn't answer", async () => {
    for (const status of [429, 0, 503]) {
      h.answer = () => ({ status });
      await p.runPresencePoll();
    }
    expect(h.saved).toEqual([]);
  });

  it("stops saying it once it is too old to say", async () => {
    h.people = [person(1, 30)];
    h.answer = () => ({ status: 503 });
    await p.runPresencePoll();
    expect(h.saved).toEqual([{ id: "u1", livePresence: null }]);
  });

  it("saves what Xbox says, playing or not", async () => {
    h.answer = (path) =>
      path.includes("x1")
        ? { status: 200, body: playing }
        : { status: 200, body: { state: "Offline" } };
    await p.runPresencePoll();
    expect(h.saved.find((s) => s.id === "u1")?.livePresence.activity).toBe("Playing Halo");
    expect(h.saved.find((s) => s.id === "u2")?.livePresence).toBeNull();
  });

  it("tells a busy Xbox from a gamertag nobody has", async () => {
    h.answer = () => ({ status: 200, body: { people: [] } });
    expect(await p.resolveXboxGamertag("Nobody")).toBeNull();
    h.answer = () => ({ status: 200, body: { people: [{ xuid: "9", gamertag: "Some One" }] } });
    expect(await p.resolveXboxGamertag("Some One")).toEqual({ xuid: "9", gamertag: "Some One" });
    h.answer = () => ({ status: 429 });
    expect(await p.resolveXboxGamertag("Some One")).toBe("busy");
  });
});
