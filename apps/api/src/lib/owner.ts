// Who runs this copy of the site: the name, firm, phone and addresses its mail
// and pages give. They live in the settings, never in the code, so another copy
// never speaks for someone else. A missing setting reads as an invented person,
// and scripts/deploy.sh refuses to ship one (scripts/owner-settings.sh). Read
// when used: index.ts loads .env after its imports.

const setting = (name: string, standIn: string) => () => process.env[name]?.trim() || standIn;

export const ownerName = setting("OWNER_NAME", "Robin Avery");
export const ownerFirst = () => ownerName().split(/\s+/)[0];

/** Weered's inbox: the contact form, reports, and the contact games' own
 *  services ask callers to give. */
export const ownerEmail = setting("OWNER_EMAIL", "owner@example.com");

/** Reply All's inbox: new floors, their billing, and where their replies go. */
export const floorsEmail = setting("FLOORS_EMAIL", "floors@example.com");

/** The owner's own firm, whose office books meetings and mails its clients. */
export const officeFirm = setting("OFFICE_FIRM", "Avery Benefits");
export const officeEmail = setting("OFFICE_EMAIL", "office@example.com");
export const officePhone = setting("OFFICE_PHONE", "902-555-0100");

/** The street address Canadian law asks of commercial mail. */
export const mailingAddress = setting(
  "SBT_MAILING_ADDRESS",
  "1 Example Street, Halifax, Nova Scotia",
);

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A name that would pass for the owner's: spacing, case and marks don't count. */
export const isOwnersName = (name: string) => {
  const own = plain(ownerName());
  return !!own && plain(name) === own;
};
