import type { Metadata } from "next";
import Link from "next/link";
import NetShell, { NET_OPERATOR, NET_PLACE } from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "Terms of Service · Reply All" },
  description: "The terms for using Reply All.",
};

export default function Terms() {
  return (
    <NetShell page="terms">
      <p className="net-kicker">Terms of Service</p>
      <h1>Terms of Service</h1>
      <p className="net-updated">Last updated: December 1, 2026</p>

      <h2>1. Who we are, and agreeing to these terms</h2>
      <p>
        Reply All (<strong>replyall.group</strong>, and the same service at
        office.eastcoastemployeebenefits.com) is operated by <strong>{NET_OPERATOR}</strong>,{" "}
        {NET_PLACE} (&quot;we&quot;, &quot;us&quot;). By using Reply All you agree to these terms
        and to our <Link href="/guidelines">Community Guidelines</Link> and{" "}
        <Link href="/privacy">Privacy Policy</Link>. If you don&apos;t agree, don&apos;t use it. We
        may update these terms; we&apos;ll change the date above, and using Reply All after a change
        means you accept it.
      </p>

      <h2>2. Who can use it</h2>
      <p>
        Reply All is for adults (18 or older) using it in the course of their work: group benefits
        and insurance professionals and the people who work with them. Someone who signs up for a
        firm says they&apos;re allowed to.
      </p>

      <h2>3. Your account</h2>
      <p>
        Keep your sign-in to yourself. You&apos;re responsible for what happens under your account.
        Use your own name, and don&apos;t share, sell or transfer an account. We may suspend or
        close an account that breaks these terms or the guidelines.
      </p>

      <h2>4. What you post</h2>
      <p>
        &quot;Your content&quot; is anything you share on Reply All: messages, forum posts, your
        card, pictures and logos you upload, and what you share by voice, video or screen. It stays
        yours. You give us a worldwide, non-exclusive, royalty-free licence to store, show and
        transmit it only to run Reply All. You confirm you have the right to share it. We don&apos;t
        screen content first, and we may remove anything that breaks these terms.
      </p>

      <h2>5. Client and member information</h2>
      <p>
        Reply All is not a place to store or exchange personal information about your clients or
        their plan members. Don&apos;t post or share anything that identifies a person&apos;s
        health, claims, benefits or finances. You remain responsible for your own obligations under
        privacy law and to your clients, insurers and regulators.
      </p>

      <h2>6. Voice, video and screen sharing</h2>
      <p>
        Rooms carry live voice, video and screen sharing. You&apos;re responsible for what you show
        and say. We don&apos;t record these sessions, but we can&apos;t stop another participant
        from recording their own screen, and we can&apos;t moderate a live stream before others see
        it.
      </p>

      <h2>7. What you mustn&apos;t do</h2>
      <ul>
        <li>Break the law, or help anyone else break it.</li>
        <li>Harass, threaten or impersonate anyone, or misrepresent who you work for.</li>
        <li>Send spam, mass unsolicited messages, malware or deceptive links.</li>
        <li>
          Share confidential information you&apos;re bound to keep, or content you don&apos;t have
          the rights to.
        </li>
        <li>
          Try to get into accounts, data or systems that aren&apos;t yours, or interfere with Reply
          All&apos;s security.
        </li>
        <li>
          Scrape Reply All or use bots or automated tools on it without our written permission.
        </li>
      </ul>

      <h2>8. Firm floors</h2>
      <p>
        A firm that has its own floor is responsible for it: its name, logo and branding (which it
        must have the right to use), its rooms, who it lets in and how its moderators act. A
        floor&apos;s own address is ours to give and to take back if a floor closes or breaks these
        terms.
      </p>

      <h2>9. Not advice</h2>
      <p>
        Nothing on Reply All is insurance, financial, legal, tax or actuarial advice. The renewal
        math is an illustration from the figures you type in, not a quote, an underwriting decision
        or a recommendation. Conversations are between members; we don&apos;t check or endorse what
        people say.
      </p>

      <h2>10. Other people&apos;s sites and services</h2>
      <p>
        Reply All links to sites we don&apos;t run: insurers&apos; sign-in pages, publishers&apos;
        stories on the wire, and more. They have their own terms, and we aren&apos;t responsible for
        them. We use other services to run Reply All, listed in our{" "}
        <Link href="/privacy">Privacy Policy</Link>; signing in with Google or LinkedIn is also
        subject to their terms.
      </p>

      <h2>11. Fees</h2>
      <p>
        Membership is free. If we offer paid features, such as paid firm floors, their price and
        terms will be shown before you buy, nothing will be charged without your agreement, payments
        will go through Stripe, and amounts will be in Canadian dollars unless stated otherwise.
      </p>

      <h2>12. Copyright complaints</h2>
      <p>
        If you think something on Reply All infringes your copyright, tell us through the{" "}
        <Link href="/contact">Contact page</Link>: what the work is, where it appears on Reply All,
        how to reach you, and a statement that you believe in good faith the use isn&apos;t
        authorized and that you own the work or act for whoever does. We&apos;ll act on valid
        notices and close the accounts of repeat infringers.
      </p>

      <h2>13. No warranties</h2>
      <p>
        Reply All is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of
        any kind. We don&apos;t promise it will always be available, error-free or secure, and you
        use it at your own risk.
      </p>

      <h2>14. Limits on our liability</h2>
      <p>
        As far as the law allows, {NET_OPERATOR}, its partners, employees and affiliates aren&apos;t
        liable for indirect, incidental, special, consequential or punitive damages, or for lost
        profits, data or goodwill, arising from your use of Reply All, from what other members post
        or share, or from other people&apos;s sites and services. Our total liability is limited to
        what you paid us in the twelve months before the claim, or $100 CAD, whichever is greater.
      </p>

      <h2>15. Indemnity</h2>
      <p>
        You agree to cover {NET_OPERATOR} and its partners, employees and affiliates against claims,
        losses and costs arising from your use of Reply All, your content, your floor or your breach
        of these terms.
      </p>

      <h2>16. Ending things</h2>
      <p>
        You can stop using Reply All and ask us to delete your account at any time (see the{" "}
        <Link href="/privacy">Privacy Policy</Link>). We may suspend or close accounts or floors
        that break these terms, and we may change or stop Reply All, with reasonable notice where we
        can give it.
      </p>

      <h2>17. Governing law</h2>
      <p>
        These terms are governed by the laws of the Province of Nova Scotia and the federal laws of
        Canada that apply there. Disputes go to the courts of Nova Scotia.
      </p>

      <h2>18. Contact</h2>
      <p>
        Questions about these terms: the <Link href="/contact">Contact page</Link>.
      </p>
    </NetShell>
  );
}
