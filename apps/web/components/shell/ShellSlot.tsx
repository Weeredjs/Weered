"use client";

// The box every movable piece of the viewer's own Weered sits in: a built-in
// section or a block. Design mode finds these by data-shell-key to outline,
// select and drag them; outside Design mode they are plain wrappers.
import React from "react";
import { CORE_META, isCore, keyOf, type ShellItem, type ShellRegion } from "../../lib/shellLayout";
import { shellWords } from "../../lib/officeShell";
import ShellBlockView from "./ShellBlockView";

export default function ShellSlot({
  item,
  region,
  order,
  half = false,
  children,
}: {
  item: ShellItem;
  region: ShellRegion;
  /** Flex order, where the slot shares a container with sections ordered by CSS. */
  order?: number;
  /** On Home, half the row (styles/51-start.css gives it all of a narrow one). */
  half?: boolean;
  children?: React.ReactNode;
}) {
  const style: React.CSSProperties = {};
  if (order !== undefined) style.order = order;
  // Home is a 12-column grid: sections take the row (Home's four ways in a
  // quarter each, styles/51-start.css narrows them), blocks their width.
  const quarter = isCore(item) ? CORE_META[item]?.homeSpan : undefined;
  const span = half ? 6 : quarter;
  if (region === "home")
    style.gridColumn = isCore(item)
      ? span
        ? `span ${span}`
        : "1 / -1"
      : `span ${SPAN[item.size] || 12}`;
  return (
    <div
      className={`weered-shell-slot weered-shell-slot-${region}${isCore(item) ? "" : " is-block"}${quarter ? " is-quarter" : ""}${half ? " is-half" : ""}`}
      data-shell-key={keyOf(item)}
      data-shell-region={region}
      data-shell-label={shellWords(item).name}
      style={style}
    >
      {children ?? (isCore(item) ? null : <ShellBlockView block={item} region={region} />)}
    </div>
  );
}

const SPAN = { s: 4, m: 6, l: 8, full: 12 } as const;
