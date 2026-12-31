"use client";
import { useEffect, useState } from "react";

const tiers = [
  {
    id: "innocent",
    name: "Innocent",
    price: "Free",
    sub: "for now",
    color: "#94a3b8",
    glow: "rgba(148,163,184,0.15)",
    border: "rgba(148,163,184,0.2)",
    // These describe what the code actually allows. Voice, video and screen
    // share carry no tier check anywhere in the API, and neither do username
    // effects or avatar frames — so they are listed here, where they belong,
    // rather than being sold a tier up.
    features: [
      "Up to three lobbies of your own",
      "Your own place to hang out",
      "Voice, video, and screen share",
      "All the flair: frames, name effects, your drip",
      "Describe it: 10 AI builds a day",
    ],
    cta: "You\u2019re already here.",
    ctaLink: "/subscribe",
    ctaStyle: "ghost",
  },
  {
    id: "indicted",
    name: "Indicted",
    price: "$6",
    sub: "/ month",
    color: "#a78bfa",
    glow: "rgba(88,0,229,0.2)",
    border: "rgba(88,0,229,0.35)",
    // No "most popular" on it: say so only when it's true (2026-11-10).
    // What each plan does is api lib/tiers.ts (2026-11-02); lobbies are free.
    features: [
      "Everything in Innocent",
      "yourname.weered.ca for your place",
      "The full build suite: 60 AI builds a day",
      "Your new lobbies show in Downtown right away",
      "Pictures in chat right away, kept for good",
      "The Indicted icon and name colour",
    ],
    cta: "Get Indicted",
    ctaLink: "/subscribe",
    ctaStyle: "primary",
  },
  {
    id: "felon",
    name: "Felon",
    price: "$14",
    sub: "/ month",
    color: "#f97316",
    glow: "rgba(249,115,22,0.15)",
    border: "rgba(249,115,22,0.3)",
    features: [
      "Everything in Indicted",
      "One lobby at yourlobby.weered.ca",
      "AI-built blocks and games in your lobbies",
      "HD cams and screen share in your lobbies",
      "The Felon icon and name colour",
    ],
    cta: "Become a Felon",
    ctaLink: "/subscribe",
    ctaStyle: "orange",
  },
  {
    id: "condemned",
    name: "Condemned",
    price: "$25",
    sub: "/ month",
    color: "#f87171",
    glow: "rgba(239,68,68,0.15)",
    border: "rgba(239,68,68,0.3)",
    features: [
      "Everything in Felon",
      "Three lobbies at their own weered.ca addresses",
      "A lobby on a domain of your own",
      "The best quality: screen share at 60 fps",
      "The Condemned icon and name colour",
      "More than three? Talk to us.",
    ],
    cta: "Be Condemned",
    ctaLink: "/subscribe",
    ctaStyle: "orange",
  },
  {
    id: "kingpin",
    name: "Kingpin",
    price: "\u2014",
    sub: "sealed",
    color: "#fcd34d",
    glow: "rgba(252,211,77,0.12)",
    border: "rgba(252,211,77,0.25)",
    badge: "earned",
    features: [
      "Earned, not bought.",
      "Everything below it.",
      "\u2014\u2014\u2014",
      "You\u2019ll know.",
    ],
    cta: "Sealed.",
    ctaLink: null,
    ctaStyle: "locked",
  },
];

/** Under each name, who the plan is for (the names are the flavour). */
const PLAIN: Record<string, string> = {
  innocent: "Everyone, free",
  indicted: "For you",
  felon: "For your community",
  condemned: "For a club or a business",
};

export default function PremiumContent() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setTimeout(() => setVisible(true), 100);
  }, []);

  return (
    <>
      <style>{`
        .prem-root {
          min-height: 100vh;
          background: #050810;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 60px 24px 80px;
          font-family: 'DM Mono', monospace;
          position: relative;
          overflow-x: hidden;
        }
        .prem-root::before {
          content: '';
          position: fixed;
          inset: 0;
          background:
            radial-gradient(ellipse 70% 50% at 10% 5%, rgba(88,0,229,0.12) 0%, transparent 55%),
            radial-gradient(ellipse 50% 40% at 90% 95%, rgba(249,115,22,0.07) 0%, transparent 55%);
          pointer-events: none;
        }
        .prem-root::after {
          content: '';
          position: fixed;
          inset: 0;
          background-image:
            linear-gradient(rgba(255,255,255,0.016) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.016) 1px, transparent 1px);
          background-size: 52px 52px;
          pointer-events: none;
          mask-image: radial-gradient(ellipse 90% 90% at 50% 50%, black 20%, transparent 100%);
        }
        .prem-inner {
          position: relative;
          z-index: 1;
          width: min(1000px, 100%);
          opacity: 0;
          transform: translateY(16px);
          transition: opacity 0.7s ease, transform 0.7s ease;
        }
        .prem-inner.visible { opacity: 1; transform: translateY(0); }
        .prem-header { text-align: center; margin-bottom: 64px; }
        .prem-eyebrow {
          font-size: 10px;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          color: rgba(88,0,229,0.55);
          margin-bottom: 16px;
        }
        .prem-title {
          font-family: var(--font-barlow), 'Barlow Condensed', sans-serif;
          font-weight: 900;
          font-size: clamp(36px, 6vw, 64px);
          letter-spacing: -2px;
          background: linear-gradient(135deg, #fff 0%, rgba(167,139,250,0.8) 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          line-height: 1.05;
          margin-bottom: 16px;
        }
        .prem-sub {
          font-size: 13px;
          color: rgba(255,255,255,0.3);
          max-width: 400px;
          margin: 0 auto;
          line-height: 1.7;
        }
        .prem-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));
          gap: 16px;
          margin-bottom: 48px;
        }
        .prem-card {
          border-radius: 16px;
          padding: 28px 24px;
          position: relative;
          display: flex;
          flex-direction: column;
          transition: transform 0.2s;
        }
        .prem-card:hover { transform: translateY(-2px); }
        .prem-badge {
          position: absolute;
          top: -10px;
          left: 50%;
          transform: translateX(-50%);
          font-size: 9px;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          padding: 3px 10px;
          border-radius: 999px;
          white-space: nowrap;
          font-weight: 700;
        }
        .prem-tier-name {
          font-family: var(--font-barlow), 'Barlow Condensed', sans-serif;
          font-weight: 800;
          font-size: 22px;
          letter-spacing: -0.5px;
          margin-bottom: 4px;
        }
        .prem-for {
          font-size: 11px;
          line-height: 1.35;
          min-height: 2.7em;
          color: rgba(255,255,255,0.55);
          margin-bottom: 8px;
        }
        .prem-price {
          font-size: 32px;
          font-weight: 700;
          font-family: var(--font-barlow), 'Barlow Condensed', sans-serif;
          letter-spacing: -1px;
          margin-bottom: 2px;
          line-height: 1;
        }
        .prem-price-sub {
          font-size: 11px;
          color: rgba(255,255,255,0.3);
          margin-bottom: 24px;
        }
        .prem-features {
          list-style: none;
          padding: 0;
          margin: 0 0 28px;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .prem-features li {
          font-size: 12px;
          color: rgba(255,255,255,0.6);
          display: flex;
          align-items: flex-start;
          gap: 8px;
          line-height: 1.5;
        }
        .prem-features li::before {
          content: '\\2014';
          opacity: 0.4;
          flex-shrink: 0;
          margin-top: 1px;
        }
        .prem-features li.muted { color: rgba(255,255,255,0.25); font-style: italic; }
        .prem-cta {
          width: 100%;
          padding: 11px;
          border-radius: 10px;
          font-family: 'DM Mono', monospace;
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.15s;
          text-align: center;
          text-decoration: none;
          display: block;
        }
        .prem-footer {
          text-align: center;
          font-size: 11px;
          color: rgba(255,255,255,0.15);
          border-top: 1px solid rgba(255,255,255,0.05);
          padding-top: 32px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .prem-footer a {
          color: rgba(167,139,250,0.4);
          text-decoration: none;
          transition: color 0.2s;
        }
        .prem-footer a:hover { color: rgba(167,139,250,0.8); }
        .prem-nav { display: flex; gap: 24px; }
      `}</style>

      <div className="prem-root">
        <div className={`prem-inner${visible ? " visible" : ""}`}>
          <div className="prem-header">
            <div style={{ marginBottom: 20, display: "flex", justifyContent: "center" }}>
              <a href="/" aria-label="Weered home" style={{ display: "inline-block" }}>
                <img
                  src="/brand/logo/weered-logo-512.png"
                  alt="Weered"
                  style={{
                    width: 120,
                    height: 120,
                    filter: "drop-shadow(0 0 32px rgba(88,0,229,0.35))",
                  }}
                />
              </a>
            </div>
            <div className="prem-eyebrow">access levels</div>
            <div className="prem-title">Choose your status.</div>
            <div className="prem-sub">
              Some things cost money. Most things don&apos;t. One thing can&apos;t be bought.
            </div>
          </div>

          <div className="prem-grid">
            {tiers.map((tier, i) => (
              <div
                key={tier.id}
                className="prem-card"
                style={{
                  background: `rgba(12,12,20,0.85)`,
                  border: `1px solid ${tier.border}`,
                  boxShadow: `0 0 40px ${tier.glow}, inset 0 1px 0 rgba(255,255,255,0.04)`,
                  animationDelay: `${i * 0.1}s`,
                }}
              >
                {tier.badge && (
                  <div
                    className="prem-badge"
                    style={{
                      background:
                        tier.id === "kingpin" ? "rgba(252,211,77,0.15)" : "rgba(88,0,229,0.2)",
                      border: `1px solid ${tier.border}`,
                      color: tier.color,
                    }}
                  >
                    {tier.badge}
                  </div>
                )}

                <div className="prem-tier-name" style={{ color: tier.color }}>
                  {tier.name}
                </div>
                {/* Who it's for, in plain words (2026-11-10). */}
                <div className="prem-for">{PLAIN[tier.id] || " "}</div>
                <div className="prem-price" style={{ color: "rgba(255,255,255,0.9)" }}>
                  {tier.price}
                </div>
                <div className="prem-price-sub">{tier.sub || "\u00a0"}</div>

                <ul className="prem-features">
                  {tier.features.map((f, fi) => (
                    <li key={fi} className={f === "\u2014\u2014\u2014" ? "muted" : ""}>
                      {f}
                    </li>
                  ))}
                </ul>

                {tier.ctaLink ? (
                  <a
                    href={tier.ctaLink}
                    className="prem-cta"
                    style={
                      tier.ctaStyle === "primary"
                        ? {
                            background:
                              "linear-gradient(135deg, rgba(88,0,229,0.85), rgba(217,70,239,0.75))",
                            border: "1px solid rgba(88,0,229,0.45)",
                            color: "#fff",
                            boxShadow: "0 4px 20px rgba(88,0,229,0.25)",
                          }
                        : tier.ctaStyle === "orange"
                          ? {
                              background: "rgba(249,115,22,0.12)",
                              border: "1px solid rgba(249,115,22,0.3)",
                              color: "rgba(253,186,116,0.9)",
                            }
                          : {
                              background: "rgba(255,255,255,0.04)",
                              border: "1px solid rgba(255,255,255,0.1)",
                              color: "rgba(255,255,255,0.4)",
                            }
                    }
                  >
                    {tier.cta}
                  </a>
                ) : (
                  <div
                    className="prem-cta"
                    style={{
                      background: "rgba(252,211,77,0.05)",
                      border: "1px solid rgba(252,211,77,0.15)",
                      color: "rgba(252,211,77,0.35)",
                      cursor: "default",
                      fontStyle: "italic",
                    }}
                  >
                    {tier.cta}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="prem-footer">
            <span>&copy; weered.ca</span>
            <nav className="prem-nav">
              <a href="/about">about</a>
              <a href="/contact">contact</a>
              <a href="/login">enter</a>
            </nav>
          </div>
        </div>
      </div>
    </>
  );
}
