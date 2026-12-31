import { describe, expect, it } from "vitest";
import {
  arrange,
  channelStories,
  gameOf,
  gameStories,
  lobbyFor,
  readGames,
  videoTitle,
  type Ranked,
} from "../../src/lib/gamingNews";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const DAY = 24 * 3600_000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

const entry = (
  id: string,
  title: string,
  o: { days?: number; views?: number; about?: string; short?: boolean } = {},
) => `<entry>
  <yt:videoId>${id}</yt:videoId>
  <title>${title}</title>
  <link rel="alternate" href="https://www.youtube.com/${o.short ? "shorts/" : "watch?v="}${id}"/>
  <published>${ago(o.days ?? 1)}</published>
  <media:group>
    <media:description>${o.about || ""}</media:description>
    <media:community><media:statistics views="${o.views ?? 50000}"/></media:community>
  </media:group>
</entry>`;
const page = (...e: string[]) => `<feed xmlns="http://www.w3.org/2005/Atom">${e.join("\n")}</feed>`;
const IGN = { source: "IGN", id: "x", max: 6, films: true };

describe("a channel's videos", () => {
  it("are its trailers and news, played here, the most watched first", () => {
    const got = channelStories(
      page(
        entry("aaaaaaaaaa1", "Small Game - Official Trailer | PS5 Games", { views: 4000 }),
        entry("aaaaaaaaaa2", "What to Expect From Xbox in 2027", {
          views: 900000,
          about: "The year ahead, game by game. Subscribe: https://youtube.com/ign #xbox",
        }),
      ),
      IGN,
      NOW,
    ).map((r) => r.story);
    expect(got.map((s) => [s.title, s.section])).toEqual([
      ["What to Expect From Xbox in 2027", "Video"],
      ["Small Game - Official Trailer", "Trailer"],
    ]);
    expect(got[0]).toMatchObject({
      links: ["https://www.youtube.com/watch?v=aaaaaaaaaa2"],
      video: "aaaaaaaaaa2",
      image: "https://i.ytimg.com/vi/aaaaaaaaaa2/hq720.jpg",
      deck: "The year ahead, game by game.",
      sources: [{ name: "IGN", url: "https://www.youtube.com/watch?v=aaaaaaaaaa2" }],
    });
  });

  it("keeps the opening of its description, not the asks in it", () => {
    const deck = (about: string) =>
      channelStories(page(entry("aaaaaaaaaa1", "A game", { about })), IGN, NOW)[0].story.deck;
    expect(deck("A new hunt begins. Subscribe for more! Out in May.")).toBe(
      "A new hunt begins. Out in May.",
    );
    expect(deck("Join our Patreon today")).toBe("");
  });

  it("leaves out phone clips, films, greetings and anything old", () => {
    const xml = page(
      entry("aaaaaaaaaa1", "A quick one", { short: true }),
      entry("aaaaaaaaaa2", "Some Film - Official Trailer (2027)"),
      entry("aaaaaaaaaa3", "Some Show: Season 3 - Official Trailer"),
      entry("aaaaaaaaaa4", "Happy Holidays from all of us"),
      entry("aaaaaaaaaa5", "An old one", { days: 14 }),
      entry("aaaaaaaaaa6", "A real one"),
    );
    expect(channelStories(xml, IGN, NOW).map((r) => r.story.title)).toEqual(["A real one"]);
    // A maker's own channel has no films to leave out.
    const titles = channelStories(xml, { ...IGN, films: false }, NOW).map((r) => r.story.title);
    expect(titles).toContain("Some Show: Season 3 - Official Trailer");
  });

  it("keeps to the channel's share of the page", () => {
    const many = page(...[1, 2, 3, 4].map((n) => entry(`aaaaaaaaaa${n}`, `Game ${n}`)));
    expect(channelStories(many, { ...IGN, max: 2 }, NOW)).toHaveLength(2);
  });
});

describe("a game's own posts", () => {
  const post = (title: string, days = 1, more = {}) => ({
    gid: String(Math.round(days * 1000)),
    title,
    url: "https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1",
    contents: "The new season starts today, with a new map and two new weapons for everyone.",
    date: Math.round((NOW - days * DAY) / 1000),
    feedname: "steam_community_announcements",
    ...more,
  });
  const game = { appid: 230410, name: "Warframe\u2122", rank: 5, art: "https://a.example/art.jpg" };

  it("lead to its community, under the game's own name", () => {
    const [got] = gameStories([post("The Old Peace")], game, NOW);
    expect(got.story).toMatchObject({
      title: "The Old Peace",
      section: "Warframe",
      lobby: { id: "warframe" },
      image: "https://a.example/art.jpg",
    });
    expect(got.story.sources[0].name).toBe("Steam");
  });

  it("are news, not housekeeping", () => {
    const got = gameStories(
      [
        "Steam Winter Sale",
        "Scheduled Maintenance",
        "Ban Notice 12/23",
        "Hotfix 41.0.3",
        "Merry Christmas!",
        "Update",
        "A new chapter",
      ].map((t) => post(t)),
      game,
      NOW,
    );
    expect(got.map((r) => r.story.title)).toEqual(["A new chapter"]);
  });

  it("rank a list of fixes under a story of the same day", () => {
    const [fixes, news] = gameStories([post("Patch 4.1"), post("A new chapter")], game, NOW);
    expect(news.score).toBeGreaterThan(fixes.score);
  });
});

describe("which game it is", () => {
  it("knows the games with a community here by any of their names", () => {
    expect(lobbyFor("GTA 6: 25 more secret controls")).toBe("gta6");
    expect(lobbyFor("Path of Exile 2 gets a date")).toBe("poe2");
    expect(lobbyFor("Path of Exile gets a league")).toBe("poe");
    expect(lobbyFor("The road to a marathon")).toBeUndefined();
    expect(lobbyFor("Fortnitemares")).toBeUndefined();
  });

  it("reads it off the front of a video's title", () => {
    const name = "deathstranding2";
    expect(gameOf("Death Stranding 2 - Launch Trailer")).toBe(name);
    expect(gameOf("Death Stranding 2: The Review")).toBe(name);
    expect(gameOf("Death Stranding 2 | Launch Trailer")).toBe(name);
  });

  it("drops where a game is sold from the title", () => {
    expect(videoTitle("Cast n Chill - Launch Trailer | PS5 Games")).toBe(
      "Cast n Chill - Launch Trailer",
    );
    expect(videoTitle("A Show | Game Informer")).toBe("A Show");
    expect(videoTitle("Warhounds | Official Release Trailer")).toBe(
      "Warhounds | Official Release Trailer",
    );
  });
});

describe("the page", () => {
  let n = 0;
  const one = (kind: Ranked["kind"], game: string, source: string, score: number): Ranked => {
    const url = `https://x.example/${++n}`;
    return {
      kind,
      game,
      score,
      story: {
        links: [url],
        title: `${game} ${n}`,
        deck: "",
        section: kind === "video" ? "Trailer" : game,
        date: ago(1),
        sources: [{ name: source, url }],
      },
    };
  };

  it("tells each game once, and credits every channel with the same trailer", () => {
    const got = arrange([
      one("video", "zeldamovie", "IGN", 4),
      one("video", "zeldamovie", "Nintendo", 5),
      one("game", "warframe", "Steam", 3),
      one("game", "warframe", "Steam", 2),
      one("video", "zeldamoviedirect", "IGN", 1),
    ]);
    expect(got).toHaveLength(2);
    expect(got[0].sources.map((s) => s.name)).toEqual(["Nintendo", "IGN"]);
    expect(got[0].links).toHaveLength(2);
  });

  it("mixes: a channel never twice running, no more than two of a kind", () => {
    const got = arrange([
      one("video", "aa", "IGN", 9),
      one("video", "bb", "IGN", 8),
      one("video", "cc", "Xbox", 7),
      one("video", "dd", "IGN", 6),
      one("game", "ee", "Steam", 1),
    ]).map((s) => s.title.slice(0, 2));
    expect(got).toEqual(["aa", "cc", "ee", "bb", "dd"]);
  });
});

describe("Steam's list of games", () => {
  it("is games only, in the order asked, with their art", () => {
    const item = (appid: number, more = {}) => ({
      appid,
      name: `Game ${appid}`,
      type: 0,
      assets: {
        asset_url_format: `steam/apps/${appid}/\${FILENAME}?t=1`,
        main_capsule: "ab/capsule.jpg",
      },
      ...more,
    });
    const got = readGames(
      {
        response: {
          store_items: [
            item(2),
            item(1),
            item(3, { type: 6 }),
            item(4, { content_descriptorids: [3] }),
            item(9),
          ],
        },
      },
      [1, 2, 3, 4],
    );
    expect(got.map((g) => g.appid)).toEqual([1, 2]);
    expect(got[0].art).toBe(
      "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/ab/capsule.jpg?t=1",
    );
    expect(readGames(null, [1])).toEqual([]);
  });
});
