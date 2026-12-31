import { describe, expect, it } from "vitest";
import { INDUSTRIES, industryOf } from "../../src/lib/industries";
import { wireItems } from "../../src/lib/officeWire";

// A floor for any trade (2026-12-06, "Get one"): each trade's wire reads only
// its publishers' own pages over https, its desk links are https, and only
// group benefits has Fathom or counts down to January 1.
describe("trades", () => {
  it("falls back to group benefits", () => {
    expect(industryOf("nonsense").id).toBe("benefits");
    expect(industryOf(undefined).id).toBe("benefits");
    expect(industryOf("law").label).toBe("Law");
  });

  it("keeps Fathom and January to group benefits", () => {
    for (const i of INDUSTRIES) {
      expect(i.fathom).toBe(i.id === "benefits");
      expect(!!i.january).toBe(i.id === "benefits");
    }
  });

  it("reads and links over https only", () => {
    for (const i of INDUSTRIES) {
      for (const f of i.feeds || []) {
        expect(f.url).toMatch(/^https:\/\//);
        expect(f.hosts.length).toBeGreaterThan(0);
      }
      for (const [, url] of i.links) expect(url).toMatch(/^https:\/\//);
    }
  });

  it("takes a general feed's stories only when they're about the trade", () => {
    const acct = industryOf("accounting");
    const feed = acct.feeds!.find((f) => f.trade)!;
    const at = new Date().toUTCString();
    const xml = `<rss><channel>
      <item><title>New HST rules for small business</title><link>https://${feed.hosts[0]}/a</link><pubDate>${at}</pubDate><description>x</description></item>
      <item><title>Hockey night recap</title><link>https://${feed.hosts[0]}/b</link><pubDate>${at}</pubDate><description>y</description></item>
    </channel></rss>`;
    const items = wireItems(xml, feed, Date.now(), acct.trade);
    expect(items.map((i) => i.title)).toEqual(["New HST rules for small business"]);
  });
});
