import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A client deck open in a room: who is shown it when they walk in afterwards.
const WORKSPACE: Record<string, string> = { broker: "t1", colleague: "t1", rival: "t2" };
vi.mock("../../src/lib/fathomLink", async (real) => ({
  ...(await real<typeof import("../../src/lib/fathomLink")>()),
  linkOf: (id: string) => (WORKSPACE[id] ? { tenantId: WORKSPACE[id] } : null),
  fathomCall: async () => ({ status: 200, json: { url: "https://fathom.scotiablue.com/v/1" } }),
}));

import { answerFor, caseFrame, roomCase, setRoomCase } from "../../src/lib/fathomRooms";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import fathomLinkRoutes from "../../src/routes/fathomLink";

const ROOM = "deck-room";
let room: any;
let app: ReturnType<typeof Fastify>;
const enter = (id: string) => room.users.set(id, { id, name: id.toUpperCase() });
const open = (audience: "client" | "team" = "client") =>
  setRoomCase(ROOM, {
    caseId: "c1",
    client: "Harbour Foods",
    audience,
    hostId: "broker",
    hostName: "Broker",
    tenantId: "t1",
    at: 0,
    paused: false,
  });
const frame = (id: string) => caseFrame(ROOM, roomCase(ROOM), id) as any;
const post = (path: string, as: string, body: object) =>
  app.inject({
    method: "POST",
    url: `/fathom/room/${path}`,
    headers: { authorization: as },
    payload: { roomId: ROOM, ...body },
  });

describe("a client deck open in a room", () => {
  beforeEach(async () => {
    room = makeEmptyRoom(ROOM);
    rooms.set(ROOM, room);
    enter("broker");
    enter("client");
    app = Fastify();
    await app.register(fathomLinkRoutes, {
      authFromHeader: (h?: string) => (h ? { id: h, name: h, guest: h === "client" } : null),
    });
  });
  afterEach(async () => {
    setRoomCase(ROOM, null);
    rooms.delete(ROOM);
    await app.close();
  });

  it("is shown to everyone who was here when it was opened", async () => {
    open();
    expect(frame("client")).toMatchObject({ client: "Harbour Foods", wait: false });
    expect((await post("view", "client", {})).statusCode).toBe(200);
  });

  it("isn't shown, or named, to someone who walks in after", async () => {
    open();
    enter("stranger");
    expect(frame("stranger")).toMatchObject({ client: "", caseId: "", wait: true, asking: [] });
    expect((await post("view", "stranger", {})).statusCode).toBe(403);
    expect(frame("broker").asking).toEqual([{ id: "stranger", name: "STRANGER" }]);
    expect(frame("client").asking).toEqual([]);
  });

  it("is shown to them once the case's team says so", async () => {
    open();
    enter("late");
    expect((await post("show", "client", { userId: "late", yes: true })).statusCode).toBe(401);
    expect((await post("show", "late", { userId: "late", yes: true })).statusCode).toBe(403);
    enter("rival");
    expect((await post("show", "rival", { userId: "late", yes: true })).statusCode).toBe(403);
    enter("colleague");
    expect((await post("show", "colleague", { userId: "late", yes: true })).statusCode).toBe(200);
    expect(frame("late")).toMatchObject({ client: "Harbour Foods", wait: false });
    expect((await post("view", "late", {})).statusCode).toBe(200);
  });

  it("stops asking after a no, and still doesn't show it", async () => {
    open();
    enter("late");
    expect(answerFor(ROOM, "broker", "late", false)).toBe(true);
    expect(frame("broker").asking).toEqual([]);
    expect((await post("view", "late", {})).statusCode).toBe(403);
  });

  it("doesn't ask about a colleague, or anyone let in at a locked door", async () => {
    open();
    enter("colleague");
    expect(frame("colleague").wait).toBe(false);
    room.locked = true;
    enter("knocked");
    expect(frame("knocked")).toMatchObject({ client: "Harbour Foods", wait: false });
    expect(frame("broker").asking).toEqual([]);
  });

  it("names a team view's client only to the case's own workspace", () => {
    open("team");
    expect(frame("broker").client).toBe("Harbour Foods");
    expect(frame("client")).toMatchObject({ client: "", paused: true, wait: false });
  });
});
