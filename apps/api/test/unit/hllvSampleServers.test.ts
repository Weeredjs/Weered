import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Two communities show a sample game server until they link their own. The
// samples run on this machine and their links carry its public address, which
// the address guard refuses: from 2026-12-11 both cards read "unreachable" for
// 18 days. Those two ports go through, on the inside. Nothing else of ours does.
describe("our own sample game servers", () => {
  let m: typeof import("../../src/lib/hllvRcon");
  beforeAll(async () => {
    process.env.SSRF_OWN_IPS = "203.0.113.7";
    m = await import("../../src/lib/hllvRcon");
  });
  afterEach(() => vi.restoreAllMocks());

  const watchDial = () => vi.spyOn(m.HllvRcon, "dial").mockResolvedValue({} as any);

  it.each([27298, 27299])("are dialled on the inside (port %i)", async (port) => {
    const dial = watchDial();
    await m.HllvRcon.connect("203.0.113.7", port, "pw", 1234);
    expect(dial).toHaveBeenCalledWith("127.0.0.1", port, "pw", 1234);
  });

  it.each([
    ["another port of ours", "203.0.113.7", 27300],
    ["a site of ours", "203.0.113.7", 3001],
    ["the database", "203.0.113.7", 5432],
    ["this machine by its inside address", "127.0.0.1", 27299],
    ["this machine by its v6 inside address", "::1", 27298],
    ["the inside address dressed as v6", "::ffff:127.0.0.1", 27299],
    ["a neighbour on the private network", "10.0.0.4", 27298],
  ])("are all of ours a link can reach: %s is refused", async (_what, host, port) => {
    const dial = watchDial();
    await expect(m.HllvRcon.connect(host, port, "pw")).rejects.toMatchObject({
      code: "private_host",
    });
    expect(dial).not.toHaveBeenCalled();
  });

  it("change nothing for a unit's own server on the same port", async () => {
    const dial = watchDial();
    await m.HllvRcon.connect("198.51.100.20", 27299, "pw");
    expect(dial).toHaveBeenCalledWith("198.51.100.20", 27299, "pw", 8000);
  });
});
