"use client";

// The community's name, from the server, for the moment before the page has
// loaded the community itself. The page showed its address first ("u-james"
// on a member's place) and then the name (a member's note, 2026-12-16).
import React, { createContext, useContext } from "react";

const Known = createContext<{ id: string; name: string }>({ id: "", name: "" });

export function KnownLobbyName({
  id,
  name,
  children,
}: {
  id: string;
  name: string;
  children: React.ReactNode;
}) {
  return <Known.Provider value={{ id, name }}>{children}</Known.Provider>;
}

/** What to call this community now: its loaded name, else the server's, else
 *  its address (a place's is a code or a username, so it says what it is). */
export function nameToShow(
  id: string,
  loaded: string | null | undefined,
  known: { id: string; name: string },
): string {
  if (loaded) return loaded;
  if (known.id === id && known.name && known.name !== id) return known.name;
  return id.startsWith("u-") ? "A member's place" : id;
}

export const useLobbyName = (id: string, loaded: string | null | undefined) =>
  nameToShow(id, loaded, useContext(Known));
