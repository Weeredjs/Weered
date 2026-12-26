import type { Metadata } from "next";
import Link from "next/link";
import NetShell, { NET_OPERATOR, NET_PLACE } from "../NetShell";

// The terms James approved (FINAL DRAFT 2026-12-07, published on his word
// 2026-12-08; section 7, recordings, on his word 2026-12-26). Change the words
// only on his word, and move the date with them.
export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/terms" },
  title: { absolute: "Terms of Service · Reply All" },
  description: "The terms for using Reply All.",
};

export default function Terms() {
  return (
    <NetShell page="terms">
      <p className="net-kicker">Terms of Service</p>
      <h1>Terms of Service</h1>
      <p className="net-updated">Last updated: December 26, 2026</p>

      <h2>1. Who we are, and agreeing to these terms</h2>
      <p>
        Reply All is run by <strong>{NET_OPERATOR}</strong>, {NET_PLACE} (&quot;we&quot;,
        &quot;us&quot;). By using Reply All you agree to these terms, our{" "}
        <Link href="/guidelines">Community Guidelines</Link> and our{" "}
        <Link href="/privacy">Privacy Policy</Link>. If we change these terms, we&apos;ll update the
        date above and tell members of any significant change before it takes effect.
      </p>

      <h2>2. Who can use it</h2>
      <p>
        Reply All is for adults (18 or older) using it in the course of their work: group benefits
        and insurance professionals and the people who work with them. Someone who opens or claims a
        floor for a firm says they&apos;re allowed to act for it.
      </p>

      <h2>3. Your account</h2>
      <p>
        Keep your sign-in to yourself; you&apos;re responsible for what happens under your account.
        Use your own name. Your account is yours, not your firm&apos;s: if you leave a firm, its
        owner can take you off its floor, and your account stays yours.
      </p>

      <h2>4. What you post</h2>
      <p>
        Anything you share on Reply All stays yours. You give us a worldwide, non-exclusive,
        royalty-free licence to store, show and transmit it only to run Reply All. You confirm you
        have the right to share it. We don&apos;t screen content first, and we may remove anything
        that breaks these terms.
      </p>

      <h2>5. Clients and their plan members</h2>
      <p>
        You can talk about your work on Reply All, including your client employers by name, their
        plan designs and renewal figures, and the Fathom cases you open in a room. Use private or
        Confidential rooms for anything you&apos;d keep between you and the people you invite.
      </p>
      <p>
        Don&apos;t post personal information about individual plan members or employees: anything
        that identifies a person&apos;s health, claims, benefits use, income or finances. Fathom
        shows cases at the group level; keep it that way.
      </p>
      <p>
        You&apos;re responsible for having the right to share what you bring into a room, and for
        your own obligations under privacy law and to your clients, insurers and regulators.
      </p>

      <h2>6. Guests and meetings</h2>
      <p>
        A floor&apos;s guest passes and booking page let people without an account come to a
        meeting. The floor that sends a pass or takes a booking is responsible for who it invites
        and what it shows them. A guest is a guest of that floor until the pass ends.
      </p>

      <h2>7. Voice, video and screen sharing</h2>
      <p>
        Rooms carry live voice, video and screen sharing. You&apos;re responsible for what you show
        and say. We don&apos;t record these sessions on our servers. A room&apos;s host or moderator
        can record a meeting on their own computer, and everyone in the room is shown that it&apos;s
        being recorded. We can&apos;t stop another participant recording their own screen in other
        ways, and we can&apos;t moderate a live stream before others see it.
      </p>
      <p>
        If you record a meeting, the recording and any transcript are your responsibility: telling
        the people in it why, getting any consent your clients, privacy law or your regulator
        require, keeping it secure, sharing it only as they&apos;d expect, and deleting it when you
        no longer need it. Reply All&apos;s notice to the room doesn&apos;t replace those duties.
      </p>

      <h2>8. What you mustn&apos;t do</h2>
      <ul>
        <li>Break the law, or help anyone else break it.</li>
        <li>Harass, threaten or impersonate anyone, or misrepresent who you work for.</li>
        <li>
          Send spam, mass unsolicited messages, malware or deceptive links, or use Reply All to send
          messages that break CASL.
        </li>
        <li>
          Share confidential information you&apos;re bound to keep, or content you don&apos;t have
          the rights to.
        </li>
        <li>
          Try to get into accounts, data or systems that aren&apos;t yours, or interfere with Reply
          All&apos;s security.
        </li>
        <li>
          Scrape Reply All, or use bots or automated tools on it without our written permission.
        </li>
      </ul>

      <h2>9. Firm floors</h2>
      <p>
        A firm with its own floor is responsible for it: its name, logo and branding (which it must
        have the right to use), its rooms, who it confirms and lets in, and how its admins act. A
        floor&apos;s address (such as firm.replyall.group) is ours to give, and to take back if a
        floor closes or breaks these terms.
      </p>
      <p>
        <strong>Founding floors.</strong> We may build a floor for a firm before it joins, in its
        colours with its logo, as a preview no one else can find. Whoever claims it with the link we
        send becomes its owner, and we stay on as an admin to help until they remove us.
      </p>

      <h2>10. Fees</h2>
      <ul>
        <li>Membership is free.</li>
        <li>
          A firm&apos;s floor is $100 a month or $1,000 a year, in Canadian dollars, paid through
          Stripe. The price is shown before you pay.
        </li>
        <li>
          A founding floor is free for its first year. Before that year ends we&apos;ll ask whether
          you want to keep it at $1,000 a year; nothing is charged unless you say yes.
        </li>
        <li>
          Paid floors renew at the end of each month or year until cancelled. Cancel anytime by
          writing to us. A monthly floor stays open until the end of the month paid for. A yearly
          floor can have a pro-rated refund on request within 30 days of a renewal.
        </li>
        <li>
          We&apos;ll give at least 30 days&apos; notice of any price change, and it applies from
          your next renewal.
        </li>
      </ul>

      <h2>11. Fathom</h2>
      <p>
        Fathom is a separate service with its own terms. Linking it to Reply All lets you open your
        desk and your cases in Reply All&apos;s rooms; the people in a room see a case you open
        there. A firm&apos;s owner decides who on its floor may use the firm&apos;s Fathom.
      </p>

      <h2>12. Not advice</h2>
      <p>
        Nothing on Reply All is insurance, financial, legal, tax or actuarial advice. The renewal
        math is an illustration from the figures you type in, not a quote, an underwriting decision
        or a recommendation. Conversations are between members; we don&apos;t check or endorse what
        people say. Mate, the setup helper, explains how Reply All works and can be wrong.
      </p>

      <h2>13. Other people&apos;s sites and services</h2>
      <p>
        Reply All links to sites we don&apos;t run: insurers&apos; sign-in pages, publishers&apos;
        stories on the wire, and more. They have their own terms, and we aren&apos;t responsible for
        them. We use other services to run Reply All, listed in our{" "}
        <Link href="/privacy">Privacy Policy</Link>; signing in with Google or LinkedIn is also
        subject to their terms.
      </p>

      <h2>14. Copyright complaints</h2>
      <p>
        If you think something on Reply All infringes your copyright, tell us through the{" "}
        <Link href="/contact">Contact page</Link>: what the work is, where it appears on Reply All,
        how to reach you, and a statement that you believe in good faith the use isn&apos;t
        authorized and that you own the work or act for whoever does. We&apos;ll act on valid
        notices and close the accounts of repeat infringers.
      </p>

      <h2>15. No warranties</h2>
      <p>
        Reply All is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of
        any kind. We don&apos;t promise it will always be available, error-free or secure, and you
        use it at your own risk.
      </p>

      <h2>16. Limits on our liability</h2>
      <p>
        As far as the law allows, {NET_OPERATOR}, its partners, employees and affiliates aren&apos;t
        liable for indirect, incidental, special, consequential or punitive damages, or for lost
        profits, data or goodwill, arising from your use of Reply All, from what other members post
        or share, or from other people&apos;s sites and services. Our total liability is limited to
        what you paid us in the twelve months before the claim, or $100 CAD, whichever is greater.
      </p>

      <h2>17. Indemnity</h2>
      <p>
        You agree to cover {NET_OPERATOR} and its partners, employees and affiliates against claims,
        losses and costs arising from your use of Reply All, your content, your floor or your breach
        of these terms.
      </p>

      <h2>18. Ending things</h2>
      <p>
        You can stop using Reply All and ask us to delete your account at any time (see the{" "}
        <Link href="/privacy">Privacy Policy</Link>). We may suspend or close accounts or floors
        that break these terms, and we may change or stop Reply All, with reasonable notice where we
        can give it.
      </p>

      <h2>19. Governing law</h2>
      <p>
        These terms are governed by the laws of the Province of Nova Scotia and the federal laws of
        Canada that apply there. Disputes go to the courts of Nova Scotia.
      </p>

      <h2>20. Contact</h2>
      <p>
        Questions about these terms: the <Link href="/contact">Contact page</Link>.
      </p>
    </NetShell>
  );
}
