"use client";

// What's new at Reply All, at the right of the Commons' title: over the rooms
// they were in the way. The newest two on a line each while they're news, and
// all of them a press away. A lobby page places it without asking where it is:
// anywhere but the Commons it draws nothing and asks for nothing.

import React, { useCallback, useState } from "react";
import Link from "next/link";
import Sheet from "../Sheet";
import { useNotices } from "./useNotices";
import { useFloors, useProHost } from "./useOffice";
import { ago, officeUpdates, stillNews, type OfficeUpdate } from "@/lib/officeNews";

const IN_THE_BAND = 2;

function Line({ u }: { u: OfficeUpdate }) {
  return (
    <>
      <span className={`ofc-desk-tag ${u.href ? "is-notice" : "is-new"}`}>
        {u.href ? "Notice" : "New"}
      </span>
      <span className="ofc-desk-text">
        <b>
          {u.title}
          {u.line ? "." : ""}
        </b>{" "}
        {u.line}
      </span>
      <span className="ofc-desk-when">{ago(u.when)}</span>
    </>
  );
}

function Notices({ lobbyId }: { lobbyId: string }) {
  const updates = officeUpdates(useNotices(lobbyId));
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const fresh = updates.filter((u) => stillNews(u.when)).slice(0, IN_THE_BAND);

  return (
    <section className="ofc-hello" aria-label="What's new">
      {fresh.map((u) =>
        u.href ? (
          <Link key={u.title} href={u.href} className="ofc-hello-line">
            <Line u={u} />
          </Link>
        ) : (
          <button
            key={u.title}
            type="button"
            className="ofc-hello-line"
            onClick={() => setOpen(true)}
          >
            <Line u={u} />
          </button>
        ),
      )}
      <button type="button" className="ofc-hello-all" onClick={() => setOpen(true)}>
        {fresh.length ? `All ${updates.length} updates` : "What's new"}
      </button>
      {open && (
        <Sheet label="What's new" className="is-updates" onClose={close}>
          <h2 className="ofc-title">What&apos;s new</h2>
          <ul className="ofc-desk-board is-open">
            {updates.map((u) => (
              <li key={u.title}>
                {u.href ? (
                  <Link href={u.href} className="ofc-hello-line">
                    <Line u={u} />
                  </Link>
                ) : (
                  <Line u={u} />
                )}
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </section>
  );
}

export default function CommonsNotices({ lobbyId }: { lobbyId: string }) {
  const pro = useProHost();
  const commons = useFloors(pro)?.some((f) => f.id === lobbyId && f.kind === "commons");
  return pro && commons ? <Notices lobbyId={lobbyId} /> : null;
}
