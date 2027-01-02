import type { Notification } from "@prisma/client";
import { prisma } from "./prisma";
import { swallow } from "./logger";
import { blockedWith } from "./blocks";
import { hideSpoilers } from "./spoilers";
import type { CreateNotification } from "./notifications";
import { thoseInside } from "./whoGetsIn";

// Who hears of a new comment, in the forum or under a news story: whoever it
// answers, anyone it names, and everyone who follows the thread (writing in one
// follows it). Only people who can still open it: the alert carries its words.

type Said = {
  post: { id: string; title: string; lobbyId: string | null };
  comment: { id: string; body: string };
  /** Who wrote the comment it answers. */
  answers?: string | null;
  by: { id: string; name: string };
  site: string;
};
type Deps = {
  createNotification: CreateNotification;
  resolveMentions: (text: string, actorId: string) => Promise<{ id: string }[]>;
};

const about = (key: string, equals: string) => ({ meta: { path: [key], equals } });

export async function tellOfComment(said: Said, deps: Deps): Promise<void> {
  const { post, comment, answers, by, site } = said;
  const title = post.title.length > 40 ? `${post.title.slice(0, 40)}...` : post.title;
  const body = hideSpoilers(comment.body.trim()).slice(0, 200);
  // To the comment itself, and inside its lobby: /forum drops a member out of
  // the community they were in.
  const thread = post.lobbyId
    ? `/lobby/${post.lobbyId}?view=feed&post=${post.id}`
    : `/forum/${post.id}`;
  const tell = (userId: string, title: string, kind: string) =>
    deps
      .createNotification({
        userId,
        type: "MENTION",
        title,
        body,
        actorId: by.id,
        actorName: by.name,
        actionUrl: `${thread}#c-${comment.id}`,
        meta: { kind, postId: post.id, commentId: comment.id },
        site,
      })
      .catch(swallow);

  // Once each, by the nearest reason: answered, then named, then following.
  const named = (await deps.resolveMentions(comment.body, by.id)).map((m) => m.id);
  const following = await prisma.forumSubscription.findMany({
    where: { postId: post.id },
    select: { userId: true },
  });
  const followers = following.map((f) => f.userId);
  const all = [...new Set([...(answers ? [answers] : []), ...named, ...followers])];
  const inside = await thoseInside(post.lobbyId, all);
  const told = new Set([by.id]);
  const next = (id: string) => inside.has(id) && !told.has(id) && !!told.add(id);
  if (answers && next(answers)) await tell(answers, `${by.name} replied to you`, "forum_reply");
  for (const id of named)
    if (next(id)) await tell(id, `${by.name} mentioned you in a thread`, "forum_mention");
  const ids = followers.filter(next);
  const waiting = await unseen(ids, post.id);
  const blocked = await blockedWith(by.id, [...waiting.keys()]);
  for (const id of ids) {
    const had = waiting.get(id);
    if (!had) await tell(id, `${by.name} replied to '${title}'`, "forum_thread");
    else if (!blocked.has(id)) await oneMore(had, title, body, comment.id);
  }
}

/** The item each of them has on this thread and hasn't looked at. */
async function unseen(ids: string[], postId: string): Promise<Map<string, Notification>> {
  const rows = await prisma.notification.findMany({
    where: {
      userId: { in: ids },
      read: false,
      AND: [about("kind", "forum_thread"), about("postId", postId)],
    },
  });
  return new Map(rows.map((n) => [n.userId, n]));
}

/** That item counts the new comment too, and still opens the first one they
 *  haven't read. One item each until they look: a lively story would otherwise
 *  ring every phone that ever wrote in it, at every comment. */
async function oneMore(had: Notification, title: string, body: string, commentId: string) {
  const meta: any = had.meta;
  const count = (Number(meta.count) || 1) + 1;
  await prisma.notification
    .update({
      where: { id: had.id },
      data: {
        title: `${count} new replies to '${title}'`,
        body,
        createdAt: new Date(),
        meta: { ...meta, count, commentId },
      },
    })
    .catch(swallow);
}

/** A comment that was taken down or deleted: its words leave the bells they
 *  rang. Someone who follows the thread keeps the item, without them. */
export async function unsayComment(id: string): Promise<void> {
  const its = about("commentId", id);
  await prisma.notification
    .updateMany({ where: { AND: [its, about("kind", "forum_thread")] }, data: { body: "" } })
    .catch(swallow);
  await prisma.notification
    .deleteMany({ where: { AND: [its, { NOT: about("kind", "forum_thread") }] } })
    .catch(swallow);
}

/** Words that were changed are changed there too. */
export async function resayComment(id: string, body: string): Promise<void> {
  await prisma.notification
    .updateMany({
      where: about("commentId", id),
      data: { body: hideSpoilers(body).slice(0, 200) },
    })
    .catch(swallow);
}

/** A whole thread that was taken down or deleted: nothing is left to open. */
export async function unsayPost(id: string): Promise<void> {
  await prisma.notification.deleteMany({ where: about("postId", id) }).catch(swallow);
}
