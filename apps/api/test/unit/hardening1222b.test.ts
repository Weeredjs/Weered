import http from "node:http";
import zlib from "node:zlib";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asResponse } from "../../src/lib/ssrfGuard";
import { fetchWithTimeout } from "../../src/lib/fetchWithTimeout";
import { pushKey } from "../../src/routes/notifications";

// What a stranger's server may answer, and what other services ask of us
// (hardening 2026-12-22).

/** A server that answers each path its own odd way. */
const server = http.createServer((req, res) => {
  const [, status, enc] = String(req.url).split("/");
  res.writeHead(Number(status), enc ? { "content-encoding": enc } : {});
  if (status === "200" && enc === "gzip") res.end(zlib.gzipSync("hello"));
  else if (status === "200" && enc === "br") res.end("not brotli at all");
  else res.end();
});
let port = 0;
const thrown: unknown[] = [];
const note = (e: unknown) => thrown.push(e);

beforeAll(async () => {
  process.on("uncaughtException", note);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  process.off("uncaughtException", note);
  await new Promise((r) => server.close(r));
});

function ask(path: string, method = "GET"): Promise<Response> {
  return new Promise((resolve, reject) => {
    http
      .request({ host: "127.0.0.1", port, path, method }, (res) => {
        try {
          resolve(asResponse(res, method));
        } catch (e) {
          reject(e);
        }
      })
      .on("error", reject)
      .end();
  });
}

describe("a reply from a stranger's server", () => {
  it("with no body is an empty reply, compressed or not", async () => {
    for (const [status, enc] of [
      [204, ""],
      [205, ""],
      [304, ""],
      [204, "gzip"],
      [205, "deflate"],
      [304, "br"],
    ] as const) {
      const r = await ask(`/${status}/${enc}`);
      expect(r.status, `${status} ${enc}`).toBe(status);
      expect(await r.text()).toBe("");
    }
    expect((await ask("/200/gzip", "HEAD")).status).toBe(200);
    // An unpacker with nothing to read used to fail a moment later, outside
    // any catch, and end the process.
    await new Promise((r) => setTimeout(r, 50));
    expect(thrown).toEqual([]);
  });

  it("still unpacks a real one, and a broken one fails for its reader only", async () => {
    expect(await (await ask("/200/gzip")).text()).toBe("hello");
    await expect((await ask("/200/br")).text()).rejects.toThrow();
    // Nobody reads this one.
    await ask("/200/br");
    await new Promise((r) => setTimeout(r, 50));
    expect(thrown).toEqual([]);
  });
});

describe("another service asking us to wait", () => {
  it("for longer than we'd wait is taken as its answer", async () => {
    const f = vi.fn(
      async () => new Response("later", { status: 429, headers: { "retry-after": "3600" } }),
    );
    vi.stubGlobal("fetch", f);
    try {
      const t = performance.now();
      const r = await fetchWithTimeout("https://example.com/", {}, 1000, { maxDelayMs: 200 });
      expect(r.status).toBe(429);
      expect(await r.text()).toBe("later");
      expect(f).toHaveBeenCalledTimes(1);
      expect(performance.now() - t).toBeLessThan(2000);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a browser's alert sign-up", () => {
  it("is kept however the page wrote its keys", () => {
    expect(pushKey("ab+/cd==", 100)).toBe("ab-_cd");
    expect(pushKey("ab-_cd", 100)).toBe("ab-_cd");
    expect(pushKey("", 100)).toBeNull();
    expect(pushKey("a b", 100)).toBeNull();
    expect(pushKey("a=b", 100)).toBeNull();
    expect(pushKey("a".repeat(101), 100)).toBeNull();
    expect(pushKey(7, 100)).toBeNull();
  });
});
