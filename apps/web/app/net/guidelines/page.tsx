import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/guidelines" },
  title: { absolute: "Community Guidelines · Reply All" },
  description: "How we keep Reply All a good room for the trade.",
};

export default function Guidelines() {
  return (
    <NetShell page="guidelines">
      <p className="net-kicker">Community Guidelines</p>
      <h1>A good room for the trade.</h1>
      <p className="net-updated">Last updated: December 1, 2026</p>
      <p className="net-lead">
        Reply All is a professional room. These are the few things that keep it worth walking into.
        They apply everywhere: the Commons, every firm&apos;s floor, rooms, chat, the forum, direct
        messages, voice, video and screen sharing.
      </p>

      <h2>1. Keep client and member information out</h2>
      <p>
        Never share personal or health information about a client, a plan member or anyone else who
        can be identified: names with claims, diagnoses, drug or disability details, SINs, dates of
        birth, certificate or policy numbers, census files. Talk in aggregates (&quot;a 40-life
        group, paid claims up 14%&quot;), never people. That includes screen sharing: close the file
        before you share your screen.
      </p>

      <h2>2. Be who you are</h2>
      <p>
        Use your own name, and say who you work for on your card. Don&apos;t speak for a firm, an
        insurer or a regulator you don&apos;t represent.
      </p>

      <h2>3. Talk shop, don&apos;t sell at people</h2>
      <p>
        Questions, answers, opinions and war stories are what this is for. Unsolicited pitches, mass
        direct messages and recruiting another firm&apos;s clients or staff are not. If you reach
        people outside Reply All, the usual rules still apply, Canada&apos;s anti-spam law (CASL)
        included.
      </p>

      <h2>4. Respect confidences</h2>
      <p>
        Don&apos;t post what you&apos;ve agreed to keep confidential: an insurer&apos;s rates or
        terms under agreement, a compensation schedule, another firm&apos;s documents. What&apos;s
        said in a firm&apos;s own rooms stays the firm&apos;s.
      </p>

      <h2>5. Disagree like a professional</h2>
      <p>
        Argue with ideas, not people. No harassment, threats, slurs or personal attacks, and no
        false claims about a person, a firm or an insurer.
      </p>

      <h2>6. Advice is still yours</h2>
      <p>
        What people say here, and what the renewal math shows, is conversation, not advice. A
        licensed advisor stays responsible for the advice they give their clients, under their own
        regulator&apos;s rules.
      </p>

      <h2>7. Recording</h2>
      <p>
        We don&apos;t record voice, video or screen sharing. Ask everyone in the room before you
        record a call yourself.
      </p>

      <h2>8. Firms run their own floors</h2>
      <p>
        A firm&apos;s owners and moderators set their floor&apos;s own rules on top of these, and
        can remove people from it. Reply All&apos;s staff look after the Commons and these
        guidelines everywhere.
      </p>

      <h2>When something&apos;s wrong</h2>
      <p>
        Use the report control on a message or a lobby, or <Link href="/contact">write to us</Link>.
        Staff review every report. Breaking these guidelines can mean a removed message, a removed
        member or, for serious or repeated cases, a closed account.
      </p>
    </NetShell>
  );
}
