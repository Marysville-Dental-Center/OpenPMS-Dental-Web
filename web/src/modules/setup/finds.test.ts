// SPDX-License-Identifier: AGPL-3.0-or-later
// The search of Setup knows every field of its pages: each list is held to the words that stand on its page.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { allPlaces } from "../../app/places";
import { entryAt, find, groupsOf, parts } from "./entries";
import { more, ofServer } from "./finds";
import { finds, plain } from "./finds.data";

const sourceOf = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

/** What stands beside the fields of a page. In lower case are the names of groups, which nobody sees. */
function labelsOf(source: string): readonly string[] {
  const fixed = [...source.matchAll(/\blabel(?:=|: )"([^"]+)"/g)].map(([, label = ""]) => label);
  const chosen = [...source.matchAll(/\blabel=\{([^{}]*\?[^{}]*)\}/g)].flatMap(([, either = ""]) =>
    [...either.matchAll(/"([^"]+)"/g)].map(([, label = ""]) => label),
  );
  return [...new Set([...fixed, ...chosen])].filter((label) => /^[A-Z]/.test(label));
}

test.each(finds)("$where", ({ where, address, files, words }) => {
  const sources = files.map(sourceOf);
  const known = new Set([...words, ...plain]);
  const page = where.split(" > ").at(-1)?.toLowerCase();
  const isNamed = (label: string) =>
    known.has(label) ||
    label.toLowerCase() === page ||
    /^(Add|More for|Show Hidden|Show those|Show revoked)\b/.test(label);
  const unknown = sources.flatMap(labelsOf).filter((label) => !isNamed(label));
  const list = `web/src/modules/setup/finds.data.ts, under "${where}"`;
  expect(unknown, `New fields: add them to ${list}, or to "plain" at its end if they say nothing alone`).toEqual([]);
  const old = words.filter((word) => !sources.some((source) => source.includes(word)));
  expect(old, `No longer on the page: take them out of ${list}`).toEqual([]);
  const entries = parts.flatMap(groupsOf).flatMap((group) => group.entries);
  const places = [...allPlaces()];
  expect(entryAt(entries, address) ?? places.find((place) => place.address === address)).toBeDefined();
});

const first = (typed: string) => find(typed, {}, more)[0];

test("fields of a page, of card processors and of program links are found, with what they need", () => {
  expect(first("waiting room name format")).toEqual({
    name: "Waiting Room Name Format",
    where: "Setup > Appointments > Appointment Views",
    address: "/setup/appointments/appointment-views",
    about: "",
    right: "Setup",
  });
  expect(first("lock days")).toMatchObject({ address: "/setup/security?view=global", right: "SecurityAdmin" });
  expect(first("auth key edgeexpress") ?? first("auth key")).toMatchObject({ address: "/setup/cards" });
  expect(first("dashboard address")).toMatchObject({ where: "Setup > Program Links > Clerri Setup" });
  expect(first("summary of care")).toMatchObject({ address: "/setup/ehr?view=settings", right: "Setup" });
  expect(find("super families", {}, more).map(({ right }) => right)).toContain("ShowFeatures");
});

test("the name of a page finds the page, and not each of its fields", () => {
  const names = (typed: string) => find(typed, {}, more).map(({ name }) => name);
  expect(names("appointment views")).toContain("Appointment Views");
  expect(names("appointment views")).not.toContain("View start time on load");
  expect(names("appointment views start time")).toContain("View start time on load");
});

test("each is found once", () => {
  const all = find("e", {}, more).map(({ where, name, setting }) => `${where} ${name} ${setting ?? ""}`);
  expect(all.filter((one, at) => all.indexOf(one) !== at)).toEqual([]);
});

test("what the server keeps, where it has a page", () => {
  const entry = (more: Partial<Schemas["SystemSetting"]>): Schemas["SystemSetting"] => ({
    Key: "Comm.Amber",
    Part: "Comm",
    Group: "Inbox",
    Order: 1,
    Label: "Amber after",
    Kind: "Setting",
    Type: "Integer",
    Permission: "Setup",
    ...more,
  });
  expect(ofServer([entry({}), entry({ Kind: "Constant" }), entry({ Part: "Workflow" })])).toEqual([
    { where: "Setup > CRM", address: "/setup/crm", name: "Amber after", about: "Inbox", right: "Setup" },
  ]);
});
