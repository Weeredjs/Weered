import { describe, it, expect, vi, beforeEach } from "vitest";

// The voice server holds who may speak (lib/livekitAdmin.ts applyVoicePublish).

const calls: any[] = [];
let people: any[] = [];
vi.mock("livekit-server-sdk", () => ({
  RoomServiceClient: class {
    async listParticipants() {
      return people;
    }
    async updateParticipant(room: string, identity: string, _meta: any, perm: any) {
      calls.push({ room, identity, canPublish: perm.canPublish });
      return {};
    }
  },
}));

process.env.LIVEKIT_URL = "ws://127.0.0.1:7880";
process.env.LIVEKIT_API_KEY = "k";
process.env.LIVEKIT_API_SECRET = "s";

beforeEach(() => {
  calls.length = 0;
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
    expect(calls).toEqual([{ room: "r1", identity: "ann", canPublish: false }]);
  });

  it("puts one person on the stage, and only them", async () => {
    const { applyVoicePublish } = await import("../../src/lib/livekitAdmin");
    await applyVoicePublish("r1", () => true, "bob");
    expect(calls).toEqual([{ room: "r1", identity: "bob", canPublish: true }]);
  });
});
