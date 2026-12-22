import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { listLimit } from "../lib/listLimit";
import { onSite, siteOf } from "../lib/messageSite";

type Opts = {
  authFromHeader: (h?: string) => { id: string } | null;
  VAPID_PUBLIC: string;
  sendPush: (
    userId: string,
    data: { title: string; body: string; url?: string; tag?: string },
  ) => Promise<void>;
};

/** The push services browsers use (Chrome, Firefox, Edge, Safari). */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
  /^web\.push\.apple\.com$/,
];
export function isPushEndpoint(v: unknown): boolean {
  if (typeof v !== "string" || v.length > 2000) return false;
  try {
    const u = new URL(v);
    return (
      u.protocol === "https:" &&
      (u.port === "" || u.port === "443") &&
      PUSH_HOSTS.some((h) => h.test(u.hostname))
    );
  } catch {
    return false;
  }
}
/** A browser's push key as it is kept (base64url), or null for anything else.
 *  A page may write it in plain base64: refusing the "+" and "/" of that
 *  turned away nearly every sign-up for five weeks (hardening 2026-12-22). */
export function pushKey(v: unknown, max: number): string | null {
  if (typeof v !== "string" || !v || v.length > max || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(v))
    return null;
  return v.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export default async function notificationsRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader, VAPID_PUBLIC, sendPush } = opts;

  app.post(
    "/push/subscribe",
    {
      schema: { tags: ["notifications"] },
    },
    async (req, reply) => {
      const viewer = authFromHeader((req as any).headers?.authorization);
      if (!viewer) return reply.code(401).send({ ok: false, error: "auth" });
      const { endpoint, keys } = req.body as any;
      if (!endpoint || !keys?.p256dh || !keys?.auth)
        return reply.code(400).send({ ok: false, error: "missing fields" });
      // A push goes to the browser's own push service and nowhere else: this
      // server posts to the address it is given, so it must be one of theirs
      // (fan-out audit, 2026-11-13).
      const p256dh = pushKey(keys.p256dh, 200);
      const auth = pushKey(keys.auth, 100);
      if (!isPushEndpoint(endpoint) || !p256dh || !auth)
        return reply.code(400).send({ ok: false, error: "not_a_push_service" });
      const mine = await prisma.pushSubscription.count({ where: { userId: viewer.id } });
      if (mine >= 20)
        await prisma.pushSubscription
          .deleteMany({
            where: {
              id: {
                in: (
                  await prisma.pushSubscription.findMany({
                    where: { userId: viewer.id },
                    orderBy: { createdAt: "asc" },
                    take: mine - 19,
                    select: { id: true },
                  })
                ).map((s) => s.id),
              },
            },
          })
          .catch(() => {});
      await prisma.pushSubscription.upsert({
        where: { endpoint },
        // The site it was turned on at: its alerts are that site's (lib/messageSite.ts).
        create: {
          userId: viewer.id,
          endpoint,
          p256dh,
          auth,
          site: siteOf(req),
        },
        update: { userId: viewer.id, p256dh, auth, site: siteOf(req) },
      });
      return reply.send({ ok: true });
    },
  );

  app.delete(
    "/push/subscribe",
    {
      schema: { tags: ["notifications"] },
    },
    async (req, reply) => {
      const viewer = authFromHeader((req as any).headers?.authorization);
      if (!viewer) return reply.code(401).send({ ok: false, error: "auth" });
      const { endpoint } = req.body as any;
      if (!endpoint) return reply.code(400).send({ ok: false, error: "missing endpoint" });
      await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: viewer.id } });
      return reply.send({ ok: true });
    },
  );

  app.get("/push/vapid-key", async (_req, reply) => {
    return reply.send({ ok: true, key: VAPID_PUBLIC });
  });

  app.post(
    "/push/expo-register",
    {
      schema: { tags: ["notifications"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      // A guest or a host pass has no account to hold a phone's alerts.
      if (!u || (u as any).guest || (u as any).host)
        return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body = (req as any).body || {};
      const token = typeof body.token === "string" ? body.token.trim().slice(0, 200) : "";
      const platform = typeof body.platform === "string" ? body.platform.slice(0, 10) : null;
      if (!token || !/^ExponentPushToken\[[^\]]+\]$/.test(token)) {
        return reply.code(400).send({ ok: false, error: "invalid_token" });
      }
      await prisma.expoPushToken.upsert({
        where: { token },
        update: { userId: u.id, platform, lastUsedAt: new Date() },
        create: { userId: u.id, token, platform },
      });
      // A handful of phones each: the ones not seen for longest go.
      const older = await prisma.expoPushToken.findMany({
        where: { userId: u.id },
        orderBy: { lastUsedAt: "desc" },
        skip: 10,
        select: { id: true },
      });
      if (older.length)
        await prisma.expoPushToken
          .deleteMany({ where: { id: { in: older.map((t) => t.id) } } })
          .catch(swallow);
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/push/debug",
    {
      schema: { tags: ["notifications"] },
      // Anyone can call this and what they send goes into the log: a few a
      // minute, and a few hundred characters of each, is all a phone's push
      // set-up ever needs to say.
      config: { rateLimit: { max: 12, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      const body = (req as any).body || {};
      const short = (v: unknown) =>
        v == null ? undefined : (typeof v === "string" ? v : JSON.stringify(v) || "").slice(0, 300);
      log.log("[push/debug]", {
        userId: u?.id || null,
        stage: short(body.stage),
        error: short(body.error),
        info: short(body.info),
      });
      return reply.send({ ok: true });
    },
  );

  app.delete(
    "/push/expo-register",
    {
      schema: { tags: ["notifications"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const body = (req as any).body || {};
      const token = typeof body.token === "string" ? body.token.trim() : "";
      if (!token) return reply.code(400).send({ ok: false, error: "invalid_token" });
      await prisma.expoPushToken.deleteMany({ where: { token, userId: u.id } }).catch(swallow);
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/push/test",
    {
      schema: { tags: ["notifications"] },
      config: { rateLimit: { max: 6, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const [webSubs, expoTokens] = await Promise.all([
        prisma.pushSubscription.count({ where: { userId: u.id } }),
        prisma.expoPushToken.count({ where: { userId: u.id } }),
      ]);
      if (webSubs === 0 && expoTokens === 0) {
        return reply.send({ ok: false, error: "no_tokens", webSubs, expoTokens });
      }
      await sendPush(u.id, {
        title: "Weered test push",
        body: "If you can see this, your device is wired up.",
        url: "/home",
        tag: "test",
      });
      return reply.send({ ok: true, webSubs, expoTokens });
    },
  );

  app.get("/notifications", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });

    const limit = listLimit((req as any).query?.limit, 50, 100);
    const cursor = (req as any).query?.cursor || undefined;

    // This site's bell items and the ones for both (lib/messageSite.ts).
    const site = onSite(siteOf(req));
    const where: any = { userId: u.id, ...site };
    if (cursor) where.createdAt = { lt: new Date(cursor) };

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.notification.count({ where: { userId: u.id, read: false, ...site } }),
    ]);

    return reply.send({
      ok: true,
      notifications: notifications.map((n: any) => ({
        ...n,
        createdAt: n.createdAt?.toISOString?.() || n.createdAt,
      })),
      unreadCount,
    });
  });

  app.patch(
    "/notifications/read",
    {
      schema: { tags: ["notifications"] },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });

      const body = (req as any).body || {};

      if (body.all) {
        await prisma.notification.updateMany({
          where: { userId: u.id, read: false, ...onSite(siteOf(req)) },
          data: { read: true },
        });
      } else if (Array.isArray(body.ids) && body.ids.length > 0) {
        await prisma.notification.updateMany({
          where: { id: { in: body.ids }, userId: u.id },
          data: { read: true },
        });
      }

      return reply.send({ ok: true });
    },
  );

  app.delete(
    "/notifications/:id",
    {
      schema: { tags: ["notifications"], params: z.object({ id: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });

      try {
        await prisma.notification.deleteMany({
          where: { id: (req as any).params.id, userId: u.id },
        });
      } catch (e) {
        swallow(e);
      }
      return reply.send({ ok: true });
    },
  );

  app.get("/notifications/unread-count", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });

    const count = await prisma.notification.count({
      where: { userId: u.id, read: false, ...onSite(siteOf(req)) },
    });
    return reply.send({ ok: true, count });
  });
}
