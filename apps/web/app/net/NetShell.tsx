// The frame of Reply All's own pages (About, Features, Pricing, Contact and the
// policies): the network's mark and menu over a frosted sheet, so the office's
// window shows around it, and the footer every one of them carries. Served at
// /about, /features ... on the office's hosts by the web middleware, which
// rewrites them here; anywhere else /net/* goes to replyall.group.
import Link from "next/link";
import type { ReactNode } from "react";

export const NET_OPERATOR = "Scotia Blue Technology";
export const NET_PLACE = "Halifax, Nova Scotia";

const MENU = [
  { href: "/features", label: "Features" },
  { href: "/tools", label: "Tools" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];
const FOOT = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/guidelines", label: "Guidelines" },
  { href: "/contact", label: "Contact" },
];

export const NET_CSS = `
.net-root{min-height:100vh;box-sizing:border-box;padding:28px 18px 40px;display:flex;flex-direction:column;align-items:center;color:#E9EEF5;font-family:var(--font-rajdhani),"Rajdhani",system-ui,sans-serif}
.net-top{width:min(980px,100%);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:22px}
.net-top img{display:block;height:30px;width:auto}
.net-menu{display:flex;flex-wrap:wrap;gap:6px}
.net-menu a,.net-cta{display:inline-flex;align-items:center;min-height:38px;padding:0 14px;font-weight:600;font-size:15px;text-decoration:none;color:#E9EEF5;border:1px solid rgba(239,159,39,.28);background:rgba(10,29,53,.55);border-radius:8px}
.net-menu a:hover,.net-menu a[aria-current="page"]{border-color:#EF9F27;color:#F6C36A}
.net-cta{background:#EF9F27;color:#14121F!important;border-color:#EF9F27}
.net-cta:hover{background:#F6B04A}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .net-sheet p a,html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .net-sheet li a{color:#F6C36A!important;text-decoration:underline;text-underline-offset:3px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .net-cta{background:#EF9F27!important;color:#14121F!important;border-color:#EF9F27!important}
.net-sheet{width:min(980px,100%);box-sizing:border-box;padding:34px clamp(18px,4vw,44px) 38px;border-radius:14px;
  background:linear-gradient(180deg,rgba(14,35,64,.86),rgba(10,29,53,.9));border:1px solid rgba(239,159,39,.18);
  -webkit-backdrop-filter:blur(18px) saturate(1.15);backdrop-filter:blur(18px) saturate(1.15);box-shadow:0 30px 80px rgba(0,0,0,.35)}
.net-kicker{font-size:12px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#F6C36A;margin:0 0 6px}
.net-sheet h1{font-size:clamp(32px,5vw,48px);line-height:1.05;font-weight:700;margin:0 0 10px;color:#fff}
.net-lead{font-size:19px;line-height:1.5;color:rgba(233,238,245,.86);max-width:720px;margin:0 0 26px}
.net-sheet h2{font-size:22px;font-weight:700;margin:30px 0 8px;color:#fff}
.net-sheet h3{font-size:17px;font-weight:700;margin:0 0 4px;color:#fff}
.net-sheet p,.net-sheet li{font-size:16px;line-height:1.65;color:rgba(233,238,245,.82)}
.net-sheet ul{padding-left:20px;margin:8px 0}
.net-sheet a{color:#F6C36A}
.net-sheet strong{color:#fff}
.net-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-top:8px}
.net-card{padding:16px 16px 14px;border-radius:10px;background:rgba(12,33,64,.7);border:1px solid rgba(255,255,255,.07)}
.net-card p{margin:0;font-size:15px}
.net-updated{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:rgba(233,238,245,.55);margin:-4px 0 22px}
.net-foot{width:min(980px,100%);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:22px;font-size:14px;color:rgba(233,238,245,.6)}
.net-foot nav{display:flex;gap:16px;flex-wrap:wrap}
.net-foot a{color:rgba(233,238,245,.75);text-decoration:none}
.net-foot a:hover{color:#F6C36A}
.net-form{display:flex;flex-direction:column;gap:10px;max-width:560px}
.net-form label{font-size:14px;font-weight:600;color:rgba(233,238,245,.85)}
.net-form input,.net-form textarea,.net-form select{width:100%;box-sizing:border-box;padding:11px 12px;font:inherit;font-size:16px;color:#fff;background:rgba(6,20,42,.85);border:1px solid rgba(255,255,255,.14);border-radius:8px}
.net-form select option{background:#0C2140;color:#EEF3F9}
.net-form textarea{min-height:150px;resize:vertical}
.net-form button{align-self:flex-start;min-height:44px;padding:0 20px;font:inherit;font-size:16px;font-weight:700;cursor:pointer;color:#14121F;background:#EF9F27;border:0;border-radius:8px}
.net-form button:disabled{opacity:.6;cursor:default}
.net-note{font-size:14px;color:rgba(233,238,245,.7)}
.net-err{font-size:14px;color:#FCA5A5}
/* Pictures and icons on the network's own pages (James 2026-12-06: "dial it up"). */
.ft-hero{margin:22px 0 8px;border-radius:14px;overflow:hidden;border:1px solid rgba(239,159,39,.35);box-shadow:0 24px 60px rgba(0,0,0,.45)}
.ft-hero img{display:block;width:100%;height:auto}
.ft-cap{margin:0 0 26px;font-size:13px;color:rgba(233,238,245,.6)}
.ft-row{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:28px;align-items:center;margin:34px 0}
.ft-row.is-flip{grid-template-columns:minmax(0,1fr) minmax(0,1.25fr)}
.ft-row.is-flip .ft-shot{order:2}
.ft-row.is-narrow{grid-template-columns:minmax(0,.7fr) minmax(0,1.3fr)}
.ft-shot{border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.1);box-shadow:0 18px 44px rgba(0,0,0,.4)}
.ft-shot img{display:block;width:100%;height:auto}
.ft-row h2{margin:0 0 8px}
.ft-row p{margin:0 0 8px}
.ft-kick{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#F6C36A;font-weight:700;margin-bottom:6px}
@media (max-width:820px){.ft-row,.ft-row.is-flip,.ft-row.is-narrow{grid-template-columns:1fr}.ft-row.is-flip .ft-shot{order:0}}
.ft-card{display:flex;flex-direction:column;gap:6px}
.ft-card h3{display:flex;align-items:center;gap:10px;margin:0}
.ft-ico{width:30px;height:30px;flex:0 0 30px;padding:5px;box-sizing:border-box;border-radius:9px;color:#F6C36A;background:rgba(239,159,39,.12);border:1px solid rgba(239,159,39,.3)}
`;

export default function NetShell({
  page,
  children,
}: {
  page:
    | "home"
    | "features"
    | "pricing"
    | "about"
    | "contact"
    | "terms"
    | "privacy"
    | "guidelines"
    | "firm"
    | "help"
    | "tools"
    | "account";
  children: ReactNode;
}) {
  return (
    <div className="net-root">
      <style>{NET_CSS}</style>
      <header className="net-top">
        <Link href="/" aria-label="Reply All">
          <img src="/brand/replyall/lockup-dark.png" alt="Reply All" width={137} height={30} />
        </Link>
        <nav className="net-menu" aria-label="Reply All">
          {MENU.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              aria-current={`/${page}` === m.href ? "page" : undefined}
            >
              {m.label}
            </Link>
          ))}
          {/* Accounts only (James 2026-12-05): in is through the sign-in door. */}
          <Link className="net-cta" href="/login?next=%2Flobby%2Fcommons">
            Sign in or join
          </Link>
        </nav>
      </header>
      <main className="net-sheet">{children}</main>
      <footer className="net-foot">
        <span>
          © 2026 {NET_OPERATOR} · {NET_PLACE}
        </span>
        <nav aria-label="Policies">
          {FOOT.map((f) => (
            <Link key={f.href} href={f.href}>
              {f.label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
