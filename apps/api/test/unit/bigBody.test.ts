import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Fastify from "fastify";
import { readFileSync, readdirSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { FILE_OVER, looksLikeFile, takesFile } from "../../src/lib/bigBody";
import { allowEmptyJsonBody } from "../../src/lib/emptyJson";
import { registerWriteBudget } from "../../src/lib/writeBudget";

// The routes that take a picture or a file (hardening 2026-12-31).
const MB = 1024 * 1024;
const picture = (bytes: number) => ({ image: "data:image/png;base64," + "A".repeat(bytes) });
const list = (bytes: number) => "[" + "[],".repeat(Math.floor(bytes / 3) - 1) + "[]]";

let reached = 0;

/** The API's own way in: its JSON reader, its allowance, a picture route and a
 *  plain one, on a port of its own. */
async function start() {
  const app = Fastify({ logger: false });
  allowEmptyJsonBody(app);
  registerWriteBudget(app, (key) => (key === "me" ? "me" : null));
  const me = (req: any) => req.headers.authorization === "Bearer me";
  app.post("/picture", { ...takesFile(3 * MB, me) }, async (req: any) => {
    reached++;
    return { ok: true, length: req.body.image?.length };
  });
  app.post("/words", async (req: any) => ({ ok: true, n: req.body.length }));
  await app.listen({ port: 0, host: "127.0.0.1" });
  return { app, port: (app.server.address() as AddressInfo).port };
}
let app: Awaited<ReturnType<typeof start>>["app"];
let port = 0;
beforeAll(async () => {
  ({ app, port } = await start());
}, 30_000);
afterAll(() => app.close());

/**
 * Send a request's headers and the first few characters of its body, and never
 * the rest. An answer to that was decided before the body was read.
 */
function begin(path: string, headers: Record<string, string>, to = port) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: to,
        path,
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
      },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => {
          resolve({ status: res.statusCode || 0, body: JSON.parse(text) });
          req.destroy();
        });
      },
    );
    req.on("error", reject);
    req.write('{"image":"');
  });
}

const send = (path: string, payload: string | object, who = "Bearer me") =>
  app.inject({
    method: "POST",
    url: path,
    headers: { "content-type": "application/json", authorization: who },
    payload,
  });

describe("a route that takes a picture", () => {
  const long = { "content-length": String(2 * MB) };

  it("asks who is sending before any of it is read", async () => {
    // With a length stated or without one (Node then sends it in pieces).
    for (const headers of [long, {}])
      expect(await begin("/picture", headers)).toEqual({
        status: 401,
        body: { ok: false, error: "unauthorized" },
      });
    expect(reached).toBe(0);
  });

  it("wants the length first, whoever is sending", async () => {
    const r = await begin("/picture", { authorization: "Bearer me" });
    expect(r.status).toBe(411);
    expect(r.body.error).toBe("length_required");
    expect(reached).toBe(0);
  });

  it("takes a picture up to its own limit, and nothing over it", async () => {
    const ok = await send("/picture", picture(2 * MB));
    expect(ok.statusCode).toBe(200);
    expect(ok.json().length).toBeGreaterThan(2 * MB);
    expect((await send("/picture", picture(4 * MB))).statusCode).toBe(413);
  });

  it("takes nothing else of that size", async () => {
    const before = reached;
    const r = await send("/picture", list(2 * MB));
    expect(r.statusCode).toBe(400);
    expect(r.json().message).toBe("not_a_file");
    expect(reached).toBe(before);
  });

  it("can name its own reason for turning a stranger away", async () => {
    const { preParsing } = takesFile(MB, () => null, "sign_in");
    const said: any[] = [];
    const reply: any = { code: (n: number) => ({ send: (b: any) => said.push(n, b) }) };
    await preParsing({ headers: {} } as any, reply);
    expect(said).toEqual([401, { ok: false, error: "sign_in" }]);
  });
});

describe("every other route", () => {
  it("still reads a long list, up to its megabyte", async () => {
    const r = await send("/words", list(FILE_OVER - 10));
    expect(r.statusCode).toBe(200);
    expect(r.json().n).toBeGreaterThan(300_000);
    expect((await send("/words", list(2 * MB))).statusCode).toBe(413);
  });

  it("counts a body with no length stated before it is read", async () => {
    // Nobody signed in gets eight megabytes, and each of these counts as one.
    // None is ever finished, so only a refusal can answer: the first eight wait.
    const fresh = await start();
    const waiting = Array.from({ length: 8 }, () =>
      begin("/words", {}, fresh.port).catch(() => null),
    );
    await new Promise((r) => setTimeout(r, 300));
    expect((await begin("/words", {}, fresh.port)).status).toBe(429);
    fresh.app.server.closeAllConnections();
    expect(await Promise.all(waiting)).toEqual(Array(8).fill(null));
    await fresh.app.close();
  });
});

describe("a file's shape", () => {
  it("is one long string with a few words beside it", () => {
    const beside = {
      ...picture(100_000),
      name: "Q3 renewal, final [v2] {draft}, 2026",
      roomId: "r1",
    };
    expect(looksLikeFile(JSON.stringify(beside))).toBe(true);
    expect(looksLikeFile(JSON.stringify({ data: "A".repeat(100_000), name: "a.pdf" }))).toBe(true);
  });

  it("isn't a list, an object or a nest, however they are written", () => {
    expect(looksLikeFile(list(100_000))).toBe(false);
    expect(looksLikeFile("[" + "0,".repeat(50_000) + "0]")).toBe(false);
    expect(looksLikeFile("[".repeat(50_000))).toBe(false);
    expect(looksLikeFile('{"a":'.repeat(50_000))).toBe(false);
    expect(looksLikeFile(JSON.stringify({ ...picture(9), tags: Array(2_000).fill("x") }))).toBe(
      false,
    );
  });
});

it("every route that takes more than a megabyte goes by takesFile", () => {
  const dir = join(__dirname, "..", "..", "src", "routes");
  const own: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".ts")))
    for (const [, limit] of readFileSync(join(dir, name), "utf8").matchAll(
      /bodyLimit: *([^,}\n]+)/g,
    ))
      own.push(`${name}: ${limit.trim()}`);
  // The appeal letter's own, smaller limit. A larger one belongs in takesFile.
  expect(own).toEqual(["officeAppeal.ts: 64 * 1024"]);
});

it("every route that reads a picture out of its body takes more than a megabyte", () => {
  // Three did not, so a phone's photo was refused before the route ran.
  const dir = join(__dirname, "..", "..", "src", "routes");
  const short: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    const text = readFileSync(join(dir, name), "utf8");
    const reads = text.includes(";base64,(.+)$/");
    if (reads && !text.includes("takesFile(")) short.push(name);
  }
  expect(short).toEqual([]);
});
