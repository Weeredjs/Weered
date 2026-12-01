import type { Metadata } from "next";
import Link from "next/link";
import NetShell, { NET_OPERATOR, NET_PLACE } from "../NetShell";

export const metadata: Metadata = {
  title: { absolute: "Privacy Policy · Reply All" },
  description: "What Reply All collects, why, and what you can do about it.",
};

const ROWS: [string, string, string][] = [
  [
    "Account",
    "Username, email address, password (stored only as a hash)",
    "To sign you in and reach you",
  ],
  [
    "Sign-in with Google or LinkedIn",
    "The name and email address the provider shares when you choose it",
    "To create or open your account",
  ],
  [
    "Your card and profile",
    "Display name, what you do, your firm, your LinkedIn link, picture, status",
    "So members know who they're talking to",
  ],
  [
    "What you post",
    "Messages, forum posts, uploads, a floor's name and branding",
    "To deliver them to the people you post them for",
  ],
  [
    "Use",
    "Floors and rooms you open, who's in a room right now",
    "To run presence, your Recent list, and to improve Reply All",
  ],
  [
    "Your preferences",
    "Your look, layout, sidebars, your firm in the menu",
    "So Reply All looks and works the way you set it",
  ],
  ["Device", "IP address, browser and device type", "Security, abuse prevention, troubleshooting"],
  [
    "Notifications",
    "Push subscription endpoints, if you turn them on",
    "To send the alerts you asked for",
  ],
  ["Contact form", "Your name, email and message", "To answer you"],
];

export default function Privacy() {
  return (
    <NetShell page="privacy">
      <p className="net-kicker">Privacy Policy</p>
      <h1>Privacy Policy</h1>
      <p className="net-updated">Last updated: December 1, 2026</p>

      <h2>1. Who we are</h2>
      <p>
        Reply All (<strong>replyall.group</strong>, and the same service at
        office.eastcoastemployeebenefits.com) is operated by <strong>{NET_OPERATOR}</strong>,{" "}
        {NET_PLACE}. This policy says what we collect, why, who helps us run the service, and your
        choices. We follow the Personal Information Protection and Electronic Documents Act (PIPEDA)
        and Nova Scotia&apos;s privacy laws. The person accountable for privacy at Reply All is
        James Stirling; reach him through the <Link href="/contact">Contact page</Link> (choose
        &quot;Privacy&quot;).
      </p>

      <h2>2. What we collect</h2>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 15 }}>
          <thead>
            <tr>
              {["What", "Includes", "Why"].map((h) => (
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
            {ROWS.map(([a, b, c]) => (
              <tr key={a}>
                {[a, b, c].map((v, i) => (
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

      <h2>3. What we don&apos;t collect or do</h2>
      <ul>
        <li>
          We don&apos;t record voice, video or screen sharing. They travel live and aren&apos;t
          stored.
        </li>
        <li>We don&apos;t sell, rent or trade personal information.</li>
        <li>We don&apos;t run advertising or third-party tracking scripts.</li>
        <li>
          Reply All isn&apos;t meant for your clients&apos; or plan members&apos; personal
          information, and our <Link href="/guidelines">guidelines</Link> ask you not to post it.
        </li>
      </ul>

      <h2>4. The weather window</h2>
      <p>
        The window behind Reply All shows the weather where you are. Until you choose a city, it
        uses the city your device&apos;s time zone points to, so you&apos;re never asked for your
        location. If you press &quot;Use my location&quot;, your browser asks first; we keep only an
        area rounded to about 50 km, in your own browser, not on your account. To fetch the weather
        our server sends Environment and Climate Change Canada a box around that rounded area, never
        your exact position.
      </p>

      <h2>5. How we use it</h2>
      <ul>
        <li>To run Reply All: your account, rooms, messages, floors and presence.</li>
        <li>To send email you need (sign-in, password resets) and alerts you turn on.</li>
        <li>To answer you when you write to us.</li>
        <li>To keep Reply All safe: preventing abuse, enforcing our terms and guidelines.</li>
        <li>To understand, in aggregate, what&apos;s used, so we can improve it.</li>
      </ul>

      <h2>6. Who helps us run it</h2>
      <ul>
        <li>
          <strong>DigitalOcean</strong>: our servers and DNS, in North America.
        </li>
        <li>
          <strong>LiveKit</strong> software on our own server: live voice, video and screen sharing.
        </li>
        <li>
          <strong>Resend</strong>: sending our email.
        </li>
        <li>
          <strong>Google</strong> and <strong>LinkedIn</strong>: sign-in, only if you choose them.
        </li>
        <li>
          <strong>Your browser&apos;s push service</strong>: notifications, only if you turn them
          on.
        </li>
        <li>
          <strong>Environment and Climate Change Canada</strong>: weather, sent only a rounded area.
        </li>
        <li>
          <strong>Stripe</strong>: payments, if we ever offer paid features. We never see full card
          numbers.
        </li>
      </ul>
      <p>
        Each handles information only to provide its service to us. Some are outside Canada, so your
        information may be processed in the United States and subject to its laws.
      </p>

      <h2>7. Security</h2>
      <p>
        Connections are encrypted (HTTPS), passwords are stored only as salted hashes, sign-in uses
        a secure cookie, and staff access is limited by role. No system is perfectly secure, and we
        can&apos;t promise yours never will be breached; if a breach puts you at real risk of
        significant harm, we&apos;ll tell you and the Privacy Commissioner, as the law requires.
      </p>

      <h2>8. Keeping and deleting</h2>
      <p>
        We keep your account while it&apos;s open. Messages stay in their rooms for as long as the
        room exists. To delete your account, ask through the{" "}
        <Link href="/contact">Contact page</Link> (choose &quot;Privacy&quot;) from the email on
        your account; we delete your profile, sign-in, preferences and push subscriptions within 30
        days. Messages you posted stay in their rooms under a generic &quot;deleted user&quot; name.
        We keep what the law requires us to, or records we need to prevent fraud and abuse.
      </p>

      <h2>9. Cookies and browser storage</h2>
      <p>
        One cookie keeps you signed in. Your browser also stores your preferences, your weather
        window&apos;s place and your Recent list. None of it is shared with advertisers.
      </p>

      <h2>10. Your rights</h2>
      <p>
        You can ask to see the personal information we hold about you, have it corrected, have it
        deleted, or withdraw your consent (which may mean closing your account). Ask through the{" "}
        <Link href="/contact">Contact page</Link>. If you&apos;re not satisfied with our answer, you
        can complain to the Office of the Privacy Commissioner of Canada.
      </p>

      <h2>11. Changes</h2>
      <p>
        We&apos;ll update the date above when this policy changes, and tell members of any
        significant change before it takes effect.
      </p>
    </NetShell>
  );
}
