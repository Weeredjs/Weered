import { describe, it, expect } from "vitest";
import { aboutTheTrade, cleanDeck, mixWire, wireItems, WIRE_FEEDS } from "../../src/lib/officeWire";

// The wire (2026-11-30): trade press headlines on the office's landing floor.
const feed = (source: string) => WIRE_FEEDS.find((f) => f.source === source)!;
const NOW = Date.parse("2026-11-30T15:00:00Z");

describe("the office wire", () => {
  it("reads a publisher's Atom feed: headline, deck, picture, its own link", () => {
    const xml = `<feed><entry>
      <title type="text">Ontario WSIB&#8217;s tech investment raises claims concerns</title>
      <updated>2026-11-30T12:11:14Z</updated>
      <link rel="alternate" href="https://www.insurancebusinessmag.com/ca/news/breaking-news/wsib-599267.aspx" />
      <content type="html">&lt;p&gt;WSIB commits $328 million to AI platforms&lt;/p&gt;&lt;img src="https://cdn-res.keymedia.com/cms/images/us/023/0321.png" alt="" /&gt;</content>
    </entry></feed>`;
    const [s] = wireItems(xml, feed("Insurance Business Canada"), NOW);
    expect(s.title).toBe("Ontario WSIB’s tech investment raises claims concerns");
    expect(s.url).toBe(
      "https://www.insurancebusinessmag.com/ca/news/breaking-news/wsib-599267.aspx",
    );
    expect(s.source).toBe("Insurance Business Canada");
    expect(s.desk).toBe("insurance");
    expect(s.snippet).toBe("WSIB commits $328 million to AI platforms");
    expect(s.image).toBe("https://cdn-res.keymedia.com/cms/images/us/023/0321.png");
  });

  it("drops a story linked anywhere but the publisher's own site", () => {
    const xml = `<rss><channel>
      <item><title>Elsewhere</title><link>https://evil.example/insurancebusinessmag.com/x</link>
        <pubDate>Mon, 30 Nov 2026 10:00:00 +0000</pubDate></item>
      <item><title>Ours</title><link>https://www.insurancebusinessmag.com/ca/news/ours/</link>
        <pubDate>Mon, 30 Nov 2026 09:00:00 +0000</pubDate></item>
    </channel></rss>`;
    expect(wireItems(xml, feed("Insurance Business Canada"), NOW).map((i) => i.title)).toEqual([
      "Ours",
    ]);
  });

  it("leaves out a publisher's holiday card", () => {
    const xml = `<rss><channel>
      <item><title>Happy holidays from Insurance Business Canada to our readers</title><link>https://www.insurancebusinessmag.com/ca/a/</link>
        <pubDate>Mon, 30 Nov 2026 10:00:00 +0000</pubDate></item>
      <item><title>Holiday pressure exposes gaps in financial wellness support</title><link>https://www.insurancebusinessmag.com/ca/b/</link>
        <pubDate>Mon, 30 Nov 2026 09:00:00 +0000</pubDate></item>
    </channel></rss>`;
    expect(wireItems(xml, feed("Insurance Business Canada"), NOW).map((i) => i.title)).toEqual([
      "Holiday pressure exposes gaps in financial wellness support",
    ]);
  });

  it("shows no deck where the feed's description is page markup", () => {
    const xml = `<rss><channel><item><title>InfoPensions, issue 35</title>
      <link>https://www.osfi-bsif.gc.ca/en/infopensions-issue-35</link>
      <description>&lt;!-- THEME DEBUG --&gt; &lt;span&gt;someone@osfi-bsif.gc.ca&lt;/span&gt;</description>
      <pubDate>Fri, 27 Nov 2026 15:00:00 +0000</pubDate></item></channel></rss>`;
    const [s] = wireItems(xml, feed("OSFI"), NOW);
    expect(s.title).toBe("InfoPensions, issue 35");
    expect(s.snippet).toBe("");
  });

  it("keeps the newest few of a source, and nothing stale or from the future", () => {
    const item = (n: number, date: string) =>
      `<item><title>Story ${n}</title><link>https://www.insurancebusinessmag.com/ca/s/${n}/</link>` +
      `<pubDate>${date}</pubDate></item>`;
    const days = Array.from({ length: 12 }, (_, i) =>
      item(i, new Date(NOW - i * 24 * 3600_000).toUTCString()),
    );
    const xml = `<rss><channel>${days.join("")}${item(98, "Mon, 01 Jun 2026 10:00:00 +0000")}${item(
      99,
      "Tue, 01 Dec 2026 23:00:00 +0000",
    )}</channel></rss>`;
    const got = wireItems(xml, feed("Insurance Business Canada"), NOW);
    expect(got).toHaveLength(8);
    expect(got[0].title).toBe("Story 0");
    expect(got.some((i) => i.title === "Story 98" || i.title === "Story 99")).toBe(false);
  });

  it("cuts a deck to a line and leaves out the feed's own furniture", () => {
    expect(cleanDeck("A short deck.")).toBe("A short deck.");
    expect(cleanDeck("It&#8217;s time... Read more » The post X appeared first on Y.")).toBe(
      "It’s time",
    );
    expect(cleanDeck('<p>One line.</p><img src="https://x/y.png" alt="" /')).toBe("One line.");
    expect(cleanDeck("Write to pat@example.com for more")).toBe("");
    const long = cleanDeck(`${"word ".repeat(80)}end`);
    expect(long.length).toBeLessThanOrEqual(180);
    expect(long.endsWith("…")).toBe(true);
  });

  it("takes only the trade's stories from a general feed", () => {
    expect(aboutTheTrade("Why Sun Life's advisors are incorporating group benefits", "")).toBe(
      true,
    );
    expect(aboutTheTrade("Ontario DB plans hit record 129% solvency", "Pension liabilities")).toBe(
      true,
    );
    expect(aboutTheTrade("Chinese chip stocks surge on Beijing support pledge", "")).toBe(false);
    expect(aboutTheTrade("Benefitting from the rally", "Premium brands lead")).toBe(false);
    const item = (n: number, title: string) =>
      `<entry><title>${title}</title><updated>2026-11-30T1${n}:00:00Z</updated>` +
      `<link rel="alternate" href="https://www.wealthprofessional.ca/news/${n}" /></entry>`;
    const xml = `<feed>${item(1, "Markets close higher")}${item(
      2,
      "Insurers brace for pharmacare",
    )}</feed>`;
    expect(wireItems(xml, feed("Wealth Professional"), NOW).map((i) => i.title)).toEqual([
      "Insurers brace for pharmacare",
    ]);
  });

  it("lets no source run more than two in a row while another has a story", () => {
    const item = (source: string, n: number, hour: number) => ({
      title: `${source} ${n}`,
      url: `https://x/${source}/${n}`,
      date: `2026-11-30T${String(hour).padStart(2, "0")}:00:00.000Z`,
      source,
      desk: "regulators" as const,
      snippet: "",
    });
    const osfi = [15, 14, 13, 12].map((h, k) => item("OSFI", k, h));
    const other = [item("HR", 0, 9), item("IBC", 0, 8)];
    expect(mixWire([osfi, other]).map((i) => i.title)).toEqual([
      "OSFI 0",
      "OSFI 1",
      "HR 0",
      "OSFI 2",
      "OSFI 3",
      "IBC 0",
    ]);
    // With nobody else to show, the run simply continues.
    expect(mixWire([osfi]).map((i) => i.title)).toEqual(["OSFI 0", "OSFI 1", "OSFI 2", "OSFI 3"]);
  });

  it("mixes the sources newest first, one headline once", () => {
    const a = { title: "Same story", url: "https://a/1", date: "2026-11-30T10:00:00.000Z" };
    const b = { title: "same story", url: "https://b/1", date: "2026-11-30T09:00:00.000Z" };
    const c = { title: "Another", url: "https://b/2", date: "2026-11-30T11:00:00.000Z" };
    const base = { source: "S", desk: "benefits" as const, snippet: "" };
    const mixed = mixWire([
      [{ ...base, ...a }],
      [
        { ...base, ...b },
        { ...base, ...c },
      ],
    ]);
    expect(mixed.map((i) => i.url)).toEqual(["https://b/2", "https://a/1"]);
  });
});
