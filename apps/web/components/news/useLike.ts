"use client";

import { useState } from "react";
import { forumFetch } from "../forum/ForumHelpers";
import { whyNot } from "@/lib/forumWhy";
import { openThread, type FeedName, type Story } from "@/lib/newsFeed";
import { setTalk } from "./feedStore";

/** Liking a story: a vote on its thread, opened now if it has none. `note` says
 *  why one didn't go through. */
export function useLike(of: FeedName, story: Story) {
  const [liking, setLiking] = useState(false);
  const [note, setNote] = useState("");
  const talk = story.thread;

  async function like() {
    if (liking) return;
    setLiking(true);
    setNote("");
    const mine = !talk?.mine;
    try {
      const postId = await openThread(of, story);
      const j = await forumFetch(`/forum/posts/${postId}/vote`, {
        method: "POST",
        body: JSON.stringify({ value: mine ? 1 : 0 }),
      });
      if (!j?.ok) throw new Error(String(j?.error || ""));
      setTalk(of, story, {
        comments: 0,
        locked: false,
        last: null,
        ...talk,
        postId,
        mine,
        likes: Math.max(0, Number(j.score) || 0),
      });
    } catch (e: any) {
      setNote(whyNot(String(e?.message || "")));
    }
    setLiking(false);
  }
  return { liking, note, like };
}
