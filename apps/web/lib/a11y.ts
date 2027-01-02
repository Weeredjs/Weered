import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type RefObject } from "react";

/**
 * Keyboard activation for click-able non-button elements. Fires `fn` on Enter or
 * Space (with preventDefault), so a div/span that has an onClick can be made
 * keyboard-accessible without repeating the key-guard boilerplate at every call
 * site. Pairs with the element's onClick to satisfy WCAG / SonarQube S1082.
 *
 * Only a key pressed on the element itself counts. A pop-up's backdrop holds the
 * pop-up's whole form, so a space typed into its title reaches the backdrop too,
 * and used to close it (2026-11-01).
 *
 *   <div onClick={() => open()} onKeyDown={onActivate(() => open())} tabIndex={0} role="button" />
 */
export function onActivate<T = Element>(fn: (e: KeyboardEvent<T>) => void) {
  return (e: KeyboardEvent<T>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn(e);
    }
  };
}

/**
 * The dimmed page behind a pop-up. A click on it closes the pop-up; a click
 * inside the pop-up goes no further (React hands clicks up through a portal to
 * whatever opened it). The pop-up inside carries the name and `role="dialog"`,
 * and the keyboard has Escape (useEscape) and the Close button.
 *
 *   <div className="veil" role="presentation" onClick={onVeil(close)}>
 *     <div role="dialog" aria-modal="true" aria-label="...">
 */
export function onVeil(close: () => void) {
  return (e: MouseEvent) => {
    if (e.target === e.currentTarget) close();
    else e.stopPropagation();
  };
}

const TAKES_KEYS =
  "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])";

/**
 * A box over the page has the keyboard while it's open: it goes to the box,
 * which a screen reader then reads out, Tab stays inside it, and it goes back
 * to where it was once the box closes. The box needs `tabIndex={-1}`.
 */
export function useBoxFocus(box: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const from = document.activeElement as HTMLElement | null;
    if (!el.contains(from)) el.focus();
    const onTab = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>(TAKES_KEYS)];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const out = e.shiftKey ? at <= 0 : at === all.length - 1;
      if (!out) return;
      e.preventDefault();
      all[e.shiftKey ? all.length - 1 : 0]?.focus();
    };
    el.addEventListener("keydown", onTab);
    return () => {
      el.removeEventListener("keydown", onTab);
      // Not if they've gone somewhere else by themselves.
      const at = document.activeElement;
      if (from?.isConnected && (!at || at === document.body || el.contains(at))) from.focus();
    };
  }, [box, open]);
}

/** What's open over the page, the last one opened on top. */
const pile: (() => void)[] = [];
function onEscape(e: globalThis.KeyboardEvent) {
  // Something inside it has used the key already: a question's No, a reply box.
  if (e.key !== "Escape" || e.defaultPrevented) return;
  e.preventDefault();
  pile[pile.length - 1]?.();
}

/** Escape closes it, for as long as it is open: one at a time, the top one
 *  first, when something open has opened something else. */
export function useEscape(open: boolean, close: () => void) {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    if (!open) return;
    const top = () => now.current();
    if (!pile.length) window.addEventListener("keydown", onEscape);
    pile.push(top);
    return () => {
      pile.splice(pile.indexOf(top), 1);
      if (!pile.length) window.removeEventListener("keydown", onEscape);
    };
  }, [open]);
}
