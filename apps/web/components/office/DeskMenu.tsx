"use client";

// The front desk's menu (James 2026-12-07: "These need to be a properly
// formatted menu set or something. Just pills looks cheap."): tiles in two
// columns under small headings, each with a line icon, its name and one line
// of what it's for, in the floor's own colours.

import React from "react";
import Link from "next/link";

const P = {
  calendar:
    "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
  pass: "M4 7a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2v-3a2 2 0 0 0 0-4V7ZM10 9v6",
  invite:
    "M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 8v6M22 11h-6",
  people:
    "M17 19v-1a4 4 0 0 0-3-3.87M14 4.13a3 3 0 0 1 0 5.74M13 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M7.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  building:
    "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3",
  mate: "M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3ZM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z",
  forum:
    "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM8 9h8M8 12h5",
  floor: "M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5",
  call: "M6 4h3l1.5 4.5L8.500 10a11 11 0 0 0 5.500 5.500l1.500-2L20 15v3a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2Z",
  plan: "M4 7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7ZM4 10h16M7.5 14.5h4",
  gap: "M4 20V11h4v9M10 20V7h4v13M16 20v-6M20 20v-6M16 11h.01M20 11h.01M18 6v4M16 8h4",
  page: "M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0ZM3.500 9h17M3.500 15h17M12 3c2.500 2.600 3.800 5.600 3.800 9s-1.300 6.400-3.800 9c-2.500-2.600-3.800-5.600-3.800-9s1.300-6.400 3.800-9Z",
  math: "M4 18a8 8 0 0 1 16 0M12 18l4-6",
  letter: "M4 6h16v12H4V6ZM4 7l8 6 8-6",
  census: "M4 5h16v14H4V5ZM4 10h16M4 14.5h16M10 5v14",
  pay: "M12 3v18M16.5 7.5c-1-1.3-2.600-2-4.500-2-2.400 0-4 1.200-4 3s1.600 2.700 4.200 3.300c2.800.6 4.500 1.500 4.500 3.500s-1.800 3.200-4.500 3.200c-2.200 0-4-.8-5-2.300",
  hsa: "M12 20s-7-4.400-7-9.800A4 4 0 0 1 12 7.600a4 4 0 0 1 7 2.600C19 15.600 12 20 12 20ZM12 10.500v4M10 12.500h4",
  key: "M15 7a4 4 0 1 1-3.6 5.7L4 20v-3h3v-3h3l1.4-1.4A4 4 0 0 1 15 7ZM16 9h.01",
};
export type DeskIcon = keyof typeof P;

function Icon({ name }: { name: DeskIcon }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={P[name]} />
    </svg>
  );
}

type ItemProps = {
  icon: DeskIcon;
  label: string;
  hint: string;
  href?: string;
  external?: boolean;
  onClick?: () => void;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "onClick">;

/** One tile of the desk menu: a button, or a link when it goes somewhere. */
export function DeskItem({
  icon,
  label,
  hint,
  href,
  external,
  onClick,
  className = "",
  ...rest
}: ItemProps) {
  const inner = (
    <>
      <i className="ofc-dm-ico">
        <Icon name={icon} />
      </i>
      <span className="ofc-dm-txt">
        <b>{label}</b>
        <small>{hint}</small>
      </span>
    </>
  );
  const cls = `ofc-dm-item ${className}`.trim();
  if (href && external)
    return (
      <a className={cls} href={href} {...(rest as any)}>
        {inner}
      </a>
    );
  if (href)
    return (
      <Link className={cls} href={href} {...(rest as any)}>
        {inner}
      </Link>
    );
  return (
    <button type="button" className={cls} onClick={onClick} {...(rest as any)}>
      {inner}
    </button>
  );
}

/** A heading and its tiles. Nothing at all when it has none. */
export function DeskGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const kids = React.Children.toArray(children).filter(Boolean);
  if (!kids.length) return null;
  return (
    <div className="ofc-dm-group">
      <div className="ofc-dm-h">{title}</div>
      <div className="ofc-dm-grid">{kids}</div>
    </div>
  );
}

export const DESK_MENU_CSS = `
.ofc-dm.ofc-desk-foot{display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:10px;margin-top:12px;container-type:inline-size}
.ofc-dm-h{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.72);margin:0 2px 6px}
.ofc-dm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.ofc-dm-item{appearance:none;display:flex;align-items:center;gap:9px;min-width:0;padding:7px 10px;border-radius:9px;cursor:pointer;text-align:left;text-decoration:none;font:inherit;
  border:1px solid color-mix(in srgb,var(--o-c6a15b,#C6A15B) 22%,rgba(255,255,255,.06));
  background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.015));color:#EEF3F9;
  transition:border-color .15s,background .15s,transform .15s}
.ofc-dm-item:hover,.ofc-dm-item:focus-visible{outline:none;border-color:color-mix(in srgb,var(--o-c6a15b,#C6A15B) 60%,transparent);
  background:color-mix(in srgb,var(--o-c6a15b,#C6A15B) 12%,rgba(255,255,255,.03));transform:translateY(-1px)}
.ofc-dm-item[aria-pressed="true"]{border-color:color-mix(in srgb,var(--o-c6a15b,#C6A15B) 70%,transparent)}
.ofc-dm-ico{flex:0 0 28px;width:28px;height:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-style:normal;
  color:var(--o-d9b878,#D9B878);background:color-mix(in srgb,var(--o-c6a15b,#C6A15B) 16%,transparent)}
.ofc-dm-txt{display:flex;flex-direction:column;min-width:0;gap:1px}
.ofc-dm-txt b{font-size:12.5px;font-weight:700;line-height:1.25;color:#EEF3F9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-dm-txt small{font-size:11px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:rgba(170,186,206,.85)}
/* A narrow desk (a phone, a squeezed column): one column. */
@container (max-width: 300px){.ofc-dm-grid{grid-template-columns:1fr}}
`;
