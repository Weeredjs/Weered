import { describe, expect, it } from "vitest";
import {
  affiliationOf,
  askFloor,
  cleanDomains,
  fathomAllowed,
  floorPeople,
  onDomain,
  type AffFile,
} from "../../src/lib/floorAffiliation";

const empty = (): AffFile => ({ floors: {} });

describe("a firm's domains", () => {
  it("cleans what the owner types and refuses webmail", () => {
    const r = cleanDomains(
      "@Northwind.Example, www.northwind.test https://pc.northwind.example/x gmail.com nope",
    );
    expect(r.domains).toEqual(["northwind.example", "northwind.test", "pc.northwind.example"]);
    expect(r.refused).toEqual(["gmail.com", "nope"]);
  });
  it("matches a verified address on the domain or a subdomain, never a lookalike", () => {
    expect(onDomain("robin@northwind.example", ["northwind.example"])).toBe(true);
    expect(onDomain("pat@pc.northwind.example", ["northwind.example"])).toBe(true);
    expect(onDomain("x@notnorthwind.example", ["northwind.example"])).toBe(false);
    expect(onDomain(null, ["northwind.example"])).toBe(false);
  });
});

describe("asking a floor", () => {
  it("joins at once on the firm's domain, else waits for the owner", () => {
    const a = empty();
    floorPeople(a, "northwind").domains = ["northwind.example"];
    expect(
      askFloor(a, "northwind", {
        id: "u1",
        name: "Robin",
        verifiedEmail: "robin@northwind.example",
      }),
    ).toMatchObject({ status: "approved", via: "domain" });
    expect(
      askFloor(a, "northwind", { id: "u2", name: "Sam", verifiedEmail: "sam@gmail.com" }),
    ).toMatchObject({ status: "requested", via: "owner" });
    // An unverified address proves nothing.
    expect(askFloor(a, "northwind", { id: "u3", name: "Eve", verifiedEmail: null }).status).toBe(
      "requested",
    );
  });
  it("keeps one firm per person: asking another withdraws the last", () => {
    const a = empty();
    askFloor(a, "one", { id: "u", name: "P", verifiedEmail: null });
    askFloor(a, "two", { id: "u", name: "P", verifiedEmail: null });
    expect(a.floors.one.people.u).toBeUndefined();
    expect(affiliationOf(a, "u")).toMatchObject({ floor: "two" });
  });
});

describe("Fathom on a floor", () => {
  it("is the owner's, then only whom the owner switches on", () => {
    const a = empty();
    expect(fathomAllowed(a, "f", "admin", false)).toBe(true); // nobody listed yet: old rule
    floorPeople(a, "f").domains = ["firm.ca"];
    askFloor(a, "f", { id: "admin", name: "A", verifiedEmail: "a@firm.ca" });
    expect(fathomAllowed(a, "f", "admin", false)).toBe(false);
    a.floors.f.people.admin.fathom = true;
    expect(fathomAllowed(a, "f", "admin", false)).toBe(true);
    expect(fathomAllowed(a, "f", "stranger", false)).toBe(false);
    expect(fathomAllowed(a, "f", "owner", true)).toBe(true);
  });
});
