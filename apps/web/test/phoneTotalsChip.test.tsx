// @vitest-environment jsdom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TodayTab } from "../app/staff/TodayTab";

afterEach(cleanup);

const day = (phones?: any): any => ({
  ok: true,
  role: "GOD",
  queue: {
    reports: { open: 0, latest: [] },
    appeals: { pending: 0, oldest: [] },
    bugs: { open: 0, latest: [] },
  },
  site: {
    maintenanceMode: false,
    registrationOpen: true,
    registrationCap: 0,
    waitlist: 0,
    aiEnabled: true,
    ...(phones ? { phones } : {}),
  },
});
const show = (data: any) =>
  render(
    <TodayTab data={data} error="" onOpen={vi.fn()} onRefresh={vi.fn()} updatedAt={Date.now()} />,
  ).container.textContent;

it("Ops says how many iPhones and Androids opened Reply All", () => {
  expect(show(day({ ios: 12, android: 1034, since: "2026-12-26" }))).toContain(
    "Phones on Reply All, 30 days: 12 iPhone · 1,034 Android",
  );
  cleanup();
  expect(show(day())).not.toContain("Phones on Reply All");
});
