"use client";

// What people say about a story, opened under it on the front page. It is a
// thread in the forum, the Commons' or Weered's own (api lib/newsFeed.ts): the
// same comments, replies, votes and reports as any other, and it reads there
// too. Each site styles the story-* names itself.

import React, { useState } from "react";
import { useWeered } from "../WeeredProvider";
import { useUserHover } from "../UserHoverCard";
import { useOverlay } from "../overlays/OverlayProvider";
import CommentNode from "../forum/CommentNode";
import JoinIn from "../forum/JoinIn";
import MarkdownComposer from "../forum/MarkdownComposer";
import { forumFetch } from "../forum/ForumHelpers";
import { useForumThread } from "../forum/useForumThread";
import { dropStory, refreshFeed, useNewsFeed } from "./feedStore";
import { weeredConfirm } from "@/lib/confirm";
import { threadPath } from "@/lib/forumPath";
import { whyNot } from "@/lib/forumWhy";
import { memberOf } from "@/lib/hasAccount";
import { openThread, type FeedName, type Story } from "@/lib/newsFeed";
import { weeredToast } from "@/lib/toast";

export default function StoryThread({
  of,
  story,
  onGone,
}: {
  of: FeedName;
  story: Story;
  /** A moderator took the story off the page: close it. */
  onGone: () => void;
}) {
  const w: any = useWeered();
  const me = memberOf<any>(w?.me);
  const keeps = useNewsFeed(of)?.mod;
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
      onGone();
      dropStory(of, story);
      refreshFeed(of);
      weeredToast.success("Taken off the page.");
    } catch (e: any) {
      weeredToast.error(whyNot(String(e?.message || "")));
    }
  }

  const ctx = {
    ...nodeCtx(me?.id || null, locked, {
      openHover: hover.openHover,
      hoverClose: hover.scheduleClose,
    }),
    // The first comment opens the thread: the story hears of it a moment later.
    linkTo: (id: string) =>
      `${window.location.origin}${threadPath(postId || comments[0]?.postId || "", of === "gaming" ? null : "commons")}#c-${id}`,
  };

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
          <JoinIn guest={!!w?.me?.isGuest}>to say what you make of it.</JoinIn>
        </div>
      )}
      {locked && <div className="story-note">This thread is closed to new comments.</div>}
      {loading && !comments.length && <div className="story-note">Reading the thread…</div>}
      {comments.map((c) => (
        <CommentNode key={c.id} c={c} ctx={ctx} />
      ))}
      {(isMod || keeps) && (
        <button type="button" className="story-down" onClick={() => void takeDown()}>
          Take this story off the page
        </button>
      )}
      {hover.card}
    </div>
  );
}
