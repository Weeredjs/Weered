"use client";

// The renewal tools (James 2026-11-30: "moving tools"): the headline
// arithmetic of a group renewal, live as the figures are typed. A dial for the
// loss ratio against its target, the change the claims call for, and a bar
// that shows how much of the answer is the group's own claims and how much is
// the carrier's manual rate. A second tab puts the percentage in dollars.
// The arithmetic is lib/renewalMath.ts; the figures it opens with are an
// example, and it says what it leaves out.

import React, { useEffect, useRef, useState } from "react";
import { dollars, inDollars, renewalCheck, signedPct } from "@/lib/renewalMath";
import { useReducedMotion } from "./useOffice";

const FATHOM_URL = "https://scotiablue.com/fathom";

/** A figure that glides to its new value instead of jumping. */
function useGlide(target: number, ms = 450): number {
  const reduced = useReducedMotion();
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced || !Number.isFinite(target)) {
      from.current = target;
      setV(target);
      return;
    }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      const now = start + (target - start) * eased;
      from.current = now;
      setV(now);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, reduced]);
  return v;
}

function Field({
  id,
  label,
  value,
  onChange,
  unit,
  step = 1,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit: "$" | "%" | "";
  step?: number;
}) {
  return (
    <div className="ofc-field">
      <label htmlFor={id}>{label}</label>
      <div className={`ofc-input${unit === "%" ? " is-pct" : ""}`}>
        {unit === "$" && <span className="pre">$</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={unit === "" ? { paddingLeft: 10 } : undefined}
        />
        {unit === "%" && <span className="post">%</span>}
      </div>
    </div>
  );
}

/** The loss ratio on a half dial, 40% to 130%, with the target marked. */
function Dial({ ratio, target }: { ratio: number; target: number }) {
  const LO = 0.4;
  const HI = 1.3;
  const at = (v: number) => Math.min(1, Math.max(0, (v - LO) / (HI - LO)));
  const pt = (k: number, r: number): [number, number] => {
    const a = Math.PI * (1 - k);
    return [60 + r * Math.cos(a), 62 - r * Math.sin(a)];
  };
  const arc = (k0: number, k1: number, r: number) => {
    const [x0, y0] = pt(k0, r);
    const [x1, y1] = pt(k1, r);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const k = at(ratio);
  const kt = at(target);
  const [tx0, ty0] = pt(kt, 39);
  const [tx1, ty1] = pt(kt, 55);
  const over = ratio > target;
  return (
    <svg width="120" height="72" viewBox="0 0 120 72" role="img" aria-label="Loss ratio dial">
      <defs>
        <linearGradient id="ofc-dial" gradientUnits="userSpaceOnUse" x1="10" y1="0" x2="110" y2="0">
          <stop offset="0" stopColor="#4FBF8A" />
          <stop offset="0.5" stopColor="var(--o-d9b878)" />
          <stop offset="1" stopColor="#D8775E" />
        </linearGradient>
      </defs>
      <path d={arc(0, 1, 47)} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="9" />
      <path
        d={arc(0, Math.max(0.004, k), 47)}
        fill="none"
        stroke="url(#ofc-dial)"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <line
        x1={tx0}
        y1={ty0}
        x2={tx1}
        y2={ty1}
        stroke="rgba(241,245,250,.9)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <g transform={`rotate(${-90 + k * 180} 60 62)`}>
        <line
          x1="60"
          y1="62"
          x2="60"
          y2="24"
          stroke={over ? "#E9B38B" : "#8FD0AE"}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <circle
        cx="60"
        cy="62"
        r="4"
        fill="var(--o-0e2340)"
        stroke="var(--o-d9b878)"
        strokeWidth="1.5"
      />
    </svg>
  );
}

const tone = (v: number) => (v > 0.0005 ? " is-up" : v < -0.0005 ? " is-down" : "");

export default function RenewalTools({ className = "" }: { className?: string }) {
  const [tab, setTab] = useState<"check" | "dollars">("check");
  // Example figures. Kept as typed, so a half-typed number isn't fought with.
  const [premium, setPremium] = useState("240000");
  const [claims, setClaims] = useState("204000");
  const [trend, setTrend] = useState("8");
  const [target, setTarget] = useState("80");
  const [cred, setCred] = useState("60");
  const [manual, setManual] = useState("10");

  const check = renewalCheck({
    premium: Number(premium),
    claims: Number(claims),
    trend: Number(trend),
    target: Number(target),
    credibility: Number(cred),
    manual: Number(manual),
  });

  const [monthly, setMonthly] = useState("20000");
  const [change, setChange] = useState("");
  const [share, setShare] = useState("50");
  const [members, setMembers] = useState("40");
  // Until someone types a change of their own, it is the check's answer.
  const changeShown = change !== "" ? change : check ? (check.blended * 100).toFixed(1) : "0";
  const money = inDollars({
    monthly: Number(monthly),
    change: Number(changeShown),
    employerShare: Number(share),
    members: Number(members),
  });

  const lr = useGlide(check ? check.lossRatio : 0);
  const blended = useGlide(check ? check.blended : 0);
  const experience = useGlide(check ? check.experience : 0);
  const annual = useGlide(money.annualChange);
  const monthlyUp = useGlide(money.monthlyChange);

  // The bar's two parts, as shares of what pushes the rate up.
  const up = check ? Math.max(0, check.fromClaims) + Math.max(0, check.fromManual) : 0;
  const claimsW = check && up > 0 ? (Math.max(0, check.fromClaims) / up) * 100 : 0;
  const manualW = check && up > 0 ? (Math.max(0, check.fromManual) / up) * 100 : 0;

  return (
    <section className={`ofc-card ${className}`} aria-label="Renewal tools">
      <div className="ofc-head">
        <span className="ofc-title">Renewal math</span>
        <div className="ofc-head-right">
          <div className="ofc-tabs" role="tablist" aria-label="Tool">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "check"}
              className={`ofc-chip${tab === "check" ? " is-on" : ""}`}
              onClick={() => setTab("check")}
            >
              The check
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "dollars"}
              className={`ofc-chip${tab === "dollars" ? " is-on" : ""}`}
              onClick={() => setTab("dollars")}
            >
              In dollars
            </button>
          </div>
        </div>
      </div>

      {tab === "check" ? (
        <div className="ofc-body">
          <div className="ofc-fields">
            <Field
              id="ofc-premium"
              label="Paid premium"
              value={premium}
              onChange={setPremium}
              unit="$"
              step={1000}
            />
            <Field
              id="ofc-claims"
              label="Paid claims"
              value={claims}
              onChange={setClaims}
              unit="$"
              step={1000}
            />
            <Field
              id="ofc-trend"
              label="Trend"
              value={trend}
              onChange={setTrend}
              unit="%"
              step={0.5}
            />
            <Field
              id="ofc-target"
              label="Target loss ratio"
              value={target}
              onChange={setTarget}
              unit="%"
            />
            <Field
              id="ofc-cred"
              label="Credibility"
              value={cred}
              onChange={setCred}
              unit="%"
              step={5}
            />
            <Field
              id="ofc-manual"
              label="Manual rate change"
              value={manual}
              onChange={setManual}
              unit="%"
              step={0.5}
            />
          </div>
          {check ? (
            <>
              <div className="ofc-gauge">
                <Dial ratio={lr} target={Number(target) / 100} />
                <div style={{ minWidth: 0 }}>
                  <div className={`ofc-figure${tone(check.blended)}`}>{signedPct(blended)}</div>
                  <div className="ofc-figure-label">
                    blended change · loss ratio {(lr * 100).toFixed(1)}%
                  </div>
                </div>
              </div>
              <div className="ofc-bridge">
                <div className="ofc-bridge-bar" aria-hidden>
                  <i className="claims" style={{ width: `${claimsW}%` }} />
                  <i className="manual" style={{ width: `${manualW}%` }} />
                </div>
                <div className="ofc-bridge-key">
                  <span>
                    <span className="dot" style={{ background: "var(--o-d9b878)" }} />
                    The group&apos;s claims <b>{signedPct(check.fromClaims)}</b>
                  </span>
                  <span>
                    <span className="dot" style={{ background: "#6C9BD1" }} />
                    Manual rate <b>{signedPct(check.fromManual)}</b>
                  </span>
                </div>
                <div className="ofc-figure-label" style={{ marginTop: 8 }}>
                  On their own, the claims call for <b>{signedPct(experience)}</b>.
                </div>
              </div>
            </>
          ) : (
            <div className="ofc-empty">Enter a premium and a target loss ratio.</div>
          )}
        </div>
      ) : (
        <div className="ofc-body">
          <div className="ofc-fields is-two">
            <Field
              id="ofc-monthly"
              label="Monthly premium today"
              value={monthly}
              onChange={setMonthly}
              unit="$"
              step={500}
            />
            <Field
              id="ofc-change"
              label="Change"
              value={changeShown}
              onChange={setChange}
              unit="%"
              step={0.5}
            />
            <Field
              id="ofc-share"
              label="Employer pays"
              value={share}
              onChange={setShare}
              unit="%"
              step={5}
            />
            <Field
              id="ofc-members"
              label="People on the plan"
              value={members}
              onChange={setMembers}
              unit=""
            />
          </div>
          <div className="ofc-gauge" style={{ gap: 0 }}>
            <div>
              <div className={`ofc-figure${tone(money.annualChange)}`}>{dollars(annual)}</div>
              <div className="ofc-figure-label">a year · {dollars(monthlyUp)} a month</div>
            </div>
          </div>
          <div className="ofc-rows">
            <span>Employer, each month</span>
            <b>{dollars(money.employerMonthly)}</b>
            <span>Plan members, each month</span>
            <b>{dollars(money.membersMonthly)}</b>
            <span>Per person, each month</span>
            <b>{money.perMember === null ? "n/a" : dollars(money.perMember)}</b>
            <span className="is-total">New monthly premium</span>
            <b className="is-total">{dollars(money.newMonthly)}</b>
          </div>
        </div>
      )}
      <div className="ofc-foot">
        Example figures: type your own. A check of the headline only; pooling, reserves and plan
        changes are left out.{" "}
        <a href={FATHOM_URL} target="_blank" rel="noopener noreferrer">
          Fathom reads the whole renewal
        </a>
        .
      </div>
    </section>
  );
}
