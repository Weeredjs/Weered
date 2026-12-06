import { describe, expect, it } from "vitest";
import {
  claimable,
  findClaim,
  mintClaim,
  spendClaim,
  stateOf,
  type ClaimFile,
} from "../../src/lib/floorClaims";

// Handing a founding floor to its firm (2026-12-06): a link is one-time and
// expires, and while a floor's switch is off no link to it works.
describe("claim links", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const fresh = (): ClaimFile => ({ floors: {}, links: [] });

  it("is ready, then used once, and takes the other links with it", () => {
    const c = fresh();
    const a = mintClaim(c, "purposebenefits", "Matt <Aubrey>", "staff", now);
    const b = mintClaim(c, "purposebenefits", "spare", "staff", now);
    expect(a.note).toBe("Matt Aubrey");
    expect(findClaim(c, a.token)).toBe(a);
    expect(findClaim(c, "short")).toBeUndefined();
    expect(stateOf(c, a, now)).toBe("ready");
    spendClaim(c, a, "u1", now);
    expect(stateOf(c, a, now)).toBe("used");
    expect(stateOf(c, b, now)).toBe("revoked");
  });

  it("stops working when the switch is off, and after 21 days", () => {
    const c = fresh();
    const a = mintClaim(c, "bigco", "", "staff", now);
    expect(claimable(c, "bigco")).toBe(true);
    c.floors.bigco = { open: false };
    expect(stateOf(c, a, now)).toBe("closed");
    c.floors.bigco = { open: true };
    expect(stateOf(c, a, now + 22 * 86400_000)).toBe("expired");
  });
});
