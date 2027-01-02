import { describe, it, expect } from "vitest";
import { headline, readWikiLine } from "../../src/lib/wikiText";
import {
  joinEvents,
  orderEvents,
  pressStories,
  readDay,
  readFrontPage,
  weave,
  type WorldEvent,
} from "../../src/lib/worldNews";
import { choosePictures, leadPictures, readCredits } from "../../src/lib/wikiPictures";
import { headlineStories, mixHeadlines, sameEvent } from "../../src/lib/topHeadlines";

// The front page's world news.
const DAY = "2026-12-26T00:00:00.000Z";
const NOW = Date.parse("2026-12-26T22:00:00Z");

const PAGE = `{{Current events|year=2026|month=12|day=26|content=
<!-- All news items below this line -->
'''Armed conflicts and attacks'''
*[[Middle Eastern crisis (2023–present)|Middle Eastern crisis]]
**[[2026 Lebanon war]]
***An [[Israeli Air Force]] [[airstrike]] just south of [[Beirut]], [[Lebanon]], kills [[Hezbollah]]'s chief of staff. [https://www.reuters.com/a (Reuters)] [https://www.timesofisrael.com/b/ (''The Times of Israel'')]

'''Business and economy'''
*[[Airstrike|Shares]] of {{convert|9.02|m|ft}} <!-- hidden --> tall towers rise in [[Riyadh]]. It is the second rise in two days. [https://apnews.com/c (AP)]
*A line with no newspaper behind it.
}}`;

describe("the open press", () => {
  it("leaves out a feed's housekeeping, however it writes the title", () => {
    const item = (title: string, n: number) => ({
      title,
      url: `https://www.nasa.gov/${n}`,
      date: new Date(NOW - n * 60_000).toISOString(),
      source: "NASA",
      desk: "Space" as any,
      snippet: "",
    });
    const got = pressStories(
      [
        [
          item("APOD \u2013 2027 January 1: An Atlas of the Southern Summer Sky", 1),
          item("APOD: 2026 December 31 \u2013 A Year of Launches", 2),
          item("Podcast: a year in orbit", 3),
          item("Apollo's last photographs go on show", 4),
        ],
      ],
      NOW,
    );
    expect(got.map((s) => s.title)).toEqual(["Apollo's last photographs go on show"]);
  });
});

describe("reading Wikipedia's current events", () => {
  it("takes the sentence, its section, its matter and its newspapers", () => {
    const [war, shares, ...rest] = readDay(PAGE, DAY);
    expect(rest).toEqual([]);
    expect(war.title).toBe(
      "An Israeli Air Force airstrike just south of Beirut, Lebanon, kills Hezbollah's chief of staff",
    );
    expect(war.section).toBe("Conflict");
    expect(war.topic).toBe("2026 Lebanon war");
    expect(war.sources).toEqual([
      { name: "Reuters", url: "https://www.reuters.com/a" },
      { name: "The Times of Israel", url: "https://www.timesofisrael.com/b/" },
    ]);
    // People died: a picture of the war, or none, never a view of the town.
    expect(war.about).toEqual(["2026 Lebanon war", "Middle Eastern crisis (2023–present)"]);
    expect(shares.section).toBe("Business");
    expect(shares.title).toBe("Shares of 9.02 m tall towers rise in Riyadh");
    expect(shares.deck).toBe("It is the second rise in two days.");
    // A picture of Riyadh says something about it; one of "Airstrike" doesn't.
    expect(shares.about).toEqual(["Riyadh"]);
  });

  it("links only to https, and drops what isn't a sentence", () => {
    const l = readWikiLine(
      "A [[File:x.jpg|thumb]] [[A|b]] {{flagicon|CA}}c<ref>note</ref>. [javascript:alert(1) (X)] [http://plain.example (Y)]",
    );
    expect(l.cites).toEqual([]);
    expect(l.text).not.toMatch(/thumb|note|flagicon/);
  });

  it("reads a crafted line in no time", () => {
    const t = Date.now();
    for (const s of ["[[", "{{", "<ref", "[https://a ", "'''"]) readWikiLine(s.repeat(50_000));
    readDay(`*${"[[a|".repeat(100_000)}\n`.repeat(3), DAY);
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it("keeps an initial or a short title from ending the headline", () => {
    expect(
      headline("The body of Mr. J. Smith is found in St. Petersburg. Police say so.").title,
    ).toBe("The body of Mr. J. Smith is found in St. Petersburg");
  });

  it("ends a long sentence where it can stop, and carries on under it", () => {
    const got = headline(
      "A Saudi-led coalition airstrike hits a vessel unloading fuel at a port in the Houthi-controlled territory of Yemen, killing two people and injuring ten others. It is the third this week.",
    );
    expect(got).toEqual({
      title:
        "A Saudi-led coalition airstrike hits a vessel unloading fuel at a port in the Houthi-controlled territory of Yemen",
      deck: "…killing two people and injuring ten others. It is the third this week.",
    });
    // Never inside someone's words, and never when there's nowhere to stop.
    const said = `The minister tells reporters gathered in the capital "we will rebuild everything after the storm and then some more of it" and leaves`;
    expect(headline(said).title).toBe(said);
  });

  it("dates the front page's headlines, and lets old ones go", () => {
    const front = readFrontPage(
      `*<!--Dec 22--> American actor '''[[Clint Eastwood]]''' ''(pictured)'' dies at the {{nowrap|age of 96}}.
*<!--Dec 14--> An old one about '''[[Gansu]]'''.
{{In the news/footer
*<!--Dec 26-->[[2026 Iran war|Iran war]]`,
      NOW,
    );
    expect(front).toHaveLength(1);
    expect(front[0].title).toBe("American actor Clint Eastwood dies at the age of 96");
    expect(front[0].date).toBe("2026-12-22T00:00:00.000Z");
    expect(front[0].links).toEqual(["https://en.wikipedia.org/wiki/Clint_Eastwood"]);
  });
});

const event = (n: number, over: Partial<WorldEvent> = {}): WorldEvent => ({
  links: [`https://x.example/${n}`],
  title: `Event ${n}`,
  deck: "",
  section: "World",
  date: DAY,
  dayOnly: true,
  sources: [{ name: "Reuters", url: `https://x.example/${n}` }],
  topic: `Topic ${n}`,
  big: false,
  about: [],
  ...over,
});

describe("the page's order", () => {
  it("doesn't open on a war, or let war and disaster fill the day", () => {
    const wars = Array.from({ length: 9 }, (_, i) => event(i, { section: "Conflict" }));
    const got = orderEvents([...wars, event(20, { section: "Business" })]);
    expect(got[0].section).toBe("Business");
    expect(got.filter((e) => e.section === "Conflict")).toHaveLength(3);
  });

  it("leaves out what one small paper reports", () => {
    const small = event(1, { sources: [{ name: "Bockau Merkur", url: "https://x.example/1" }] });
    expect(orderEvents([small, event(2)]).map((e) => e.title)).toEqual(["Event 2"]);
  });

  it("tells a story once when the front page has it too", () => {
    const front = event(9, { topic: "Topic 1", big: true });
    const got = joinEvents([front], [event(1), event(1)]);
    expect(got).toHaveLength(1);
    expect(got[0].big).toBe(true);
  });

  it("puts a story from the open press after every two events, and keeps the rest", () => {
    const got = weave([event(1), event(2)], [event(5), event(6), event(7)]);
    expect(got.map((s) => s.title)).toEqual([
      "Event 1",
      "Event 2",
      "Event 5",
      "Event 6",
      "Event 7",
    ]);
  });
});

describe("a story's picture", () => {
  const query = {
    normalized: [{ from: "riyadh", to: "Riyadh" }],
    pages: [
      {
        title: "Riyadh",
        pageimage: "Riyadh_Skyline.jpg",
        thumbnail: { source: "https://thumb.wikimedia.org/r.jpg", width: 960, height: 540 },
      },
      {
        title: "Yemen",
        pageimage: "Flag_of_Yemen.png",
        thumbnail: { source: "https://upload.wikimedia.org/y.png", width: 960, height: 640 },
      },
      {
        title: "Elsewhere",
        pageimage: "E.jpg",
        thumbnail: { source: "https://evil.example/e.jpg", width: 960, height: 640 },
      },
    ],
  };
  const credits = readCredits({
    pages: [
      {
        title: "File:Riyadh Skyline.jpg",
        imageinfo: [
          {
            descriptionurl: "https://commons.wikimedia.org/wiki/File:Riyadh_Skyline.jpg",
            extmetadata: {
              Artist: { value: '<a href="//x">B.alotaby</a>' },
              LicenseShortName: { value: "CC BY-SA 4.0" },
            },
          },
        ],
      },
    ],
  });

  it("is a photograph with a maker and a licence, said under it, and used once", () => {
    const leads = leadPictures(["riyadh", "Yemen", "Elsewhere"], query);
    expect([...leads.keys()]).toEqual(["riyadh"]);
    const [first, second] = choosePictures([["Yemen", "riyadh"], ["riyadh"]], leads, credits);
    expect(first).toEqual({
      url: "https://thumb.wikimedia.org/r.jpg",
      caption: "Riyadh",
      credit: "B.alotaby, CC BY-SA 4.0",
      page: "https://commons.wikimedia.org/wiki/File:Riyadh_Skyline.jpg",
    });
    expect(second).toBeUndefined();
  });

  it("without a licence is not used", () => {
    const leads = leadPictures(["riyadh"], query);
    expect(choosePictures([["riyadh"]], leads, new Map())).toEqual([undefined]);
  });
});

describe("the day's top headlines", () => {
  const article = (over: object = {}) => ({
    title: "Boxing Day sales fall across Canada - CBC News",
    description: "Fewer people went out.",
    url: "https://www.cbc.ca/1",
    image: "https://i.cbc.ca/1.jpg",
    publishedAt: "2026-12-26T18:00:00Z",
    source: { name: "CBC News", url: "https://www.cbc.ca" },
    ...over,
  });

  it("reads a headline without its newsroom's name, and leaves out odd ones", () => {
    const got = headlineStories(
      {
        articles: [
          article(),
          article({ url: "javascript:alert(1)" }),
          article({ publishedAt: "2026-12-01T00:00:00Z" }),
          article({ source: null }),
        ],
      },
      "Business",
      NOW,
    );
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({
      title: "Boxing Day sales fall across Canada",
      deck: "Fewer people went out.",
      section: "Business",
      image: "https://i.cbc.ca/1.jpg",
      sources: [{ name: "CBC News", url: "https://www.cbc.ca/1" }],
    });
    expect(headlineStories({ errors: ["no"] }, "World", NOW)).toEqual([]);
  });

  it("tells one event once, with each newsroom's link", () => {
    const a = headlineStories({ articles: [article()] }, "Top story", NOW);
    const b = headlineStories(
      {
        articles: [
          article({
            title: "Boxing Day sales fall in Canada, stores say",
            url: "https://globalnews.ca/2",
            source: { name: "Global News" },
          }),
        ],
      },
      "Business",
      NOW,
    );
    const got = mixHeadlines(
      new Map([
        ["general", a],
        ["business", b],
      ]),
    );
    expect(got).toHaveLength(1);
    expect(got[0].sources.map((s) => s.name)).toEqual(["CBC News", "Global News"]);
    expect(got[0].links).toEqual(["https://www.cbc.ca/1", "https://globalnews.ca/2"]);
    expect(sameEvent("Boxing Day sales fall", "Storm closes the Halifax airport")).toBe(false);
  });
});
