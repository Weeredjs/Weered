import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// A host recording on their own computer (sockets/roomRecording.ts): only on
// Reply All's rooms, only the host or a moderator (staff before the date),
// everyone told, a note in the audit, and the recorder leaving stops it.
vi.mock("../../src/lib/officeFloors", () => ({ isOfficeFloor: (id: string) => id === "commons" }));
const { handleRecording, recordingLeft, recordingOpen } =
  await import("../../src/sockets/roomRecording");

let sent: { ws: any; m: any }[];
let told: any[];
let notes: any[];
let room: any;
const opts = () => ({
  send: (ws: any, m: any) => sent.push({ ws, m }),
  broadcast: (_r: any, m: any) => told.push(m),
  normalizeRoomId: (s: string) => s,
  rooms: new Map([["r1", room]]),
  isModOrOwner: (_r: any, id?: string) => id === "host",
  audit: (_r: any, a: any) => notes.push(a),
});
function sock(id: string, extra: any = {}) {
  const ws = { user: { id, name: id.toUpperCase(), ...extra }, roomId: "r1" };
  room.users.set(id, {});
  room.sockets.add(ws);
  return ws;
}

beforeEach(() => {
  sent = [];
  told = [];
  notes = [];
  room = { roomId: "r1", lobbyId: "commons", users: new Map(), sockets: new Set() };
  vi.stubEnv("RECORDING_FROM", "2026-01-01T00:00:00Z");
});
afterEach(() => vi.unstubAllEnvs());

describe("room recording", () => {
  it("opens to members only from RECORDING_FROM", () => {
    expect(recordingOpen(Date.parse("2026-12-10"), "2026-12-20")).toBe(false);
    expect(recordingOpen(Date.parse("2026-12-21"), "2026-12-20")).toBe(true);
    expect(recordingOpen(Date.now(), "")).toBe(false);
  });

  it("lets the host start, tells the room, and notes it", () => {
    const host = sock("host");
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    expect(told.at(-1)).toMatchObject({
      type: "rec:state",
      on: true,
      byId: "host",
      byName: "HOST",
    });
    expect(notes.at(-1)).toMatchObject({ type: "recording.start", actorId: "host" });
    // The socket isn't on what gets copied or printed.
    expect(JSON.stringify(room.rec)).not.toContain("sockets");
  });

  it("refuses someone who isn't the host or a moderator", () => {
    const guest = sock("guest");
    handleRecording(guest, { type: "rec:start", roomId: "r1" }, opts());
    expect(room.rec).toBeFalsy();
    expect(told).toHaveLength(0);
  });

  it("refuses a room that isn't on Reply All", () => {
    room.lobbyId = "some-weered-lobby";
    const host = sock("host");
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    expect(room.rec).toBeFalsy();
  });

  it("before the date, only staff", () => {
    vi.stubEnv("RECORDING_FROM", "");
    const host = sock("host");
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    expect(room.rec).toBeFalsy();
    const staff = sock("staff-1", { globalRole: "GOD" });
    handleRecording(staff, { type: "rec:start", roomId: "r1" }, opts());
    expect(room.rec?.byId).toBe("staff-1");
  });

  it("tells a newcomer, and whether they may record", () => {
    const host = sock("host");
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    const guest = sock("guest");
    handleRecording(guest, { type: "rec:get", roomId: "r1" }, opts());
    expect(sent.at(-1)?.m).toMatchObject({ on: true, byName: "HOST", canRecord: false });
  });

  it("stops when the recorder stops, or leaves", () => {
    const host = sock("host");
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    handleRecording(host, { type: "rec:stop", roomId: "r1" }, opts());
    expect(room.rec).toBeNull();
    expect(told.at(-1)).toMatchObject({ on: false });
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    recordingLeft(room, host, opts());
    expect(room.rec).toBeNull();
    expect(notes.at(-1)?.note).toMatch(/the recorder left/);
  });

  it("goes on through a dropped connection, and comes back after a restart", () => {
    vi.useFakeTimers();
    try {
      const host = sock("host");
      handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
      recordingLeft(room, host, opts(), "dropped");
      expect(room.rec?.byId).toBe("host");
      // Back on a new connection, and says so: nobody is told it stopped.
      const back = sock("host");
      const before = told.length;
      handleRecording(back, { type: "rec:start", roomId: "r1", again: true }, opts());
      vi.advanceTimersByTime(60_000);
      expect(room.rec?.byId).toBe("host");
      expect(told).toHaveLength(before);
      // Gone for good: the room is told.
      recordingLeft(room, back, opts(), "dropped");
      vi.advanceTimersByTime(60_000);
      expect(room.rec).toBeNull();
      expect(told.at(-1)).toMatchObject({ on: false, ended: true });
      // A restart here forgot it: their computer says it's running, and for how long.
      handleRecording(
        back,
        { type: "rec:start", roomId: "r1", again: true, ranMs: 90_000 },
        opts(),
      );
      expect(Date.now() - room.rec.since).toBe(90_000);
      expect(told.at(-1)).toMatchObject({ on: true, byId: "host" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("someone else leaving doesn't stop it", () => {
    const host = sock("host");
    const guest = sock("guest");
    handleRecording(host, { type: "rec:start", roomId: "r1" }, opts());
    recordingLeft(room, guest, opts());
    expect(room.rec?.byId).toBe("host");
  });
});
