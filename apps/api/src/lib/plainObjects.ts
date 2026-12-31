/** The first thing the API loads (index.ts). Every plain object shares one
 *  parent, and nothing here or in a package has a reason to add to it: from now
 *  on nothing can. A write that tries fails where it happens, and only there. */
Object.preventExtensions(Object.prototype);

/** The entry a record holds under a name somebody sent, if it holds one itself.
 *  Plain rec[name] also finds what every object has ("constructor"). */
export function own<T>(rec: Record<string, T> | null | undefined, name: string): T | undefined {
  return rec && Object.hasOwn(rec, name) ? rec[name] : undefined;
}

/** A table of ours that gets looked up by a name somebody sent. It answers to
 *  what it holds and to nothing else, so `if (!TABLE[name])` and `name in TABLE`
 *  mean what they say. */
export function table<T extends object>(rows: T): T {
  return Object.assign(Object.create(null), rows);
}

/** A name every object already answers to. Nobody gets one as the address of a
 *  lobby or a room, or as a username: both apps keep things under those. */
export const isBuiltInName = (name: string): boolean => name in Object.prototype;
