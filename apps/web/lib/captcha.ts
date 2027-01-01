"use client";

import { useEffect, useRef } from "react";

// Cloudflare's check on a sign-up (Turnstile). Its answer works once: a try the
// server turned down (a name that was taken) used it up, and the page sent the
// same one again, so the next try failed with nothing on the page to press. Now
// each try takes a fresh one, and waits for it a few seconds: the widget shows
// only when it needs a click (2027-01-01).
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WAIT_MS = 8000;

const siteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
const turnstile = () => (window as any).turnstile;

function loadScript(): Promise<void> {
  return new Promise((resolve) => {
    if (turnstile()) return resolve();
    const had = document.querySelector('script[data-weered-turnstile="1"]');
    const s = had || document.createElement("script");
    for (const ev of ["load", "error"]) s.addEventListener(ev, () => resolve(), { once: true });
    if (had) return;
    (s as HTMLScriptElement).src = SCRIPT;
    (s as HTMLScriptElement).async = true;
    (s as HTMLScriptElement).dataset.weeredTurnstile = "1";
    document.head.appendChild(s);
  });
}

/** `on`: the form is showing. The widget is drawn into `box` and goes with it. */
export function useCaptcha(on: boolean) {
  const box = useRef<HTMLDivElement | null>(null);
  const widget = useRef<string | null>(null);
  const answer = useRef("");
  // It can't be drawn here (blocked), or Cloudflare turned this site's name down.
  const broken = useRef(false);

  useEffect(() => {
    if (!on || !siteKey()) return;
    let gone = false;
    broken.current = false;
    void loadScript().then(() => {
      if (gone) return;
      if (!box.current || !turnstile()) {
        broken.current = true;
        return;
      }
      widget.current = turnstile().render(box.current, {
        sitekey: siteKey(),
        theme: "dark",
        appearance: "interaction-only",
        callback: (tok: string) => {
          answer.current = tok;
          broken.current = false;
        },
        "expired-callback": () => {
          answer.current = "";
        },
        "error-callback": () => {
          answer.current = "";
          broken.current = true;
        },
      });
    });
    return () => {
      gone = true;
      try {
        if (widget.current) turnstile()?.remove(widget.current);
      } catch {}
      widget.current = null;
      answer.current = "";
    };
  }, [on]);

  return {
    box,
    /** Is there a check to pass here at all? */
    needed: !!siteKey(),
    /** Did it fail to load, so there's nothing on the page to press? */
    broken: () => broken.current,
    /** Its answer, waited for a little. "" if none came. */
    take: async (): Promise<string> => {
      const until = Date.now() + WAIT_MS;
      while (siteKey() && !answer.current && !broken.current && Date.now() < until)
        await new Promise((r) => setTimeout(r, 150));
      return answer.current;
    },
    /** The last answer was used: ask for another. */
    again: () => {
      answer.current = "";
      try {
        if (widget.current) turnstile()?.reset(widget.current);
      } catch {}
    },
  };
}
