import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import { minorSocketErrors } from "../../src/lib/socketGate";

/**
 * A connection the socket library can't read is that connection's trouble,
 * never the server's (hardening 2026-12-22).
 */
let server: WebSocketServer | null = null;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

async function listen() {
  server = new WebSocketServer({ host: "127.0.0.1", port: 0, maxPayload: 1024 });
  server.on("connection", (ws) => {
    minorSocketErrors(ws);
    ws.on("message", () => ws.send("heard"));
  });
  await new Promise((r) => server!.once("listening", r));
  return { url: `ws://127.0.0.1:${(server!.address() as AddressInfo).port}` };
}

const opened = (url: string) =>
  new Promise<WebSocket>((resolve, reject) => {
    const c = new WebSocket(url);
    c.once("open", () => resolve(c));
    c.once("error", reject);
  });

describe("a frame the library refuses", () => {
  it("ends that connection and leaves the next one alone", async () => {
    const { url } = await listen();
    const bad = await opened(url);
    bad.on("error", () => {});
    const closed = new Promise<number>((r) => bad.once("close", (code) => r(code)));
    bad.send("x".repeat(5000));
    expect(await closed).toBe(1009);

    const good = await opened(url);
    const answer = new Promise<string>((r) => good.once("message", (m) => r(String(m))));
    good.send("hello");
    expect(await answer).toBe("heard");
    good.close();
  });

  it("has its listener before anything in the handler can turn the socket away", () => {
    const src = readFileSync("src/index.ts", "utf8");
    const at = src.indexOf('wss.on("connection"');
    const guard = src.indexOf("minorSocketErrors(ws)", at);
    const gate = src.indexOf("admitSocket(ws, req)", at);
    expect(at).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(at);
    expect(guard).toBeLessThan(gate);
  });
});
