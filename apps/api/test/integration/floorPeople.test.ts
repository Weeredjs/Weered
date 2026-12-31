import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { prisma } from "../../src/lib/prisma";
import floorAffiliationRoutes from "../../src/routes/floorAffiliation";
import { buildTestApp, testAuthFromHeader, testToken } from "../helpers/buildTestApp";

// The owner of a floor answering for the people on it (routes/floorAffiliation.ts).
const stamp = `${Date.now()}${Math.floor(performance.now())}`;
const FLOOR = `itest-people-${stamp}`;
const keep = { suites: process.env.OFFICE_SUITES, file: process.env.FLOOR_AFFILIATIONS_FILE };
const dir = mkdtempSync(join(tmpdir(), "floor-people-"));
const FILE = join(dir, "people.json");
const users: string[] = [];
let app: any;
let owner = "";
let sam = "";

async function person(name: string) {
  const u = await prisma.user.create({
    data: { name, usernameKey: `itest_people_${name.toLowerCase()}_${stamp}` },
  });
  users.push(u.id);
  return u.id;
}
const answer = (who: string, uid: string, action: string) =>
  app.inject({
    method: "POST",
    url: `/floors/${FLOOR}/people/${uid}`,
    payload: { action },
    headers: { authorization: `Bearer ${testToken(who)}` },
  });

beforeAll(async () => {
  process.env.OFFICE_SUITES = `${FLOOR}:brokerage`;
  process.env.FLOOR_AFFILIATIONS_FILE = FILE;
  owner = await person("Owner");
  sam = await person("Sam");
  await prisma.lobby.create({ data: { id: FLOOR, name: "Harbour", ownerId: owner } });
  const asked = { status: "requested", via: "owner", name: "Sam", at: new Date().toISOString() };
  writeFileSync(
    FILE,
    JSON.stringify({ floors: { [FLOOR]: { domains: [], people: { [sam]: asked } } } }),
  );
  app = await buildTestApp((a: any) =>
    floorAffiliationRoutes(a, { authFromHeader: testAuthFromHeader }),
  );
});

afterAll(async () => {
  for (const [name, was] of [
    ["OFFICE_SUITES", keep.suites],
    ["FLOOR_AFFILIATIONS_FILE", keep.file],
  ] as const)
    if (was === undefined) delete process.env[name];
    else process.env[name] = was;
  await app?.close();
  await prisma.lobby.deleteMany({ where: { id: FLOOR } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

it("answers for someone who asked", async () => {
  const r = await answer(owner, sam, "approve");
  expect(r.statusCode).toBe(200);
  expect(r.json().people).toMatchObject([{ id: sam, status: "approved", fathom: false }]);
  expect((await answer(sam, sam, "fathom_on")).statusCode).toBe(403);
});

it("knows nobody by a name that isn't on the list", async () => {
  const before = readFileSync(FILE, "utf8");
  for (const uid of ["nobody", "__proto__", "constructor", "toString"])
    for (const action of ["approve", "fathom_on", "remove"])
      expect((await answer(owner, uid, action)).statusCode).toBe(404);
  expect(readFileSync(FILE, "utf8")).toBe(before);
  expect(Object.keys(Object.prototype)).toEqual([]);
});
