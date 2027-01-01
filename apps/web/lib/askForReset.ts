import { OFFLINE, whyNot } from "./signInWords";

/** Asks for a new-password mail. "" once it's been asked for, else what to tell
 *  them: the page said a mail was coming whatever the answer was (2027-01-01). */
export async function askForReset(typed: string): Promise<string> {
  const who = typed.trim();
  if (!who) return "Type the email address you joined with.";
  const api = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
  try {
    const r = await fetch(`${api}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(who.includes("@") ? { email: who } : { username: who }),
    });
    return r.ok ? "" : whyNot(r.status, await r.json().catch(() => null));
  } catch {
    return OFFLINE;
  }
}
