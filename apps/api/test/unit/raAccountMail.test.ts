import { describe, it, expect } from "vitest";
import { buildVerifyEmail, buildResetEmail, raMailOpts } from "../../src/lib/email";
import { isOfficeRequest } from "../../src/lib/officeMember";

// A broker who joins at Reply All never sees "Weered" (James 2026-12-06).
describe("Reply All account mail", () => {
  it("knows a request from Reply All, a firm's floor or the office", () => {
    const req = (h: Record<string, string>) => ({ headers: h });
    expect(isOfficeRequest(req({ origin: "https://replyall.group" }))).toBe(true);
    expect(isOfficeRequest(req({ origin: "https://atlasyork.replyall.group" }))).toBe(true);
    expect(isOfficeRequest(req({ referer: "https://replyall.group/login?next=/lobby/x" }))).toBe(
      true,
    );
    expect(isOfficeRequest(req({ origin: "https://office.eastcoastemployeebenefits.com" }))).toBe(
      true,
    );
    expect(isOfficeRequest(req({ origin: "https://weered.ca" }))).toBe(false);
    expect(isOfficeRequest(req({ origin: "https://replyall.group.evil.com" }))).toBe(false);
    expect(isOfficeRequest(req({}))).toBe(false);
  });

  it("brands the confirm and reset mail as Reply All, with its own links", () => {
    for (const m of [
      buildVerifyEmail({ username: "lyn", token: "t1", brand: "replyall" }),
      buildResetEmail({ username: "lyn", token: "t2", brand: "replyall" }),
    ]) {
      expect(m.subject).toMatch(/Reply All/);
      expect(m.subject + m.html).not.toMatch(/weered/i);
      expect(m.html).toMatch(
        /https:\/\/replyall\.group\/(verify-email|reset-password)\?token=t[12]/,
      );
    }
  });

  it("keeps Weered's own mail as it was", () => {
    expect(buildVerifyEmail({ username: "x", token: "t" }).subject).toBe(
      "Verify your Weered email",
    );
  });

  it("sends as Reply All with replies to a person", () => {
    const o = raMailOpts();
    expect(o.fromName).toBe("Reply All");
    expect(o.replyTo).toMatch(/@/);
  });
});
