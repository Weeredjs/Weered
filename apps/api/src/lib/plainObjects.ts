/** The first thing the API loads (index.ts). Every plain object shares one
 *  parent, and nothing here or in a package has a reason to add to it: from now
 *  on nothing can. A write that tries fails where it happens, and only there. */
Object.preventExtensions(Object.prototype);

/** The entry a record holds under a name somebody sent, if it holds one itself.
 *  Plain rec[name] also finds what every object has ("constructor"). */
export function own<T>(rec: Record<string, T> | null | undefined, name: string): T | undefined {
  return rec && Object.hasOwn(rec, name) ? rec[name] : undefined;
}
