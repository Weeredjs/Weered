// Seeds the LOCAL test database with what the office's own host needs to be
// walked as a signed-in member: an open floor, a firm's suite with rooms, and
// one member who owns the suite. Nothing here ever runs against production.
//
// Refuses to run unless DATABASE_URL points at the local database, because
// this writes users and lobbies.
//
//   cd apps/api
//   DATABASE_URL=postgresql://weered:weered@127.0.0.1:15432/weered_local \
//     node scripts/local-seed-office.mjs
//
// Start the local API with:
//   OFFICE_COMMONS_LOBBY=commons  OFFICE_SUITES=ravelstone:demo:brokerage
// The member is `karen_local`; a pass for her is made by whoever walks the
// site, from the local stack's own JWT_SECRET (scripts/local/README.md).

import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL || "";
if (!/@(127\.0\.0\.1|localhost):15432\//.test(url)) {
  console.error("REFUSING: DATABASE_URL is not the local test database (127.0.0.1:15432).");
  process.exit(1);
}
const prisma = new PrismaClient();

const FLOORS = [
  {
    id: "commons",
    name: "The Commons",
    description: "An open floor. Rooms, chat, and whoever is around.",
    accentColor: "#C6A15B",
    rooms: [
      ["commons-lounge", "Lounge", "Open talk. Drop in and say hello."],
      ["commons-quiet", "Quiet Room", "A word on the side."],
    ],
  },
  {
    id: "ravelstone",
    name: "Ravelstone Benefits",
    description: "Group benefits advisors. A made-up firm, for testing.",
    accentColor: "#E07A3F",
    layout: { v: 1, tabs: [], blocks: [], theme: { base: "#0C2A22" } },
    rooms: [
      ["ravelstone-board", "Boardroom", "Meetings and presentations."],
      ["ravelstone-front", "Front Room", "Open to visitors."],
    ],
  },
];

async function main() {
  const karen = await prisma.user.upsert({
    where: { usernameKey: "karen_local" },
    update: {},
    create: {
      usernameKey: "karen_local",
      name: "Karen Whitlock",
      signupSource: "office",
      proTitle: "Senior Benefits Advisor",
      proFirm: "Ravelstone Benefits",
      uiPrefs: { setup: "done" },
    },
  });
  for (const f of FLOORS) {
    const lobby = await prisma.lobby.upsert({
      where: { id: f.id },
      update: { ownerId: karen.id },
      create: {
        id: f.id,
        name: f.name,
        description: f.description,
        accentColor: f.accentColor,
        ownerId: karen.id,
        unlisted: true,
        ...(f.layout ? { layout: f.layout } : {}),
      },
    });
    for (const [id, name, description] of f.rooms) {
      await prisma.room.upsert({
        where: { id },
        update: { lobbyId: lobby.id },
        create: { id, name, description, lobbyId: lobby.id, ownerId: karen.id },
      });
    }
    await prisma.lobbyMember.upsert({
      where: { lobbyId_userId: { lobbyId: lobby.id, userId: karen.id } },
      update: { roleLevel: 5 },
      create: { lobbyId: lobby.id, userId: karen.id, name: karen.name, roleLevel: 5 },
    });
  }
  console.log(JSON.stringify({ id: karen.id, name: karen.name }));
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
