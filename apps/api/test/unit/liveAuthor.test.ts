import { afterEach, describe, expect, it } from "vitest";
import { makeEmptyRoom, rooms } from "../../src/lib/roomState";
import { renameInOpenRooms } from "../../src/lib/liveAuthor";

// An open room holds its chat in memory, names and pictures included. Deleting
// an account has to reach that copy, and the pages looking at it.
const open = (id: string, msgs: any[]) => {
  const heard: any[] = [];
  const room = makeEmptyRoom(id);
  room.msgs = msgs;
  room.sockets.add({
    readyState: 1,
    send: (raw: string) => heard.push(JSON.parse(raw)),
  } as any);
  rooms.set(id, room);
  return { room, heard };
};
const reed = () => ({ id: "u1", name: "reed", role: "member", avatar: "/a.png" });

describe("a deleted account in the open rooms", () => {
  afterEach(() => rooms.clear());

  it("loses its name and picture, and the room's pages are told", () => {
    const { room, heard } = open("t-live-1", [
      { id: "1", user: reed(), body: "Hello", ts: 1 },
      {
        id: "2",
        user: { id: "u2", name: "fern" },
        body: "hi",
        ts: 2,
        replyTo: { id: "1", userId: "u1", userName: "reed", body: "Hello" },
      },
    ]);
    renameInOpenRooms("u1", "deleted_1");
    expect(room.msgs[0].user).toEqual({ id: "u1", name: "deleted_1", role: "member" });
    expect(room.msgs[0].body).toBe("Hello");
    expect(room.msgs[1].replyTo?.userName).toBe("deleted_1");
    expect(room.msgs[1].user.name).toBe("fern");
    expect(JSON.stringify(room.msgs)).not.toMatch(/reed|a\.png/);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      type: "chat:author",
      roomId: "t-live-1",
      userId: "u1",
      name: "deleted_1",
    });
  });

  it("leaves a room they never wrote in alone", () => {
    const { heard } = open("t-live-2", [
      { id: "1", user: { id: "u2", name: "fern" }, body: "", ts: 1 },
    ]);
    renameInOpenRooms("u1", "deleted_1");
    renameInOpenRooms("", "deleted_1");
    expect(heard).toHaveLength(0);
  });
});
