"use client";

import React, { useRef } from "react";
import { useStickToBottom } from "@/lib/useStickToBottom";

/** The scrolling part of a conversation that opens and closes on its page: it
 *  opens on the newest line and keeps to it (lib/useStickToBottom.ts). */
export function MessageList({
  talk,
  msgs,
  mine,
  style,
  children,
}: Readonly<{
  /** Which conversation it is. */
  talk: string;
  /** What's shown, oldest first. Empty while it's still loading. */
  msgs: readonly { id?: string }[];
  /** The newest is the reader's own. */
  mine?: boolean;
  style: React.CSSProperties;
  children: React.ReactNode;
}>) {
  const ref = useRef<HTMLDivElement>(null);
  useStickToBottom(ref, talk, msgs, mine);
  return (
    <div ref={ref} style={style}>
      {children}
    </div>
  );
}
