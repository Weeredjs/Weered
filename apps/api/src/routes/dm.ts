import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { z } from "zod";
import { checkChatRateLimit, checkUrlSpam } from "../lib/chatHelpers";
import { answerOperatorDm } from "../lib/operatorDm";
import { hideSpoilers } from "../lib/spoilers";
import { alertPage, onSite, siteOf } from "../lib/messageSite";
import { getOperatorUserId, isLooking } from "../lib/notifications";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  resolveUserId: (raw: string) => Promise<string>;
  fetchReactionsForTargets: (targetType: string, ids: string[]) => Promise<Record<string, any[]>>;
  dmDeliver: (peerId: string, payload: any, site?: string | null) => void;
  isUserOnline: (userId: string, site?: string | null) => boolean;
  sendPush: (
    userId: string,
    payload: { title: string; body: string; url?: string; tag?: string },
    site?: string | null,
  ) => Promise<void>;
};

export default async function dmRoutes(app: FastifyInstance, opts: Opts) {
  const {
    authFromHeader,
    resolveUserId,
    fetchReactionsForTargets,
    dmDeliver,
    isUserOnline,
    sendPush,
  } = opts;

  app.get("/dm/conversations", async (req, reply) => {
    const viewer = authFromHeader((req.headers as any).authorization);
    if (!viewer) return reply.code(401).send({ error: "Unauthorized" });
    // The latest 2,000 are plenty for a conversation list; it used to read
    // every message ever exchanged (red team 2026-11-01, finding 27).
    // Old notes to self (sending one is refused now) stay out of the list.
    // Only this site's conversations (lib/messageSite.ts).
    const msgs = await prisma.directMessage.findMany({
      where: {
        AND: [{ OR: [{ fromId: viewer.id }, { toId: viewer.id }] }, onSite(siteOf(req))],
        NOT: { fromId: viewer.id, toId: viewer.id },
      },
      orderBy: { createdAt: "desc" },
      take: 2000,
      select: { fromId: true, toId: true, body: true, createdAt: true, readAt: true },
    });
    const peers = new Map<string, any>();
    for (const m of msgs) {
      const peerId = m.fromId === viewer.id ? m.toId : m.fromId;
      if (!peers.has(peerId))
        peers.set(peerId, {
          peerId,
          lastMessage: hideSpoilers(m.body),
          lastAt: m.createdAt,
          unread: 0,
        });
      if (m.toId === viewer.id && !m.readAt) peers.get(peerId).unread++;
    }
    const peerIds = Array.from(peers.keys());
    const users = await prisma.user.findMany({
      where: { id: { in: peerIds } },
      select: { id: true, name: true, usernameKey: true, avatar: true, avatarColor: true } as any,
    });
    const result = users.map((u: any) => ({
      ...u,
      online: isUserOnline(u.id),
      ...peers.get(u.id),
    }));
    return reply.send({ ok: true, conversations: result });
  });

  app.get("/dm/unread", async (req, reply) => {
    const viewer = authFromHeader((req.headers as any).authorization);
    if (!viewer) return reply.code(401).send({ error: "Unauthorized" });
    try {
      const unread = await prisma.directMessage.groupBy({
        by: ["fromId"],
        where: {
          toId: viewer.id,
          readAt: null,
          NOT: { fromId: viewer.id },
          ...onSite(siteOf(req)),
        },
        _count: { id: true },
      });
      const counts: Record<string, number> = {};
      for (const row of unread) counts[row.fromId] = row._count.id;
      return reply.send({ counts });
    } catch (e) {
      log.error("[dm/unread]", e);
      return reply.code(500).send({ error: "Server error" });
    }
  });

  app.get("/dm/previews", async (req, reply) => {
    const u = authFromHeader(req.headers.authorization);
    if (!u) return reply.code(401).send({ ok: false });

    const recentDms = await prisma.directMessage.findMany({
      where: {
        AND: [{ OR: [{ fromId: u.id }, { toId: u.id }] }, onSite(siteOf(req))],
        NOT: { fromId: u.id, toId: u.id },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, fromId: true, toId: true, body: true, createdAt: true, readAt: true },
    });

    const byPeer = new Map<string, any>();
    for (const dm of recentDms) {
      const peerId = dm.fromId === u.id ? dm.toId : dm.fromId;
      if (!byPeer.has(peerId)) {
        byPeer.set(peerId, {
          peerId,
          lastMessage: hideSpoilers(dm.body || "").slice(0, 100),
          lastTs: dm.createdAt,
          isFromMe: dm.fromId === u.id,
          unread: dm.toId === u.id && !dm.readAt,
        });
      }
    }

    const peers = [...byPeer.values()].slice(0, 5);

    const peerIds = peers.map((p: any) => p.peerId);
    const users =
      peerIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: peerIds } },
            select: { id: true, name: true, avatar: true },
          })
        : [];
    const userMap = new Map<string, any>(users.map((u: any) => [u.id, u]));

    const previews = peers.map((p) => ({
      ...p,
      peerName: userMap.get(p.peerId)?.name || "Unknown",
      peerAvatar: userMap.get(p.peerId)?.avatar || null,
    }));

    return reply.send({ ok: true, previews });
  });

  app.get("/dm/:peerId", async (req, reply) => {
    const viewer = authFromHeader((req.headers as any).authorization);
    if (!viewer) return reply.code(401).send({ error: "Unauthorized" });
    const { peerId: rawPeerId } = req.params as any;
    if (!rawPeerId) return reply.code(400).send({ error: "Missing peerId" });
    const peerId = await resolveUserId(rawPeerId);
    const site = siteOf(req);
    try {
      const latest = await prisma.directMessage.findMany({
        where: {
          AND: [
            {
              OR: [
                { fromId: viewer.id, toId: peerId },
                { fromId: peerId, toId: viewer.id },
              ],
            },
            onSite(site),
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          fromId: true,
          toId: true,
          body: true,
          createdAt: true,
          readAt: true,
          editedAt: true,
          deletedAt: true,
          replyToId: true,
          replyToUserId: true,
          replyToUserName: true,
          replyToBody: true,
        } as any,
      });
      const messages = latest.reverse();
      await prisma.directMessage.updateMany({
        where: { fromId: peerId, toId: viewer.id, readAt: null, ...onSite(site) },
        data: { readAt: new Date() },
      });
      const reactionsByMsg = await fetchReactionsForTargets(
        "DIRECT_MESSAGE",
        messages.map((m) => m.id),
      );
      return reply.send({
        messages: messages.map((m: any) => ({
          ...m,
          createdAt: m.createdAt.toISOString(),
          readAt: m.readAt?.toISOString() ?? null,
          editedAt: m.editedAt?.toISOString() ?? null,
          deletedAt: m.deletedAt?.toISOString() ?? null,
          reactions: reactionsByMsg[m.id] || [],
        })),
      });
    } catch (e) {
      log.error("[dm GET]", e);
      return reply.code(500).send({ error: "Server error" });
    }
  });

  app.post(
    "/dm/:peerId",
    {
      schema: {
        tags: ["dm"],
        params: z.object({ peerId: z.string().min(1) }),
        body: z.object({ body: z.string().min(1) }).passthrough(),
      },
    },
    async (req, reply) => {
      const viewer = authFromHeader((req.headers as any).authorization);
      if (!viewer) return reply.code(401).send({ error: "Unauthorized" });
      const { peerId: rawPeerId } = req.params as any;
      const peerId = await resolveUserId(rawPeerId);
      const body: any = (req as any).body || {};
      const text = typeof body.body === "string" ? body.body.trim().slice(0, 2000) : "";
      if (!text) return reply.code(400).send({ error: "Empty message" });
      if (peerId === viewer.id)
        return reply.code(400).send({ error: "You can't message yourself." });
      const site = siteOf(req);
      // The Operator is Weered's and knows nothing of Reply All.
      if (site === "ra" && peerId === (await getOperatorUserId().catch(() => "")))
        return reply.code(400).send({ error: "The Operator answers on weered.ca." });
      // The same gates as the socket path (dm:send). This route skipped all
      // three, so a blocked user could still DM through it (review 2026-10-06).
      const urlCheck = checkUrlSpam(text);
      if (!urlCheck.ok)
        return reply.code(400).send({ error: urlCheck.reason || "Message blocked" });
      const rate = checkChatRateLimit(viewer.id);
      if (!rate.ok) return reply.code(429).send({ error: rate.reason, retryInMs: rate.retryInMs });
      const blocked = await prisma.userBlock
        .findFirst({
          where: {
            OR: [
              { blockerId: viewer.id, blockedId: peerId },
              { blockerId: peerId, blockedId: viewer.id },
            ],
          },
          select: { blockerId: true },
        })
        .catch(() => null);
      if (blocked)
        return reply.code(403).send({
          error:
            blocked.blockerId === viewer.id
              ? "You've blocked this user. Unblock them in Settings to send messages."
              : "Message not delivered.",
        });

      let replyData: any = {};
      const rawReplyToId = typeof body.replyToId === "string" ? body.replyToId : "";
      if (rawReplyToId) {
        try {
          const parent = await prisma.directMessage.findUnique({ where: { id: rawReplyToId } });
          if (parent && !(parent as any).deletedAt) {
            const sameThread =
              (parent.fromId === viewer.id && parent.toId === peerId) ||
              (parent.fromId === peerId && parent.toId === viewer.id);
            if (sameThread) {
              const parentUser = await prisma.user.findUnique({
                where: { id: parent.fromId },
                select: { name: true },
              });
              replyData = {
                replyToId: parent.id,
                replyToUserId: parent.fromId,
                replyToUserName: parentUser?.name || "?",
                replyToBody: String(parent.body || "").slice(0, 120),
              };
            }
          }
        } catch (e) {
          swallow(e);
        }
      }

      try {
        const dm = await prisma.directMessage.create({
          data: { fromId: viewer.id, toId: peerId, body: text, site, ...replyData },
          select: {
            id: true,
            fromId: true,
            toId: true,
            body: true,
            createdAt: true,
            replyToId: true,
            replyToUserId: true,
            replyToUserName: true,
            replyToBody: true,
          } as any,
        });
        const payload = {
          type: "dm:message",
          message: { ...dm, createdAt: (dm as any).createdAt.toISOString() },
        };
        dmDeliver(peerId, payload, site);
        // The sender's other pages show it too (sockets/messaging.ts dm:send).
        const clientId = typeof body.clientId === "string" ? body.clientId.slice(0, 128) : "";
        dmDeliver(viewer.id, { type: "dm:sent", clientId, message: payload.message }, site);
        if (!isLooking(peerId, site)) {
          sendPush(
            peerId,
            {
              title: `DM from ${viewer.name}`,
              body: text.slice(0, 120),
              url: alertPage(site, { dm: viewer.id }),
              tag: `dm:${viewer.id}`,
            },
            site,
          ).catch(swallow);
        }
        // A DM to The Operator gets an answer here too (the mobile app and the
        // web fallback send through this route).
        void answerOperatorDm(viewer.id, peerId, !!(viewer as any).guest, site);
        return reply.send({
          ok: true,
          message: { ...dm, createdAt: (dm as any).createdAt.toISOString() },
        });
      } catch (e) {
        log.error("[dm POST]", e);
        return reply.code(500).send({ error: "Server error" });
      }
    },
  );

  app.patch(
    "/dm/:peerId/read",
    {
      schema: { tags: ["dm"], params: z.object({ peerId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const viewer = authFromHeader((req.headers as any).authorization);
      if (!viewer) return reply.code(401).send({ error: "Unauthorized" });
      const { peerId } = req.params as any;
      try {
        await prisma.directMessage.updateMany({
          where: { fromId: peerId, toId: viewer.id, readAt: null, ...onSite(siteOf(req)) },
          data: { readAt: new Date() },
        });
        return reply.send({ ok: true });
      } catch (e) {
        log.error("[dm/read PATCH]", e);
        return reply.code(500).send({ error: "Server error" });
      }
    },
  );
}
