import type { Metadata } from "next";
import NetShell from "../../NetShell";

// The floor setup guide (replyall.group/help/floor). The words are Daily Ops'
// draft v2, approved by James on 2026-12-06 as a working draft ("It looks fine.
// But until I actually go through it and see what is good and bad we don't
// know"): kept verbatim. The welcome email and the first-day nudge link here
// (api lib/floorOnboarding.ts); the checklist on a floor follows the same steps.

export const metadata: Metadata = {
  title: { absolute: "Your floor in five steps · Reply All" },
  description:
    "Set up your firm's floor on Reply All: logo and colours, rooms, team, guest passes and meetings.",
  alternates: { canonical: "https://replyall.group/help/floor" },
};

export default function FloorGuide() {
  return (
    <NetShell page="help">
      <p className="net-kicker">Setup guide</p>
      <h1>Your floor in five steps</h1>
      <p className="net-lead">
        Your floor is live the moment you pay. It has its own address, carries your firm&apos;s
        name, and belongs to you. These five steps make it yours, and most people finish in fifteen
        minutes. The checklist on your floor ticks each one off as you go.
      </p>

      <h2 id="look">1. Logo and colours</h2>
      <p>
        Open the Logo and colours step on your checklist. Upload your logo and banner (a square PNG
        or SVG works best for the logo) and pick your colours. Everyone who walks onto your floor
        sees your brand, not ours.
      </p>

      <h2 id="rooms">2. Rooms</h2>
      <p>
        Your floor starts with a Front Room and a Boardroom. Add the rooms your work needs, such as
        a renewal room, a training room or a client room. Give each one a name and a line on what
        it&apos;s for. You can rename, reorder or close rooms any time.
      </p>

      <h2 id="team">3. Invite your team</h2>
      <p>
        From the front desk, choose Invite your team and send the link. Each person makes a free
        Reply All account and lands on your floor. Add your firm&apos;s email domain under Your
        people, and anyone signing up with a work address on it joins at once. Everyone else asks,
        and you confirm. Teammates can host rooms and meet clients there.
      </p>

      <h2 id="guest">4. Your first guest pass</h2>
      <p>
        Some people shouldn&apos;t need an account: a client coming to one meeting, a plan sponsor,
        an employee group. Open the front desk, press Guest passes, and choose For one person or For
        one meeting. Set when it ends, anywhere from two hours to thirty days, then copy the link
        and send it. A guest&apos;s visit never runs past the end of their pass, and you can revoke
        a pass at any time.
      </p>

      <h2 id="meeting">5. Book your first meeting</h2>
      <p>
        Open your floor&apos;s calendar and book a meeting in one of your rooms. People with an
        account get an invite. People without one get an email carrying their own pass, which lasts
        until an hour after the meeting ends. Cancelling the meeting cancels the pass.
      </p>

      <h2 id="stuck">Stuck?</h2>
      <p>
        James Stirling drops in on new floors to help. Or reply to your welcome email and we&apos;ll
        come to you.
      </p>
    </NetShell>
  );
}
