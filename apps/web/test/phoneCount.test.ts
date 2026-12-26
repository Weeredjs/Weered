// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// iPhone or Android, for Reply All's two totals (James 2026-12-26).
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
const PIXEL =
  "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15";
const PC =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

let onRa = true;
vi.mock("../lib/officeFloors", () => ({ onReplyAll: () => onRa }));

const browser = (ua: string, extra: object = {}) =>
  vi.stubGlobal("navigator", { userAgent: ua, maxTouchPoints: 5, webdriver: false, ...extra });
const fetched = vi.fn(async () => ({ ok: true }));
const load = async () => {
  vi.resetModules();
  return import("../lib/phoneCount");
};

beforeEach(() => {
  onRa = true;
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => vi.unstubAllGlobals());

describe("which phone", () => {
  it("knows an iPhone, an iPad that says it's a Mac, and an Android", async () => {
    const { phoneKind } = await load();
    expect(phoneKind(IPHONE, 5)).toBe("ios");
    expect(phoneKind(MAC, 5)).toBe("ios");
    expect(phoneKind(PIXEL, 5)).toBe("android");
    expect(phoneKind(MAC, 0)).toBeNull();
    // A Windows laptop with a touch screen is still a computer.
    expect(phoneKind(PC, 10)).toBeNull();
  });

  it("tells the API once a page load, and sends only the kind", async () => {
    browser(IPHONE);
    const { tellPhone } = await load();
    tellPhone();
    tellPhone();
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0] as any;
    expect(url).toMatch(/\/visit\/phone$/);
    expect(JSON.parse(init.body)).toEqual({ phone: "ios" });
  });

  it("says nothing for a computer, a robot, or on Weered", async () => {
    browser(PC);
    (await load()).tellPhone();
    browser(PIXEL, { webdriver: true });
    (await load()).tellPhone();
    browser(PIXEL);
    onRa = false;
    (await load()).tellPhone();
    expect(fetched).not.toHaveBeenCalled();
  });
});
