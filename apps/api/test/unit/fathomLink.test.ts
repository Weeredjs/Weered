import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { authorizeUrl, pkcePair, publicLink, seal, unseal } from "../../src/lib/fathomLink";
import { presentIds, teamAllowed } from "../../src/lib/fathomRooms";
import { safeNext } from "../../src/routes/fathomLink";

// Reply All ↔ Fathom (2026-12-05).
const KEY = crypto.randomBytes(32);

describe("a member's Fathom tokens at rest", () => {
  it("seal and unseal round-trip, and a wrong key or a changed byte fails", () => {
    const s = seal("refresh-token-value", KEY);
    expect(s).not.toContain("refresh-token-value");
    expect(unseal(s, KEY)).toBe("refresh-token-value");
    expect(() => unseal(s, crypto.randomBytes(32))).toThrow();
    const [iv, tag, body] = s.split(".");
    const flipped = Buffer.from(body, "base64url");
    flipped[0] ^= 1;
    expect(() => unseal([iv, tag, flipped.toString("base64url")].join("."), KEY)).toThrow();
  });

  it("tells the browser who's linked and never a token", () => {
    const p = publicLink({
      fathomUserId: "u1",
      name: "Robin",
      email: "x@y",
      role: "PARTNER",
      tenantId: "t1",
      tenantName: "Northwind Insurance",
      subscriber: true,
      canHostClients: true,
      deskUrl: "https://fathom.scotiablue.com/desk",
      refresh: "sealed-r",
      access: "sealed-a",
      accessExp: 0,
      checkedAt: 0,
    });
    expect(JSON.stringify(p)).not.toContain("sealed");
    expect(p).toMatchObject({
      linked: true,
      tenantName: "Northwind Insurance",
      canHostClients: true,
    });
  });
});

describe("the hand-off to Fathom", () => {
  it("sends an S256 challenge of the verifier it keeps", () => {
    const { verifier, challenge } = pkcePair();
    expect(challenge).toBe(crypto.createHash("sha256").update(verifier).digest("base64url"));
    const u = new URL(
      authorizeUrl({
        redirectUri: "https://replyall.group/api/fathom/callback",
        challenge,
        state: "s1",
      }),
    );
    expect(u.origin + u.pathname).toBe("https://fathom.scotiablue.com/oauth/authorize");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("code_challenge")).toBe(challenge);
    expect(u.searchParams.get("scope")).toBe("replyall");
    expect(u.searchParams.get("redirect_uri")).toBe("https://replyall.group/api/fathom/callback");
    expect(u.searchParams.has("login_hint")).toBe(false);
  });

  it("names the member's verified address when it has one", () => {
    const u = new URL(
      authorizeUrl({
        redirectUri: "https://replyall.group/api/fathom/callback",
        challenge: "c",
        state: "s2",
        loginHint: "robin@example.ca",
      }),
    );
    expect(u.searchParams.get("login_hint")).toBe("robin@example.ca");
  });

  it("lands only on a path of the same host", () => {
    expect(safeNext("/lobby/northwind")).toBe("/lobby/northwind");
    expect(safeNext("//evil.example/x")).toBe("/lobby/commons");
    expect(safeNext("https://evil.example")).toBe("/lobby/commons");
    expect(safeNext("")).toBe("/lobby/commons");
  });
});

describe("a team view in a room", () => {
  const links: Record<string, { tenantId: string }> = {
    a: { tenantId: "t1" },
    b: { tenantId: "t1" },
    c: { tenantId: "t2" },
  };
  const link = (id: string) => (links[id] as any) || null;

  it("shows only while everyone here is linked to the case's workspace", () => {
    expect(teamAllowed(["a", "b"], "t1", link)).toBe(true);
    expect(teamAllowed(["a", "guest-1"], "t1", link)).toBe(false);
    expect(teamAllowed(["a", "c"], "t1", link)).toBe(false);
    expect(teamAllowed([], "t1", link)).toBe(false);
  });

  it("doesn't count Fathom's own presence as a person", () => {
    const room = {
      users: new Map([
        ["a", {}],
        ["operator", {}],
      ]),
    };
    expect(presentIds(room)).toEqual(["a"]);
  });
});
