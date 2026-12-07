import { describe, expect, it } from "vitest";
import { toBrowserUrl } from "../lib/browserUrl";

describe("the room Browser tab's address box", () => {
  it("keeps a full address", () => {
    expect(toBrowserUrl("https://en.wikipedia.org/wiki/Pooling")).toBe(
      "https://en.wikipedia.org/wiki/Pooling",
    );
    expect(toBrowserUrl("  http://example.com  ")).toBe("http://example.com");
  });
  it("adds https to a domain", () => {
    expect(toBrowserUrl("benefitscanada.com")).toBe("https://benefitscanada.com");
    expect(toBrowserUrl("www.canada.ca/en.html")).toBe("https://www.canada.ca/en.html");
  });
  it("turns a bare word into its .com (James: 'google' went to https://google/)", () => {
    expect(toBrowserUrl("google")).toBe("https://google.com");
    expect(toBrowserUrl("wikipedia/wiki")).toBe("https://wikipedia.com/wiki");
  });
  it("searches for words with spaces", () => {
    expect(toBrowserUrl("pooling charge")).toBe("https://duckduckgo.com/?q=pooling%20charge");
  });
  it("leaves an empty box empty", () => {
    expect(toBrowserUrl("   ")).toBe("");
  });
});
