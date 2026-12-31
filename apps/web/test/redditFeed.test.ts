import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/api/reddit/route";
import { entityLetter } from "../lib/stripTags";

const entry = (title: string, ...links: string[]) => `<entry>
  <title>${title}</title>
  <author><name>/u/someone</name></author>
  <link href="https://www.reddit.com/r/gta6/comments/abc123/a_post/" />
  <updated>2026-12-31T12:00:00+00:00</updated>
  <content type="html">${links.map((l) => `&lt;a href="${l}"&gt;link&lt;/a&gt;`).join(" ")}</content>
</entry>`;

async function read(feed: string) {
  vi.stubGlobal("fetch", async () => new Response(feed, { status: 200 }));
  const r = await GET(new Request("http://localhost/api/reddit?sub=gta6"));
  const j = await r.json();
  return j.data.children.map((c: any) => c.data);
}

describe("a subreddit's feed", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends a post to the page it links to, or to the post itself", async () => {
    const at = async (...links: string[]) => (await read(entry("A post", ...links)))[0].url;
    const self = "https://www.reddit.com/r/gta6/comments/abc123/a_post/";
    expect(await at("https://old.reddit.com/r/gta6", "https://example.com/story")).toBe(
      "https://example.com/story",
    );
    // Reddit's name elsewhere in an address doesn't make it Reddit's.
    expect(await at("https://example.com/?from=reddit.com")).toBe(
      "https://example.com/?from=reddit.com",
    );
    expect(await at("https://www.reddit.com/user/someone")).toBe(self);
    expect(await at()).toBe(self);
  });

  it("keeps the feed when one title carries a number that is no letter", async () => {
    const posts = await read(entry("Odd &#99999999;one") + entry("It&#8217;s fine"));
    expect(posts.map((p: any) => p.title)).toEqual(["Odd one", "It\u2019s fine"]);
  });

  it("refuses anything that isn't a subreddit's name", async () => {
    const r = await GET(new Request("http://localhost/api/reddit?sub=../user"));
    expect(r.status).toBe(400);
  });
});

describe("entityLetter", () => {
  it("gives the letter, or nothing past the last one", () => {
    expect(entityLetter(8217)).toBe("\u2019");
    expect(entityLetter(0x10ffff + 1)).toBe("");
  });
});
