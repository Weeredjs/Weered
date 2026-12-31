// @vitest-environment jsdom
import React from "react";
import { describe, it, expect } from "vitest";
import { applyLayout, myLayout } from "../lib/officeLayout";

// What a newcomer lands on in the Commons.
describe("the open floor's first layout", () => {
  it("starts a newcomer on the news, and keeps what someone picked", () => {
    const shown = () => document.documentElement.getAttribute("data-office-layout");
    localStorage.removeItem("office:layout");
    applyLayout(myLayout());
    expect(shown()).toBe("feed");
    // Shown, not chosen: a later first layout still reaches them.
    expect(localStorage.getItem("office:layout")).toBeNull();
    applyLayout("board", true);
    expect(myLayout()).toBe("board");
    expect(shown()).toBe("board");
    localStorage.setItem("office:layout", "gone");
    expect(myLayout()).toBe("feed");
    localStorage.removeItem("office:layout");
  });

  it("puts the other panels behind buttons under the building, and nothing else", async () => {
    const { BoardDoors } = await import("../components/office/Atrium");
    const { render, screen } = await import("@testing-library/react");
    render(React.createElement(BoardDoors, { but: "building" }));
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "News",
      "Insurer sign-ins",
      "Renewal math",
    ]);
  });
});
