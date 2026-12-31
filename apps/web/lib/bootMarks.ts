// What the scripts in <head> write on <html> before the page is painted
// (app/layout.tsx): whose site this is (data-pro-host), the theme, the
// visitor's own look.
//
// When React's first draw of a page isn't what the server sent, it draws the
// whole page again and, as it does, takes everything it didn't write itself off
// <html>. Our own mismatch is a bug to fix, but a translator or an extension
// that changed the page is enough. On Reply All the page went on as Weered,
// with the ECEB office's menu beside it (2026-12-29, at the addresses Google
// still listed under its name). So those scripts keep a copy of what they wrote
// as the last thing they do, and the page puts it back as the first thing it
// does (components/RootFrame.tsx).
const KEPT = "__weeredBootMarks";

/** Written by every visit's boot script, whatever the look: gone means wiped. */
const ALWAYS = "data-weered-theme";

/** The copy, taken in the page by the last boot script. */
export const KEEP_BOOT_MARKS_JS = `(function(){try{var a=document.documentElement.attributes,k=[];for(var i=0;i<a.length;i++)k.push([a[i].name,a[i].value]);window.${KEPT}=k;}catch(e){}})();`;

/** Put back what was wiped. True when something had been. */
export function restoreBootMarks(): boolean {
  try {
    const de = document.documentElement;
    const kept = (window as unknown as Record<string, unknown>)[KEPT];
    if (!Array.isArray(kept) || de.hasAttribute(ALWAYS)) return false;
    for (const [name, value] of kept as [string, string][])
      if (!de.hasAttribute(name)) de.setAttribute(name, value);
    return de.hasAttribute(ALWAYS);
  } catch {
    return false;
  }
}
