"use client";

// A place in the room's own layout for a layer's buttons (James 2026-12-10:
// Arsenal and the Fathom pair floated over the call's controls in the rail).
// RoomCanvas marks the spot with data-room-slot="<name>"; a layer portals
// into it instead of pinning itself to a corner of the screen. Null until the
// room has drawn it, or if it never does (the layer then keeps its own place).
import { useEffect, useState } from "react";

export function useRoomSlot(name: string, on = true): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!on) return setEl(null);
    let tries = 0;
    let t: ReturnType<typeof setTimeout>;
    const find = () => {
      const found = document.querySelector<HTMLElement>(`[data-room-slot="${name}"]`);
      setEl((cur) => (cur === found ? cur : found));
      // Keep looking while the room is still drawing; afterwards, a slow
      // check that the spot is still there (the room can redraw its bar).
      t = setTimeout(find, found ? 3000 : tries++ < 20 ? 500 : 5000);
    };
    find();
    return () => clearTimeout(t);
  }, [name, on]);
  return el;
}
