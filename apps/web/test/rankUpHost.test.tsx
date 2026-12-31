// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import NotorietyToast from "../components/NotorietyToast";
import RankUpCelebration from "../components/RankUpCelebration";

// Weered's ranks and points are Weered's (never on Reply All).
const rise = () =>
  act(async () => {
    window.dispatchEvent(
      new CustomEvent("weered:notoriety:rankup", {
        detail: { oldRank: "Hustler", newRank: "Enforcer", score: 1000 },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("weered:notoriety:award", { detail: { action: "CHAT_MESSAGE", points: 5 } }),
    );
  });

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-pro-host");
});

describe("a new rank, and points earned", () => {
  it("show on Weered and never on Reply All", async () => {
    render(
      <>
        <RankUpCelebration />
        <NotorietyToast />
      </>,
    );
    document.documentElement.setAttribute("data-pro-host", "1");
    await rise();
    expect(document.body.textContent).not.toMatch(/Enforcer|XP/);
    document.documentElement.removeAttribute("data-pro-host");
    await rise();
    expect(document.body.textContent).toMatch(/Enforcer/);
    expect(document.body.textContent).toContain("+5 XP");
  });
});
