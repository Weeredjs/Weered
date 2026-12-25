import { readFileSync } from "node:fs";
import { writeJsonFile } from "./jsonStore";
import { log, swallow } from "./logger";

/**
 * What the AI may cost in a day, in dollars (James 2026-12-23: $5).
 *
 * The other limits count uses, per account and for the site (lib/aiBudget.ts),
 * and a use can cost a tenth of a cent or twenty cents; enough accounts made by
 * hand could run up a bill inside every one of them. This is the ceiling over
 * all of it. Every request to the model goes through meteredFetch, below the
 * SDK, so its retries count too. The most a request could cost is held before
 * it is sent, and what it did cost replaces that when the answer comes, so
 * requests sent together can't pass the ceiling between them.
 *
 * The day is UTC, as for the counts. It is kept in a file: a restart starts the
 * counts again, never this.
 */

/** Who the money is for: the builder, the rest of Weered, or Reply All. */
export type AiUse = "build" | "weered" | "ra";

/** The day's ceiling in dollars, for everything together. */
export function aiCap(): number {
  const n = Number(process.env.AI_DAILY_USD || 5);
  return Number.isFinite(n) && n >= 0 ? n : 5;
}

/** How much of it Weered may use: two fifths, and its builder three quarters of
 *  that. Reply All may use all there is, and always has the other three fifths
 *  (James 2026-12-23: Fathom and Mate are the real use, asked by people at
 *  work; the Operator mostly gets people playing with him). */
const SHARE = { build: 0.3, allWeered: 0.4 };

/** Less than this left is none: the most an ordinary answer could cost. */
const SMALLEST = 0.06;

type Price = { in: number; out: number; read: number };
/** Dollars per million tokens (platform.claude.com pricing, read 2026-12-23).
 *  Writing to the cache is 1.25 times the input price, 2 for the hour-long one. */
const PRICES: [RegExp, Price][] = [
  [/^claude-opus-5-[56]/, { in: 4, out: 20, read: 0.2 }],
  [/^claude-sonnet-5-[56]/, { in: 2, out: 10, read: 0.1 }],
  [/^claude-haiku-5-5/, { in: 0.1, out: 0.5, read: 0.01 }],
  [/^claude-haiku-4-5/, { in: 1, out: 5, read: 0.1 }],
];
/** A Haiku 5.5 prompt over 100,000 tokens costs five times as much, all of it. */
const LONG_PROMPT = 100_000;
/** A model that isn't in the list, priced above any that is sold: a change of
 *  model in the environment is never counted for less than it costs. */
const UNKNOWN: Price = { in: 15, out: 75, read: 1.5 };

function priceOf(model: string, promptTokens: number): Price {
  const p = PRICES.find(([rx]) => rx.test(model))?.[1] || UNKNOWN;
  return /^claude-haiku-5-5/.test(model) && promptTokens > LONG_PROMPT
    ? { in: p.in * 5, out: p.out * 5, read: p.read * 5 }
    : p;
}

/** What an answer cost, from the usage it came with. */
export function costOf(model: string, usage: any): number {
  const n = (x: unknown) => Math.max(0, Number(x) || 0);
  const wrote = n(usage?.cache_creation_input_tokens);
  const hour = Math.min(wrote, n(usage?.cache_creation?.ephemeral_1h_input_tokens));
  const read = n(usage?.cache_read_input_tokens);
  const p = priceOf(model, n(usage?.input_tokens) + wrote + read);
  return (
    (n(usage?.input_tokens) * p.in +
      (wrote - hour) * p.in * 1.25 +
      hour * p.in * 2 +
      read * p.read +
      n(usage?.output_tokens) * p.out) /
    1e6
  );
}

/** The most a request could cost: a token is never less than a byte, and the
 *  answer never longer than it asks for. */
export function mostItCouldCost(body: string): number {
  const bytes = Buffer.byteLength(body);
  let req: any = {};
  try {
    req = JSON.parse(body);
  } catch (e) {
    swallow(e);
  }
  const p = priceOf(String(req?.model || ""), bytes);
  const wrote = !body.includes('"cache_control"') ? 1 : body.includes('"ttl":"1h"') ? 2 : 1.25;
  return (bytes * p.in * wrote + (Number(req?.max_tokens) || 0) * p.out) / 1e6;
}

type Day = Record<AiUse, number> & { calls: number; told: string[] };
const FILE = () => process.env.AI_SPEND_FILE || "/opt/weered/ai-spend.json";
const KEEP_DAYS = 90;
const today = () => new Date().toISOString().slice(0, 10);
const newDay = (): Day => ({ build: 0, weered: 0, ra: 0, calls: 0, told: [] });

let days: Record<string, Day> | null = null;
function read(): Record<string, Day> {
  if (days) return days;
  days = {};
  try {
    const kept = JSON.parse(readFileSync(FILE(), "utf8"))?.days;
    for (const [d, v] of Object.entries<any>(kept || {}))
      days[d] = {
        build: Number(v?.build) || 0,
        weered: Number(v?.weered) || 0,
        ra: Number(v?.ra) || 0,
        calls: Number(v?.calls) || 0,
        told: Array.isArray(v?.told) ? v.told.map(String) : [],
      };
  } catch (e: any) {
    if (e?.code !== "ENOENT") log.error("[ai] the spending file can't be read", e);
  }
  return days;
}
/** For tests: as after a restart. */
export function forgetAiSpend() {
  days = null;
}

function dayOf(d: string): Day {
  return (read()[d] ||= newDay());
}

let couldSave = true;
/** What is held is written down as spent: a crash in the middle of an answer
 *  leaves it counted, not forgotten. */
function save() {
  const all = read();
  const days = Object.keys(all).sort((a, b) => a.localeCompare(b));
  for (const d of days.slice(0, -KEEP_DAYS)) delete all[d];
  try {
    writeJsonFile(FILE(), { days: all });
    couldSave = true;
  } catch (e) {
    if (couldSave) log.error("[ai] the spending file can't be written", e);
    couldSave = false;
  }
}

/** Dollars `use` may still spend today. */
export function aiLeft(use: AiUse): number {
  const d = dayOf(today());
  const cap = aiCap();
  const weered = d.build + d.weered;
  const left = [cap - weered - d.ra];
  if (use !== "ra") left.push(cap * SHARE.allWeered - weered);
  if (use === "build") left.push(cap * SHARE.build - d.build);
  return Math.max(0, Math.min(...left));
}

/** The day's money for `use` is gone: it rests until tomorrow. */
export const aiSpent = (use: AiUse): boolean => aiLeft(use) < SMALLEST;

/** Today for Ops: spent so far, by whom, and the ceiling. */
export function aiToday() {
  const d = dayOf(today());
  const cents = (n: number) => Math.round(n * 100) / 100;
  return {
    cap: aiCap(),
    spent: cents(d.build + d.weered + d.ra),
    build: cents(d.build),
    weered: cents(d.weered),
    ra: cents(d.ra),
    calls: d.calls,
  };
}

let mail: (subject: string, body: string) => Promise<void> = async () => {};
/** How James is told (lib/pressure.ts sends it). */
export function tellAiSpendTo(to: typeof mail) {
  mail = to;
}

const NAMES: Record<AiUse, string> = {
  build: "Weered's AI builder",
  weered: "Weered's AI",
  ra: "Reply All's AI",
};
/** Someone was turned away for want of money. One mail a day for each, kept
 *  with the day so a restart doesn't send it again. */
export function tellSpent(use: AiUse): void {
  const d = dayOf(today());
  const all = aiCap() - (d.build + d.weered + d.ra) < SMALLEST;
  const what = all ? "all" : use;
  if (d.told.includes(what) || d.told.includes("all")) return;
  d.told.push(what);
  save();
  const t = aiToday();
  const usd = (n: number) => `$${n.toFixed(2)}`;
  void mail(
    all
      ? `The AI has spent its ${usd(t.cap)} for today`
      : `${NAMES[use]} has used its share for today`,
    `Spent today: ${usd(t.spent)} of ${usd(t.cap)}, on ${t.calls} answers. ` +
      `Builder ${usd(t.build)}, the rest of Weered ${usd(t.weered)}, Reply All ${usd(t.ra)}. ` +
      (all
        ? "All of it is resting until midnight UTC (8 in the evening, Atlantic; 9 in summer)."
        : "It is resting until midnight UTC (8 in the evening, Atlantic; 9 in summer). The rest still answers.") +
      " A normal day is well under a dollar, so have a look at who is using it.",
  ).catch(swallow);
}

/** Never reached the model, so never billed. One that timed out may be. */
const NEVER_SENT = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

const refusal = () =>
  new Response(
    JSON.stringify({
      type: "error",
      error: { type: "day_spent", message: "The day's AI money is spent." },
    }),
    // The header stops the SDK trying it again.
    { status: 429, headers: { "content-type": "application/json", "x-should-retry": "false" } },
  );

/** The one way out to the model: fetch, with its cost counted against `use`. */
export function meteredFetch(use: AiUse, send: typeof fetch = fetch): typeof fetch {
  return async (url, init) => {
    const body = typeof init?.body === "string" ? init.body : "";
    const most = mostItCouldCost(body);
    if (most > aiLeft(use)) {
      if (aiSpent(use)) tellSpent(use);
      return refusal();
    }
    // The day it was asked, however long the answer takes.
    const d = dayOf(today());
    d[use] += most;
    d.calls++;
    save();
    const settle = (cost: number) => {
      d[use] = Math.max(0, d[use] - most + cost);
      save();
    };
    let res: Response;
    let text: string;
    try {
      res = await send(url, init);
      text = await res.text();
    } catch (e: any) {
      const code = String(e?.cause?.code || e?.code || "");
      settle(NEVER_SENT.has(code) ? 0 : most);
      throw e;
    }
    // A request that failed is not billed.
    let cost = res.ok ? most : 0;
    if (res.ok) {
      try {
        const j = JSON.parse(text);
        if (j?.usage) {
          cost = costOf(String(j.model || ""), j.usage);
          log.info(
            `[ai] ${use} ${j.model} in=${j.usage.input_tokens ?? 0} ` +
              `wrote=${j.usage.cache_creation_input_tokens ?? 0} ` +
              `read=${j.usage.cache_read_input_tokens ?? 0} out=${j.usage.output_tokens ?? 0} ` +
              `$${cost.toFixed(4)}`,
          );
        }
      } catch (e) {
        swallow(e); // not one we can price: it counts for the most it could be
      }
    }
    settle(cost);
    const headers = new Headers(res.headers);
    headers.delete("content-encoding");
    headers.delete("content-length");
    return new Response(text, { status: res.status, statusText: res.statusText, headers });
  };
}
