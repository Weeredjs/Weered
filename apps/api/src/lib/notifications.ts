import webpush from "web-push";
import { WebSocketServer } from "ws";
import { prisma } from "./prisma";
import { OPERATOR_FACE, send, type Sock } from "./roomState";
import { NotificationType } from "@prisma/client";
import { log, swallow } from "./logger";
import { reachesSocket } from "./messageSite";
import { blockedEitherWay } from "./blocks";

// Notification + push delivery (web-push + Expo) + DM helpers, extracted
// from index.ts. wss is injected from main() so the online-check and
// in-app delivery can reach every connected socket.
let _wss: WebSocketServer | null = null;
export function setNotificationsWss(w: WebSocketServer) {
  _wss = w;
}

export const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:support@weered.ca";
if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

/** A live frame to every tab the person has open; with `site`, only that
 *  site's tabs (a Weered conversation never pops up on Reply All). */
export function dmDeliver(toUserId: string, payload: object, site?: string | null) {
  for (const sock of (_wss as any)?.clients ?? []) {
    if (sock.user?.id === toUserId && reachesSocket(site, sock)) {
      send(sock, payload);
    }
  }
}

export function send_to_user(userId: string, payload: object) {
  dmDeliver(userId, payload);
}

/** Whether they have the site open; with `site`, that one. A tab on the other
 *  is not told of it, so it's no reason to skip the push (hardening 2026-12-22). */
export function isUserOnline(userId: string, site?: string | null): boolean {
  for (const sock of (_wss as any)?.clients ?? []) {
    if (sock.user?.id === userId && reachesSocket(site, sock)) return true;
  }
  return false;
}

/**
 * Whether they may be looking at the site: a page of theirs is open and, on a
 * phone, in front. This is what an alert waits for, not isUserOnline: a phone
 * keeps its line for a while after the page is put away, and all through a call
 * with the screen off, so news for them went to a page nobody could see.
 */
export function isLooking(userId: string, site?: string | null): boolean {
  for (const sock of (_wss as any)?.clients ?? []) {
    if (sock.user?.id === userId && !sock.putAway && reachesSocket(site, sock)) return true;
  }
  return false;
}

/** { type: "page:away", away }: a phone's page was put away, or is back in front. */
export function notePutAway(sock: any, msg: { away?: unknown }) {
  sock.putAway = msg.away === true;
}

let _operatorUserId: string | null = null;
export async function getOperatorUserId(): Promise<string> {
  if (_operatorUserId) return _operatorUserId;
  try {
    const op = await prisma.user.upsert({
      where: { usernameKey: "operator" },
      // Its face is the system's to set, so the profile and hover card follow it.
      update: { ...OPERATOR_FACE },
      create: {
        usernameKey: "operator",
        name: "The Operator",
        ...OPERATOR_FACE,
        bio: "I'm the system. Type /help anywhere if you need a hand.",
      },
    });
    _operatorUserId = op.id;
    return op.id;
  } catch (e) {
    log.error("[getOperatorUserId]", e);
    throw e;
  }
}

export async function seedWelcomeDM(toUserId: string): Promise<void> {
  try {
    const fromId = await getOperatorUserId();
    if (fromId === toUserId) return;
    const body = `Welcome to Weered. This is the Burner: your DMs, friends and crew all dock here.

Find a lobby for your game or community under Browse, then hop into one of its rooms. Voice works in every room.

Stuck? Reply here, or type @operator in any chat. — The Operator`;
    const dm = await prisma.directMessage.create({
      data: { fromId, toId: toUserId, body, site: "weered" },
    });
    dmDeliver(
      toUserId,
      {
        type: "dm:message",
        message: {
          id: dm.id,
          fromId,
          toId: toUserId,
          body: dm.body,
          createdAt: dm.createdAt.toISOString(),
        },
      },
      "weered",
    );
  } catch (e) {
    log.error("[seedWelcomeDM]", e);
  }
}

export async function sendWebPush(
  userId: string,
  data: { title: string; body: string; url?: string; tag?: string },
  site?: string | null,
) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return;
  // About one site's messages: only the alerts turned on at that site (and
  // older ones, which say no site), so a Weered message never pops up under
  // Reply All's name (hardening 2026-12-20).
  const subs = await prisma.pushSubscription.findMany({
    where: site ? { userId, OR: [{ site: null }, { site }] } : { userId },
  });
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(data),
        // A push service answers in well under a second; one that doesn't
        // must not hold a connection open for good.
        { timeout: 10_000 },
      );
    } catch (e: any) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(swallow);
      }
    }
  }
}

export async function sendExpoPush(
  userId: string,
  data: { title: string; body: string; url?: string; tag?: string },
) {
  const tokens = await prisma.expoPushToken.findMany({ where: { userId } });
  if (tokens.length === 0) return;
  const messages = tokens.map((t: any) => ({
    to: t.token,
    title: data.title,
    body: data.body || "",
    sound: "default",
    // Now, not when the phone next wakes by itself; on the app's one channel.
    priority: "high",
    channelId: "default",
    data: { url: data.url || "/", tag: data.tag },
  }));
  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      signal: AbortSignal.timeout(15_000),
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return;
    const json: any = await res.json().catch(() => null);
    const tickets: any[] = json?.data || [];
    for (let i = 0; i < tickets.length; i++) {
      const ticket = tickets[i];
      const token = tokens[i];
      if (!token) continue;
      if (ticket?.status === "error" && ticket?.details?.error === "DeviceNotRegistered") {
        await prisma.expoPushToken.delete({ where: { id: token.id } }).catch(swallow);
      }
    }
  } catch (e) {
    swallow(e);
  }
}

export async function sendPush(
  userId: string,
  data: { title: string; body: string; url?: string; tag?: string },
  site?: string | null,
) {
  // The phone app is Weered's: Reply All's alerts don't go to it.
  await Promise.all([
    sendWebPush(userId, data, site),
    site === "ra" ? Promise.resolve() : sendExpoPush(userId, data),
  ]);
}

/**
 * Every signed-in socket, in or out of a room: site-wide broadcasts and live
 * banners. Returns how many people it reached. Broadcast used to go only to
 * sockets in a room and reported them as everyone (ops audit 2026-11-01).
 */
export function sendToEveryone(payload: any): number {
  const people = new Set<string>();
  for (const sock of (_wss as any)?.clients ?? []) {
    const id = sock.user?.id;
    if (!id) continue;
    people.add(id);
    send(sock as Sock, payload);
  }
  return people.size;
}

/** Something for a person's bell, and their phone. */
export type Alert = {
  userId: string;
  /** One of the database's own kinds: it refuses any other, and the alert is
   *  lost with only the log hearing of it. */
  type: NotificationType;
  title: string;
  body?: string;
  actionUrl?: string;
  actorId?: string;
  actorName?: string;
  meta?: any;
  /** The site it belongs on (a message's bell item); none = both. */
  site?: string;
  /** False when the caller sends its own push for it. */
  push?: boolean;
};
/** createNotification, as the routes and workers are handed it. They used to
 *  take anything here, so nobody was ever told of a reply on the forum: it went
 *  out as a kind that doesn't exist (2027-01-01). */
export type CreateNotification = (a: Alert) => Promise<unknown>;

export async function createNotification(opts: Alert): Promise<boolean> {
  try {
    // Someone they blocked, or who blocked them, never reaches their bell:
    // here, once, for every kind (requests, invites, replies, mentions). What
    // the site itself has to say still does.
    if (
      opts.actorId &&
      opts.actorId !== opts.userId &&
      opts.type !== "SYSTEM" &&
      (await blockedEitherWay(opts.userId, opts.actorId))
    )
      return false;
    const notif = await prisma.notification.create({
      data: {
        userId: opts.userId,
        type: opts.type,
        title: opts.title,
        body: opts.body || "",
        actionUrl: opts.actionUrl || null,
        actorId: opts.actorId || null,
        actorName: opts.actorName || null,
        meta: opts.meta || undefined,
        site: opts.site || null,
      },
    });
    let matched = 0;
    const socketUserIds: string[] = [];
    for (const sock of (_wss as any)?.clients ?? []) {
      const sid = sock.user?.id;
      if (sid) socketUserIds.push(sid);
      if (sid === opts.userId && reachesSocket(opts.site, sock)) {
        matched++;
        send(sock as Sock, {
          type: "notification:new",
          notification: {
            ...notif,
            createdAt: notif.createdAt?.toISOString?.() || notif.createdAt,
          },
        });
      }
    }
    log.log(
      "[notification]",
      opts.type,
      "target=" + opts.userId,
      "total_clients=" + ((_wss as any)?.clients ?? []).size,
      "authed_count=" + socketUserIds.length,
      "matched=" + matched,
    );
    if (matched === 0 && socketUserIds.length > 0) {
      log.log("[notification] target not found among:", JSON.stringify(socketUserIds.slice(0, 10)));
    }
    if (opts.push !== false && !isLooking(opts.userId, opts.site)) {
      sendPush(
        opts.userId,
        {
          title: opts.title,
          body: opts.body || "",
          url: opts.actionUrl || "/home",
          tag: `notif:${opts.type}:${notif.id}`,
        },
        opts.site,
      ).catch(swallow);
    }
    return true;
  } catch (e) {
    log.error("[notification] create failed", e);
    return false;
  }
}
