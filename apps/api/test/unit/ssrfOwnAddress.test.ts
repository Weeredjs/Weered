import { beforeAll, describe, expect, it } from "vitest";

// The box's own public address arrives on loopback, where the firewall lets
// it through to services hidden from the internet: only the web ports may be
// reached there, and a raw connection never (hardening 2026-12-11).
describe("the server's own address", () => {
  let g: typeof import("../../src/lib/ssrfGuard");
  beforeAll(async () => {
    process.env.SSRF_OWN_IPS = "203.0.113.7";
    g = await import("../../src/lib/ssrfGuard");
  });

  it("is reachable on the web ports, as the whole internet reaches it", async () => {
    await expect(g.assertSafeUrl("https://203.0.113.7/")).resolves.toBeTruthy();
    await expect(g.assertSafeUrl("http://203.0.113.7/")).resolves.toBeTruthy();
  });

  it("is refused on any other port", async () => {
    await expect(g.assertSafeUrl("http://203.0.113.7:3001/")).rejects.toThrow("private_host");
    await expect(g.assertSafeUrl("http://203.0.113.7:27298/")).rejects.toThrow("private_host");
  });

  it("is never dialled raw", async () => {
    await expect(g.resolveSafeHost("203.0.113.7")).rejects.toThrow("private_host");
  });
});
