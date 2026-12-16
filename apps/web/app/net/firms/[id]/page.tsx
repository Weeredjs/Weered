// A firm's public page (James 2026-12-15): replyall.group/firms/<floor>, and
// what a stranger gets at the firm's own address (the web middleware). The one
// part of a floor anyone can open and a search engine can list: what the owner
// wrote, the people who put themselves on it, and the ways to reach the firm.
// It's the firm's page, so it wears the firm's name and colour, and Reply All
// is a line at the foot. Off, it isn't here: the floor's own door answers
// (api routes/floorPage.ts).
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { firmLook, visitorHop, whereLine, MAP, type FirmPage } from "@/lib/firmPage";
import { safeJsonLd } from "@/lib/jsonLd";
import { NETWORK_ORIGIN, networkMetadata } from "@/lib/networkHost";
import { FIRM_CSS } from "./firmCss";

export const dynamic = "force-dynamic";

const API = process.env.WEERED_API_INTERNAL || "http://127.0.0.1:4000";
type Props = { params: Promise<{ id: string }> };

const load = cache(async (id: string): Promise<FirmPage | null> => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  try {
    // Asked as the visitor, not as this server: the API's limit is per address,
    // and one shared by every visitor would close every firm's page in a rush.
    const from = visitorHop((await headers()).get("x-forwarded-for"));
    const r = await fetch(`${API}/floors/${encodeURIComponent(id)}/page/public`, {
      cache: "no-store",
      ...(from ? { headers: { "x-forwarded-for": from } } : {}),
    });
    const j = r.ok ? await r.json() : null;
    return j?.ok ? j.page : null;
  } catch {
    return null;
  }
});

const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id } = await props.params;
  const p = await load(id);
  if (!p) return { title: { absolute: "Reply All" }, robots: { index: false, follow: false } };
  return networkMetadata({
    title: p.town ? `${p.name}, ${p.town}` : p.name,
    description: oneLine(p.about, 156),
    path: `/firms/${encodeURIComponent(p.id)}`,
    image: `${NETWORK_ORIGIN}/og/lobby/${encodeURIComponent(p.id)}?brand=replyall`,
    imageAlt: p.name,
    // A made-up firm is a sample, never a search result.
    indexable: !p.demo,
  });
}

const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0] || "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

export default async function FirmPublicPage(props: Props) {
  const { id } = await props.params;
  const p = await load(id);
  if (!p) redirect(`/lobby/${encodeURIComponent(id)}`);
  const floor = `/lobby/${encodeURIComponent(p.id)}`;
  const where = whereLine(p.places);
  const reach = !!(p.booking || p.phone || p.email || p.website);
  const ld = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: p.name,
    description: oneLine(p.about, 300),
    url: p.website || `${NETWORK_ORIGIN}/firms/${p.id}`,
    ...(p.logoUrl?.startsWith("https://") ? { logo: p.logoUrl } : {}),
    ...(p.phone ? { telephone: p.phone } : {}),
    ...(p.email ? { email: p.email } : {}),
    ...(p.places.length ? { areaServed: p.places } : {}),
  };
  return (
    <div className="fpg" style={firmLook(p.accent) as React.CSSProperties}>
      <style>{FIRM_CSS}</style>
      {!p.demo && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }} />
      )}
      <div className="fpg-col">
        {p.demo && (
          <p className="fpg-demo">
            A made-up firm, to show what a firm&apos;s page on Reply All looks like.{" "}
            <a href="/firm">Open yours</a>
          </p>
        )}
        <header className={`fpg-head${p.bannerUrl ? " has-banner" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.bannerUrl && <img className="fpg-banner" src={p.bannerUrl} alt="" />}
          <a className="fpg-door" href={`/login?next=${encodeURIComponent(floor)}`} rel="nofollow">
            Team sign-in
          </a>
          <div className="fpg-id">
            {p.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="fpg-logo" src={p.logoUrl} alt="" width={92} height={92} />
            ) : (
              <span className="fpg-logo is-letters" aria-hidden>
                {initials(p.name)}
              </span>
            )}
            <div>
              <h1>{p.name}</h1>
              {(p.town || where) && (
                <p className="fpg-where">
                  {[p.town, where && `Serving ${where}`].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          </div>
        </header>

        <div className={`fpg-body${reach ? "" : " is-one"}`}>
          <main className="fpg-main">
            <section className="fpg-sheet">
              <h2>About the firm</h2>
              {p.about.split(/\n{2,}/).map((para, i) => (
                <p key={i} className="fpg-para">
                  {para}
                </p>
              ))}
              {p.services.length > 0 && (
                <>
                  <h3>What we do</h3>
                  <ul className="fpg-do">
                    {p.services.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            {p.people.length > 0 && (
              <section className="fpg-sheet">
                <h2>{p.people.length === 1 ? "Who you'll talk to" : "Our people"}</h2>
                <ul className="fpg-people">
                  {p.people.map((x, i) => (
                    <li key={i}>
                      {x.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={x.avatar} alt="" width={52} height={52} />
                      ) : (
                        <span className="fpg-face" aria-hidden>
                          {initials(x.name)}
                        </span>
                      )}
                      <div>
                        <b>{x.name}</b>
                        {x.title && <span>{x.title}</span>}
                        {x.designations.length > 0 && <small>{x.designations.join(", ")}</small>}
                        {x.link && (
                          <a href={x.link} target="_blank" rel="noopener nofollow">
                            LinkedIn
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </main>
          <aside className="fpg-side">
            {reach && (
              <section className="fpg-sheet is-reach">
                <h2>Get in touch</h2>
                {p.booking && (
                  <a className="fpg-btn" href={`${floor}/book`}>
                    Book a meeting
                  </a>
                )}
                <dl className="fpg-reach">
                  {p.phone && (
                    <div>
                      <dt>Phone</dt>
                      <dd>
                        <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a>
                      </dd>
                    </div>
                  )}
                  {p.email && (
                    <div>
                      <dt>Email</dt>
                      <dd>
                        <a href={`mailto:${p.email}`}>{p.email}</a>
                      </dd>
                    </div>
                  )}
                  {p.website && (
                    <div>
                      <dt>Website</dt>
                      <dd>
                        <a href={p.website} target="_blank" rel="noopener nofollow">
                          {host(p.website)}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
            )}
            {p.places.length > 0 && (
              <section className="fpg-sheet">
                <h2>Where we work</h2>
                <div className="fpg-map" aria-hidden>
                  {MAP.map(([code, name, col, row]) => (
                    <i
                      key={code}
                      className={p.places.includes(name) ? "is-on" : undefined}
                      style={{ gridColumn: col, gridRow: row }}
                    >
                      {code}
                    </i>
                  ))}
                </div>
                <p className="fpg-places">{p.places.join(", ")}</p>
              </section>
            )}
          </aside>
        </div>

        <footer className="fpg-foot">
          <span>
            {p.name} has its floor on <a href="https://replyall.group">Reply All</a>.
          </span>
          <nav aria-label="Policies">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="/contact" rel="nofollow">
              Report this page
            </a>
          </nav>
        </footer>
      </div>
    </div>
  );
}
