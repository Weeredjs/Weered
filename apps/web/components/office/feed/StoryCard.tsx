"use client";

// One story on the front page (NewsFeed.tsx): the headline and its opening
// line, who reported it, and what members make of it. The headline and each
// newspaper's name open that paper's own page.

import React, { useState } from "react";
import AuthorBadge from "../../forum/AuthorBadge";
import { counted, Icon, Out } from "../../news/bits";
import StoryThread from "../../news/StoryThread";
import { useLike } from "../../news/useLike";
import { agoText } from "@/lib/officeWire";
import { storyImage, storyWhen, topicStyle, type FeedName, type Story } from "@/lib/newsFeed";

function Picture({ story, lead }: { story: Story; lead: boolean }) {
  const [broken, setBroken] = useState(false);
  const src = storyImage(story);
  if (!src || broken) return null;
  return (
    <Out to={story.links[0]} className="ofc-news-pic">
      <img
        src={src}
        alt={story.picture?.caption || ""}
        loading={lead ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    </Out>
  );
}

export default function StoryCard({
  of,
  story,
  now,
  lead,
  open,
  onToggle,
}: {
  of: FeedName;
  story: Story;
  now: number;
  lead: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const talk = story.thread;
  const { liking, note, like } = useLike(of, story);

  return (
    <article className={`ofc-card ofc-news${lead ? " is-lead" : ""}`}>
      <div className="ofc-news-top">
        <Picture story={story} lead={lead} />
        <div className="ofc-news-main">
          <div className="ofc-news-meta">
            <b style={topicStyle(story.section)}>{story.section}</b>
            {story.sources.slice(0, 3).map((s) => (
              <Out key={s.url} to={s.url}>
                {s.name}
              </Out>
            ))}
            {story.via && (
              <span>
                via <Out to={story.via.url}>{story.via.name}</Out>
              </span>
            )}
            <i>{storyWhen(story, now)}</i>
          </div>
          <Out to={story.links[0]} className="ofc-news-title">
            {story.title}
          </Out>
          {story.deck && <p className="ofc-news-deck">{story.deck}</p>}
          {story.picture && (
            <Out to={story.picture.page} className="ofc-news-credit">
              {[story.picture.caption, story.picture.credit].filter(Boolean).join(". Picture: ")}
            </Out>
          )}
        </div>
      </div>
      <div className="ofc-news-acts">
        <button
          type="button"
          className={talk?.mine ? "is-on" : ""}
          aria-pressed={!!talk?.mine}
          disabled={liking}
          onClick={() => void like()}
        >
          <Icon of="like" />
          {counted("Like", talk?.likes || 0)}
        </button>
        <button type="button" aria-expanded={open} onClick={onToggle}>
          <Icon of="talk" />
          {counted("Comment", talk?.comments || 0)}
        </button>
        <Out to={story.links[0]}>
          <Icon of="out" />
          Read
        </Out>
      </div>
      {note && (
        <div className="ofc-news-note" role="status">
          {note}
        </div>
      )}
      {!open && talk?.last && (
        <button type="button" className="ofc-news-last" onClick={onToggle}>
          <AuthorBadge name={talk.last.name} author={talk.last} size={22} />
          <span>{talk.last.text}</span>
          <i>{agoText(talk.last.at, now)}</i>
        </button>
      )}
      {open && <StoryThread of={of} story={story} onGone={onToggle} />}
    </article>
  );
}
