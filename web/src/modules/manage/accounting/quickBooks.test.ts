// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { readAtIntuit, writeAtIntuit } from "../../../app/quickBooksOnline";
import { isIntuitPage, portFault, readSentBack, redirectFault } from "./quickBooks";

test("which address Intuit takes depends on the keys", () => {
  expect(redirectFault("Production", "https://example.com/back")).toBeNull();
  for (const one of ["http://example.com/back", "https://localhost/back", "https://192.0.2.5/back"])
    expect(redirectFault("Production", one), one).toMatch(/only accepts HTTPS/);
  expect(redirectFault("Sandbox", "http://localhost:8123/back")).toBeNull();
  expect(redirectFault("Sandbox", "http://localhost:8123/back?x=1")).toMatch(/query string/);
  expect(redirectFault("Sandbox", "http://example.com/back")).toMatch(/Use an https/);
  expect(redirectFault("Production", "example.com")).toMatch(/full address/);
  expect(redirectFault("Production", "https://a:b@example.com/")).toMatch(/user name/);
  expect(redirectFault("Production", " ")).toMatch(/^Enter/);
  expect([portFault(""), portFault("8123")]).toEqual([null, null]);
  expect(portFault("70000")).toMatch(/1 to 65535/);
});

test("the address that came back is read whole or in part, and only for this attempt", () => {
  const back = { State: "s1", Code: "c1", RealmID: "4620" };
  expect(readSentBack("https://example.com/back?code=c1&state=s1&realmId=4620", "s1")).toEqual(back);
  expect(readSentBack("code=c1&state=s1&realmId=4620", "s1")).toEqual(back);
  expect(readSentBack("?error=access_denied&state=s1", "s1")).toEqual({ State: "s1", Error: "access_denied" });
  for (const [text, fault] of [
    ["https://example.com/back", /no authorization code/],
    ["?code=c1&state=s2&realmId=4620", /another attempt/],
    ["?code=c1&state=s1", /company ID/],
    ["?code=c1&state=s1&realmId=../x", /company ID/],
  ] as const)
    expect(readSentBack(text, "s1"), text).toEqual({ fault: expect.stringMatching(fault) });
});

test("accounts stand in one setting, and only Intuit's page is opened", () => {
  const all = [
    { name: "Bank:Main", id: "35" },
    { name: "Cash, old", id: "4" },
  ];
  expect(readAtIntuit("Bank:Main,35|Cash, old,4")).toEqual(all);
  expect(writeAtIntuit(all)).toBe("Bank:Main,35|Cash, old,4");
  expect(readAtIntuit("")).toEqual([]);
  expect(isIntuitPage("https://appcenter.intuit.com/connect/oauth2?x=1")).toBe(true);
  for (const one of ["http://appcenter.intuit.com/", "https://intuit.com.example.com/", "https://example.com/"])
    expect(isIntuitPage(one), one).toBe(false);
});
