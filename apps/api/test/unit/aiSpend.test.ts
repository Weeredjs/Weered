import { createServer, type Server } from "node:http";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The day's ceiling on what the AI costs (lib/aiSpend.ts), with the real SDK
// talking to a stand-in on this machine: nothing here reaches the model.
vi.mock("../../src/lib/siteConfig", () => ({ getAllSiteConfig: async () => ({}) }));
import { getAI, restingLine } from "../../src/lib/ai";
import {
  aiLeft,
  aiSpent,
  aiToday,
  costOf,
  forgetAiSpend,
  mostItCouldCost,
  tellAiSpendTo,
} from "../../src/lib/aiSpend";
import { runBuilder } from "../../src/lib/buildAi";

let server: Server;
let asked: any[] = [];
/** What the stand-in does with a request; by default, the dearest answer it could give. */
type Answer = { status?: number; usage?: any; wait?: number; hang?: boolean; raw?: string };
let answer: (req: any) => Answer = () => ({});
const dearest = (req: any) => ({ input_tokens: 2000, output_tokens: req.max_tokens });
let dir = "";
const mails: string[] = [];
const file = () => join(dir, "ai-spend.json");

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const q = JSON.parse(body);
      asked.push(q);
      const a = answer(q);
      if (a.hang) return;
      setTimeout(() => {
        res.writeHead(a.status || 200, { "content-type": "application/json" });
        res.end(
          a.raw ??
            JSON.stringify(
              a.status
                ? { type: "error", error: { type: "api_error", message: "no" } }
                : {
                    id: "m",
                    type: "message",
                    role: "assistant",
                    model: q.model,
                    content: [{ type: "text", text: "Yes." }],
                    stop_reason: "end_turn",
                    usage: a.usage || dearest(q),
                  },
            ),
        );
      }, a.wait || 0);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as any).port}`);
  tellAiSpendTo(async (subject) => void mails.push(subject));
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ai-spend-"));
  vi.stubEnv("AI_SPEND_FILE", file());
  vi.stubEnv("AI_DAILY_USD", "5");
  forgetAiSpend();
  asked = [];
  mails.length = 0;
  answer = () => ({});
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const SONNET = "claude-sonnet-5-5";
const HAIKU = "claude-haiku-4-5-20251001";
const ask = (ai: any, model: string, max_tokens: number, opts: any = {}) =>
  ai.messages.create(
    { model, max_tokens, messages: [{ role: "user", content: "hi" }] },
    { timeout: 5000, ...opts },
  );
/** Six calls of about 20 cents: the SDK won't ask for a longer answer in one go. */
const spendSome = async (n = 6) => {
  for (let i = 0; i < n; i++) await ask(await getAI("ra"), SONNET, 20_000);
};
/** What the stand-in would have billed for everything it answered. */
const billed = () => asked.reduce((n, q) => n + costOf(q.model, dearest(q)), 0);

describe("what a call costs", () => {
  it("is priced by model, with the cache's own prices", () => {
    const m = 1_000_000;
    expect(costOf(SONNET, { input_tokens: m, output_tokens: m })).toBeCloseTo(12);
    expect(costOf("claude-opus-5-5", { input_tokens: m, output_tokens: m })).toBeCloseTo(24);
    expect(costOf(HAIKU, { input_tokens: m, output_tokens: m })).toBeCloseTo(6);
    expect(costOf(SONNET, { cache_read_input_tokens: m })).toBeCloseTo(0.1);
    expect(costOf(SONNET, { cache_creation_input_tokens: m })).toBeCloseTo(2.5);
    const hour = { cache_creation: { ephemeral_1h_input_tokens: m } };
    expect(costOf(SONNET, { cache_creation_input_tokens: m, ...hour })).toBeCloseTo(4);
    // Haiku 5.5 costs five times as much over 100,000 tokens, all of it.
    expect(costOf("claude-haiku-5-5", { input_tokens: 100_000 })).toBeCloseTo(0.01);
    expect(costOf("claude-haiku-5-5", { input_tokens: 200_000 })).toBeCloseTo(0.1);
  });

  it("a model nobody priced counts for more than any that's sold, never less", () => {
    const u = { input_tokens: 1000, output_tokens: 1000 };
    expect(costOf("claude-next", u)).toBeGreaterThan(costOf("claude-opus-5-5", u));
    expect(costOf("", undefined)).toBe(0);
  });

  it("the most it could cost covers a cached prompt and a full answer", () => {
    const system = "word ".repeat(3000);
    const req = (cached: boolean) =>
      JSON.stringify({
        model: SONNET,
        max_tokens: 3000,
        system: [
          { type: "text", text: system, ...(cached && { cache_control: { type: "ephemeral" } }) },
        ],
      });
    const real = costOf(SONNET, { cache_creation_input_tokens: 4000, output_tokens: 3000 });
    expect(mostItCouldCost(req(true))).toBeGreaterThan(real);
    expect(mostItCouldCost(req(true))).toBeGreaterThan(mostItCouldCost(req(false)));
  });
});

describe("the ceiling", () => {
  it("stops the builder, then all of Weered, and Reply All has the rest", async () => {
    const spend = async (use: any, model: string, max: number) => {
      for (let i = 0; i < 400; i++) {
        const ai = await getAI(use);
        if (!ai) return;
        await ask(ai, model, max).catch(() => {});
      }
      throw new Error("never stopped");
    };
    await spend("build", SONNET, 5000);
    expect(aiToday().build).toBeGreaterThan(1.4);
    expect(aiToday().build).toBeLessThanOrEqual(1.5);
    expect(await getAI("build")).toBeNull();

    await spend("weered", HAIKU, 8000);
    expect(aiToday().build + aiToday().weered).toBeLessThanOrEqual(2);
    expect(await getAI("weered")).toBeNull();
    expect(await getAI()).toBeNull();
    expect(aiLeft("ra")).toBeGreaterThanOrEqual(3);

    await spend("ra", SONNET, 5000);
    expect(await getAI("ra")).toBeNull();
    expect(billed()).toBeLessThanOrEqual(5);
    expect(billed()).toBeGreaterThan(4.8);
    // Told once for each, and not again.
    await getAI("ra");
    await getAI("build");
    expect(mails).toHaveLength(3);
    expect(mails[0]).toContain("builder");
    expect(mails[2]).toContain("$5.00");
  });

  it("Reply All may use all of it, and then nobody has any", async () => {
    for (let i = 0; i < 100; i++) {
      const ai = await getAI("ra");
      if (ai) await ask(ai, SONNET, 10_000).catch(() => {});
    }
    expect(aiToday().ra).toBeGreaterThan(4.8);
    expect(aiToday().ra).toBeLessThanOrEqual(5);
    expect(await getAI("weered")).toBeNull();
    expect(mails).toHaveLength(1);
  });

  it("holds when two hundred ask at once", async () => {
    answer = () => ({ wait: 40 });
    const ai = await getAI("build");
    const got = await Promise.allSettled(
      Array.from({ length: 200 }, () => ask(ai, SONNET, 16_000)),
    );
    const yes = got.filter((g) => g.status === "fulfilled").length;
    expect(yes).toBe(asked.length);
    expect(yes).toBeGreaterThan(5);
    expect(yes).toBeLessThan(12);
    expect(billed()).toBeLessThanOrEqual(1.5);
  });

  it("a build too big for what's left goes to the cheaper model", async () => {
    let ai = await getAI("build");
    for (let i = 0; i < 8; i++) await ask(ai, SONNET, 16_000);
    ai = await getAI("build");
    expect(ai).not.toBeNull();
    asked = [];
    vi.stubEnv("AI_BUILD_MODEL", SONNET);
    answer = (q) => ({ usage: { input_tokens: 10, output_tokens: 10 }, model: q.model }) as any;
    const tool = { name: "t", description: "", input_schema: {} };
    await runBuilder(ai, { kind: "x", system: "s", tool, user: "u", maxTokens: 21_000 });
    expect(asked.map((q) => q.model)).toEqual(["claude-haiku-5-5"]);
  });

  it("a refusal is not tried again and reaches nobody", async () => {
    vi.stubEnv("AI_DAILY_USD", "0.2");
    const ai = await getAI("ra");
    const t0 = Date.now();
    await expect(ask(ai, SONNET, 20_000)).rejects.toMatchObject({ status: 429 });
    expect(Date.now() - t0).toBeLessThan(400);
    expect(asked).toHaveLength(0);
    // The day isn't over for a smaller one, so nobody is written to.
    expect(mails).toHaveLength(0);
  });

  it("nought turns it all off, and nonsense is five", async () => {
    vi.stubEnv("AI_DAILY_USD", "0");
    expect(await getAI("ra")).toBeNull();
    vi.stubEnv("AI_DAILY_USD", "lots");
    expect(aiToday().cap).toBe(5);
  });
});

describe("what is counted", () => {
  it("the real cost, once the answer is in", async () => {
    answer = () => ({ usage: { input_tokens: 1000, output_tokens: 100 } });
    await ask(await getAI("weered"), HAIKU, 4000);
    expect(2 - aiLeft("weered")).toBeCloseTo(0.0015, 6);
    expect(aiToday().calls).toBe(1);
  });

  it("a call that timed out, for the most it could be, each time it was tried", async () => {
    answer = () => ({ hang: true });
    const ai = await getAI("ra");
    await expect(ask(ai, SONNET, 10_000, { timeout: 60, maxRetries: 1 })).rejects.toThrow();
    expect(asked).toHaveLength(2);
    expect(5 - aiLeft("ra")).toBeGreaterThan(0.2);
    expect(5 - aiLeft("ra")).toBeLessThan(0.21);
  });

  it("nothing for one that failed or never got there", async () => {
    answer = () => ({ status: 500 });
    await expect(ask(await getAI("ra"), SONNET, 10_000, { maxRetries: 0 })).rejects.toThrow();
    const was = process.env.ANTHROPIC_BASE_URL!;
    const shut = createServer();
    await new Promise<void>((ok) => shut.listen(0, "127.0.0.1", ok));
    vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(shut.address() as any).port}`);
    await new Promise((ok) => shut.close(ok));
    await expect(ask(await getAI("ra"), SONNET, 10_000, { maxRetries: 0 })).rejects.toThrow();
    vi.stubEnv("ANTHROPIC_BASE_URL", was);
    expect(aiLeft("ra")).toBeCloseTo(5, 9);
  });

  it("an answer that can't be read, for the most it could be", async () => {
    answer = () => ({ raw: "<html>" });
    await ask(await getAI("ra"), SONNET, 10_000, { maxRetries: 0 }).catch(() => {});
    expect(5 - aiLeft("ra")).toBeGreaterThan(0.1);
  });
});

describe("the account has no credit", () => {
  const refuse = (message: string) => () => ({
    status: 400,
    raw: JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }),
  });
  const broke = refuse("Your credit balance is too low to access the Anthropic API.");
  const later = () => vi.setSystemTime(Date.now() + 61_000);
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-05T12:00Z") }));

  it("rests everyone after a refusal, writes once, and tries again a minute on", async () => {
    answer = broke;
    await expect(ask(await getAI("ra"), HAIKU, 100)).rejects.toMatchObject({ status: 400 });
    expect(asked).toHaveLength(1);
    expect(await getAI("ra")).toBeNull();
    expect(await getAI("weered")).toBeNull();
    // Not "done for today": it's back as soon as there's credit.
    expect(restingLine("Fathom", "ra")).toBe("Fathom is resting right now. Try again later.");
    expect(aiToday()).toMatchObject({ noCredit: true, spent: 0 });

    later();
    await ask(await getAI("ra"), HAIKU, 100).catch(() => {});
    expect(asked).toHaveLength(2);
    expect(mails).toEqual(["The AI has run out of credit"]);
  });

  it("is back with the first answer", async () => {
    answer = broke;
    await ask(await getAI("ra"), HAIKU, 100).catch(() => {});
    later();
    answer = () => ({});
    await ask(await getAI("ra"), HAIKU, 100);
    expect(await getAI("weered")).not.toBeNull();
    expect(aiToday().noCredit).toBe(false);
  });

  it("isn't any other refusal", async () => {
    answer = refuse("max_tokens: Field required");
    await ask(await getAI("ra"), HAIKU, 100).catch(() => {});
    expect(await getAI("ra")).not.toBeNull();
    expect(mails).toHaveLength(0);
  });
});

it("nothing reaches the model but through the meter", () => {
  const src = join(__dirname, "../../src");
  const around = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .filter((f) =>
      /@anthropic-ai\/sdk|api\.anthropic\.com|ANTHROPIC_API_KEY\b(?!\.)/.test(
        readFileSync(join(src, f), "utf8").replace(/^\s*(\*|\/\/).*$/gm, ""),
      ),
    )
    .map((f) => f.replaceAll("\\", "/"));
  expect(around).toEqual(["lib/ai.ts"]);
});

describe("over a restart, and overnight", () => {
  it("the day's total stays, and so does a call cut off in the middle", async () => {
    await spendSome();
    const left = aiLeft("ra");
    expect(left).toBeLessThan(3.8);
    forgetAiSpend();
    expect(aiLeft("ra")).toBeCloseTo(left, 9);

    answer = () => ({ hang: true });
    const cut = ask(await getAI("ra"), SONNET, 20_000, { timeout: 5000, maxRetries: 0 });
    cut.catch(() => {});
    await vi.waitFor(() => expect(asked).toHaveLength(7));
    forgetAiSpend();
    expect(aiLeft("ra")).toBeLessThan(left - 0.19);
  });

  it("is told once a day even over a restart", async () => {
    vi.stubEnv("AI_DAILY_USD", "0.05");
    await getAI("weered");
    forgetAiSpend();
    await getAI("weered");
    expect(mails).toHaveLength(1);
  });

  it("starts again the next day, UTC, and keeps the day before", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-05T23:59:00Z") });
    await spendSome(24);
    expect(aiSpent("ra")).toBe(false);
    await ask(await getAI("ra"), SONNET, 5_000);
    expect(aiSpent("ra")).toBe(true);
    expect(restingLine("Fathom", "ra")).toBe("Fathom is done for today. Try again tomorrow.");
    vi.setSystemTime(new Date("2027-01-06T00:00:01Z"));
    expect(await getAI("ra")).not.toBeNull();
    expect(aiToday().spent).toBe(0);
    await ask(await getAI("ra"), HAIKU, 100);
    const kept = JSON.parse(readFileSync(file(), "utf8")).days;
    expect(Object.keys(kept)).toEqual(["2027-01-05", "2027-01-06"]);
    expect(kept["2027-01-05"].ra).toBeGreaterThan(4.8);
  });

  it("a file that can't be read is left alone, and the ceiling still holds", async () => {
    writeFileSync(file(), "{ half");
    forgetAiSpend();
    await spendSome();
    expect(aiLeft("ra")).toBeLessThan(3.8);
    expect(readFileSync(file(), "utf8")).toBe("{ half");
  });
});
