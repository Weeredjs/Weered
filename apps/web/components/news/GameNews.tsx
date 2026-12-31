"use client";

// The gaming news, first on Weered's Home: the day's biggest story in the
// middle with three either side, more under them on a click, and over them what
// Weered and the viewer's communities have announced. A story opens over the
// page (StorySheet.tsx), its video playing there, with what people say about
// it. Where the stories come from: api lib/gamingNews.ts. Styles:
// app/styles/52-home-news.css.

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMinute } from "@/lib/sharedStore";
import { agoText } from "@/lib/officeWire";
import { storyWhen, topicStyle, type Story } from "@/lib/newsFeed";
import { useMeHome } from "../HomeMine";
import { Icon } from "./bits";
import StoryPicture from "./StoryPicture";
import StorySheet from "./StorySheet";
import { useStories } from "./useStories";

const MORE = 12;
/** After this long without an answer the space it holds is given back. */
const GIVE_UP_MS = 15_000;
/** Beside the big one, each side. Fewer on a phone, where they are under it. */
const sides = () => (typeof window !== "undefined" && window.innerWidth < 667 ? 2 : 3);

function Counts({ story }: { story: Story }) {
  const { likes = 0, comments = 0 } = story.thread || {};
  if (!likes && !comments) return null;
  return (
    <i className="home-news-counts">
      {likes > 0 && (
        <span title={`${likes} liked it`}>
          <Icon of="like" size={12} /> {likes}
        </span>
      )}
      {comments > 0 && (
        <span title={comments === 1 ? "1 comment" : `${comments} comments`}>
          <Icon of="talk" size={12} /> {comments}
        </span>
      )}
    </i>
  );
}

function Tile({
  story,
  now,
  shape,
  spill = false,
  onOpen,
}: {
  story: Story;
  now: number;
  shape: "lead" | "row" | "card";
  /** Under the front only where a short window has no room for it beside. */
  spill?: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className={`home-news-tile is-${shape}${spill ? " is-spill" : ""}`}
      style={topicStyle(story.section, story.lobby?.accent)}
      onClick={() => onOpen(story.id)}
    >
      <span className="home-news-pic">
        <StoryPicture
          story={story}
          width={shape === "lead" ? 1080 : 384}
          eager={shape === "lead"}
        />
        {story.video && <span className="home-news-play" aria-hidden />}
      </span>
      <span className="home-news-words">
        <span className="home-news-meta">
          <b>{story.section}</b>
          <span>
            {story.sources[0].name} · {storyWhen(story, now)}
          </span>
          <Counts story={story} />
        </span>
        <span className="home-news-title">{story.title}</span>
      </span>
    </button>
  );
}

/** What's been announced: the newest, and the rest on a click. */
function Announced({ now }: { now: number }) {
  const said = useMeHome()?.announcements || [];
  const [all, setAll] = useState(false);
  if (!said.length) return null;
  return (
    <div className="home-news-said">
      {(all ? said : said.slice(0, 1)).map((a, i) => (
        <div key={a.id} className="home-news-said-line">
          <span aria-hidden>📣</span>
          <Link href={`/forum/${encodeURIComponent(a.id)}`}>
            <b>{a.lobbyName}</b> {a.title}
          </Link>
          <i>{agoText(a.createdAt, now)}</i>
          {i === 0 && said.length > 1 && (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "Less" : `${said.length - 1} more`}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function Waiting() {
  return (
    <div className="home-news-front is-waiting" role="status" aria-label="Reading the news">
      <span className="home-news-tile is-lead" />
      <span className="home-news-side" />
      <span className="home-news-side" />
    </div>
  );
}

export default function GameNews({ announce = true }: { announce?: boolean }) {
  const box = useRef<HTMLElement | null>(null);
  const [openId, setOpenId] = useState("");
  const [more, setMore] = useState(0);
  const [side] = useState(sides);
  const [late, setLate] = useState(false);
  const { page, catchUp } = useStories("gaming", !!openId || more > 0, box);
  const now = useMinute();
  const close = useCallback(() => setOpenId(""), []);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, []);

  const stories = page?.stories || [];
  const none = page ? !stories.length : late;
  const front = 1 + 2 * side;
  const [lead, ...rest] = stories.slice(0, front);
  const under = more ? stories.slice(front, front + more) : [];
  // A short window has two a side (styles/52-home-short.css): the third of
  // each comes first under them.
  const spill = more && side > 2 ? [rest[side - 1], rest[2 * side - 1]].filter(Boolean) : [];
  const open = stories.find((s) => s.id === openId);
  const fresh = page?.fresh || 0;
  const tile = (s: Story, shape: "lead" | "row" | "card", spilt = false) => (
    <Tile key={s.id} story={s} now={now} shape={shape} spill={spilt} onOpen={setOpenId} />
  );

  // Nothing to read: only what's been announced, if anything has.
  if (none) return announce ? <Announced now={now} /> : null;
  return (
    <section className="home-news" ref={box} aria-label="Gaming news">
      <header className="home-news-head">
        <span className="home-news-day">
          {new Date(now).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </span>
        <h2>Gaming news</h2>
        <span className="home-news-acts">
          {fresh > 0 && (
            <button type="button" className="is-fresh" onClick={catchUp}>
              {fresh === 1 ? "1 new story" : `${fresh} new stories`}
            </button>
          )}
          {stories.length > front && (
            <button type="button" aria-expanded={more > 0} onClick={() => setMore(more ? 0 : MORE)}>
              {more ? "Less" : "More"}
            </button>
          )}
        </span>
      </header>
      {announce && <Announced now={now} />}
      {lead ? (
        <div className="home-news-front">
          {tile(lead, "lead")}
          <div className="home-news-side">{rest.slice(0, side).map((s) => tile(s, "row"))}</div>
          <div className="home-news-side">{rest.slice(side).map((s) => tile(s, "row"))}</div>
        </div>
      ) : (
        <Waiting />
      )}
      {under.length > 0 && (
        <>
          <div className="home-news-under">
            {spill.map((s) => tile(s, "card", true))}
            {under.map((s) => tile(s, "card"))}
          </div>
          {stories.length > front + more && (
            <button
              type="button"
              className="home-news-further"
              onClick={() => setMore(more + MORE)}
            >
              More stories
            </button>
          )}
        </>
      )}
      {open && <StorySheet story={open} now={now} onClose={close} />}
    </section>
  );
}
