import { describe, it, expect, vi, beforeEach } from "vitest";

// The voice server holds who may speak (lib/livekitAdmin.ts applyVoicePublish),
// and who may share a screen: anyone, or the hosts only.

const TS = { UNKNOWN: 0, CAMERA: 1, MICROPHONE: 2, SCREEN_SHARE: 3, SCREEN_SHARE_AUDIO: 4 };
const calls: any[] = [];
const mutes: any[] = [];
let people: any[] = [];
let rooms: any[] = [];
let metaWrites: any[] = [];
const removed: string[] = [];
let listFails = false;
vi.mock("livekit-server-sdk", () => ({
  TrackSource: TS,
  RoomServiceClient: class {
    async listParticipants() {
      if (listFails) throw new Error("requested room does not exist");
      return people;
    }
    async removeParticipant(_room: string, identity: string) {
      removed.push(identity);
      return {};
    }
    async listRooms(names: string[]) {
      return rooms.filter((r) => names.includes(r.name));
    }
    async updateRoomMetadata(room: string, metadata: string) {
      metaWrites.push({ room, metadata });
      return {};
    }
    async mutePublishedTrack(room: string, identity: string, sid: string, muted: boolean) {
      mutes.push({ room, identity, sid, muted });
      return {};
    }
    async updateParticipant(room: string, identity: string, _meta: any, perm: any) {
      calls.push({ room, identity, canPublish: perm.canPublish, sources: perm.canPublishSources });
      return {};
    }
  },
}));

process.env.LIVEKIT_URL = "ws://127.0.0.1:7880";
process.env.LIVEKIT_API_KEY = "k";
process.env.LIVEKIT_API_SECRET = "s";

const screen = (sid: string, muted = false) => ({ sid, source: TS.SCREEN_SHARE, muted });
const cam = (sid: string) => ({ sid, source: TS.CAMERA, muted: false });

beforeEach(() => {
  calls.length = 0;
  mutes.length = 0;
  metaWrites = [];
  removed.length = 0;
  listFails = false;
  rooms = [{ name: "r1", metadata: "" }];
  people = [
    { identity: "host", permission: { canPublish: true } },
    { identity: "host~phone1", permission: { canPublish: true } },
    { identity: "ann", permission: { canPublish: true } },
    { identity: "bob", permission: { canPublish: false } },
  ];
});

describe("applyVoicePublish", () => {
  it("takes the mic from the audience and leaves the host's devices alone", async () => {
    const { applyVoicePublish } = await import("../../src/lib/livekitAdmin");
    await applyVoicePublish("r1", (id) => id === "host");
    expect(calls).toEqual([{ room: "r1", identity: "ann", canPublish: false, sources: [] }]);
  });

  it("puts one person on the stage, and only them", async () => {
    const { applyVoicePublish } = await import("../../src/lib/livekitAdmin");
    await applyVoicePublish("r1", () => true, "bob");
    expect(calls).toEqual([{ room: "r1", identity: "bob", canPublish: true, sources: [] }]);
  });

  it("with screens kept to the hosts, everyone else loses the screen and a running share stops", async () => {
    rooms = [{ name: "r1", metadata: JSON.stringify({ screen: "hosts" }) }];
    people = [
      { identity: "host", permission: { canPublish: true }, tracks: [screen("TR_h")] },
      { identity: "ann", permission: { canPublish: true }, tracks: [cam("TR_c"), screen("TR_a")] },
    ];
    const { applyVoicePublish } = await import("../../src/lib/livekitAdmin");
    await applyVoicePublish(
      "r1",
      () => true,
      undefined,
      (id) => id === "host",
    );
    expect(calls).toEqual([
      { room: "r1", identity: "ann", canPublish: true, sources: [TS.CAMERA, TS.MICROPHONE] },
    ]);
    expect(mutes).toEqual([{ room: "r1", identity: "ann", sid: "TR_a", muted: true }]);
  });

  it("opening screens to everyone again gives the screen back, and leaves a done pass alone", async () => {
    rooms = [{ name: "r1", metadata: JSON.stringify({ screen: "all" }) }];
    people = [
      { identity: "ann", permission: { canPublish: true, canPublishSources: [1, 2] } },
      { identity: "bob", permission: { canPublish: true, canPublishSources: [] } },
    ];
    const { applyVoicePublish } = await import("../../src/lib/livekitAdmin");
    await applyVoicePublish(
      "r1",
      () => true,
      undefined,
      () => false,
    );
    expect(calls).toEqual([{ room: "r1", identity: "ann", canPublish: true, sources: [] }]);
    expect(mutes).toEqual([]);
  });
});

describe("muteMic", () => {
  it("mutes their open microphone on every device, and nothing else of theirs", async () => {
    const mic = (sid: string, muted = false) => ({ sid, source: TS.MICROPHONE, muted });
    people = [
      { identity: "ann", tracks: [mic("TR_m"), cam("TR_c")] },
      { identity: "ann~phone1", tracks: [mic("TR_m2", true)] },
      { identity: "bob", tracks: [mic("TR_b")] },
    ] as any;
    const { muteMic } = await import("../../src/lib/livekitAdmin");
    await muteMic("r1", "ann");
    expect(mutes).toEqual([{ room: "r1", identity: "ann", sid: "TR_m", muted: true }]);
  });
});

describe("the call's screen rule", () => {
  it("reads 'hosts' only when the call says so", async () => {
    const { screenPolicyOf } = await import("../../src/lib/livekitAdmin");
    expect(screenPolicyOf(JSON.stringify({ screen: "hosts" }))).toBe("hosts");
    expect(screenPolicyOf(JSON.stringify({ screen: "all" }))).toBe("all");
    expect(screenPolicyOf("")).toBe("all");
    expect(screenPolicyOf("not json")).toBe("all");
    expect(screenPolicyOf(null)).toBe("all");
  });

  it("is kept on the call, beside whatever else the call holds", async () => {
    rooms = [{ name: "r1", metadata: JSON.stringify({ other: 1 }) }];
    const { setScreenPolicy, roomScreenPolicy } = await import("../../src/lib/livekitAdmin");
    expect(await setScreenPolicy("r1", "hosts")).toBe(true);
    expect(metaWrites).toEqual([
      { room: "r1", metadata: JSON.stringify({ other: 1, screen: "hosts" }) },
    ]);
    rooms = [{ name: "r1", metadata: metaWrites[0].metadata }];
    expect(await roomScreenPolicy("r1")).toBe("hosts");
  });

  it("can't be set with nobody in the call, and no call reads as anyone", async () => {
    rooms = [];
    const { setScreenPolicy, roomScreenPolicy } = await import("../../src/lib/livekitAdmin");
    expect(await setScreenPolicy("r1", "hosts")).toBe(false);
    expect(metaWrites).toEqual([]);
    expect(await roomScreenPolicy("r1")).toBe("all");
  });

  it("stopping a share mutes that person's screens on every device, and nobody else's", async () => {
    people = [
      { identity: "ann", tracks: [cam("TR_c"), screen("TR_a1")] },
      { identity: "ann~phone", tracks: [screen("TR_a2"), screen("TR_old", true)] },
      { identity: "anna", tracks: [screen("TR_n")] },
    ];
    const { stopScreens } = await import("../../src/lib/livekitAdmin");
    await stopScreens("r1", "ann");
    expect(mutes.map((m) => m.sid).sort()).toEqual(["TR_a1", "TR_a2"]);
  });

  it("a pass with no list of sources may share; one without the screen may not", async () => {
    const { mayShareScreen } = await import("../../src/lib/livekitAdmin");
    expect(mayShareScreen(undefined)).toBe(true);
    expect(mayShareScreen({ canPublishSources: [] })).toBe(true);
    expect(mayShareScreen({ canPublishSources: [1, 2, 3] as any })).toBe(true);
    expect(mayShareScreen({ canPublishSources: [1, 2] as any })).toBe(false);
  });
});

describe("removeFromVoice", () => {
  it("takes the person out on every device, and nobody whose id only starts the same", async () => {
    people = [
      { identity: "ann" },
      { identity: "ann~phone1" },
      { identity: "anna" },
      { identity: "bob" },
    ];
    const { removeFromVoice } = await import("../../src/lib/livekitAdmin");
    await removeFromVoice("r1", "ann");
    expect(removed.sort()).toEqual(["ann", "ann~phone1"]);
  });

  it("a phone alone in the call is still removed", async () => {
    people = [{ identity: "ann~phone1" }, { identity: "bob" }];
    const { removeFromVoice } = await import("../../src/lib/livekitAdmin");
    await removeFromVoice("r1", "ann");
    expect(removed).toEqual(["ann~phone1"]);
  });

  it("with no call to list, the plain id is tried", async () => {
    listFails = true;
    const { removeFromVoice } = await import("../../src/lib/livekitAdmin");
    await removeFromVoice("r1", "ann");
    expect(removed).toEqual(["ann"]);
  });
});
