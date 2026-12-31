import { headers } from "next/headers";
import { visitorHop } from "./firmPage";

// The API as this server asks it, for pages drawn here (hardening 2026-12-22).
// The API's limit is per address and this server is one address, so a page
// that isn't kept is asked for as the visitor it's for: one busy visitor uses
// up their own allowance, not everyone's.

export const API_INTERNAL = process.env.WEERED_API_INTERNAL || "http://127.0.0.1:4000";

/** The header that says whose request this is; none when we can't tell. */
export function asVisitor(forwarded: string | null | undefined): Record<string, string> {
  const from = visitorHop(forwarded);
  return from ? { "x-forwarded-for": from } : {};
}

/** "none" is the API saying there's no such thing. "unsaid" is no answer, or
 *  one about the API itself (busy, restarting): never a reason to call a page
 *  not found, or to tell a search engine about it. */
export type Said<T> = { got: T } | "none" | "unsaid";

export async function askApi<T>(path: string, forwarded?: string | null): Promise<Said<T>> {
  const from = forwarded === undefined ? (await headers()).get("x-forwarded-for") : forwarded;
  try {
    const r = await fetch(`${API_INTERNAL}${path}`, {
      cache: "no-store",
      headers: asVisitor(from),
    });
    if (r.ok) return { got: (await r.json()) as T };
    return r.status === 429 || r.status >= 500 ? "unsaid" : "none";
  } catch {
    return "unsaid";
  }
}
