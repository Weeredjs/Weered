"use client";

// One gaming story, opened over Home (GameNews.tsx): its video playing or its
// picture, who it's from, and what people make of it.

import React from "react";
import Link from "next/link";
import { storyWhen, topicStyle, type Story } from "@/lib/newsFeed";
import Sheet from "../Sheet";
import { counted, Icon, Out } from "./bits";
import StoryPicture from "./StoryPicture";
import StoryThread from "./StoryThread";
import { useLike } from "./useLike";

export default function StorySheet({
  story,
  now,
  onClose,
}: {
  story: Story;
  now: number;
  /** Keep it the same function from one draw to the next. */
  onClose: () => void;
}) {
  const { liking, note, like } = useLike("gaming", story);
  const talk = story.thread;
  const from = story.sources[0];
  return (
    <Sheet look="story-sheet" className="weered-afloat" label={story.title} onClose={onClose}>
      <div
        className="story-top home-news-meta"
        style={topicStyle(story.section, story.lobby?.accent)}
      >
        <b>{story.section}</b>
        <span>
          {story.sources.map((s) => s.name).join(", ")} · {storyWhen(story, now)}
        </span>
      </div>
      <div className="story-show">
        {story.video ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${story.video}?autoplay=1&rel=0`}
            title={story.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <StoryPicture story={story} width={1080} eager />
        )}
      </div>
      <div className="story-body" style={topicStyle(story.section, story.lobby?.accent)}>
        <h2>{story.title}</h2>
        {story.deck && <p>{story.deck}</p>}
        <div className="story-acts">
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
          <Out to={from.url}>
            <Icon of="out" />
            {story.video ? "Watch on YouTube" : `Read it on ${from.name}`}
          </Out>
          {story.lobby && (
            <Link href={`/lobby/${encodeURIComponent(story.lobby.id)}`} className="is-door">
              The {story.lobby.name} community →
            </Link>
          )}
        </div>
        {note && (
          <div className="story-note" role="status">
            {note}
          </div>
        )}
        <StoryThread of="gaming" story={story} />
      </div>
    </Sheet>
  );
}
