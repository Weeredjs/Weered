import { describe, it, expect } from "vitest";
import {
  cardLine,
  isOfficeHost,
  linkedinPage,
  officeHandle,
  safeNext,
} from "../../src/lib/officeMember";
import { guestMayCall } from "../../src/lib/guestAllow";

// A member of the office (2026-11-30): signed in with LinkedIn or Google.
describe("an office member", () => {
  it("knows the office's own hosts", () => {
    expect(isOfficeHost("office.eastcoastemployeebenefits.com")).toBe(true);
    expect(isOfficeHost("meet.eastcoastemployeebenefits.com")).toBe(true);
    expect(isOfficeHost("api.weered.ca")).toBe(false);
    expect(isOfficeHost("office.eastcoastemployeebenefits.com.evil.example")).toBe(false);
    expect(isOfficeHost("")).toBe(false);
  });

  it("gets a handle from their name, with a tail", () => {
    expect(officeHandle("Jane Doe", "4f2a")).toBe("jane_doe_4f2a");
    expect(officeHandle("Zoë  O'Brien-Smith", "00ff")).toBe("zoe_o_brien_smith_00ff");
    expect(officeHandle("李雷", "abcd")).toBe("member_abcd");
    expect(officeHandle("admin", "1234")).toBe("admin_1234");
    expect(officeHandle("A".repeat(80), "9999").length).toBeLessThanOrEqual(31);
    expect(officeHandle("x", "")).toBe("x_0000");
  });

  it("is sent only to a floor or a room of the office afterwards", () => {
    expect(safeNext("/lobby/ravelstone", "/lobby/commons")).toBe("/lobby/ravelstone");
    expect(safeNext("/room/a5q1ne", "/lobby/commons")).toBe("/room/a5q1ne");
    for (const bad of [
      "https://evil.example/",
      "//evil.example",
      "/lobby/../admin",
      "/lobby/x?next=//evil",
      "/home",
      "",
      undefined,
    ])
      expect(safeNext(bad, "/lobby/commons")).toBe("/lobby/commons");
  });

  it("keeps a card's lines plain, and its link a LinkedIn profile", () => {
    expect(cardLine("  Group  benefits\nadvisor ", 80)).toBe("Group benefits advisor");
    expect(cardLine("<b>VP</b>", 80)).toBe("b VP /b");
    expect(cardLine("", 80)).toBeNull();
    expect(cardLine(42, 80)).toBeNull();
    expect(cardLine("x".repeat(200), 80)).toHaveLength(80);
    expect(linkedinPage("linkedin.com/in/jane-doe")).toBe("https://www.linkedin.com/in/jane-doe");
    expect(linkedinPage("https://ca.linkedin.com/in/jane-doe-123/?trk=x")).toBe(
      "https://www.linkedin.com/in/jane-doe-123",
    );
    for (const bad of [
      "https://evil.example/in/jane",
      "https://linkedin.com.evil.example/in/jane",
      "javascript:alert(1)",
      "https://www.linkedin.com/company/acme",
      "",
    ])
      expect(linkedinPage(bad)).toBeNull();
  });

  it("lets a visitor with a name only start signing in", () => {
    for (const p of [
      "/office/signin",
      "/office/people",
      "/auth/linkedin",
      "/auth/linkedin/callback",
      "/auth/office/google",
      "/auth/office/google/callback",
    ])
      expect(guestMayCall("GET", p, false)).toBe(true);
    // Their card is a member's.
    expect(guestMayCall("GET", "/office/profile", false)).toBe(false);
  });
});
