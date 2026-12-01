import type { Metadata } from "next";
import Link from "next/link";
import NetShell, { NET_OPERATOR, NET_PLACE } from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "About · Reply All" },
  description: `Reply All is a place for Canada's group benefits and insurance trade, run by ${NET_OPERATOR} in ${NET_PLACE}.`,
};

export default function About() {
  return (
    <NetShell page="about">
      <p className="net-kicker">About</p>
      <h1>Everyone in the trade, in one building.</h1>
      <p className="net-lead">
        This business runs on email. Renewals, quotes, questions to underwriters, a colleague across
        town who&apos;s seen the same thing: all of it in threads that someone eventually replies
        all to. Reply All is the room those conversations were looking for.
      </p>
      <h2>Who it&apos;s for</h2>
      <p>
        Group benefits and insurance people across Canada: brokers and advisors, MGAs, insurers and
        their teams, consultants, and the people who work alongside them.
      </p>
      <h2>How it works</h2>
      <p>
        Everyone shares the Commons. Each firm can have its own floor, with its own address, its own
        look and its own rooms, and run it its own way. You come and go as yourself, with a card
        that says what you do.
      </p>
      <h2>Who runs it</h2>
      <p>
        Reply All is run by <strong>{NET_OPERATOR}</strong> in {NET_PLACE}, the team that also makes
        Fathom, a renewal engine for benefits brokers. It was started by James Stirling, a working
        group benefits advisor.
      </p>
      <h2>About the name</h2>
      <p>
        Reply All is a working name. The people who use it help decide what it becomes, name
        included. If you have a view, <Link href="/contact">tell us</Link>.
      </p>
    </NetShell>
  );
}
