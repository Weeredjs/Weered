import { describe, expect, it } from "vitest";
import { alertPage } from "../../src/lib/messageSite";

describe("where a tapped message alert goes", () => {
  it("opens the conversation, on the site it was had on", () => {
    expect(alertPage("weered", { dm: "cm123abc" })).toBe("/home?dm=cm123abc");
    expect(alertPage("ra", { dm: "cm123abc" })).toBe("/lobby/commons?dm=cm123abc");
    // An older conversation has no site.
    expect(alertPage(null, { dock: "dms" })).toBe("/home?dock=dms");
    expect(alertPage("weered", { dock: "crew" })).toBe("/home?dock=crew");
  });
  it("can't be made to carry anything else along", () => {
    expect(alertPage("weered", { dm: "x&dock=crew#y" })).toBe("/home?dm=x%26dock%3Dcrew%23y");
  });
});
