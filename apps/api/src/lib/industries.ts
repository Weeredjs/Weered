// A floor for any trade (James 2026-12-06, "Get one": a business owner watching
// a broker present in Reply All asks "where am I and how do I get one?"; the
// answer is a floor in five minutes, "a wire fed by whatever trade press he
// reads, a desk of links he picks, rooms. All of that is config.").
//
// One entry per trade: the press its wire reads (lib/officeWire.ts), which of a
// general feed's stories count, the desk of links and the rooms a new floor
// starts with. Group benefits is the original; its feeds stay in officeWire.
// Every feed here was read on 2026-12-06 and answered with stories. Fathom is
// group benefits' only: a floor of any other trade has it off.

export type WireFeed = {
  source: string;
  desk: string;
  url: string;
  /** Hosts a story's link may be on (the publisher's own). */
  hosts: string[];
  /** The feed's description is a deck worth showing. */
  deck: boolean;
  /** A general feed: only its stories about this trade are taken. */
  trade?: boolean;
  max?: number;
};

export type Industry = {
  id: string;
  /** What the sign-up page calls it. */
  label: string;
  /** "a law firm", for sentences. */
  noun: string;
  /** Which of a general feed's stories are about this trade. */
  trade?: RegExp;
  feeds?: WireFeed[];
  /** The desk a new floor starts with: official and professional sources. */
  links: [string, string][];
  /** The rooms a new floor starts with, after the Front Room and Boardroom. */
  rooms: [string, string][];
  /** January 1 counts down on its ticker (benefits plans renew then). */
  january?: boolean;
  fathom: boolean;
};

const GC = (dept: string, title: string) =>
  `https://api.io.canada.ca/io-server/gc/news/en/v2?dept=${dept}&type=newsreleases&sort=publishedDate&orderBy=desc&pick=10&format=atom&atomtitle=${title}`;

export const INDUSTRIES: Industry[] = [
  {
    id: "benefits",
    label: "Group benefits and insurance",
    noun: "a benefits firm",
    links: [],
    rooms: [["Renewal Room", "Renewals and plan options, reviewed together."]],
    january: true,
    fathom: true,
  },
  {
    id: "accounting",
    label: "Accounting and tax",
    noun: "an accounting firm",
    trade:
      /\b(?:tax(?:es|ation|payers?)?|CRA|GST|HST|PST|audit\w*|accounting|accountants?|CPAs?|bookkeep\w*|payroll|IFRS|ASPE|T4s?|RRSP|TFSA|FHSA|capital gains|deductions?|credits?|filing|year-end|budget|small business)\b/i,
    feeds: [
      {
        source: "Canada Revenue Agency",
        desk: "regulators",
        url: GC("revenueagency", "CRA"),
        hosts: ["canada.ca"],
        deck: true,
      },
      {
        source: "Finance Canada",
        desk: "regulators",
        url: GC("departmentfinance", "Finance"),
        hosts: ["canada.ca"],
        deck: true,
        trade: true,
      },
      {
        source: "Canadian Business",
        desk: "business",
        url: "https://www.canadianbusiness.com/feed/",
        hosts: ["canadianbusiness.com"],
        deck: true,
        trade: true,
      },
      {
        source: "Wealth Professional",
        desk: "advisors",
        url: "https://www.wealthprofessional.ca/rss/",
        hosts: ["wealthprofessional.ca"],
        deck: true,
        trade: true,
      },
      {
        source: "MoneySense",
        desk: "business",
        url: "https://www.moneysense.ca/feed/",
        hosts: ["moneysense.ca"],
        deck: true,
        trade: true,
        max: 4,
      },
    ],
    links: [
      ["Canada Revenue Agency", "https://www.canada.ca/en/revenue-agency.html"],
      ["CPA Canada", "https://www.cpacanada.ca/"],
      ["Federal budget", "https://www.canada.ca/en/department-finance.html"],
      ["Business registry", "https://www.canada.ca/en/services/business.html"],
    ],
    rooms: [
      ["Client Room", "Year-end, returns and statements, gone through together."],
      ["Tax Desk", "Questions on filings and deadlines."],
    ],
    fathom: false,
  },
  {
    id: "law",
    label: "Law",
    noun: "a law firm",
    feeds: [
      {
        source: "Slaw",
        desk: "practice",
        url: "https://www.slaw.ca/feed/",
        hosts: ["slaw.ca"],
        deck: true,
      },
      {
        source: "Canadian Lawyer",
        desk: "practice",
        url: "https://www.canadianlawyermag.com/rss/",
        hosts: ["canadianlawyermag.com"],
        deck: true,
      },
      {
        source: "Law Times",
        desk: "practice",
        url: "https://www.lawtimesnews.com/rss/",
        hosts: ["lawtimesnews.com"],
        deck: true,
      },
      {
        source: "Justice Canada",
        desk: "regulators",
        url: GC("departmentjustice", "Justice"),
        hosts: ["canada.ca"],
        deck: true,
      },
    ],
    links: [
      ["CanLII", "https://www.canlii.org/"],
      ["Justice Laws", "https://laws-lois.justice.gc.ca/"],
      ["Supreme Court of Canada", "https://www.scc-csc.ca/"],
      ["Federation of Law Societies", "https://flsc.ca/"],
    ],
    rooms: [
      ["Client Room", "Matters discussed with a client, privately."],
      ["Case Room", "Files worked on together."],
    ],
    fathom: false,
  },
  {
    id: "realestate",
    label: "Real estate and mortgages",
    noun: "a real estate firm",
    feeds: [
      {
        source: "REM",
        desk: "market",
        url: "https://realestatemagazine.ca/feed/",
        hosts: ["realestatemagazine.ca"],
        deck: true,
      },
      {
        source: "Canadian Real Estate Wealth",
        desk: "market",
        url: "https://www.canadianrealestatemagazine.ca/rss/",
        hosts: ["canadianrealestatemagazine.ca"],
        deck: true,
      },
      {
        source: "Better Dwelling",
        desk: "market",
        url: "https://betterdwelling.com/feed/",
        hosts: ["betterdwelling.com"],
        deck: true,
        max: 5,
      },
      {
        source: "Canadian Mortgage Trends",
        desk: "mortgages",
        url: "https://www.canadianmortgagetrends.com/feed/",
        hosts: ["canadianmortgagetrends.com"],
        deck: true,
      },
      {
        source: "Canadian Mortgage Professional",
        desk: "mortgages",
        url: "https://www.mpamag.com/ca/rss/",
        hosts: ["mpamag.com"],
        deck: true,
        max: 5,
      },
      {
        source: "Storeys",
        desk: "market",
        url: "https://storeys.com/feed/",
        hosts: ["storeys.com"],
        deck: true,
        max: 4,
      },
    ],
    links: [
      ["CREA", "https://www.crea.ca/"],
      ["REALTOR.ca", "https://www.realtor.ca/"],
      ["CMHC", "https://www.cmhc-schl.gc.ca/"],
      ["Bank of Canada rates", "https://www.bankofcanada.ca/rates/"],
    ],
    rooms: [
      ["Client Room", "Listings and offers, talked through with a client."],
      ["Deal Room", "Deals worked on together."],
    ],
    fathom: false,
  },
  {
    id: "other",
    label: "Another kind of business",
    noun: "a business",
    trade:
      /\b(?:business(?:es)?|economy|employers?|small business|tax(?:es)?|rates?|budget|trade|jobs?|hiring|tariffs?)\b/i,
    feeds: [
      {
        source: "Canadian Business",
        desk: "business",
        url: "https://www.canadianbusiness.com/feed/",
        hosts: ["canadianbusiness.com"],
        deck: true,
      },
      {
        source: "Finance Canada",
        desk: "regulators",
        url: GC("departmentfinance", "Finance"),
        hosts: ["canada.ca"],
        deck: true,
      },
    ],
    links: [
      ["Canada Business", "https://www.canada.ca/en/services/business.html"],
      ["Canada Revenue Agency", "https://www.canada.ca/en/revenue-agency.html"],
    ],
    rooms: [["Client Room", "Meetings with clients."]],
    fathom: false,
  },
];

export const industryOf = (id: unknown): Industry =>
  INDUSTRIES.find((i) => i.id === id) || INDUSTRIES[0];
