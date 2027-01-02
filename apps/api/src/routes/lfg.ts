import { swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { roleHere } from "../lib/floorStaff";
import { lobbyBanGate, refusedHere } from "../lib/lobbyBanGate";
import type { CreateNotification } from "../lib/notifications";
import { keptOut, membersOnly } from "../lib/whoGetsIn";

/**
 * LFG metadata was stored as sent, any shape and any size, and served back in
 * every listing (audit 2026-09-26: a 500KB blob). The one client that sends it
 * (the D&D board) sends a handful of short labels, so that is all it may be: a
 * flat object of short strings, numbers and booleans.
 */
export function cleanLfgMetadata(raw: unknown): Record<string, string | number | boolean> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 12)) {
    const key = String(k).slice(0, 40);
    if (typeof v === "string") out[key] = v.slice(0, 100);
    else if (typeof v === "boolean") out[key] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  }
  return Object.keys(out).length ? out : null;
}

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  getGlobalRole: (userId: string) => Promise<string | null>;
  canAccessStaff: (role: string | null) => boolean;
  broadcastToLobby?: (lobbyId: string, event: any) => void;
  awardNotoriety?: (userId: string, action: string) => Promise<number | null>;
  createNotification?: CreateNotification;
};

export default async function lfgRoutes(app: FastifyInstance, opts: Opts) {
  // Someone banned from a lobby changes nothing in it (lib/lobbyBanGate.ts).
  app.addHook(
    "preHandler",
    lobbyBanGate((h?: string) => opts.authFromHeader(h) as any),
  );
  const {
    authFromHeader,
    getGlobalRole,
    canAccessStaff,
    broadcastToLobby,
    awardNotoriety,
    createNotification,
  } = opts;

  function reliabilityTier(completed: number): string {
    if (completed >= 50) return "Veteran";
    if (completed >= 20) return "Trusted";
    if (completed >= 5) return "Reliable";
    if (completed >= 1) return "Proven";
    return "New";
  }
  async function completionCounts(userIds: string[]): Promise<Record<string, number>> {
    const ids = Array.from(new Set(userIds.filter(Boolean)));
    if (ids.length === 0) return {};
    const rows = await prisma.notorietyEvent.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, action: "LFG_COMPLETED" },
      _count: { _all: true },
    });
    const out: Record<string, number> = {};
    for (const r of rows) out[r.userId] = r._count?._all ?? 0;
    return out;
  }

  app.get("/lfg/:lobbyId", async (req, reply) => {
    const lobbyId = String((req as any).params?.lobbyId || "");
    if (await keptOut(authFromHeader(req.headers.authorization), lobbyId))
      return reply.send({ ok: true, posts: [], membersOnly: true });
    const posts = await prisma.lfgPost.findMany({
      where: { lobbyId, status: { not: "CLOSED" } },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const counts = await completionCounts(posts.map((p: any) => p.userId));
    return reply.send({
      ok: true,
      posts: posts.map((p: any) => ({
        ...p,
        createdAt: p.createdAt?.toISOString(),
        updatedAt: p.updatedAt?.toISOString(),
        scheduledFor: p.scheduledFor?.toISOString() ?? null,
        hostCompleted: counts[p.userId] ?? 0,
        hostTier: reliabilityTier(counts[p.userId] ?? 0),
      })),
    });
  });

  app.get("/users/:userId/reliability", async (req, reply) => {
    const userId = String((req as any).params?.userId || "");
    const counts = await completionCounts([userId]);
    const completed = counts[userId] ?? 0;
    return reply.send({ ok: true, completed, tier: reliabilityTier(completed) });
  });

  app.post(
    "/lfg/:lobbyId",
    {
      schema: { tags: ["lfg"], params: z.object({ lobbyId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const lobbyId = String((req as any).params?.lobbyId || "");
      if (await membersOnly(reply, lobbyId, u)) return reply;
      const body: any = (req as any).body || {};

      const roleSlots: string[] = Array.isArray(body.roleSlots)
        ? body.roleSlots
            .map((r: any) => String(r).slice(0, 24))
            .filter(Boolean)
            .slice(0, 12)
        : [];
      const hasRoles = roleSlots.length > 0;
      const roleClaims = hasRoles ? roleSlots.map((_, i) => (i === 0 ? u.id : "")) : [];
      const roleClaimNames = hasRoles ? roleSlots.map((_, i) => (i === 0 ? u.name : "")) : [];

      const post = await prisma.lfgPost.create({
        data: {
          lobbyId,
          userId: u.id,
          userName: u.name,
          activity: String(body.activity || "").slice(0, 100),
          description: String(body.description || "").slice(0, 300),
          maxPlayers: hasRoles
            ? roleSlots.length
            : Math.min(Math.max(Number(body.maxPlayers) || 4, 2), 12),
          platform: String(body.platform || "crossplay").slice(0, 20),
          gameMode: body.gameMode ? String(body.gameMode).slice(0, 30) : null,
          rankTier: body.rankTier ? String(body.rankTier).slice(0, 30) : null,
          region: body.region ? String(body.region).slice(0, 10) : null,
          tags: Array.isArray(body.tags)
            ? body.tags.map((t: any) => String(t).slice(0, 30)).slice(0, 6)
            : [],
          metadata: cleanLfgMetadata(body.metadata) as any,
          roleSlots,
          roleClaims,
          roleClaimNames,
          scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : null,
          scheduledTz: String(body.scheduledTz || "").slice(0, 12),
          players: [u.id],
          playerNames: [u.name],
          status: hasRoles && roleSlots.length === 1 ? "FULL" : "OPEN",
        },
      });
      try {
        broadcastToLobby?.(lobbyId, {
          type: "tavern:posted",
          lobbyId,
          postId: post.id,
          userId: u.id,
          userName: u.name,
          activity: post.activity,
        });
      } catch (e) {
        swallow(e);
      }
      return reply.send({ ok: true, post });
    },
  );

  app.post(
    "/lfg/:postId/join",
    {
      schema: { tags: ["lfg"], params: z.object({ postId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const postId = String((req as any).params?.postId || "");

      const post = await prisma.lfgPost.findUnique({ where: { id: postId } });
      if (!post) return reply.code(404).send({ ok: false, error: "not_found" });
      if (await refusedHere(reply, post.lobbyId, u.id)) return reply;
      if (await membersOnly(reply, post.lobbyId, u)) return reply;
      if (post.status !== "OPEN")
        return reply
          .code(400)
          .send({ ok: false, error: "post_not_open", message: "This fireteam is no longer open." });
      if (post.players.includes(u.id))
        return reply.code(400).send({
          ok: false,
          error: "already_joined",
          message: "You're already in this fireteam.",
        });
      if (post.players.length >= post.maxPlayers)
        return reply
          .code(400)
          .send({ ok: false, error: "full", message: "This fireteam is full." });

      const players = [...post.players, u.id];
      const playerNames = [...post.playerNames, u.name];
      const status = players.length >= post.maxPlayers ? "FULL" : "OPEN";

      await prisma.lfgPost.update({
        where: { id: postId },
        data: { players, playerNames, status },
      });
      return reply.send({ ok: true, players, playerNames, status });
    },
  );

  app.post(
    "/lfg/:postId/leave",
    {
      schema: { tags: ["lfg"], params: z.object({ postId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const postId = String((req as any).params?.postId || "");

      const post = await prisma.lfgPost.findUnique({ where: { id: postId } });
      if (!post) return reply.code(404).send({ ok: false, error: "not_found" });

      const idx = post.players.indexOf(u.id);
      if (idx === -1) return reply.code(400).send({ ok: false, error: "not_in_post" });

      const players = post.players.filter((p: string) => p !== u.id);
      const playerNames = [...post.playerNames];
      playerNames.splice(idx, 1);
      const status = players.length === 0 ? "CLOSED" : "OPEN";

      await prisma.lfgPost.update({
        where: { id: postId },
        data: { players, playerNames, status },
      });
      return reply.send({ ok: true, status });
    },
  );

  app.delete(
    "/lfg/:postId",
    {
      schema: { tags: ["lfg"], params: z.object({ postId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const postId = String((req as any).params?.postId || "");

      const post = await prisma.lfgPost.findUnique({ where: { id: postId } });
      if (!post) return reply.code(404).send({ ok: false, error: "not_found" });

      const gr = roleHere(await getGlobalRole(u.id), u.id, post.lobbyId);
      if (post.userId !== u.id && !canAccessStaff(gr)) {
        return reply.code(403).send({ ok: false, error: "not_owner" });
      }

      await prisma.lfgPost.update({ where: { id: postId }, data: { status: "CLOSED" } });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/lfg/:postId/roles/:index/claim",
    {
      schema: {
        tags: ["lfg"],
        params: z.object({ postId: z.string().min(1), index: z.string().min(1) }),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const postId = String((req as any).params?.postId || "");
      const index = Number((req as any).params?.index);
      const post = await prisma.lfgPost.findUnique({ where: { id: postId } });
      if (!post) return reply.code(404).send({ ok: false, error: "not_found" });
      if (await refusedHere(reply, post.lobbyId, u.id)) return reply;
      if (await membersOnly(reply, post.lobbyId, u)) return reply;
      if (!Array.isArray(post.roleSlots) || post.roleSlots.length === 0)
        return reply.code(400).send({ ok: false, error: "not_a_role_post" });
      if (post.status === "CLOSED" || post.status === "COMPLETED")
        return reply.code(400).send({ ok: false, error: "post_closed" });
      if (index < 0 || index >= post.roleSlots.length)
        return reply.code(400).send({ ok: false, error: "bad_slot" });
      const claims: string[] = [...post.roleClaims];
      const names: string[] = [...post.roleClaimNames];
      if (claims.includes(u.id))
        return reply
          .code(400)
          .send({ ok: false, error: "already_in", message: "You already hold a slot." });
      if (claims[index])
        return reply
          .code(400)
          .send({ ok: false, error: "slot_taken", message: "That slot is taken." });
      claims[index] = u.id;
      names[index] = u.name;
      const players = claims.filter(Boolean);
      const status = players.length >= post.roleSlots.length ? "FULL" : "OPEN";
      await prisma.lfgPost.update({
        where: { id: postId },
        data: {
          roleClaims: claims,
          roleClaimNames: names,
          players,
          playerNames: names.filter(Boolean),
          status,
        },
      });
      if (post.userId !== u.id) {
        createNotification?.({
          userId: post.userId,
          type: "LOBBY_EVENT",
          title: `${u.name} claimed ${post.roleSlots[index]}`,
          body: post.activity,
          actorId: u.id,
          actorName: u.name,
          actionUrl: `/lobby/${post.lobbyId}`,
          meta: { postId },
        }).catch(swallow);
      }
      return reply.send({ ok: true, status, roleClaims: claims, roleClaimNames: names });
    },
  );

  app.post(
    "/lfg/:postId/roles/release",
    {
      schema: { tags: ["lfg"], params: z.object({ postId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const postId = String((req as any).params?.postId || "");
      const post = await prisma.lfgPost.findUnique({ where: { id: postId } });
      if (!post) return reply.code(404).send({ ok: false, error: "not_found" });
      const claims: string[] = [...(post.roleClaims || [])];
      const names: string[] = [...(post.roleClaimNames || [])];
      const idx = claims.indexOf(u.id);
      if (idx === -1) return reply.code(400).send({ ok: false, error: "not_in_post" });
      claims[idx] = "";
      names[idx] = "";
      const players = claims.filter(Boolean);
      const status = players.length === 0 ? "CLOSED" : "OPEN";
      await prisma.lfgPost.update({
        where: { id: postId },
        data: {
          roleClaims: claims,
          roleClaimNames: names,
          players,
          playerNames: names.filter(Boolean),
          status,
        },
      });
      return reply.send({ ok: true, status });
    },
  );

  app.post(
    "/lfg/:postId/complete",
    {
      schema: { tags: ["lfg"], params: z.object({ postId: z.string().min(1) }) },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const postId = String((req as any).params?.postId || "");
      const post = await prisma.lfgPost.findUnique({ where: { id: postId } });
      if (!post) return reply.code(404).send({ ok: false, error: "not_found" });
      if (post.userId !== u.id) return reply.code(403).send({ ok: false, error: "host_only" });
      await prisma.lfgPost.update({ where: { id: postId }, data: { status: "COMPLETED" } });
      for (const uid of post.players || []) awardNotoriety?.(uid, "LFG_COMPLETED").catch(swallow);
      return reply.send({ ok: true, status: "COMPLETED" });
    },
  );
}
