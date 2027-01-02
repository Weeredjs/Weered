import type { ForumComment, ForumPost } from "@prisma/client";
import { prisma } from "./prisma";
import { isLobbyDeleted } from "./lobbyDelete";
import { isLobbyBanned } from "./lobbyBanCache";
import { countComment } from "./forumCount";
import { resayComment, unsayComment } from "./threadNews";
import { applyAutoModSideEffects, fileAutoModReport, goesToQueue } from "../routes/forum-mod";

// Changing the words of a forum post or comment (what's said under a news story
// is a comment there too). Only whoever wrote them can: a moderator takes
// something down, and nobody rewrites what somebody else said. New words get
// every check a new post's do, and alert nobody.

/** How long each may be, new or changed. */
export const WORDS = { title: 200, post: 10_000, comment: 5_000 };

type Answer = { code: number; send: Record<string, unknown> };
const no = (code: number, error: string, more: object = {}): Answer => ({
  code,
  send: { error, ...more },
});

export async function editPost(
  userId: string,
  post: ForumPost,
  sent: { title?: string; body?: string },
): Promise<Answer> {
  const title = (sent.title ?? post.title).trim();
  const body = (sent.body ?? post.body).trim();
  if (!title || !body) return no(400, "Title and body required");
  if (title.length > WORDS.title) return no(400, "Title too long");
  if (body.length > WORDS.post) return no(400, "Body too long");
  return change("POST", userId, post, post, { title, body });
}

export async function editComment(userId: string, id: string, sent: string): Promise<Answer> {
  const row = await prisma.forumComment.findUnique({ where: { id }, include: { post: true } });
  if (!row) return no(404, "Comment not found");
  const { post, ...comment } = row;
  const body = sent.trim();
  if (!body) return no(400, "Comment body required");
  if (body.length > WORDS.comment) return no(400, "Comment too long");
  return change("COMMENT", userId, comment, post, { body });
}

async function change(
  kind: "POST" | "COMMENT",
  userId: string,
  was: ForumPost | ForumComment,
  thread: ForumPost,
  to: { title?: string; body: string },
): Promise<Answer> {
  if (isLobbyDeleted(thread.lobbyId)) return no(404, "Post not found");
  if (was.authorId !== userId) return no(403, "not_yours");
  if (was.removedAt) return no(403, "taken_down");
  if (thread.locked) return no(403, "Post is locked");
  if (await isLobbyBanned(thread.lobbyId, userId)) return no(403, "lobby_banned");

  const saved = (now: ForumPost | ForumComment): Answer => ({
    code: 200,
    send:
      kind === "POST"
        ? { ok: true, post: now }
        : { ok: true, comment: { ...now, removed: !!now.removedAt } },
  });
  const title = "title" in was ? was.title : undefined;
  if (to.body === was.body && to.title === title) return saved(was);

  const rule = await applyAutoModSideEffects(thread.lobbyId, { kind, ...to, authorId: userId });
  if (rule.blocked) return no(400, "automod_blocked", { reason: rule.reason, rule: rule.ruleName });

  const on = kind === "POST" ? { postId: was.id } : { commentId: was.id };
  const where = { id: was.id };
  const data = { ...to, editedAt: new Date(), ...rule.sideEffect };
  const [, now] = await prisma.$transaction([
    // A report nobody has been through yet is about the words as they were. It
    // keeps those, or whoever wrote them could change them before it's read.
    prisma.forumReport.updateMany({
      where: { ...on, status: "PENDING", said: null },
      data: { said: title === undefined ? was.body : `${title}\n\n${was.body}` },
    }),
    kind === "POST"
      ? prisma.forumPost.update({ where, data })
      : prisma.forumComment.update({ where, data }),
  ]);

  if (kind === "COMMENT" && now.removedAt) await countComment(thread.id, -1);
  // The bells it rang say what it says now.
  if (kind === "COMMENT")
    await (now.removedAt ? unsayComment(was.id) : resayComment(was.id, to.body));

  // Into the moderators' queue when a rule says so, once however often it changes.
  if (
    goesToQueue(rule.action) &&
    !(await prisma.forumReport.count({
      where: { ...on, status: "PENDING", detail: { startsWith: "Auto-mod:" } },
    }))
  )
    await fileAutoModReport({ kind, id: was.id }, rule.ruleName, rule.reason);
  return saved(now);
}
