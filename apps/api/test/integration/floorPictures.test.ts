import { afterAll, beforeAll, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";

// Pictures in a chat are earned on Weered. A Reply All floor has no points to
// earn: there a confirmed e-mail is enough, for a picture sent in that room.
const stamp = `${Date.now().toString(36)}${process.pid}`;
const FIRM = `itest-fp-firm-${stamp}`;
const GAMES = `itest-fp-games-${stamp}`;
const BOARD = `itest-fp-board-${stamp}`;
const DEN = `itest-fp-den-${stamp}`;
process.env.OFFICE_SUITES = `${FIRM}:brokerage`;
process.env.OFFICE_FLOORS_FILE = path.join(os.tmpdir(), `itest-fp-${process.pid}.json`);

import chatMediaRoutes from "../../src/routes/chatMedia";
import { pictureElsewhere } from "../../src/lib/pictureRules";
import { prisma } from "../../src/lib/prisma";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

const ids: Record<string, string> = {};
let app: any;

beforeAll(async () => {
  for (const [k, emailVerified] of [
    ["confirmed", true],
    ["not-yet", false],
  ] as const)
    ids[k] = (
      await prisma.user.create({
        data: {
          usernameKey: `itest_fp_${k}_${stamp}`,
          name: k,
          LocalAuth: {
            create: {
              username: `itest_fp_${k}_${stamp}`,
              passwordHash: "x",
              email: `itest_fp_${k}_${stamp}@example.com`,
              emailVerified,
            },
          },
        },
        select: { id: true },
      })
    ).id;
  for (const id of [FIRM, GAMES])
    await prisma.lobby.create({ data: { id, name: id, ownerId: ids.confirmed } });
  await prisma.room.create({ data: { id: BOARD, name: "Board", lobbyId: FIRM } });
  await prisma.room.create({ data: { id: DEN, name: "Den", lobbyId: GAMES } });
  app = await buildTestApp((a: any) =>
    chatMediaRoutes(a, { authFromHeader: testAuthFromHeader, isStaff: () => false } as any),
  );
});
afterAll(async () => {
  await app?.close();
  await prisma.room.deleteMany({ where: { id: { in: [BOARD, DEN] } } }).catch(() => {});
  await prisma.lobby.deleteMany({ where: { id: { in: [FIRM, GAMES] } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } }).catch(() => {});
  await prisma.$disconnect();
});

const headers = (who: string) => ({ authorization: `Bearer ${testToken(ids[who])}` });
const may = async (who: string, room: string) =>
  (
    await app.inject({
      method: "GET",
      url: `/chat/media/eligibility?room=${encodeURIComponent(room)}`,
      headers: headers(who),
    })
  ).json();
/** Something that isn't a picture: 400 once it's past the door, 403 at it. */
const send = (who: string, roomId: string) =>
  app.inject({
    method: "POST",
    url: "/chat/upload",
    headers: headers(who),
    payload: { image: "data:image/png;base64,bm90IGEgcGljdHVyZQ==", roomId },
  });

describe("sending a picture with no points yet", () => {
  it("is open on a floor to someone with a confirmed e-mail", async () => {
    for (const room of [BOARD, FIRM]) {
      expect(await may("confirmed", room)).toMatchObject({ allowed: true });
      expect((await send("confirmed", room)).statusCode).toBe(400);
    }
  });

  it("asks anyone else there to confirm theirs", async () => {
    expect(await may("not-yet", BOARD)).toMatchObject({ allowed: false, confirmEmail: true });
    const r = await send("not-yet", BOARD);
    expect(r.statusCode).toBe(403);
    expect(r.json()).toMatchObject({ error: "locked", confirmEmail: true });
  });

  it("is still earned on Weered, and where no room is named", async () => {
    for (const room of [DEN, GAMES, "", "no-such-room"]) {
      const j = await may("confirmed", room);
      expect(j.allowed, room).toBe(false);
      expect(j.confirmEmail, room).toBeUndefined();
      expect((await send("confirmed", room)).statusCode, room).toBe(403);
    }
  });

  it("is for the room it was sent to: a floor's picture goes in no other chat", async () => {
    expect(await pictureElsewhere(BOARD, BOARD)).toBe(false);
    expect(await pictureElsewhere(BOARD, DEN)).toBe(true);
    expect(await pictureElsewhere(FIRM, BOARD)).toBe(true);
    expect(await pictureElsewhere(DEN, GAMES)).toBe(false); // earned: as before
    expect(await pictureElsewhere("", DEN)).toBe(false);
  });
});
