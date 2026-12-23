import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { swallow } from "./logger";
import { cutoffNow, forgetAccount } from "./sessionCutoff";
import { dropAlerts } from "./endSessions";
import { handOffCrews } from "./crewOwner";
import { forgetPerson } from "./floorAffiliation";
import { forgetRsvps } from "./floorCalendar";
import { dropLink } from "./fathomLink";
import { leaveGroup } from "./groupOwner";
import { dropPro } from "./proProfile";
import { dropOffice, officeOfUser } from "./myOffice";
import { closeLiveRoom } from "./putOut";
import { renameInOpenRooms } from "./liveAuthor";

/**
 * What deleting an account takes with it.
 *
 * The User row stays (messages and posts point at it) with nothing personal
 * left on it. Every column is in one of the two lists below, and a test
 * (test/unit/eraseAccount.test.ts) fails when a new one is in neither: linked
 * names were added to the account over the months and four of them were still
 * being shown and polled after it was deleted (hardening 2026-12-22).
 */
export const ERASED: Record<string, unknown> = {
  description: "",
  bio: null,
  statusText: null,
  statusEmoji: null,
  equippedFlairId: null,
  email: null,
  googleId: null,
  discordId: null,
  linkedinId: null,
  proTitle: null,
  proFirm: null,
  proLink: null,
  avatar: null,
  avatarColor: null,
  bannerUrl: null,
  lookBg: null,
  favoriteLobbyIds: [],
  steamId: null,
  twitchLogin: null,
  xboxGamertag: null,
  xboxXuid: null,
  startggSlug: null,
  psnAccountId: null,
  lichessUsername: null,
  chessComUsername: null,
  barUsername: null,
  barUserId: null,
  livePresence: Prisma.DbNull,
  uiPrefs: Prisma.DbNull,
  overlayToken: null,
  overlayConfig: Prisma.DbNull,
  locationOptIn: false,
  latitude: null,
  longitude: null,
  locationH3: null,
  locationUpdatedAt: null,
  lastSeenAt: null,
  lastSeenLocation: null,
};

/** Set by the deletion itself, or says nothing about who it was. */
export const KEPT = [
  "id",
  "name", // replaced
  "usernameKey", // replaced
  "deletedAt", // set
  "tokensValidAfter", // set
  "avatarFrame",
  "nameEffect",
  "panelBgColor",
  "panelAccentColor",
  "pillBgColor",
  "pillAccentColor",
  "notoriety",
  "paper",
  "lastDailyAt",
  "tier",
  "globalRole",
  "onboardingComplete",
  "isGuest",
  "guestExpiresAt",
  "mediaBannedUntil",
  "joinPolicy",
  "invitePolicy",
  // A ban outlives the account, and staff's record of why.
  "banned",
  "banReason",
  "bannedAt",
  "bannedBy",
  "presenceCheckedAt",
  "signupSource",
  "signupFrom",
  "signupLanding",
  "createdAt",
  "updatedAt",
];

/** A name nobody can have taken first. Made from the account's id, it could be
 *  registered by anyone, and the deletion then failed on every try. */
const goneName = () => `deleted_${randomBytes(6).toString("hex")}`;

const nameTaken = (e: any) => e?.code === "P2002";

/** Marks the account deleted and clears what's personal. Returns the name it
 *  goes by now. Throws if it couldn't, with nothing changed. */
async function clearAccount(userId: string): Promise<string> {
  for (let tries = 1; ; tries++) {
    const gone = goneName();
    try {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(ERASED as Prisma.UserUpdateInput),
            name: gone,
            usernameKey: gone,
            deletedAt: new Date(),
            tokensValidAfter: cutoffNow(),
          },
        });
        await tx.localAuth.deleteMany({ where: { userId } });
        await tx.pushSubscription.deleteMany({ where: { userId } });
        await tx.expoPushToken.deleteMany({ where: { userId } });
        await tx.userGameAccount.deleteMany({ where: { userId } });
        await tx.friendRequest.deleteMany({
          where: { OR: [{ fromId: userId }, { toId: userId }] },
        });
        const groups = await tx.groupMember.findMany({
          where: { userId, leftAt: null },
          select: { threadId: true },
        });
        for (const g of groups) await leaveGroup(tx, g.threadId, userId);
      });
      return gone;
    } catch (e) {
      if (!nameTaken(e) || tries >= 4) throw e;
    }
  }
}

/** The old name, copied into other rows as they were written: each copy goes
 *  by the new one. One failing never stops the rest. */
async function replaceCopies(userId: string, gone: string): Promise<void> {
  const copies: (() => Promise<unknown>)[] = [
    () => prisma.lobbyMember.updateMany({ where: { userId }, data: { name: gone } }),
    () => prisma.roomMember.updateMany({ where: { userId }, data: { name: gone } }),
    () => prisma.vaSlotClaim.updateMany({ where: { userId }, data: { userName: gone } }),
    () => prisma.lobbyMessage.updateMany({ where: { userId }, data: { userName: gone } }),
    () => prisma.roomMessage.updateMany({ where: { userId }, data: { userName: gone } }),
    () => prisma.crewMessage.updateMany({ where: { userId }, data: { userName: gone } }),
    () => prisma.forumPost.updateMany({ where: { authorId: userId }, data: { authorName: gone } }),
    () =>
      prisma.forumComment.updateMany({ where: { authorId: userId }, data: { authorName: gone } }),
    () => prisma.featureRequest.updateMany({ where: { userId }, data: { userName: gone } }),
    () => prisma.lobbyAdminMessage.updateMany({ where: { userId }, data: { userName: gone } }),
    () => prisma.npcMessage.updateMany({ where: { userId }, data: { userName: gone } }),
    () =>
      prisma.windroseBounty.updateMany({ where: { posterId: userId }, data: { posterName: gone } }),
    () =>
      prisma.windroseBounty.updateMany({
        where: { claimantId: userId },
        data: { claimantName: gone },
      }),
    () => prisma.tournamentEntry.updateMany({ where: { userId }, data: { displayName: gone } }),
    () => prisma.hllArtyScore.updateMany({ where: { userId }, data: { name: gone } }),
    () => prisma.helldiversStratScore.updateMany({ where: { userId }, data: { name: gone } }),
    () =>
      prisma.event.updateMany({
        where: { createdById: userId },
        data: { createdByName: gone },
      }),
    // Who a reply was to.
    ...(["roomMessage", "crewMessage", "directMessage", "groupMessage"] as const).map(
      (m) => () =>
        (prisma as any)[m].updateMany({
          where: { replyToUserId: userId },
          data: { replyToUserName: gone },
        }),
    ),
    () => prisma.lobbyJoinRequest.deleteMany({ where: { userId } }),
    () => prisma.crewJoinRequest.deleteMany({ where: { userId } }),
    // Alerts to them, and the ones about them in other people's bells.
    () => prisma.notification.deleteMany({ where: { OR: [{ userId }, { actorId: userId }] } }),
    () => leaveGroupBoards(userId, gone),
  ];
  for (const run of copies) await run().catch(swallow);
}

/** The looking-for-group posts: theirs close, and their place on others' opens. */
async function leaveGroupBoards(userId: string, gone: string) {
  await prisma.lfgPost.updateMany({
    where: { userId },
    data: { userName: gone, status: "CLOSED" },
  });
  const joined = await prisma.lfgPost.findMany({
    where: { OR: [{ players: { has: userId } }, { roleClaims: { has: userId } }] },
    select: {
      id: true,
      players: true,
      playerNames: true,
      roleClaims: true,
      roleClaimNames: true,
    },
    take: 1000,
  });
  for (const p of joined)
    await prisma.lfgPost.update({
      where: { id: p.id },
      data: {
        playerNames: p.playerNames.map((n, i) => (p.players[i] === userId ? gone : n)),
        roleClaimNames: p.roleClaimNames.map((n, i) => (p.roleClaims[i] === userId ? gone : n)),
      },
    });
}

/** Their own office: the room, its chat, and where it's kept. */
async function closeOwnOffice(userId: string) {
  const office = officeOfUser(userId);
  if (!office) return;
  closeLiveRoom(office.roomId, { type: "room:closed", roomId: office.roomId });
  await prisma.room.deleteMany({ where: { id: office.roomId } });
  dropOffice(userId);
}

/** Deletes an account at its owner's word. Lobbies and billing are the
 *  caller's (routes/profile.ts). */
export async function eraseAccount(userId: string): Promise<string> {
  const gone = await clearAccount(userId);
  forgetAccount(userId);
  await dropAlerts(userId);
  await handOffCrews(userId).catch(swallow);
  await prisma.crewMember.deleteMany({ where: { userId } }).catch(swallow);
  renameInOpenRooms(userId, gone);
  await replaceCopies(userId, gone);
  await closeOwnOffice(userId).catch(swallow);
  // The files beside the database: the firm lists with the e-mail they kept,
  // events they said yes to (their reminders went on), the sealed Fathom
  // sign-in, and the professional page.
  for (const drop of [forgetPerson, forgetRsvps, dropLink, dropPro]) {
    try {
      drop(userId);
    } catch (e) {
      swallow(e);
    }
  }
  return gone;
}
