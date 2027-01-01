"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { recordingAtRisk } from "./recordingHold";

/**
 * Opens a page of this site from an alert or a card. They load it afresh, as
 * they always have, except while that would take a recording with it: then the
 * page changes inside the site, and the recording is kept and offered there
 * (components/room/RecordingSheet.tsx).
 */
export function useGoTo(): (href: string) => void {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      if (recordingAtRisk() && href.startsWith("/")) router.push(href);
      else window.location.href = href;
    },
    [router],
  );
}
