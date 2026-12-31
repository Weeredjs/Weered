"use client";
import { useEffect, useState } from "react";

// A phone, upright or on its side. 767px is where the phone layout starts; a
// phone turned sideways is wider than that, but no computer is that short with
// only a finger to point with. 43-phone.css uses the same line for
// .weered-not-phone: keep the two the same.
export const PHONE_SCREEN = "(max-width: 767px), (pointer: coarse) and (max-height: 500px)";

/** null until the screen has been read, so a page can wait instead of guessing. */
export function usePhoneScreen(): boolean | null {
  const [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_SCREEN);
    const read = () => setPhone(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return phone;
}
