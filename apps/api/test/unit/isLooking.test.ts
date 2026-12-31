import { afterEach, describe, expect, it } from "vitest";
import {
  isLooking,
  isUserOnline,
  notePutAway,
  setNotificationsWss,
} from "../../src/lib/notifications";

// An alert goes to the phone unless they may be looking at the site. A page
// put away on a phone keeps its line, so being online isn't looking.
const page = (id: string, more = {}) => ({ user: { id }, ...more });
const open = (...socks: object[]) => setNotificationsWss({ clients: new Set(socks) } as any);

describe("who may be looking", () => {
  afterEach(() => open());

  it("is anyone with a page open, until they put it away", () => {
    const phone = page("ann");
    open(phone);
    expect(isLooking("ann")).toBe(true);
    notePutAway(phone, { away: true });
    expect(isLooking("ann")).toBe(false);
    expect(isUserOnline("ann")).toBe(true); // still there, for the green dot
    notePutAway(phone, { away: false });
    expect(isLooking("ann")).toBe(true);
  });

  it("is still true with another page in front", () => {
    const phone = page("ann");
    open(phone, page("ann"));
    notePutAway(phone, { away: true });
    expect(isLooking("ann")).toBe(true);
  });

  it("takes only a plain yes for away, and nobody else's page", () => {
    const phone = page("ann");
    open(phone);
    notePutAway(phone, { away: "true" });
    expect(isLooking("ann")).toBe(true);
    expect(isLooking("bob")).toBe(false);
  });
});
