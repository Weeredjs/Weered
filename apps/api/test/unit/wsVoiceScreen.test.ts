import { describe, it, expect, vi, beforeEach } from "vitest";

// Who may share a screen: a room's hosts choose "anyone" or "hosts only" for
// the call, and may stop a guest's share. Nobody else may.
const admin = vi.hoisted(() => ({
  applyVoicePublish: vi.fn(async () => {}),
  setScreenPolicy: vi.fn(async () => true),
  stopScreens: vi.fn(async () => {}),
  muteMic: vi.fn(async () => {}),
}));
vi.mock("../../src/lib/livekitAdmin", () => admin);

import { handleVoice } from "../../src/sockets/voiceWs";

let rooms: Map<string, any>;
let n = 0;
function mkRoom(id: string) {
  const room = {
    roomId: id,
    users: new Map<string, any>(),
    sockets: new Set<any>(),
    voiceMode: "OPEN",
    voiceQueue: new Set<string>(),
    voiceSpeakers: new Set<string>(),
  };
  rooms.set(id, room);
  return room;
}
const hosts = new Set(["host", "mod"]);
const opts = () =>
  ({
    broadcast: () => {},
    send: () => {},
    normalizeRoomId: (x: string) => x,
    rooms,
    isModOrOwner: (_room: any, uid?: string) => hosts.has(String(uid)),
  }) as any;
const ws = (uid: string, roomId: string) => ({ user: { id: uid }, roomId });
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  rooms = new Map();
  admin.applyVoicePublish.mockClear();
  admin.setScreenPolicy.mockClear();
  admin.stopScreens.mockClear();
  admin.muteMic.mockClear();
});
// The handlers allow one change a second per room, so each case has its own.
const fresh = () => mkRoom(`room-${++n}`).roomId;

describe("voice:screen", () => {
  it("a guest can't change who may share", () => {
    const id = fresh();
    handleVoice(ws("guest", id), { type: "voice:screen", roomId: id, mode: "hosts" }, opts());
    expect(admin.setScreenPolicy).not.toHaveBeenCalled();
  });

  it("a host keeps screens to the hosts, and the call is held to it", async () => {
    const id = fresh();
    handleVoice(ws("host", id), { type: "voice:screen", roomId: id, mode: "hosts" }, opts());
    expect(admin.setScreenPolicy).toHaveBeenCalledWith(id, "hosts");
    await flush();
    expect(admin.applyVoicePublish).toHaveBeenCalledTimes(1);
    const isHost = (admin.applyVoicePublish.mock.calls[0] as any[])[3];
    expect(isHost("host")).toBe(true);
    expect(isHost("guest")).toBe(false);
  });

  it("only 'all' and 'hosts' are rules", () => {
    const id = fresh();
    handleVoice(ws("host", id), { type: "voice:screen", roomId: id, mode: "everyone!" }, opts());
    expect(admin.setScreenPolicy).not.toHaveBeenCalled();
  });

  it("nothing is enforced when nobody is in the call to hold the rule", async () => {
    admin.setScreenPolicy.mockResolvedValueOnce(false);
    const id = fresh();
    handleVoice(ws("host", id), { type: "voice:screen", roomId: id, mode: "all" }, opts());
    await flush();
    expect(admin.applyVoicePublish).not.toHaveBeenCalled();
  });
});

describe("voice:unshare", () => {
  it("a host stops a guest's share", () => {
    const id = fresh();
    handleVoice(ws("host", id), { type: "voice:unshare", roomId: id, userId: "guest" }, opts());
    expect(admin.stopScreens).toHaveBeenCalledWith(id, "guest");
  });

  it("a guest can't stop anyone's share", () => {
    const id = fresh();
    handleVoice(ws("guest", id), { type: "voice:unshare", roomId: id, userId: "other" }, opts());
    expect(admin.stopScreens).not.toHaveBeenCalled();
  });

  it("a host can't stop another host's share, or their own this way", () => {
    const id = fresh();
    handleVoice(ws("host", id), { type: "voice:unshare", roomId: id, userId: "mod" }, opts());
    handleVoice(ws("host", id), { type: "voice:unshare", roomId: id, userId: "host" }, opts());
    expect(admin.stopScreens).not.toHaveBeenCalled();
  });
});

describe("voice:mute", () => {
  it("a host mutes a guest's microphone; a guest mutes nobody's, a host no other host's", () => {
    const id = fresh();
    handleVoice(ws("guest", id), { type: "voice:mute", roomId: id, userId: "other" }, opts());
    handleVoice(ws("host", id), { type: "voice:mute", roomId: id, userId: "mod" }, opts());
    expect(admin.muteMic).not.toHaveBeenCalled();
    handleVoice(ws("host", id), { type: "voice:mute", roomId: id, userId: "guest" }, opts());
    expect(admin.muteMic).toHaveBeenCalledWith(id, "guest");
    expect(admin.stopScreens).not.toHaveBeenCalled();
  });
});

describe("the stage", () => {
  // Being told had their page hang up and dial again: a speaker sent back to
  // the audience dropped out of the call (the voice server changes it there).
  it("bringing someone up or down tells their page nothing but the room's state", () => {
    const id = fresh();
    const room = rooms.get(id);
    room.voiceMode = "QUEUED";
    const told: any[] = [];
    room.sockets.add({ user: { id: "guest" }, readyState: 1 });
    const o = { ...opts(), send: (_s: any, m: any) => told.push(m) };
    handleVoice(ws("host", id), { type: "voice:approve", roomId: id, userId: "guest" }, o);
    expect(room.voiceSpeakers.has("guest")).toBe(true);
    handleVoice(ws("host", id), { type: "voice:revoke", roomId: id, userId: "guest" }, o);
    expect(room.voiceSpeakers.has("guest")).toBe(false);
    expect(told).toEqual([]);
    expect(admin.applyVoicePublish).toHaveBeenCalledTimes(2);
  });
});
