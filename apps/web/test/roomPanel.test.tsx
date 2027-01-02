// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

// The side panel of a room, as its host sees it. "Mute" only ever stopped
// someone typing; their microphone had no switch at all.
const now = vi.hoisted(() => ({ ctx: {} as any, people: [] as any[], voice: {} as any }));
const sure = vi.hoisted(() => vi.fn(async (_q: { title: string; body: string }) => true));
vi.mock("../components/WeeredProvider", () => ({
  useWeered: () => now.ctx,
  useRoomUsers: () => now.people,
}));
vi.mock("../components/VoiceContext", () => ({ useVoice: () => now.voice }));
vi.mock("../components/overlays/OverlayProvider", () => ({
  useOverlay: () => ({ replaceTop: vi.fn(), openSheet: vi.fn() }),
}));
vi.mock("../components/InviteModal", () => ({ default: () => null }));
vi.mock("../components/LogoMenu", () => ({ LogoMenu: () => null }));
vi.mock("../lib/confirm", () => ({ weeredConfirm: sure }));
import RightRailRoom from "../components/RightRailRoom";

const sent: any[] = [];
let asked: string[] = [];
const draw = async (roomId = "r1") => {
  await act(async () => void render(<RightRailRoom roomId={roomId} />));
};
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const pick = (name: RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("option", { name })));
const tile = (identity: string, isMuted: boolean) => ({ identity, isMuted });

beforeEach(() => {
  sent.length = 0;
  asked = [];
  sure.mockClear();
  sure.mockResolvedValue(true);
  now.people = [
    { id: "me", name: "Host", role: "owner" },
    { id: "ana", name: "Ana", role: "member" },
  ];
  now.voice = { connState: "connected", activeRoomId: "r1", tiles: [tile("ana~phone1", false)] };
  now.ctx = {
    me: { id: "me", name: "Host" },
    role: "owner",
    meta: { name: "Room one", lobbyId: "floor" },
    admin: { muted: [], banned: [], knocks: [], audit: [] },
    sendRaw: (m: any) => sent.push(m),
    mute: (id: string) => sent.push(["mute chat", id]),
    unmute: (id: string) => sent.push(["unmute chat", id]),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: any) => {
      asked.push(`${init?.method || "GET"} ${String(url).replace(/^https?:\/\/[^/]+/, "")}`);
      return { ok: false, status: 403, json: async () => ({ message: "Only the host can." }) };
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a host's controls for one person", () => {
  it("their chat and their microphone are two switches", async () => {
    await draw();
    await press("Mute microphone");
    expect(sent).toEqual([]);
    expect(screen.getByText("Pick someone in the list first.")).toBeTruthy();
    await pick(/Ana/);
    await press("Mute microphone");
    expect(sent).toEqual([{ type: "voice:mute", roomId: "r1", userId: "ana" }]);
    expect(screen.getByText(/Microphone muted for Ana/)).toBeTruthy();
    await press("Mute chat");
    expect(sent[1]).toEqual(["mute chat", "ana"]);
  });

  it("a microphone that's off already can't be switched off again", async () => {
    now.voice.tiles = [tile("ana~phone1", true)];
    await draw();
    await pick(/Ana/);
    const mic = screen.getByRole("button", { name: "Mute microphone" }) as HTMLButtonElement;
    expect(mic.disabled).toBe(true);
    expect(mic.title).toBe("Their microphone is off already");
  });

  it("from outside the call it's offered: the page can't tell", async () => {
    now.voice = { connState: "idle", activeRoomId: null, tiles: [] };
    await draw();
    await pick(/Ana/);
    await press("Mute microphone");
    expect(sent).toHaveLength(1);
  });

  it("someone who can't type is marked so, and given it back", async () => {
    now.ctx.admin.muted = ["ana"];
    await draw();
    await pick(/Ana.*CHAT MUTED/);
    expect(screen.getAllByText("CHAT MUTED")).toHaveLength(2);
    await press("Unmute chat");
    expect(sent).toEqual([["unmute chat", "ana"]]);
  });
});

describe("closing a room", () => {
  it("asks first, and says it goes with its chat", async () => {
    await draw();
    sure.mockResolvedValueOnce(false);
    await press("Close this room");
    expect(sure.mock.calls[0][0].body).toMatch(/with its whole chat. This can't be undone/);
    expect(sent).toEqual([]);
    await press("Close this room");
    expect(sent).toEqual([{ type: "room:close", roomId: "r1" }]);
  });

  it("is its owner's, and never offered for someone's own office or a front desk", async () => {
    const offered = () => screen.queryByRole("button", { name: "Close this room" });
    now.ctx.role = "mod";
    await draw();
    expect(offered()).toBeNull();
    cleanup();
    now.ctx.role = "owner";
    await draw("my-0123456789ab");
    expect(offered()).toBeNull();
    cleanup();
    now.ctx.meta = { name: "Front desk", lobbyId: "floor" };
    await draw("floor");
    expect(offered()).toBeNull();
  });
});

it("says in words why clearing the chat was refused", async () => {
  await draw();
  await press("Clear Chat");
  expect(asked.some((a) => a.startsWith("POST"))).toBe(true);
  expect(screen.getByText("Only the host can.")).toBeTruthy();
});
