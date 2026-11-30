// The insurer desk (James 2026-11-30: "insurer login access"): where each
// group insurer's own sign-in pages are, for the people who use them all day.
// Every address here was taken from the insurer's own site (its sign-in page
// or its group benefits page) on 2026-11-30, not guessed. They are links and
// nothing else: the page opens on the insurer's site in a new tab, and nothing
// typed there passes through this office.
//
// Names only, no logos: these are other firms' marks. Before adding or
// changing an address, open it and check it is the insurer's own page.

export type CarrierDoor = {
  label: "Advisors" | "Plan admins" | "Members" | "Sign in";
  url: string;
};

export type Carrier = {
  id: string;
  name: string;
  /** Two letters for its plate. */
  mark: string;
  /** The insurer's own page that lists its sign-ins. */
  hub: string;
  doors: CarrierDoor[];
};

export const CARRIERS: Carrier[] = [
  {
    id: "canada-life",
    name: "Canada Life",
    mark: "CL",
    hub: "https://www.canadalife.com/sign-in.html",
    doors: [
      { label: "Advisors", url: "https://www.canadalife.com/sign-in/advisor-logins.html" },
      { label: "Plan admins", url: "https://www.canadalife.com/sign-in/employer-logins.html" },
      { label: "Members", url: "https://my.canadalife.com/sign-in" },
    ],
  },
  {
    id: "manulife",
    name: "Manulife",
    mark: "MF",
    hub: "https://www.manulife.ca/business/sign-in.html",
    doors: [
      { label: "Advisors", url: "https://advisor.manulife.ca/" },
      { label: "Plan admins", url: "https://www.manulife.ca/business/sign-in.html" },
      { label: "Members", url: "https://www.manulife.ca/personal/sign-in.html" },
    ],
  },
  {
    id: "sun-life",
    name: "Sun Life",
    mark: "SL",
    hub: "https://www.sunlife.ca/en/",
    doors: [
      { label: "Advisors", url: "https://suncentral.sunlife.ca/en/group/" },
      { label: "Plan admins", url: "https://www.sunlife.ca/sponsor" },
    ],
  },
  {
    id: "medavie",
    name: "Medavie Blue Cross",
    mark: "MB",
    hub: "https://www.medaviebc.ca/en/support/login",
    doors: [
      { label: "Advisors", url: "https://advisorconnect.medavie.bluecross.ca/" },
      { label: "Plan admins", url: "https://www.medaviebc.ca/adminlogin" },
      { label: "Members", url: "https://members.medaviebc.ca/en/login?brand=mbc" },
    ],
  },
  {
    id: "desjardins",
    name: "Desjardins Insurance",
    mark: "DI",
    hub: "https://www.desjardinslifeinsurance.com/en/businesses/group-insurance/services/plan-administration",
    doors: [
      {
        label: "Plan admins",
        url: "https://www.desjardinslifeinsurance.com/en/businesses/group-insurance/services/plan-administration",
      },
      {
        label: "Members",
        url: "https://www.desjardinslifeinsurance.com/en/group-insurance-plan-members/services",
      },
    ],
  },
  {
    id: "equitable",
    name: "Equitable",
    mark: "EQ",
    hub: "https://www.equitablehealth.ca/",
    doors: [
      { label: "Advisors", url: "https://advisor.equitable.ca/advisor/en" },
      { label: "Plan admins", url: "https://www.equitablehealth.ca/" },
    ],
  },
  {
    id: "empire",
    name: "Empire Life",
    mark: "EL",
    hub: "https://www.empire.ca/group-benefits",
    doors: [
      { label: "Advisors", url: "https://groupadvisor.empire.ca/login/?lang=en-ca" },
      { label: "Plan admins", url: "https://groupadmin.empire.ca/login/?lang=en-ca" },
      { label: "Members", url: "https://www.empire.ca/group-benefits/group-plan-members" },
    ],
  },
  {
    id: "greenshield",
    name: "GreenShield",
    mark: "GS",
    hub: "https://www.greenshield.ca/en-ca",
    doors: [{ label: "Sign in", url: "https://www.greenshield.ca/en-ca" }],
  },
  {
    id: "rbc",
    name: "RBC Insurance",
    mark: "RB",
    hub: "https://www.rbcinsurance.com/en-ca/group-benefits/",
    doors: [
      {
        label: "Plan admins",
        url: "https://www.groupinsurance.rbc.com/Plan-Administrators/AccessMgmt/Public/SignOn.aspx",
      },
      { label: "Members", url: "https://www4.rbcinsurance.com/ui/signin/home?lang=en" },
    ],
  },
  {
    id: "beneva",
    name: "Beneva",
    mark: "BV",
    hub: "https://www.beneva.ca/en/group-insurance",
    doors: [{ label: "Sign in", url: "https://session.beneva.ca?lang=en" }],
  },
  {
    id: "ia",
    name: "iA Financial Group",
    mark: "iA",
    hub: "https://ia.ca/group-insurance",
    doors: [
      { label: "Advisors", url: "https://iaa.secureweb.inalco.com/" },
      { label: "Members", url: "https://clients.ia.ca" },
    ],
  },
  {
    id: "cooperators",
    name: "Co-operators",
    mark: "CO",
    hub: "https://www.cooperators.ca/en/group/benefits",
    doors: [
      { label: "Advisors", url: "https://www.cooperators.ca/en/advisors/sign-in" },
      { label: "Members", url: "https://benefitsnowlogon.cooperators.ca/login/bnpmlogin" },
    ],
  },
  {
    id: "chambers",
    name: "Chambers Plan",
    mark: "CP",
    hub: "https://www.chamberplan.ca/",
    doors: [{ label: "Members", url: "https://www.my-benefits.ca/" }],
  },
  {
    id: "bbd",
    name: "Benefits by Design",
    mark: "BD",
    hub: "https://www.bbd.ca/",
    doors: [{ label: "Sign in", url: "https://nomad.bbd.ca/" }],
  },
];

/** The insurers whose name has what was typed, pinned ones first. */
export function findCarriers(q: string, pins: string[]): Carrier[] {
  const needle = q.trim().toLowerCase();
  const hit = needle ? CARRIERS.filter((c) => c.name.toLowerCase().includes(needle)) : CARRIERS;
  const rank = (c: Carrier) => (pins.includes(c.id) ? 0 : 1);
  return [...hit].sort((a, b) => rank(a) - rank(b));
}
