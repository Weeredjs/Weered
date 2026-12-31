// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DmMessage } from "../components/dock/DmMessage";
import { failDm, mergeDms, retryDm, rowOf, settleDm, unsent } from "../components/dock/dmList";
import { useDmSend } from "../components/dock/useDmSend";
import type { DmMsg, DmThread } from "../components/dock/types";
import { weeredConfirm } from "../lib/confirm";
import { LAYER } from "../lib/layers";
import { wiped, wipedInRoom } from "../lib/wiped";

// A direct message is drawn the moment it's sent, under an id made up on the
// page. The page never learned the real one, so an edit, a delete, a reaction
// or an answer to a message just sent named one the server had never heard of.
const at = (min: number) => new Date(Date.UTC(2026, 11, 29, 17, min)).toISOString();
const msg = (id: string, body: string, more: Partial<DmMsg> = {}): DmMsg => ({
  id,
  fromId: "me",
  toId: "kay",
  body,
  createdAt: at(0),
  ...more,
});
const thread = (...msgs: DmMsg[]): DmThread => ({
  peerId: "kay",
  peerName: "Kay",
  msgs,
  unread: 0,
});

describe("a conversation's list", () => {
  it("puts the server's copy where the drawn one was, in the same row", () => {
    const [t] = settleDm(
      [thread(msg("made-up", "hi", { pending: true }))],
      "made-up",
      msg("real", "hi"),
      "me",
    );
    expect(t.msgs.map((m) => m.id)).toEqual(["real"]);
    expect(unsent(t.msgs[0])).toBe(false);
    expect(rowOf(t.msgs[0])).toBe("made-up");
  });

  it("adds it once on another page of yours", () => {
    const once = settleDm([thread()], "made-up-elsewhere", msg("real", "hi"), "me");
    const twice = settleDm(once, "made-up-elsewhere", msg("real", "hi"), "me");
    expect(twice[0].msgs.map((m) => m.id)).toEqual(["real"]);
  });

  it("keeps what's unsent when the conversation is read again", () => {
    const local = [
      msg("1", "a"),
      msg("x", "ok", { pending: true }),
      msg("y", "ok", { failed: true }),
    ];
    // The server has one of the two "ok"s: the other still waits.
    const merged = mergeDms([msg("1", "a"), msg("2", "ok")], local);
    expect(merged.map((m) => [m.id, rowOf(m), unsent(m)])).toEqual([
      ["1", "1", false],
      ["2", "x", false],
      ["y", "y", true],
    ]);
    // The same words from an hour before are another message.
    const before = msg("0", "ok", {
      createdAt: new Date(Date.UTC(2026, 11, 29, 16)).toISOString(),
    });
    expect(mergeDms([before], [msg("x", "ok", { pending: true })])).toHaveLength(2);
  });

  it("sends a failed one again as the newest", () => {
    const failed = failDm([thread(msg("x", "a", { pending: true }), msg("1", "b"))], "x");
    expect(failed[0].msgs[0].failed).toBe(true);
    const again = retryDm(failed, failed[0].msgs[0]);
    expect(again[0].msgs.map((m) => m.id)).toEqual(["1", "x"]);
    expect(again[0].msgs[1]).toMatchObject({ pending: true, failed: false });
  });

  it("a deleted message goes from the answers quoting it too", () => {
    const out = wiped(
      [msg("1", "secret"), msg("2", "yes", { replyToId: "1", replyToBody: "secret" })],
      "1",
      at(1),
    );
    expect(JSON.stringify(out)).not.toContain("secret");
    const room = [msg("1", "secret"), { ...msg("2", "yes"), replyTo: { id: "1", body: "secret" } }];
    expect(JSON.stringify(wipedInRoom(room, "1", 1))).not.toContain("secret");
  });
});

describe("sending one", () => {
  let handed: any[] = [];
  let up = true;
  const ctx = {
    wsReady: true,
    sendRaw: (m: any) => {
      if (up) handed.push(m);
      return up;
    },
  };
  function Talk() {
    const [threads, setThreads] = React.useState<DmThread[]>([thread()]);
    const [editing, setEditing] = React.useState("");
    const [draft, setDraft] = React.useState("");
    const [hovered, setHovered] = React.useState("");
    const box = React.useRef<HTMLTextAreaElement>(null);
    const dms = useDmSend({ ctx, meId: "me", apiBase: "/api", token: "t", threads, setThreads });
    return (
      <>
        <button onClick={() => dms.send(threads[0], "helo", null)}>send</button>
        {threads[0].msgs.map((m, i, arr) => (
          <DmMessage
            key={rowOf(m)}
            {...({
              m,
              i,
              arr,
              ctx,
              me: { id: "me" },
              dmActive: threads[0],
              dmInputRef: box,
            } as any)}
            dmEditingMsgId={editing}
            setDmEditingMsgId={setEditing}
            dmEditDraft={draft}
            setDmEditDraft={setDraft}
            dmHoveredMsgId={hovered}
            setDmHoveredMsgId={setHovered}
            dmPickerMsgId=""
            setDmPickerMsgId={() => {}}
            setDmReplyingTo={() => {}}
            DM_QUICK_REACTIONS={["👍"]}
            onRetry={dms.retry}
            onDrop={dms.drop}
          />
        ))}
      </>
    );
  }
  const hear = (type: string, detail: object) =>
    act(() => void window.dispatchEvent(new CustomEvent(`weered:dm:${type}`, { detail })));
  const point = () => fireEvent.mouseEnter(document.querySelector("[data-msg-id]")!);

  beforeEach(() => {
    handed = [];
    up = true;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("can be edited under its real id, once the server has it", () => {
    render(<Talk />);
    fireEvent.click(screen.getByText("send"));
    point();
    expect(handed[0]).toMatchObject({ type: "dm:send", toId: "kay", body: "helo" });
    expect(screen.queryByTitle("Edit")).toBeNull();
    expect(screen.queryByText("Sent")).toBeNull();

    const now = new Date().toISOString();
    hear("sent", {
      clientId: handed[0].clientId,
      message: msg("real", "helo", { createdAt: now }),
    });
    expect(screen.getByText("Sent")).toBeTruthy();
    // Still under the pointer: the buttons are there without moving it.
    fireEvent.click(screen.getByTitle("Edit"));
    const box = document.querySelector("textarea")!;
    fireEvent.change(box, { target: { value: "hello" } });

    up = false; // no connection: the words stay
    fireEvent.keyDown(box, { key: "Enter" });
    expect(document.querySelector("textarea")!.value).toBe("hello");
    up = true;
    fireEvent.keyDown(box, { key: "Enter" });
    expect(handed.at(-1)).toEqual({ type: "dm:edit", msgId: "real", body: "hello" });
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("says so when it didn't go, and can go again", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ messages: [] }) }));
    render(<Talk />);
    fireEvent.click(screen.getByText("send"));
    hear("rejected", { clientId: handed[0].clientId, reason: "Slow down" });
    expect(screen.getByText("Not sent")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByText("Try again")));
    expect(screen.queryByText("Not sent")).toBeNull();
    expect(handed.map((m) => m.type)).toEqual(["dm:send", "dm:send"]);

    hear("rejected", { clientId: handed[0].clientId });
    fireEvent.click(screen.getByText("Remove"));
    expect(document.querySelector("[data-msg-id]")).toBeNull();
  });
});

// "Delete this message?" was drawn under the messages panel: pressing its
// button closed the panel, and on a phone the box couldn't be seen.
describe("the box that asks", () => {
  const box = () => document.querySelector<HTMLElement>("[data-weered-confirm] [role=dialog]")!;
  const press = (on: Element, key: string) => {
    const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    act(() => void on.dispatchEvent(e));
    return e;
  };
  /** Opens it; `said` is the answer it gets. */
  const ask = async () => {
    let said!: Promise<boolean>;
    await act(async () => {
      said = weeredConfirm({ title: "Delete this message?", confirmLabel: "Delete" });
    });
    return { said };
  };

  it("is above the messages panel, and a notice is above both", async () => {
    const { said } = await ask();
    expect(Number(box().style.zIndex)).toBeGreaterThan(LAYER.panel);
    expect(LAYER.notice).toBeGreaterThan(LAYER.box);
    act(() => screen.getByText("Delete").click());
    expect(await said).toBe(true);
  });

  it("keeps Escape and Enter to itself, and Enter on Cancel cancels", async () => {
    const no = await ask();
    expect(press(document.body, "Escape").defaultPrevented).toBe(true);
    expect(await no.said).toBe(false);

    const yes = await ask();
    expect(press(document.body, "Enter").defaultPrevented).toBe(true);
    expect(await yes.said).toBe(true);

    const other = await ask();
    press(screen.getByText("Cancel"), "Enter");
    expect(box()).toBeTruthy(); // not taken as a yes; the button's own press answers
    act(() => screen.getByText("Cancel").click());
    expect(await other.said).toBe(false);
  });
});
