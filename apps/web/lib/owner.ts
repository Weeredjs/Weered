// Who runs this copy of the site, as its pages name them. The values come from
// apps/web/.env.local when the site is built, never from the code, so another
// copy never speaks for someone else. A missing one reads as an invented person,
// and scripts/deploy.sh refuses to ship one (scripts/owner-settings.sh). The
// API's half is apps/api/src/lib/owner.ts.

export const OWNER = process.env.NEXT_PUBLIC_OWNER_NAME || "Robin Avery";
export const OWNER_FIRST = OWNER.split(" ")[0];

/** The owner's own firm, whose office is on its own address. */
export const OFFICE_FIRM = process.env.NEXT_PUBLIC_OFFICE_FIRM || "Avery Benefits";
export const OFFICE_EMAIL = process.env.NEXT_PUBLIC_OFFICE_EMAIL || "office@example.com";

export const MAILING_ADDRESS =
  process.env.NEXT_PUBLIC_MAILING_ADDRESS || "1 Example Street, Halifax, Nova Scotia";
