import { Resolver, lookup } from "node:dns/promises";

// Looking up a host name somebody typed.
//
// The system's own lookup has no time limit and shares two threads with every
// other name the API needs (card payments, sign-in, mail), so a name whose
// servers never answer held one of them (hardening 2026-12-22). These go out
// from here, with a limit on how long each may take and how many at once.

const ASK_MS = 2000;
const GIVE_UP_MS = 3000;
const AT_ONCE = 32;

export type HostAddress = { address: string; family: 4 | 6 };

let going = 0;

/** Every address a name has, IPv4 first. Throws when it has none, when its
 *  servers don't answer in time, or when too many are being looked up. */
export async function lookupHost(host: string): Promise<HostAddress[]> {
  // This machine's own name for itself: no name server is asked for that one.
  if (/^(.+\.)?localhost\.?$/i.test(host)) return [{ address: "127.0.0.1", family: 4 }];
  if (going >= AT_ONCE) throw new Error("dns_busy");
  going++;
  const r = new Resolver({ timeout: ASK_MS, tries: 1 });
  const timer = setTimeout(() => r.cancel(), GIVE_UP_MS);
  try {
    // Most hosts have only one kind: "none" for the other is normal.
    const [v4, v6] = await Promise.allSettled([r.resolve4(host), r.resolve6(host)]);
    const out: HostAddress[] = [];
    if (v4.status === "fulfilled") for (const a of v4.value) out.push({ address: a, family: 4 });
    if (v6.status === "fulfilled") for (const a of v6.value) out.push({ address: a, family: 6 });
    if (out.length) return out;
    const why = v4.status === "rejected" ? v4.reason : new Error("dns_empty");
    // Nobody to ask from here: Node can't always find the machine's name
    // server (a Windows desktop). The name itself can't bring this about.
    if (why?.code === "ECONNREFUSED") return (await lookup(host, { all: true })) as HostAddress[];
    throw why;
  } finally {
    clearTimeout(timer);
    going--;
  }
}
