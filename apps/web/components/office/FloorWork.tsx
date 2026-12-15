"use client";

// Work, first on a firm's floor (James 2026-12-15): the tools a broker earns
// with, above the rooms, each opening over the floor instead of sending them
// out to the public Tools page. A tool stays as it was left while the page is
// open, so closing one to answer someone costs nothing.
//
// The gap finder is the floor's own people's (and shows on a made-up floor, for
// a firm looking). A client in on a guest pass sees none of this.
import dynamic from "next/dynamic";
import React, { useEffect, useState } from "react";
import type { OfficeFloor } from "@/lib/officeFloors";
import { hasAccount } from "@/lib/hasAccount";
import { DESK_MENU_CSS, DeskItem, type DeskIcon } from "./DeskMenu";
import Portal from "./Portal";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const Wait = () => <p className="ofc-work-wait">Opening…</p>;
// Next reads these options as written: each has its own, not one shared.
const RenewalTools = dynamic(() => import("./RenewalTools"), { ssr: false, loading: Wait });
const CensusRoom = dynamic(() => import("@/app/net/tools/quote/CensusRoom"), {
  ssr: false,
  loading: Wait,
});
const AppealWriter = dynamic(() => import("@/app/net/tools/appeal/AppealWriter"), {
  ssr: false,
  loading: Wait,
});
const PaychequeCalc = dynamic(() => import("@/app/net/tools/paycheque/PaychequeCalc"), {
  ssr: false,
  loading: Wait,
});
const HsaCalc = dynamic(() => import("@/app/net/tools/hsa/HsaCalc"), { ssr: false, loading: Wait });

type Tool = {
  id: string;
  icon: DeskIcon;
  label: string;
  hint: string;
  body: React.ReactNode;
  /** Only the floor's own people. */
  own?: boolean;
  narrow?: boolean;
};
const TOOLS: Tool[] = [
  {
    id: "gaps",
    icon: "gap",
    label: "Gap finder",
    hint: "What a group could add",
    body: <CensusRoom gaps />,
    own: true,
  },
  {
    id: "renewal",
    icon: "math",
    label: "Renewal math",
    hint: "Check an increase by line",
    body: <RenewalTools />,
    narrow: true,
  },
  {
    id: "appeal",
    icon: "letter",
    label: "Renewal appeal",
    hint: "A letter to the underwriter",
    body: <AppealWriter />,
  },
  {
    id: "census",
    icon: "census",
    label: "Census room",
    hint: "A new group, ready to quote",
    body: <CensusRoom />,
  },
  {
    id: "paycheque",
    icon: "pay",
    label: "Paycheque",
    hint: "What a plan does to one pay",
    body: <PaychequeCalc />,
  },
  {
    id: "hsa",
    icon: "hsa",
    label: "HSA",
    hint: "The account against paying cash",
    body: <HsaCalc />,
  },
];

/** Whether this member is one of the floor's own people. */
function useOwnPeople(floor: OfficeFloor, on: boolean): boolean {
  const [own, setOwn] = useState(false);
  useEffect(() => {
    if (!on) return setOwn(false);
    if (floor.demo) return setOwn(true);
    let off = false;
    const get = (path: string) =>
      fetch(`${API}${path}`, { credentials: "include", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    void Promise.all([
      get("/office/affiliation/me"),
      get(`/floors/${encodeURIComponent(floor.id)}/calendar`),
    ]).then(([a, c]) => {
      if (off) return;
      const mine = a?.affiliation;
      setOwn(!!(c?.host || c?.owner) || (mine?.floor === floor.id && mine?.status === "approved"));
    });
    return () => {
      off = true;
    };
  }, [floor.id, floor.demo, on]);
  return own;
}

export default function FloorWork({ floor }: { floor: OfficeFloor }) {
  const [member, setMember] = useState(false);
  useEffect(() => setMember(hasAccount()), []);
  const own = useOwnPeople(floor, member);
  const [active, setActive] = useState<string | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const open = (id: string) => {
    setOpened((all) => (all.includes(id) ? all : [...all, id]));
    setActive(id);
  };
  useEffect(() => {
    if (!active) return;
    const close = () => setActive(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    window.addEventListener("weered:sheets:clear", close);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("weered:sheets:clear", close);
    };
  }, [active]);

  if (!member) return null;
  const tools = TOOLS.filter((t) => own || !t.own);
  const now = TOOLS.find((t) => t.id === active);
  return (
    <section className="office-frontdesk ofc-work-card" aria-label="Work">
      <style>{DESK_MENU_CSS + CSS}</style>
      <div className="ofc-dm">
        <div className="ofc-dm-h">Work</div>
        <div className="ofc-dm-grid">
          {tools.map((t) => (
            <DeskItem
              key={t.id}
              icon={t.icon}
              label={t.label}
              hint={t.hint}
              title={t.hint}
              onClick={() => open(t.id)}
            />
          ))}
        </div>
      </div>
      {opened.length > 0 && (
        <Portal>
          <div
            className="ofc-work-veil"
            role="dialog"
            aria-modal="true"
            aria-label={now?.label || "Work"}
            hidden={!now}
          >
            <div className={`ofc-work${now?.narrow ? " is-narrow" : ""}`}>
              <header>
                <div>
                  <b>{now?.label}</b>
                  <small>{now?.hint}</small>
                </div>
                <button type="button" aria-label="Close" onClick={() => setActive(null)}>
                  ×
                </button>
              </header>
              {TOOLS.filter((t) => opened.includes(t.id)).map((t) => (
                <div key={t.id} className="ofc-work-body" hidden={t.id !== active}>
                  {t.body}
                </div>
              ))}
            </div>
          </div>
        </Portal>
      )}
    </section>
  );
}

const CSS = `
.ofc-work-card{flex-shrink:0;border-radius:12px;padding:9px 12px 11px;container-type:inline-size}
.ofc-work-card .ofc-dm-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.ofc-work-card .ofc-dm-h{margin-bottom:5px}
.ofc-work-card .ofc-dm-item{padding:5px 8px;gap:7px;min-height:36px}
.ofc-work-card .ofc-dm-ico{flex-basis:24px;width:24px;height:24px}
.ofc-work-card .ofc-dm-txt small{display:none}
.ofc-work-card .ofc-dm-txt b{white-space:normal}
/* A narrow column keeps its three across, by the names alone: the rooms are under this. */
@container (max-width:330px){.ofc-work-card .ofc-dm-ico{display:none}.ofc-work-card .ofc-dm-item{justify-content:center;padding:5px 4px;text-align:center}.ofc-work-card .ofc-dm-txt b{font-size:12px}}
.ofc-work .ofc-card .ofc-title{display:none}
.ofc-work-wait{padding:28px;color:rgba(214,226,240,.85)}
.ofc-work-veil{position:fixed;inset:0;z-index:9100;display:flex;align-items:center;justify-content:center;padding:3vh 2vw;background:rgba(4,12,24,.66);backdrop-filter:blur(4px)}
.ofc-work-veil[hidden],.ofc-work-body[hidden]{display:none!important}
.ofc-work{display:flex;flex-direction:column;width:min(1180px,96vw);height:min(940px,100%);border-radius:16px;overflow:hidden;color:#E9EEF5;background:linear-gradient(180deg,#0e2340,#0a1d35);border:1px solid rgba(239,159,39,.4);box-shadow:0 30px 80px rgba(0,0,0,.6)}
.ofc-work.is-narrow{width:min(640px,96vw);height:auto;max-height:100%}
.ofc-work > header{display:flex;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid rgba(255,255,255,.08)}
.ofc-work > header b{display:block;font-size:19px;line-height:1.2}
.ofc-work > header small{font-size:13px;color:rgba(170,186,206,.9)}
.ofc-work > header button{margin-left:auto;appearance:none;background:none;border:none;color:rgba(170,186,206,.95);font-size:26px;line-height:1;cursor:pointer}
.ofc-work-body{flex:1;min-height:0;overflow:auto;padding:14px 18px 20px}
.ofc-work-body a{color:#F6C36A}
@media (max-width:767px){
  .ofc-work-veil{padding:0}
  .ofc-work,.ofc-work.is-narrow{width:100%;height:100%;border-radius:0;border-left:0;border-right:0}
  .ofc-work-body{padding:12px 12px 20px}
}
@media print{
  body:has(> .ofc-work-veil:not([hidden])) > :not(.ofc-work-veil){display:none!important}
  .ofc-work-veil{position:static;padding:0;background:none}
  .ofc-work,.ofc-work-body{display:block;width:auto;height:auto;overflow:visible;border:0;box-shadow:none;background:none}
  .ofc-work > header{display:none}
}
`;
