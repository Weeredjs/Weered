import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import { broadcast, MOST_BEHIND, send, sendRaw } from "../../src/lib/roomState";
import { livePrices, onBinance, symbolSubscribers } from "../../src/lib/binanceFeed";

// A page that has stopped keeping up is let go; everyone else hears as before.
const page = (waiting: number, readyState = 1) => ({
  readyState,
  bufferedAmount: waiting,
  send: vi.fn(),
  terminate: vi.fn(),
});

describe("what a page is sent", () => {
  it("reaches one that keeps up, and ends one that is far behind", () => {
    const [near, far, gone] = [page(0), page(MOST_BEHIND + 1), page(MOST_BEHIND + 1, 3)];
    const room: any = { roomId: "r", sockets: new Set([far, gone, near]) };
    broadcast(room, { type: "chat:message", body: "hello" });
    expect(near.send).toHaveBeenCalledTimes(1);
    expect(near.terminate).not.toHaveBeenCalled();
    expect(far.send).not.toHaveBeenCalled();
    expect(far.terminate).toHaveBeenCalledTimes(1);
    expect(gone.terminate).not.toHaveBeenCalled();
    send(far as any, { type: "pong" });
    sendRaw(far as any, "{}");
    expect(far.send).not.toHaveBeenCalled();
  });

  it("carries a big message to a page that has nothing waiting", () => {
    const near = page(0);
    send(near as any, { type: "room:joined", body: "x".repeat(2 * MOST_BEHIND) });
    expect(near.send).toHaveBeenCalledTimes(1);
  });
});

describe("a real connection that stops reading", () => {
  let server: WebSocketServer;
  beforeEach(
    () =>
      new Promise<void>((up) => {
        server = new WebSocketServer({ host: "127.0.0.1", port: 0 }, up);
      }),
  );
  afterEach(() => new Promise<void>((done) => void server.close(() => done())));

  it("is ended before much piles up, and the other one isn't", async () => {
    const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const join = async () => {
      const [[at], client] = await Promise.all([
        new Promise<[WebSocket]>((r) => server.once("connection", (ws) => r([ws]))),
        new Promise<WebSocket>((r) => {
          const c = new WebSocket(url);
          c.on("error", () => {});
          c.once("open", () => r(c));
        }),
      ]);
      return { at, client };
    };
    const stuck = await join();
    const fine = await join();
    let heard = 0;
    fine.client.on("message", () => heard++);
    (stuck.client as any)._socket.pause();

    const room: any = { roomId: "r", sockets: new Set([stuck.at, fine.at]) };
    const body = "x".repeat(64 * 1024);
    let most = 0;
    let sent = 0;
    // The system's own buffers take the first few megabytes.
    while (stuck.at.readyState === 1 && sent < 1000) {
      broadcast(room, { type: "chat:message", body });
      sent++;
      most = Math.max(most, stuck.at.bufferedAmount);
      await new Promise((r) => setImmediate(r));
    }
    expect(stuck.at.readyState).not.toBe(1);
    expect(most).toBeLessThan(MOST_BEHIND + 4 * body.length);
    await vi.waitFor(() => expect(heard).toBe(sent));
    expect(fine.at.readyState).toBe(1);
    fine.client.close();
    stuck.client.terminate();
  });
});

describe("the live prices", () => {
  const trade = (p: number) => ({ e: "trade", p: String(p), q: "1", T: p });
  const told = (sock: ReturnType<typeof page>) =>
    sock.send.mock.calls.map(([raw]) => JSON.parse(raw)).map((m) => m.price ?? m.close);
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    symbolSubscribers.clear();
  });

  it("go out a few times a second however often a coin trades, the newest each time", () => {
    const [a, b] = [page(0), page(0)];
    symbolSubscribers.set("btcusdt", new Set([a, b]) as any);
    for (let p = 1; p <= 100; p++) onBinance("btcusdt", trade(p));
    expect(told(a)).toEqual([1]);
    expect(livePrices.get("btcusdt")?.price).toBe(100);
    vi.advanceTimersByTime(250);
    expect(told(a)).toEqual([1, 100]);
    expect(told(b)).toEqual([1, 100]);
    // Quiet since: nothing is said twice, and the next trade goes straight out.
    vi.advanceTimersByTime(1000);
    onBinance("btcusdt", trade(101));
    expect(told(a)).toEqual([1, 100, 101]);
  });

  it("keep each coin's own pace, and cost nothing with nobody watching", () => {
    const a = page(0);
    symbolSubscribers.set("btcusdt", new Set([a]) as any);
    onBinance("btcusdt", trade(5));
    onBinance("ethusdt", trade(7));
    expect(told(a)).toEqual([5]);
    expect(livePrices.get("ethusdt")?.price).toBe(7);
    symbolSubscribers.set("ethusdt", new Set([a]) as any);
    onBinance("ethusdt", trade(8));
    expect(told(a)).toEqual([5, 8]);
  });

  it("carry a minute's candle whole, in both the shapes a page reads", () => {
    const a = page(0);
    const k = { t: 60_000, o: "1", h: "4", l: "0.5", c: "3", v: "9", x: true };
    onBinance("btcusdt", { e: "kline", k });
    symbolSubscribers.set("btcusdt", new Set([a]) as any);
    onBinance("btcusdt", { e: "kline", k });
    const [raw] = a.send.mock.calls.map(([r]) => JSON.parse(r));
    const candle = { symbol: "BTCUSDT", time: 60, open: 1, high: 4, low: 0.5, close: 3, volume: 9 };
    expect(raw).toMatchObject({ type: "trading:kline", closed: true, ...candle });
    expect(raw.payload).toMatchObject(candle);
  });
});
