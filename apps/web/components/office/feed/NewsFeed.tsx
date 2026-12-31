"use client";

// The front page: the world's top news or the benefits trade press, a story
// after another, each with a thread under it. What each story is and where it
// comes from: api lib/newsFeed.ts.

import React, { useRef, useState } from "react";
import { useMinute } from "@/lib/sharedStore";
import { FEEDS, keepFeed, myFeed, type FeedName } from "@/lib/newsFeed";
import { useStories } from "../../news/useStories";
import StoryCard from "./StoryCard";

const MORE = 12;
/** On a phone the rooms and the chat are under the feed: a short page first. */
const FEW = 5;
const NARROW = 667;

function Stories({ of }: { of: FeedName }) {
  const list = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const { feed, page, catchUp } = useStories(of, open.length > 0, list);
  const [n, setN] = useState(() => (window.innerWidth < NARROW ? FEW : MORE));
  const now = useMinute();
  const toggle = (id: string) =>
    setOpen((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]));

  if (!page) return <div className="ofc-feed-list ofc-empty">Reading the news…</div>;
  const { stories, fresh } = page;
  const wiki = stories.some((s) => s.via);
  return (
    <div className="ofc-feed-list" ref={list}>
      {fresh > 0 && (
        <button type="button" className="ofc-feed-fresh" onClick={catchUp}>
          {fresh === 1 ? "1 new story" : `${fresh} new stories`}
        </button>
      )}
      {!stories.length && <div className="ofc-empty">Nothing to read right now.</div>}
      {stories.slice(0, n).map((s, i) => (
        <StoryCard
          key={s.id}
          of={of}
          story={s}
          now={now}
          lead={i === 0}
          open={open.includes(s.id)}
          onToggle={() => toggle(s.id)}
        />
      ))}
      {stories.length > n && (
        <button type="button" className="ofc-door ofc-feed-more" onClick={() => setN(n + MORE)}>
          More stories
        </button>
      )}
      <p className="ofc-feed-note">
        {wiki ? (
          <>
            World events are summed up by the editors of{" "}
            <a
              href={stories.find((s) => s.via)?.via?.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Wikipedia
            </a>{" "}
            (
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-SA 4.0
            </a>
            ), each with the newspapers it came from.{" "}
          </>
        ) : null}
        Every headline opens on its publisher&apos;s own page.
        {feed?.updatedAt ? ` Read at ${clock(feed.updatedAt)}.` : ""}
      </p>
    </div>
  );
}

const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function NewsFeed() {
  const [of, setOf] = useState<FeedName>(myFeed);
  const now = useMinute();
  return (
    <section className="ofc-feed" aria-label="News">
      <div className="ofc-feed-head">
        <div className="ofc-feed-tabs" role="tablist" aria-label="Which news">
          {FEEDS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={of === f.id}
              className={of === f.id ? "is-on" : ""}
              onClick={() => {
                setOf(f.id);
                keepFeed(f.id);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="ofc-feed-day">
          {new Date(now).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </span>
      </div>
      <Stories key={of} of={of} />
    </section>
  );
}
