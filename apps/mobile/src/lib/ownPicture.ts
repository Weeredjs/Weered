/**
 * A picture drawn straight into a message: one uploaded to Weered (it went
 * through the picture check) or a Tenor GIF. A picture on any other site is
 * shown when the reader asks for it. The web's rule, in
 * apps/web/components/chat/chatShared.tsx.
 */
export function isOwnPicture(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    return h === "weered.ca" || h.endsWith(".weered.ca") || h === "media.tenor.com";
  } catch {
    return false;
  }
}

export function pictureHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "another site";
  }
}
