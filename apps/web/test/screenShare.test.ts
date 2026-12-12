import { describe, expect, it } from "vitest";
import {
  permitsScreen,
  pickShare,
  screenPolicyOf,
  screenStartedAt,
  screenTrackName,
  shownShare,
  sortShares,
  userOfIdentity,
} from "../lib/screenShare";

// Screen sharing in calls (James 2026-12-12): the newest share is what everyone
// sees, a viewer may switch for themselves, and the host may keep screens to
// the hosts.

describe("a share's start time travels in its name", () => {
  it("round-trips", () => {
    expect(screenStartedAt(screenTrackName(1797061190695))).toBe(1797061190695);
  });
  it("a share from an older page, or any other track, reads as 0", () => {
    expect(screenStartedAt("")).toBe(0);
    expect(screenStartedAt(undefined)).toBe(0);
    expect(screenStartedAt("screen")).toBe(0);
    expect(screenStartedAt("screen@abc")).toBe(0);
    expect(screenStartedAt("camera@123")).toBe(0);
  });
});

describe("who everyone sees", () => {
  const carrie = { id: "carrie", at: 2000 };
  const james = { id: "james", at: 1000 };
  const old = { id: "zed", at: 0 };

  it("the newest share, for every viewer whatever order the shares arrived in", () => {
    expect(shownShare([james, carrie], null)?.id).toBe("carrie");
    expect(shownShare([carrie, james], null)?.id).toBe("carrie");
    expect(shownShare([], null)).toBeNull();
  });

  it("a tie, or shares from older pages, settle by id so viewers still agree", () => {
    expect(
      sortShares([
        { id: "b", at: 5 },
        { id: "a", at: 5 },
      ]).map((s) => s.id),
    ).toEqual(["a", "b"]);
    expect(shownShare([old, james], null)?.id).toBe("james");
  });

  it("when the newest stops, the screen falls back to whoever is still sharing", () => {
    expect(shownShare([james], null)?.id).toBe("james");
  });

  it("a viewer may switch to another share for themselves", () => {
    const pick = pickShare([carrie, james], "james");
    expect(shownShare([carrie, james], pick)?.id).toBe("james");
  });

  it("a newer share takes the viewer back to the newest", () => {
    const pick = pickShare([carrie, james], "james");
    const newer = { id: "lyn", at: 3000 };
    expect(shownShare([carrie, james, newer], pick)?.id).toBe("lyn");
  });

  it("a pick whose share ended shows the newest instead", () => {
    const pick = pickShare([carrie, james], "james");
    expect(shownShare([carrie], pick)?.id).toBe("carrie");
  });
});

describe("whether this person may share", () => {
  it("a permission with no list of sources allows every source", () => {
    expect(permitsScreen(undefined)).toBe(true);
    expect(permitsScreen({ canPublish: true })).toBe(true);
    expect(permitsScreen({ canPublish: true, canPublishSources: [] })).toBe(true);
    expect(permitsScreen({ canPublish: true, canPublishSources: [1, 2, 3] })).toBe(true);
  });
  it("camera and mic only, or no publishing at all, is no screen", () => {
    expect(permitsScreen({ canPublish: true, canPublishSources: [1, 2] })).toBe(false);
    expect(permitsScreen({ canPublish: false })).toBe(false);
  });
});

describe("the call's rule", () => {
  it("is 'hosts' only when the call says so", () => {
    expect(screenPolicyOf(JSON.stringify({ screen: "hosts" }))).toBe("hosts");
    expect(screenPolicyOf(JSON.stringify({ screen: "all" }))).toBe("all");
    expect(screenPolicyOf("")).toBe("all");
    expect(screenPolicyOf("{bad")).toBe("all");
  });
});

it("a second device is still the same person", () => {
  expect(userOfIdentity("abc~phone1")).toBe("abc");
  expect(userOfIdentity("abc")).toBe("abc");
});
