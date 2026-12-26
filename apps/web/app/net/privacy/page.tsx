import type { Metadata } from "next";
import Link from "next/link";
import NetShell from "../NetShell";

// The policy James approved (FINAL DRAFT 2026-12-07, published on his word
// 2026-12-08; requests for a call added on his word 2026-12-15; recordings a
// host makes on his word 2026-12-26). Change the words only on his word, and
// move the date with them.
export const metadata: Metadata = {
  alternates: { canonical: "https://replyall.group/privacy" },
  title: { absolute: "Privacy Policy · Reply All" },
  description:
    "What Reply All collects, why, who helps us run it, how long we keep it, and your choices.",
};

const ADDRESS = "40 Loon Terrace, Bedford, Nova Scotia B4A 3X9";

const COLLECT: [string, string, string][] = [
  [
    "Your account",
    "Username, email address, password (stored only as a salted hash)",
    "To sign you in and reach you",
  ],
  [
    "Sign-in with Google or LinkedIn",
    "The name, email address and picture the provider shares when you choose it, and whether it has verified the address",
    "To create or open your account",
  ],
  [
    "Your card and profile",
    "Display name, title, firm, designations, bio, links, picture, status",
    "So members know who they're talking to",
  ],
  [
    "Your firm",
    "The floor you belong to, how you were confirmed (your firm's email domain or its owner), and whether its owner has turned Fathom on for you",
    "To show your firm on your card and let your firm run its floor",
  ],
  [
    "What you post",
    "Messages, forum posts, uploads, a floor's name, logo and rooms",
    "To deliver them to the people you post them for",
  ],
  [
    "Meetings",
    "Bookings made on a floor's booking page (name, email, time, an optional note) and the floor's hours",
    "To send invites and reminders to both sides",
  ],
  [
    "Requests for a call",
    "When a guest asks a floor to call them: their name, how to reach them, and what it's about",
    "So the floor's owner can call them",
  ],
  [
    "Use",
    "Floors and rooms you open, who's in a room right now",
    "To run presence and your Recent list, and to improve Reply All",
  ],
  [
    "Questions to Mate",
    "What you type to Mate, the setup helper",
    "To answer you; and, in aggregate, to improve the setup guide",
  ],
  ["Your preferences", "Your look, layout and sidebars", "So Reply All works the way you set it"],
  ["Device", "IP address, browser and device type", "Security, abuse prevention, troubleshooting"],
  [
    "Notifications",
    "Push subscription endpoints, if you turn them on",
    "To send the alerts you asked for",
  ],
  ["Contact form", "Your name, email and message", "To answer you"],
  [
    "Payments",
    "For a firm's floor: the plan and Stripe's reference for the payment. We never see or store card numbers.",
    "To bill for the floor",
  ],
];

const KEEP: [string, string][] = [
  ["Your account and card", "While your account is open"],
  [
    "Messages, forum posts and files in rooms",
    "While the room or floor exists; deleted within 30 days of the room or floor being deleted",
  ],
  ["Guest-pass names", "30 days after the pass ends"],
  ["Bookings", "12 months"],
  ["Requests for a call", "12 months"],
  ["Questions to Mate", "90 days"],
  ["Ordinary server and access logs", "90 days"],
  [
    "Security and audit records (sign-ins, admin and permission changes, floor hand-overs, deletions, exports, recordings started and stopped)",
    "12 months, for investigating problems",
  ],
  ["Billing, invoices and payment records", "6 years, as the Canada Revenue Agency requires"],
  ["Records of any privacy breach", "24 months, as PIPEDA's breach regulations require"],
  [
    "A founding firm's list, for someone who never joins",
    "12 months, or removed at once on request",
  ],
];

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 15 }}>
        <thead>
          <tr>
            {head.map((h) => (
              <th
                key={h}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderBottom: "1px solid rgba(239,159,39,.35)",
                  color: "#F6C36A",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((v, i) => (
                <td
                  key={i}
                  style={{
                    padding: "8px 10px",
                    borderBottom: "1px solid rgba(255,255,255,.07)",
                    verticalAlign: "top",
                    color: i === 0 ? "#fff" : "rgba(233,238,245,.82)",
                  }}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Privacy() {
  return (
    <NetShell page="privacy">
      <p className="net-kicker">Privacy Policy</p>
      <h1>Privacy Policy</h1>
      <p className="net-updated">Last updated: December 26, 2026</p>

      <h2>1. Who we are</h2>
      <p>
        Reply All (<strong>replyall.group</strong>, its firms&apos; addresses such as
        firm.replyall.group, and the same service at office.eastcoastemployeebenefits.com) is run by{" "}
        <strong>Scotia Blue Technology</strong>, Halifax, Nova Scotia. Mailing address: {ADDRESS}.
        This policy explains what we collect, why, who helps us run Reply All, how long we keep
        things, and your choices. We follow the Personal Information Protection and Electronic
        Documents Act (PIPEDA) and Canada&apos;s Anti-Spam Legislation (CASL).
      </p>
      <p>
        The person accountable for privacy at Reply All is James Stirling. Reach him through the{" "}
        <Link href="/contact">Contact page</Link> (choose &quot;Privacy&quot;) or by mail at the
        address above.
      </p>

      <h2>2. What we collect, and why</h2>
      <Table head={["What", "Includes", "Why"]} rows={COLLECT} />

      <h3>People who aren&apos;t members</h3>
      <p>
        <strong>Guests.</strong> Someone a floor invites with a guest pass gives only a name, and is
        a guest of that floor until the pass ends. We keep the name and the pass until 30 days after
        it ends.
      </p>
      <p>
        <strong>People who ask for a call.</strong> A guest can ask the floor&apos;s owner to call
        them. They give a name, how to reach them, and what it&apos;s about. Only that floor&apos;s
        owner and admins see it, and we keep it for 12 months.
      </p>
      <p>
        <strong>People who book a meeting.</strong> Someone booking on a floor&apos;s booking page
        gives a name and email (and a note, if they like) so they get an invite and reminders. We
        keep the booking for 12 months.
      </p>
      <p>
        <strong>A founding firm&apos;s people.</strong> When we build a floor for a founding firm,
        we may list the people who work there (name, title, work email and designations, from the
        firm&apos;s own website) so that, if they join, their account is set up from the start. The
        list is used only to set up that person&apos;s own account when they sign in with that
        address. It&apos;s never shown to anyone and never emailed. Anyone on a list can have
        themselves taken off through the <Link href="/contact">Contact page</Link>. Once you&apos;ve
        joined, everything that was filled in is yours to change or clear on your card, and you can
        leave your firm&apos;s team yourself.
      </p>

      <h2>3. What we don&apos;t collect or do</h2>
      <ul>
        <li>
          We don&apos;t record voice, video or screen sharing on our servers. They travel live and
          we don&apos;t store them. A host can record a meeting on their own computer: see
          &quot;Recordings a host makes&quot; below.
        </li>
        <li>We don&apos;t sell, rent or trade personal information.</li>
        <li>We don&apos;t run advertising or third-party tracking scripts.</li>
        <li>We don&apos;t send marketing email without your express consent. See section 7.</li>
      </ul>

      <h3>Recordings a host makes</h3>
      <p>
        A room&apos;s host, or one of its moderators, can record a meeting on their own computer.
        When they do:
      </p>
      <ul>
        <li>
          Everyone in the room is shown that it&apos;s being recorded, and by whom, for as long as
          it lasts. Anyone who joins while it&apos;s running is told before their microphone or
          camera comes on, and can choose not to join.
        </li>
        <li>
          The recording is made by the host&apos;s own browser and kept on the host&apos;s own
          computer. It never passes through or stays on Reply All&apos;s servers, and we can&apos;t
          see, open or delete it.
        </li>
        <li>
          If the host asks for a transcript, it&apos;s made on their computer too, by
          speech-recognition software that runs in their browser. The audio isn&apos;t sent to
          anyone, us included.
        </li>
        <li>
          The recording and any transcript are then the host&apos;s and their firm&apos;s, to keep
          and share responsibly. If the host saves or shares one to another service (email,
          OneDrive, YouTube), that service&apos;s terms and privacy policy apply.
        </li>
        <li>
          We keep only a note that a recording started and stopped (who, which room, when) with our
          security records, for 12 months.
        </li>
      </ul>

      <h2>4. Your firm&apos;s floor</h2>
      <p>
        A firm&apos;s floor is run by its owner and the admins they choose. They can see who&apos;s
        on their floor and how each person was confirmed, the email domains they&apos;ve set, their
        floor&apos;s bookings, requests for a call and guest passes, and what&apos;s posted in their
        floor&apos;s rooms. They can remove people from their floor. If you join with a work address
        on your firm&apos;s domain, you&apos;re confirmed for that firm and its owner is told. If
        you&apos;re not one of theirs, they can remove you. Staff at Scotia Blue Technology can see
        what&apos;s needed to run and support Reply All, limited by role.
      </p>
      <p>
        <strong>A firm&apos;s public page.</strong> A firm&apos;s owner can turn on a page about the
        firm that anyone can see and search engines can list. It shows what the owner writes about
        the firm. You&apos;re on it only if you&apos;re confirmed at that firm and you add yourself.
        It then shows your name, photo, title, designations and LinkedIn link from your card. You
        can take yourself off at any time, though search engines can take longer to catch up.
      </p>

      <h2>5. Fathom</h2>
      <p>
        Fathom is a renewal engine for benefits brokers, also made by Scotia Blue Technology.
        It&apos;s a separate service with its own account and privacy policy. If you link your
        Fathom desk to Reply All, Reply All keeps a key that lets it open your desk and the cases
        you choose inside Reply All&apos;s rooms. When you open a case in a room, the people in that
        room see it as Fathom shows it. Fathom shows group-level figures, not individual plan
        members&apos; claims. You can unlink at any time. Your firm&apos;s owner decides who on the
        floor may use the firm&apos;s Fathom.
      </p>

      <h2>6. Who helps us run it</h2>
      <ul>
        <li>
          <strong>DigitalOcean</strong>: our servers, in Toronto, Canada, and our DNS.
        </li>
        <li>
          <strong>LiveKit</strong> software, on our own server: live voice, video and screen
          sharing.
        </li>
        <li>
          <strong>Resend</strong> (on Amazon Web Services): sending our email.
        </li>
        <li>
          <strong>Anthropic</strong>: the AI model behind Mate, the renewal appeal letter, the
          &quot;describe it&quot; boxes, and Fathom or a floor&apos;s host when you ask one
          something in chat. It gets what you type there, your name if you ask a host, and the name
          and settings of the floor you&apos;re working on, never the rest of your rooms or
          messages. Anthropic doesn&apos;t use it to train its models.
        </li>
        <li>
          <strong>Google</strong> and <strong>LinkedIn</strong>: sign-in, only if you choose them.
        </li>
        <li>
          <strong>Stripe</strong>: payments for firm floors.
        </li>
        <li>
          <strong>Your browser&apos;s push service</strong>: notifications, only if you turn them
          on.
        </li>
        <li>
          <strong>Environment and Climate Change Canada</strong>: weather for the window behind
          Reply All, sent only an area rounded to about 50 km.
        </li>
      </ul>
      <p>
        Each handles information only to provide its service to us. Some are outside Canada (Resend,
        Anthropic, Google, LinkedIn and Stripe process information in the United States), so your
        information may be processed there and be subject to its laws.
      </p>

      <h2>7. Email</h2>
      <ul>
        <li>
          <strong>Mail you need:</strong> confirming your address, resetting your password, meeting
          invites and reminders, a guest pass someone sent you, and notices about your floor
          (someone joined, someone asked to join).
        </li>
        <li>
          <strong>Setting up a floor:</strong> if you open or claim a floor, we send a few emails to
          help you set it up. They&apos;re about the floor you have with us, each says who it&apos;s
          from and gives our mailing address, and one click on the link in any of them stops the
          rest.
        </li>
        <li>
          <strong>Anything else,</strong> such as news about Reply All, goes only to people
          who&apos;ve said yes, and every one can be stopped with one click.
        </li>
      </ul>
      <p>Our mail comes from Reply All at replyall.group. Replies reach a person.</p>

      <h2>8. The weather window</h2>
      <p>
        The window behind Reply All shows the weather where you are. Until you choose a city, it
        uses the city your device&apos;s time zone points to, so you&apos;re never asked for your
        location. If you press &quot;Use my location&quot;, your browser asks first; we keep only an
        area rounded to about 50 km, in your own browser, not on your account.
      </p>

      <h2>9. Security</h2>
      <p>
        Connections are encrypted (HTTPS), passwords are stored only as salted hashes, sign-in uses
        a secure cookie, and staff access is limited by role. No system is perfectly secure. If a
        breach of our safeguards creates a real risk of significant harm to you, we&apos;ll tell you
        and the Office of the Privacy Commissioner of Canada as the law requires, and we keep a
        record of every breach.
      </p>

      <h2>10. How long we keep things</h2>
      <Table head={["What", "How long"]} rows={KEEP} />
      <p>
        You can delete your account yourself, any time, in Settings, or ask through the{" "}
        <Link href="/contact">Contact page</Link> (choose &quot;Privacy&quot;). Deleting removes
        your profile, sign-in, linked accounts and push subscriptions straight away (anything left
        in backups is gone within 30 days), keeping only billing records (6 years) and security
        records (12 months). Messages you posted in shared rooms stay, shown as from &quot;deleted
        user&quot;.
      </p>

      <h2>11. Cookies and browser storage</h2>
      <p>
        One cookie keeps you signed in. Two short-lived cookies protect sign-in with Google or
        LinkedIn and linking Fathom: they last ten minutes and only check that the browser finishing
        the step is the one that started it. Your browser also stores your preferences, your weather
        window&apos;s place and your Recent list. None of it is shared with advertisers.
      </p>

      <h2>12. Your rights</h2>
      <p>
        You can ask to see the personal information we hold about you, have it corrected, have it
        deleted, or withdraw your consent (which may mean closing your account). Ask through the{" "}
        <Link href="/contact">Contact page</Link>; we answer within 30 days. If you&apos;re not
        satisfied, you can complain to the Office of the Privacy Commissioner of Canada (
        <a href="https://www.priv.gc.ca" target="_blank" rel="noopener noreferrer">
          priv.gc.ca
        </a>
        ).
      </p>

      <h2>13. Changes</h2>
      <p>
        We&apos;ll update the date above when this policy changes, and tell members of any
        significant change before it takes effect.
      </p>
    </NetShell>
  );
}
