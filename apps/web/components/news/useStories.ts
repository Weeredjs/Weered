"use client";

import { useEffect, useRef, useState } from "react";
import type React from "react";
import { keepPlace, leadFirst, type FeedName, type Story } from "@/lib/newsFeed";
import { useNewsFeed } from "./feedStore";

/** How far down someone has read: the feed scrolls in its column, in a sheet,
 *  or with the page. */
function readDown(el: HTMLElement | null): number {
  let down = window.scrollY || 0;
  for (let e: HTMLElement | null = el; e; e = e.parentElement) down += e.scrollTop;
  return down;
}

/** The stories on the page. New ones go straight on when nobody is partway
 *  down it or in a thread; otherwise they wait behind a button. */
export function useStories(
  of: FeedName,
  talking: boolean,
  list: React.RefObject<HTMLElement | null>,
) {
  const feed = useNewsFeed(of);
  const [page, setPage] = useState<{ stories: Story[]; fresh: number } | null>(null);
  const busy = useRef(false);
  busy.current = talking;
  useEffect(() => {
    if (!feed) return;
    const next = leadFirst(feed.stories);
    setPage((was) =>
      was && (busy.current || readDown(list.current) > 60)
        ? keepPlace(was.stories, next, feed.off)
        : { stories: next, fresh: 0 },
    );
  }, [feed, list]);
  const catchUp = () => {
    if (feed) setPage({ stories: leadFirst(feed.stories), fresh: 0 });
    list.current?.scrollTo?.({ top: 0 });
  };
  return { feed, page, catchUp };
}
