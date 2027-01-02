import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { countComment } from "../lib/forumCount";
import { prisma } from "../lib/prisma";
import { roleHere } from "../lib/floorStaff";
import { logLobbyAudit } from "../lib/lobbyAudit";
import { MEMBER_FLAGS, patternIsSlow, regexAllowance, testWithin } from "../lib/timedRegex";
import {
  type GlobalRole,
  LobbyRole,
  ForumReportReason,
  ForumReportStatus,
  ForumModActionKind,
  ForumAutoModKind,
  ForumAutoModAction,
} from "@prisma/client";
import { listLimit } from "../lib/listLimit";
import { createNotification } from "../lib/notifications";
import { unsayComment, unsayPost } from "../lib/threadNews";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  getGlobalRole: (userId: string) => Promise<string | null>;
  canAccessStaff: (role: string | null) => boolean;
  getLobbyRole: (userId: string, lobbyId: string) => Promise<LobbyRole | null>;
};

const REPORT_REASONS = [
  "SPAM",
  "HARASSMENT",
  "HATE_SPEECH",
  "NSFW",
  "MISINFORMATION",
  "OFF_TOPIC",
  "OTHER",
];
const REPORT_STATUSES = ["PENDING", "REVIEWED", "ACTIONED", "DISMISSED"];
const AUTOMOD_KINDS = ["REGEX_FILTER", "KARMA_MIN", "ACCOUNT_AGE_MIN", "LINK_BLOCK", "WORD_BLOCK"];
const AUTOMOD_ACTIONS = ["REPORT", "REMOVE", "SHADOW_REMOVE", "REQUIRE_REVIEW"];
// Every rule is tried on every post and comment in its lobby, so there is a
// ceiling on how many a lobby has and on how long a rule's lists are.
const AUTOMOD_MAX_RULES = 50;
const AUTOMOD_MAX_LIST = 200;
const AUTOMOD_MAX_WORD = 60;

/** Who a rule's report comes from: AUTOMOD_USER_ID, else one of the site's
 *  staff. (It asked for two roles that don't exist, the query was refused, and
 *  no rule set to "Report" had ever filed one: hardening 2026-12-22.) */
let _automodReporterId: string | null = null;
async function getAutomodReporterId(): Promise<string> {
  if (_automodReporterId) return _automodReporterId;
  const fromEnv = process.env.AUTOMOD_USER_ID;
  if (fromEnv) {
    const u = await prisma.user.findUnique({ where: { id: fromEnv }, select: { id: true } });
    if (u) {
      _automodReporterId = u.id;
      return u.id;
    }
  }
  const staff = await prisma.user.findFirst({
    where: { globalRole: { in: ["GOD", "ADMIN", "STAFF"] }, deletedAt: null, banned: false },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (staff) {
    _automodReporterId = staff.id;
    return staff.id;
  }
  throw new Error("no_user_for_automod_reporter");
}

async function isLobbyModOrStaff(
  userId: string,
  lobbyId: string | null,
  opts: Opts,
): Promise<{ ok: boolean; isOwner: boolean; isStaff: boolean }> {
  const role = roleHere(await opts.getGlobalRole(userId), userId, lobbyId) as GlobalRole;
  if (opts.canAccessStaff(role)) return { ok: true, isOwner: false, isStaff: true };
  if (!lobbyId) return { ok: false, isOwner: false, isStaff: false };
  const lr = await opts.getLobbyRole(userId, lobbyId);
  const isOwner = lr === LobbyRole.OWNER;
  const isMod = lr === LobbyRole.MOD || isOwner;
  return { ok: isMod, isOwner, isStaff: false };
}
async function isLobbyOwnerOrStaff(userId: string, lobbyId: string, opts: Opts): Promise<boolean> {
  const role = roleHere(await opts.getGlobalRole(userId), userId, lobbyId) as GlobalRole;
  if (opts.canAccessStaff(role)) return true;
  const lr = await opts.getLobbyRole(userId, lobbyId);
  return lr === LobbyRole.OWNER;
}

/** Whoever wrote it took it down: a moderator doesn't put it back up. */
const deletedByAuthor = (it: { authorId: string; removedById: string | null }) =>
  it.removedById === it.authorId;

export async function recordModAction(
  lobbyId: string | null,
  modId: string,
  kind: ForumModActionKind,
  targetType: "POST" | "COMMENT" | "USER",
  targetId: string,
  reason: string,
  meta: any = {},
) {
  try {
    return await prisma.forumModAction.create({
      data: {
        lobbyId: lobbyId || null,
        modId,
        kind,
        targetType,
        targetId,
        // The moderation log's own note: kept to a size, whoever sends it.
        reason: String(reason || "").slice(0, 1000),
        meta: meta || {},
      },
    });
  } catch {
    return null;
  }
}

export async function runAutoMod(
  lobbyId: string | null,
  content: { kind: "POST" | "COMMENT"; title?: string; body: string; authorId: string },
): Promise<{
  blocked: boolean;
  action?: ForumAutoModAction;
  ruleId?: string;
  ruleName?: string;
  reason?: string;
}> {
  if (!lobbyId) return { blocked: false };
  let rules: any[] = [];
  try {
    rules = await prisma.forumAutoModRule.findMany({
      where: { lobbyId, enabled: true },
      orderBy: { createdAt: "asc" },
      take: AUTOMOD_MAX_RULES,
    });
  } catch {
    return { blocked: false };
  }
  if (!rules.length) return { blocked: false };

  const text = `${content.title || ""} ${content.body || ""}`;
  const lowerText = text.toLowerCase();

  let user: { id: string; createdAt: Date } | null = null;
  async function getUser() {
    if (user) return user;
    user = await prisma.user.findUnique({
      where: { id: content.authorId },
      select: { id: true, createdAt: true },
    });
    return user;
  }

  // Every pattern on this post shares 60 ms, 20 ms each at most: fifty rules
  // that each ran out of time held the thread five seconds a post.
  const allowance = regexAllowance(60, 20);
  let unread: any = null;
  for (const rule of rules) {
    const cfg = rule.config || {};
    let trigger = false;
    let reason = "";
    try {
      if (rule.kind === ForumAutoModKind.REGEX_FILTER) {
        const pattern = String(cfg.pattern || "");
        if (!pattern) continue;
        // A lobby's own moderators wrote this pattern. It runs with a time
        // limit (lib/timedRegex.ts); one that runs out of time is turned off,
        // so it is tried once and never again.
        const ms = allowance.next();
        if (!ms) {
          unread = unread || rule;
          continue;
        }
        const t0 = performance.now();
        const r = testWithin(pattern, String(cfg.flags || "i"), text, ms);
        allowance.spend(performance.now() - t0);
        if (r.timedOut) {
          // Not read, so not waved through either: a moderator gets to look.
          unread = unread || rule;
          // On a text of ordinary length it is the pattern that is slow, and
          // three times turns its rule off. A very long one says nothing of the
          // pattern: anyone could switch a rule off by pasting three of them.
          if (text.length <= 3000) await strikeRule(rule.id, pattern).catch(swallow);
          continue;
        }
        if (r.matched) {
          trigger = true;
          reason = `regex match: ${pattern}`;
        }
      } else if (rule.kind === ForumAutoModKind.WORD_BLOCK) {
        const words: string[] = Array.isArray(cfg.words)
          ? cfg.words.slice(0, AUTOMOD_MAX_LIST)
          : [];
        for (const w of words) {
          const lw = String(w || "")
            .toLowerCase()
            .trim();
          if (lw && lowerText.includes(lw)) {
            trigger = true;
            reason = `blocked word: ${lw}`;
            break;
          }
        }
      } else if (rule.kind === ForumAutoModKind.LINK_BLOCK) {
        const allowed: string[] = Array.isArray(cfg.allowedDomains)
          ? cfg.allowedDomains.slice(0, AUTOMOD_MAX_LIST).map((d: any) => String(d).toLowerCase())
          : [];
        const urlRe = /https?:\/\/([^\s/]+)/gi;
        let m: RegExpExecArray | null;
        while ((m = urlRe.exec(text)) !== null) {
          const host = String(m[1] || "").toLowerCase();
          const ok = allowed.some((d) => host === d || host.endsWith("." + d));
          if (!ok) {
            trigger = true;
            reason = `disallowed link host: ${host}`;
            break;
          }
        }
      } else if (rule.kind === ForumAutoModKind.KARMA_MIN) {
        const min = Number(cfg.min || 0);
        const agg = await prisma.forumPost.aggregate({
          where: { lobbyId, authorId: content.authorId },
          _sum: { score: true },
        });
        const cAgg = await prisma.forumComment.aggregate({
          where: { authorId: content.authorId, post: { lobbyId } },
          _sum: { score: true },
        });
        const total = (agg._sum.score || 0) + (cAgg._sum.score || 0);
        if (total < min) {
          trigger = true;
          reason = `lobby karma ${total} < ${min}`;
        }
      } else if (rule.kind === ForumAutoModKind.ACCOUNT_AGE_MIN) {
        const minDays = Number(cfg.minDays || 0);
        const u = await getUser();
        if (u) {
          const ageDays = (Date.now() - u.createdAt.getTime()) / 86400000;
          if (ageDays < minDays) {
            trigger = true;
            reason = `account age ${ageDays.toFixed(1)}d < ${minDays}d`;
          }
        }
      }
    } catch (e) {
      swallow(e);
    }

    if (trigger) {
      return {
        blocked: rule.action === ForumAutoModAction.REMOVE,
        action: rule.action,
        ruleId: rule.id,
        ruleName: rule.name,
        reason,
      };
    }
  }
  if (unread)
    return {
      blocked: false,
      action: ForumAutoModAction.REQUIRE_REVIEW,
      ruleId: unread.id,
      ruleName: unread.name,
      reason: "the pattern ran out of time on this one, so it wasn't checked",
    };
  return { blocked: false };
}

/** A pattern ran out of time on an ordinary post. The third time turns its rule
 *  off, marked slow (only a new pattern switches it back on), and the lobby's
 *  owner is told. Read again first: the rule may have been changed since. */
async function strikeRule(id: string, pattern: string) {
  const rule = await prisma.forumAutoModRule.findUnique({ where: { id } });
  const cfg: any = rule?.config || {};
  if (!rule?.enabled || String(cfg.pattern || "") !== pattern) return;
  const strikes = Number(cfg.strikes || 0) + 1;
  const off = strikes >= 3;
  await prisma.forumAutoModRule.update({
    where: { id },
    data: off
      ? { enabled: false, config: { ...cfg, strikes, slow: true } }
      : { config: { ...cfg, strikes } },
  });
  if (!off) return;
  log.warn(`[automod] rule ${id} turned off: its pattern ran out of time`);
  const lobby = await prisma.lobby.findUnique({
    where: { id: rule.lobbyId },
    select: { ownerId: true, name: true },
  });
  if (!lobby?.ownerId) return;
  await createNotification({
    userId: lobby.ownerId,
    type: "SYSTEM",
    title: `A forum rule in ${lobby.name} was turned off`,
    body: `"${rule.name}" took too long to check a post three times. Give it a simpler pattern to switch it back on.`,
    actionUrl: `/lobby/${rule.lobbyId}/admin/automod`,
  });
}

export async function autoModTick() {
  try {
    const now = new Date();
    const locked = await prisma.forumPost.findMany({
      where: { locked: true },
      select: { id: true, lobbyId: true },
    });
    for (const p of locked) {
      // The moment is kept on the lock's own record. It used to be put into the
      // post's tags, which turned the list into something no page could show:
      // locking a post took its tags off for good (hardening 2026-12-22).
      const lock = await prisma.forumModAction.findFirst({
        where: { targetType: "POST", targetId: p.id, kind: "POST_LOCK" },
        orderBy: { createdAt: "desc" },
        select: { meta: true },
      });
      const ua = (lock?.meta as any)?.unlockAt;
      if (ua && new Date(ua).getTime() <= now.getTime()) {
        await prisma.forumPost.update({ where: { id: p.id }, data: { locked: false } });
        await recordModAction(
          p.lobbyId || null,
          "system",
          "POST_UNLOCK",
          "POST",
          p.id,
          "scheduled auto-unlock",
          { auto: true },
        );
      }
    }
  } catch (e) {
    swallow(e);
  }
}

/** A change to a lobby's rules goes in its log, like every other setting. */
function ruleAudit(
  by: { id: string; name?: string },
  lobbyId: string,
  type: string,
  rule: { id: string; name: string; kind: unknown; action: unknown; enabled: boolean },
) {
  void logLobbyAudit({
    lobbyId,
    type,
    actorId: by.id,
    actorName: by.name || "",
    targetId: rule.id,
    note: `${rule.name} (${rule.kind}, ${rule.action}${rule.enabled ? "" : ", off"})`,
  }).catch(swallow);
}

export default async function forumModRoutes(app: FastifyInstance, opts: Opts) {
  const { authFromHeader } = opts;

  app.post("/forum/reports", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const { postId, commentId, reason, detail } = (req as any).body || {};
    const pid = postId ? String(postId).trim() : "";
    const cid = commentId ? String(commentId).trim() : "";
    if ((!pid && !cid) || (pid && cid))
      return reply.code(400).send({ error: "must_specify_one_target" });
    if (!REPORT_REASONS.includes(String(reason || "")))
      return reply.code(400).send({ error: "invalid_reason" });

    if (pid) {
      const exists = await prisma.forumPost.findUnique({
        where: { id: pid },
        select: { id: true },
      });
      if (!exists) return reply.code(404).send({ error: "post_not_found" });
    } else {
      const exists = await prisma.forumComment.findUnique({
        where: { id: cid },
        select: { id: true },
      });
      if (!exists) return reply.code(404).send({ error: "comment_not_found" });
    }

    const dupe = await prisma.forumReport.findFirst({
      where: { reporterId: u.id, ...(pid ? { postId: pid } : { commentId: cid }) },
      select: { id: true },
    });
    if (dupe) return reply.code(400).send({ error: "already_reported" });

    const report = await prisma.forumReport.create({
      data: {
        postId: pid || null,
        commentId: cid || null,
        reporterId: u.id,
        reason: reason as ForumReportReason,
        detail: String(detail || "").slice(0, 2000),
      },
    });
    return reply.send({ ok: true, report });
  });

  app.get("/forum/reports", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const lobbyId = String((req as any).query?.lobbyId || "").trim() || null;
    const status = String((req as any).query?.status || "PENDING").toUpperCase();
    const limit = listLimit((req as any).query?.limit, 50, 200);

    const perm = await isLobbyModOrStaff(u.id, lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });

    const where: any = {};
    if (REPORT_STATUSES.includes(status)) where.status = status;
    if (lobbyId) {
      where.OR = [{ post: { lobbyId } }, { comment: { post: { lobbyId } } }];
    }

    const rows = await prisma.forumReport.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        post: {
          select: {
            id: true,
            title: true,
            body: true,
            authorId: true,
            authorName: true,
            lobbyId: true,
            removedAt: true,
            locked: true,
          },
        },
        comment: {
          select: {
            id: true,
            postId: true,
            body: true,
            authorId: true,
            authorName: true,
            removedAt: true,
          },
        },
      },
    });
    const reporterIds = [...new Set(rows.map((r) => r.reporterId))];
    const reporters = await prisma.user.findMany({
      where: { id: { in: reporterIds } },
      select: { id: true, name: true },
    });
    const repMap: Record<string, string> = {};
    for (const r of reporters) repMap[r.id] = r.name;
    const out = rows.map((r) => ({ ...r, reporterName: repMap[r.reporterId] || "Unknown" }));
    return reply.send({ ok: true, reports: out });
  });

  app.patch("/forum/reports/:id", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const { status, actionTaken } = (req as any).body || {};
    if (!REPORT_STATUSES.includes(String(status)))
      return reply.code(400).send({ error: "invalid_status" });

    const existing = await prisma.forumReport.findUnique({
      where: { id },
      include: {
        post: { select: { lobbyId: true } },
        comment: { select: { post: { select: { lobbyId: true } } } },
      },
    });
    if (!existing) return reply.code(404).send({ error: "not_found" });
    const lobbyId = existing.post?.lobbyId || existing.comment?.post?.lobbyId || null;
    const perm = await isLobbyModOrStaff(u.id, lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });

    const updated = await prisma.forumReport.update({
      where: { id },
      data: {
        status: status as ForumReportStatus,
        actionTaken: actionTaken ? String(actionTaken).slice(0, 500) : existing.actionTaken,
        reviewedById: u.id,
        reviewedAt: new Date(),
      },
    });
    return reply.send({ ok: true, report: updated });
  });

  app.post("/forum/posts/:id/remove", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const reason = String((req as any).body?.reason || "");
    const post = await prisma.forumPost.findUnique({
      where: { id },
      select: { id: true, lobbyId: true },
    });
    if (!post) return reply.code(404).send({ error: "not_found" });
    const perm = await isLobbyModOrStaff(u.id, post.lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    await prisma.forumPost.update({
      where: { id },
      data: { removedAt: new Date(), removedById: u.id, removeReason: reason.slice(0, 500) },
    });
    await recordModAction(post.lobbyId, u.id, "POST_REMOVE", "POST", id, reason);
    await unsayPost(id);
    return reply.send({ ok: true });
  });

  app.post("/forum/posts/:id/restore", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const post = await prisma.forumPost.findUnique({
      where: { id },
      select: { id: true, lobbyId: true, authorId: true, removedById: true },
    });
    if (!post) return reply.code(404).send({ error: "not_found" });
    const perm = await isLobbyModOrStaff(u.id, post.lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    if (deletedByAuthor(post)) return reply.code(409).send({ error: "deleted_by_author" });
    await prisma.forumPost.update({
      where: { id },
      data: { removedAt: null, removedById: null, removeReason: null },
    });
    await recordModAction(post.lobbyId, u.id, "POST_RESTORE", "POST", id, "");
    return reply.send({ ok: true });
  });

  app.post("/forum/posts/:id/lock", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const reason = String((req as any).body?.reason || "");
    const unlockAtRaw = (req as any).body?.unlockAt;
    let unlockAt: Date | null = null;
    if (unlockAtRaw) {
      const d = new Date(unlockAtRaw);
      if (!Number.isNaN(d.getTime())) unlockAt = d;
    }
    const post = await prisma.forumPost.findUnique({
      where: { id },
      select: { id: true, lobbyId: true },
    });
    if (!post) return reply.code(404).send({ error: "not_found" });
    const perm = await isLobbyModOrStaff(u.id, post.lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    await prisma.forumPost.update({ where: { id }, data: { locked: true } });
    await recordModAction(post.lobbyId, u.id, "POST_LOCK", "POST", id, reason, {
      unlockAt: unlockAt ? unlockAt.toISOString() : null,
    });
    return reply.send({ ok: true });
  });

  app.post("/forum/posts/:id/unlock", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const post = await prisma.forumPost.findUnique({
      where: { id },
      select: { id: true, lobbyId: true },
    });
    if (!post) return reply.code(404).send({ error: "not_found" });
    const perm = await isLobbyModOrStaff(u.id, post.lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    await prisma.forumPost.update({ where: { id }, data: { locked: false } });
    await recordModAction(post.lobbyId, u.id, "POST_UNLOCK", "POST", id, "");
    return reply.send({ ok: true });
  });

  app.post("/forum/posts/:id/pin", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const pinned = (req as any).body?.pinned !== false;
    const post = await prisma.forumPost.findUnique({
      where: { id },
      select: { id: true, lobbyId: true },
    });
    if (!post) return reply.code(404).send({ error: "not_found" });
    const perm = await isLobbyModOrStaff(u.id, post.lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    if (!perm.isOwner && !perm.isStaff) {
      const role = await opts.getGlobalRole(u.id);
      if (!opts.canAccessStaff(role)) return reply.code(403).send({ error: "forbidden" });
    }
    await prisma.forumPost.update({ where: { id }, data: { pinned } });
    await recordModAction(post.lobbyId, u.id, pinned ? "POST_PIN" : "POST_UNPIN", "POST", id, "");
    return reply.send({ ok: true, pinned });
  });

  app.post("/forum/comments/:id/remove", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const reason = String((req as any).body?.reason || "");
    const c = await prisma.forumComment.findUnique({
      where: { id },
      select: { id: true, authorId: true, postId: true, removedAt: true },
    });
    if (!c) return reply.code(404).send({ error: "not_found" });
    const post = await prisma.forumPost.findUnique({
      where: { id: c.postId },
      select: { lobbyId: true },
    });
    let allowed = c.authorId === u.id;
    if (!allowed) {
      const perm = await isLobbyModOrStaff(u.id, post?.lobbyId || null, opts);
      allowed = perm.ok;
    }
    if (!allowed) return reply.code(403).send({ error: "forbidden" });
    await prisma.forumComment.update({
      where: { id },
      data: { removedAt: new Date(), removedById: u.id, removeReason: reason.slice(0, 500) },
    });
    if (!c.removedAt) await countComment(c.postId, -1);
    await unsayComment(id);
    await recordModAction(post?.lobbyId || null, u.id, "COMMENT_REMOVE", "COMMENT", id, reason);
    return reply.send({ ok: true });
  });

  app.post("/forum/comments/:id/restore", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const c = await prisma.forumComment.findUnique({
      where: { id },
      select: { id: true, postId: true, removedAt: true, authorId: true, removedById: true },
    });
    if (!c) return reply.code(404).send({ error: "not_found" });
    const post = await prisma.forumPost.findUnique({
      where: { id: c.postId },
      select: { lobbyId: true },
    });
    const perm = await isLobbyModOrStaff(u.id, post?.lobbyId || null, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    if (deletedByAuthor(c)) return reply.code(409).send({ error: "deleted_by_author" });
    await prisma.forumComment.update({
      where: { id },
      data: { removedAt: null, removedById: null, removeReason: null },
    });
    if (c.removedAt) await countComment(c.postId, 1);
    await recordModAction(post?.lobbyId || null, u.id, "COMMENT_RESTORE", "COMMENT", id, "");
    return reply.send({ ok: true });
  });

  app.get("/forum/mod-actions", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const lobbyId = String((req as any).query?.lobbyId || "").trim() || null;
    const modId = String((req as any).query?.modId || "").trim() || null;
    const limit = listLimit((req as any).query?.limit, 50, 200);
    const perm = await isLobbyModOrStaff(u.id, lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    const where: any = {};
    if (lobbyId) where.lobbyId = lobbyId;
    if (modId) where.modId = modId;
    const rows = await prisma.forumModAction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    const modIds = [...new Set(rows.map((r) => r.modId))];
    const mods = await prisma.user.findMany({
      where: { id: { in: modIds } },
      select: { id: true, name: true },
    });
    const mmap: Record<string, string> = {};
    for (const m of mods) mmap[m.id] = m.name;
    return reply.send({
      ok: true,
      actions: rows.map((r) => ({
        ...r,
        modName: mmap[r.modId] || (r.modId === "system" ? "system" : "Unknown"),
      })),
    });
  });

  app.get("/forum/automod", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const lobbyId = String((req as any).query?.lobbyId || "").trim();
    if (!lobbyId) return reply.code(400).send({ error: "lobbyId_required" });
    const perm = await isLobbyModOrStaff(u.id, lobbyId, opts);
    if (!perm.ok) return reply.code(403).send({ error: "forbidden" });
    const rules = await prisma.forumAutoModRule.findMany({
      where: { lobbyId },
      orderBy: { createdAt: "desc" },
    });
    return reply.send({ ok: true, rules });
  });

  app.post(
    "/forum/automod",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ error: "unauthorized" });
      const { lobbyId, name, kind, config, action, enabled } = (req as any).body || {};
      if (!lobbyId || typeof lobbyId !== "string")
        return reply.code(400).send({ error: "lobbyId_required" });
      if (!name || typeof name !== "string")
        return reply.code(400).send({ error: "name_required" });
      if (!AUTOMOD_KINDS.includes(String(kind)))
        return reply.code(400).send({ error: "invalid_kind" });
      if (!AUTOMOD_ACTIONS.includes(String(action)))
        return reply.code(400).send({ error: "invalid_action" });
      const isOwner = await isLobbyOwnerOrStaff(u.id, lobbyId, opts);
      if (!isOwner) return reply.code(403).send({ error: "forbidden" });
      const cfg = validateAutoModConfig(kind, config);
      if (cfg.error) return reply.code(400).send({ error: cfg.error, message: cfg.message });
      const have = await prisma.forumAutoModRule.count({ where: { lobbyId } });
      if (have >= AUTOMOD_MAX_RULES)
        return reply.code(400).send({
          error: "too_many_rules",
          message: `A lobby can have ${AUTOMOD_MAX_RULES} auto-moderation rules. Remove one to add another.`,
        });
      const rule = await prisma.forumAutoModRule.create({
        data: {
          lobbyId,
          name: String(name).slice(0, 100),
          kind: kind as ForumAutoModKind,
          config: cfg.value,
          action: action as ForumAutoModAction,
          enabled: enabled !== false,
          createdById: u.id,
        },
      });
      ruleAudit(u, lobbyId, "automod_rule_add", rule);
      return reply.send({ ok: true, rule });
    },
  );

  app.patch(
    "/forum/automod/:id",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ error: "unauthorized" });
      const id = String((req as any).params?.id || "");
      const existing = await prisma.forumAutoModRule.findUnique({ where: { id } });
      if (!existing) return reply.code(404).send({ error: "not_found" });
      const isOwner = await isLobbyOwnerOrStaff(u.id, existing.lobbyId, opts);
      if (!isOwner) return reply.code(403).send({ error: "forbidden" });
      const body = (req as any).body || {};
      const data: any = {};
      if (typeof body.name === "string") data.name = body.name.slice(0, 100);
      if (typeof body.enabled === "boolean") data.enabled = body.enabled;
      if (body.action && AUTOMOD_ACTIONS.includes(body.action)) data.action = body.action;
      if (body.kind && AUTOMOD_KINDS.includes(body.kind)) data.kind = body.kind;
      if (body.config !== undefined) {
        const cfg = validateAutoModConfig(data.kind || existing.kind, body.config);
        if (cfg.error) return reply.code(400).send({ error: cfg.error, message: cfg.message });
        data.config = cfg.value;
      } else if (data.kind && data.kind !== existing.kind) {
        // A rule of another kind needs that kind's settings with it.
        return reply.code(400).send({ error: "config_required" });
      } else if (data.enabled === true && existing.kind === ForumAutoModKind.REGEX_FILTER) {
        // Switching a pattern back on: one that ran out of time on a post stays
        // off until its pattern changes, and any other is checked again.
        const old: any = existing.config || {};
        if (old.slow)
          return reply.code(400).send({
            error: "slow_pattern",
            message:
              "This rule was turned off because its pattern took too long. Change the pattern to turn it back on.",
          });
        const cfg = validateAutoModConfig(existing.kind, old);
        if (cfg.error) return reply.code(400).send({ error: cfg.error, message: cfg.message });
      }
      const rule = await prisma.forumAutoModRule.update({ where: { id }, data });
      ruleAudit(u, existing.lobbyId, "automod_rule_edit", rule);
      return reply.send({ ok: true, rule });
    },
  );

  app.delete("/forum/automod/:id", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ error: "unauthorized" });
    const id = String((req as any).params?.id || "");
    const existing = await prisma.forumAutoModRule.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "not_found" });
    const isOwner = await isLobbyOwnerOrStaff(u.id, existing.lobbyId, opts);
    if (!isOwner) return reply.code(403).send({ error: "forbidden" });
    await prisma.forumAutoModRule.delete({ where: { id } });
    ruleAudit(u, existing.lobbyId, "automod_rule_remove", existing);
    return reply.send({ ok: true });
  });
}

// A list in a rule: at most AUTOMOD_MAX_LIST entries of AUTOMOD_MAX_WORD
// characters. Over that, the rule is refused with the reason; nothing is cut.
function ruleList(
  raw: unknown,
  what: string,
): { list?: string[]; error?: string; message?: string } {
  if (!Array.isArray(raw)) return { list: [] };
  if (raw.length > AUTOMOD_MAX_LIST)
    return {
      error: "list_too_long",
      message: `A rule can list ${AUTOMOD_MAX_LIST} ${what} at most. This one lists ${raw.length}.`,
    };
  const list: string[] = [];
  for (const item of raw) {
    const s = (typeof item === "string" || typeof item === "number" ? String(item) : "").trim();
    if (!s) continue;
    if (s.length > AUTOMOD_MAX_WORD)
      return {
        error: "entry_too_long",
        message: `Each entry can be ${AUTOMOD_MAX_WORD} characters at most.`,
      };
    list.push(s);
  }
  return { list };
}

function validateAutoModConfig(
  kind: string,
  raw: any,
): { value?: any; error?: string; message?: string } {
  const cfg = raw && typeof raw === "object" ? raw : {};
  if (kind === "REGEX_FILTER") {
    const pattern = String(cfg.pattern || "");
    if (!pattern) return { error: "pattern_required" };
    if (pattern.length > 200) return { error: "pattern_too_long" };
    const flags = String(cfg.flags || "i");
    if (!MEMBER_FLAGS.test(flags))
      return { error: "invalid_flags", message: "A pattern's flags can be i, m, s and u." };
    try {
      new RegExp(pattern, flags);
    } catch {
      return { error: "invalid_regex" };
    }
    if (patternIsSlow(pattern, flags))
      return {
        error: "slow_pattern",
        message:
          "That pattern can take too long on some text. Simplify it: avoid a repeat inside a repeat, like (a+)+.",
      };
    return { value: { pattern, flags } };
  }
  if (kind === "WORD_BLOCK") {
    const words = ruleList(cfg.words, "words");
    if (words.error) return words;
    if (!words.list!.length) return { error: "words_required" };
    return { value: { words: words.list } };
  }
  if (kind === "LINK_BLOCK") {
    const domains = ruleList(cfg.allowedDomains, "sites");
    if (domains.error) return domains;
    return { value: { allowedDomains: domains.list!.map((d) => d.toLowerCase()) } };
  }
  if (kind === "KARMA_MIN") {
    const min = Number(cfg.min);
    if (!Number.isFinite(Number(min))) return { error: "min_required" };
    return { value: { min } };
  }
  if (kind === "ACCOUNT_AGE_MIN") {
    const minDays = Number(cfg.minDays);
    if (!Number.isFinite(Number(minDays)) || minDays < 0) return { error: "minDays_required" };
    return { value: { minDays } };
  }
  return { error: "unknown_kind" };
}

export async function applyAutoModSideEffects(
  lobbyId: string | null,
  content: { kind: "POST" | "COMMENT"; title?: string; body: string; authorId: string },
): Promise<{
  blocked: boolean;
  ruleId?: string;
  ruleName?: string;
  reason?: string;
  action?: ForumAutoModAction;
  sideEffect?: { removedAt?: Date; removedById?: string | null; removeReason?: string };
}> {
  const result = await runAutoMod(lobbyId, content);
  if (!result.action) return { blocked: false };
  if (result.action === ForumAutoModAction.REMOVE) {
    return {
      blocked: true,
      ruleId: result.ruleId,
      ruleName: result.ruleName,
      reason: result.reason,
      action: result.action,
    };
  }
  if (result.action === ForumAutoModAction.SHADOW_REMOVE) {
    const reporterId = await getAutomodReporterId().catch(() => null);
    return {
      blocked: false,
      ruleId: result.ruleId,
      ruleName: result.ruleName,
      reason: result.reason,
      action: result.action,
      sideEffect: {
        removedAt: new Date(),
        // Never its author's: what they delete themselves is gone for them too.
        removedById: reporterId,
        removeReason: `Auto-mod: ${result.ruleName || ""}`,
      },
    };
  }
  return {
    blocked: false,
    ruleId: result.ruleId,
    ruleName: result.ruleName,
    reason: result.reason,
    action: result.action,
  };
}

/** Whether a rule's answer goes to the moderators' queue: "Report" and
 *  "Require review" both do. (The second used to swap the post's tags for a
 *  note no page read, its reason out in public.) */
export const goesToQueue = (action?: ForumAutoModAction) =>
  action === ForumAutoModAction.REPORT || action === ForumAutoModAction.REQUIRE_REVIEW;

export async function fileAutoModReport(
  target: { kind: "POST" | "COMMENT"; id: string },
  ruleName: string | undefined,
  reason: string | undefined,
) {
  try {
    const reporterId = await getAutomodReporterId();
    await prisma.forumReport.create({
      data: {
        postId: target.kind === "POST" ? target.id : null,
        commentId: target.kind === "COMMENT" ? target.id : null,
        reporterId,
        reason: ForumReportReason.OTHER,
        detail: `Auto-mod: ${ruleName || ""}${reason ? ` — ${reason}` : ""}`.slice(0, 2000),
      },
    });
  } catch (e) {
    swallow(e);
  }
}
