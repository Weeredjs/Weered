"use client";

import React, { useState } from "react";
import { storyImage, type Story } from "@/lib/newsFeed";
import { throughResizer } from "@/lib/sizedImage";

/** A story's picture at the size it's shown. A video whose wide picture isn't
 *  there (an old or a small one) shows its square one; with neither, the
 *  tile's own colour is left. */
export default function StoryPicture({
  story,
  width,
  eager = false,
}: {
  story: Story;
  /** One of the resizer's sizes (lib/sizedImage.ts). */
  width: number;
  eager?: boolean;
}) {
  const [at, setAt] = useState(0);
  const src = [
    storyImage(story),
    story.video ? `https://i.ytimg.com/vi/${story.video}/hqdefault.jpg` : "",
  ].filter(Boolean)[at];
  if (!src) return null;
  return (
    <img
      src={throughResizer(src, width)}
      alt=""
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAt(at + 1)}
    />
  );
}
