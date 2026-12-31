"use client";

// What people say about a story, opened under it on the front page. It is a
// thread in the forum, the Commons' or Weered's own (api lib/newsFeed.ts): the
// same comments, replies, votes and reports as any other, and it reads there
// too. Each site styles the story-* names itself.

import React, { useState } from "react";
import Link from "next/link";
import { useWeered } from "../WeeredProvider";
import { useUserHover } from "../UserHoverCard";
import { useOverlay } from "../overlays/OverlayProvider";
import CommentNode from "../forum/CommentNode";
import MarkdownComposer from "../forum/MarkdownComposer";
import { forumFetch } from "../forum/ForumHelpers";
import { useForumThread } from "../forum/useForumThread";
import { refreshFeed } from "./feedStore";
import { weeredConfirm } from "@/lib/confirm";
import { whyNot } from "@/lib/forumWhy";
import { openThread, type FeedName, type Story } from "@/lib/newsFeed";

const STAFF = new Set(["GOD", "ADMIN", "MOD"]);

export default function StoryThread({ of, story }: { of: FeedName; story: Story }) {
  const w: any = useWeered();
  const me = w?.me;
  const postId = story.thread?.postId || "";
  const locked = !!story.thread?.locked;
  const { replaceTop } = useOverlay();
  const hover = useUserHover({
    onViewProfile: (id) => replaceTop("profile", { userId: id }),
    onMessage: (id, name) =>
      window.dispatchEvent(
        new CustomEvent("weered:dock:open", { detail: { mode: "dm", peer: { id, name } } }),
      ),
  });
  const { comments, isMod, loading, say, nodeCtx } = useForumThread(postId, {
    open: () => openThread(of, story),
    onCount: () => refreshFeed(of),
  });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const why = await say(body);
    if (why === null) setDraft("");
    setNote(why || "");
    setSending(false);
  }

  /** A moderator's: the story and its thread come off the front page. */
  async function takeDown() {
    const ok = await weeredConfirm({
      title: "Take this story off the page?",
      body: "Nobody sees it or its comments. It can be restored from the forum.",
      confirmLabel: "Take it off",
      destructive: true,
    });
    if (!ok) return;
    try {
      const id = await openThread(of, story);
      const j = await forumFetch(`/forum/posts/${id}/remove`, {
        method: "POST",
        body: JSON.stringify({ reason: "Taken off the front page" }),
      });
      if (!j?.ok) throw new Error(String(j?.error || ""));
      setNote("Taken off. It goes when the page next reads the news.");
      refreshFeed(of);
    } catch (e: any) {
      setNote(whyNot(String(e?.message || "")));
    }
  }

  const ctx = {
    ...nodeCtx(me?.id || null, locked, {
      openHover: hover.openHover,
      hoverClose: hover.scheduleClose,
    }),
    linkTo: (id: string) =>
      `${window.location.origin}${of === "gaming" ? `/forum/${postId}` : `/lobby/commons?view=feed&post=${postId}`}#c-${id}`,
  };
  const moderates = isMod || STAFF.has(String(me?.globalRole || ""));

  return (
    <div className="story-thread">
      {me && !locked && (
        <div className="story-say">
          <MarkdownComposer
            value={draft}
            onChange={setDraft}
            placeholder="What do you make of it?"
            maxLength={5000}
            rows={2}
            minimal
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
            }}
          />
          <div className="story-send">
            {note && <span role="status">{note}</span>}
            <button
              type="button"
              className="ofc-btn is-main story-post"
              disabled={sending || !draft.trim()}
              onClick={() => void send()}
            >
              {sending ? "Posting…" : "Comment"}
            </button>
          </div>
        </div>
      )}
      {!me && !locked && (
        <div className="story-note">
          <Link href="/login">Sign in</Link> to say what you make of it.
        </div>
      )}
      {locked && <div className="story-note">This thread is closed to new comments.</div>}
      {loading && !comments.length && <div className="story-note">Reading the thread…</div>}
      {comments.map((c) => (
        <CommentNode key={c.id} c={c} ctx={ctx} />
      ))}
      {moderates && (
        <button type="button" className="story-down" onClick={() => void takeDown()}>
          Take this story off the page
        </button>
      )}
      {hover.card}
    </div>
  );
}
