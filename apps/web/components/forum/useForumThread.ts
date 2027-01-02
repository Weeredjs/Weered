"use client";
// A thread's comments and everything that can be done to one: vote, reply,
// edit, report, remove, restore, delete. Shared by the forum's post page
// (PostDetail.tsx) and the front page's stories (news/StoryThread.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { forumFetch } from "./ForumHelpers";
import type { CommentT, NodeCtx } from "./CommentNode";
import { treeInsert, treeMap, treeStanding } from "../../lib/commentTree";
import { weeredConfirm } from "../../lib/confirm";
import { weeredForumReport } from "../../lib/forumReport";
import { weeredToast } from "../../lib/toast";
import { forMembers, whyNot } from "../../lib/forumWhy";

type Hover = Pick<NodeCtx, "openHover" | "hoverClose">;

/** What the server answered, or null when it couldn't be reached. */
export const ask = (path: string, method?: string, body?: object) =>
  forumFetch(path, { method, body: body && JSON.stringify(body) }).catch(() => null);

/** One of a thread's buttons. Null when it didn't go through, which it says. */
export async function press(path: string, body?: object, method = "POST") {
  const data = await ask(path, method, body);
  if (data?.ok) return data;
  weeredToast.error(whyNot(data));
  return null;
}

/** `onCount` hears how many comments were added or taken away, none when one was
 *  changed. With no postId there is nothing to read yet, and the first comment
 *  goes where `open` says. */
export function useForumThread<P = any>(
  postId: string,
  { onCount, open }: { onCount?: (by: number) => void; open?: () => Promise<string> } = {},
) {
  const [post, setPost] = useState<P | null>(null);
  const [comments, setComments] = useState<CommentT[]>([]);
  const [isMod, setIsMod] = useState(false);
  const [loading, setLoading] = useState(!!postId);
  const [offline, setOffline] = useState(false);
  // The community it's in, when only its members may read there.
  const [shut, setShut] = useState<{ id: string; name: string } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    const data = await ask(`/forum/posts/${postId}`);
    setOffline(!data);
    setShut((forMembers(data) && data.lobby) || null);
    if (data?.ok) {
      setPost(data.post);
      setComments(data.comments || []);
      setIsMod(data.isMod || false);
    }
    setLoading(false);
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  // A permalink to a comment is what lets someone carry a point out of the
  // thread and back into it. Runs once the tree is on screen, or there is
  // nothing to scroll to yet; and once for each link, or every vote and reply
  // would pull the page back to it.
  const shown = useRef("");
  useEffect(() => {
    if (loading) return;
    const hash = typeof window === "undefined" ? "" : window.location.hash;
    if (!hash.startsWith("#c-") || hash === shown.current) return;
    const id = hash.slice(3);
    const el = document.getElementById("c-" + id);
    if (!el) return;
    shown.current = hash;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setHighlightId(id);
    window.setTimeout(() => setHighlightId(null), 2600);
  }, [loading, comments]);

  /** A comment, or a reply under one. Null when it landed; else why not, so
   *  the box can keep the draft on screen rather than eating it. */
  async function say(body: string, parentId: string | null = null): Promise<string | null> {
    try {
      const to = postId || (await open?.()) || "";
      const words = parentId ? { body, parentId } : { body };
      const data = await ask(`/forum/posts/${to}/comments`, "POST", words);
      if (!data?.ok) return whyNot(data);
      setComments((prev) => treeInsert(prev, parentId, { ...data.comment, children: [] }));
      onCount?.(1);
      return null;
    } catch (e: any) {
      return whyNot(String(e?.message || ""));
    }
  }

  /** New words for a comment of yours. Null once they're saved, else why not. */
  async function onEdit(id: string, body: string): Promise<string | null> {
    const data = await ask(`/forum/comments/${id}`, "PATCH", { body });
    if (!data?.ok) return whyNot(data);
    const { editedAt, removed, body: now } = data.comment;
    setComments((prev) => treeMap(prev, id, (c) => ({ ...c, body: now, editedAt, removed })));
    onCount?.(0);
    return null;
  }

  async function onDelete(id: string) {
    const ok = await weeredConfirm({
      title: "Delete this comment?",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    if (!(await press(`/forum/comments/${id}`, undefined, "DELETE"))) return;
    // A moderator goes on seeing what it said.
    const gap = isMod ? {} : { gone: true, body: "", authorName: "", author: null };
    setComments((prev) =>
      treeStanding(treeMap(prev, id, (c) => ({ ...c, removed: true, ...gap }))),
    );
    onCount?.(-1);
  }

  /** What a comment's own buttons do, for CommentNode. */
  const nodeCtx = (meId: string | null, locked: boolean, hover: Hover): NodeCtx => ({
    ...hover,
    meId,
    isMod,
    locked,
    canReply: !!meId,
    highlightId,
    onVote: async (id, value) => {
      const data = await press(`/forum/comments/${id}/vote`, { value });
      if (data)
        setComments((prev) =>
          treeMap(prev, id, (c) => ({ ...c, score: data.score, myVote: value })),
        );
    },
    onReply: (parentId, body) => say(body, parentId),
    onEdit,
    onReport: (id) => void weeredForumReport({ commentId: id }),
    onRemove: async (id) => {
      const reason = window.prompt("Removal reason:", "");
      if (reason !== null && (await press(`/forum/comments/${id}/remove`, { reason }))) void load();
    },
    onRestore: async (id) => {
      if (await press(`/forum/comments/${id}/restore`, {})) void load();
    },
    onDelete: (id) => void onDelete(id),
  });

  return { post, setPost, comments, isMod, loading, offline, shut, load, say, nodeCtx };
}
