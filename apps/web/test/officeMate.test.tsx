// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import OfficeMate from "../components/office/OfficeMate";

// Mate's page sends the question and the id Mate's last answer came with, never
// what was said (the server keeps that: api lib/mateTalk.ts, 2026-12-30).
const sent: any[] = [];
let answer: any = {};

beforeEach(() => {
  sent.length = 0;
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal("fetch", async (_url: string, init: any) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, json: async () => answer } as any;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("asks with the talk's id, and shows what comes back", async () => {
  const v = render(<OfficeMate lobbyId="acme" floorName="Acme" open onClose={() => {}} />);
  const ask = async (q: string) => {
    fireEvent.change(v.getByPlaceholderText("Ask about your floor"), { target: { value: q } });
    await act(async () => void fireEvent.click(v.getByRole("button", { name: "Ask" })));
  };
  answer = { ok: true, answer: "Press Guest passes.", links: [], talk: "t1" };
  await ask("how do guests get in?");
  v.getByText("Press Guest passes.");
  // An answer without an id (Mate resting) leaves the talk where it was.
  answer = { ok: true, answer: "I'm resting right now.", links: [] };
  await ask("where is that?");
  await ask("hello?");
  expect(sent).toEqual([
    { q: "how do guests get in?", floor: "acme" },
    { q: "where is that?", floor: "acme", talk: "t1" },
    { q: "hello?", floor: "acme", talk: "t1" },
  ]);
});
