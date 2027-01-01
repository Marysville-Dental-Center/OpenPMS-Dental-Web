// SPDX-License-Identifier: AGPL-3.0-or-later
// The cases stand in cases.json as plain data, so that the service can be held against the very same ones.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { shortDate } from "../../../ui/dates";
import type { Benefit } from "../plan/draft";
import { answerOf, lastVisitOf, readingOf } from "./answer";
import { messageOf } from "./x12";

interface Expected {
  about: string;
  segments: string[];
  service?: string;
  group: string;
  what: string;
  value: string;
  notes?: string[];
  dates?: { code: string; text: string; from: string; to: string | null }[];
  benefit?: Record<string, unknown>;
  why?: string;
  lastVisit?: string;
}
interface Case {
  name: string;
  IsCoinsuranceInverted: boolean;
  network: "in" | "out";
  x12: string[];
  expected: { isRead: boolean; refusals: string[]; isOfSeveral: boolean; hasDependent: boolean; lines: Expected[] };
}
const given = JSON.parse(readFileSync("src/modules/family/eligibility/cases.json", "utf8")) as {
  today: string;
  EbenefitCategories: string[];
  ProcedureCodes: Record<string, string>;
  cases: Case[];
};
const CovCats = given.EbenefitCategories.map((EbenefitCat, at) => ({
  CovCatNum: at + 1,
  CovOrder: at,
  Description: EbenefitCat,
  EbenefitCat,
  IsHidden: false,
}));
const ProcedureCodes = Object.entries(given.ProcedureCodes).map(([ProcCode, AbbrDesc], at) => ({
  CodeNum: at + 101,
  ProcCode,
  AbbrDesc,
}));
const lists = { CovCats, CodeGroups: [], ProcedureCodes } as unknown as Parameters<typeof readingOf>[3];

/** With names in the place of numbers, and without what is empty. */
function named({ CovCatNum, CodeNum, ...rest }: Benefit) {
  const all = {
    ...rest,
    Category: CovCats.find((one) => one.CovCatNum === CovCatNum)?.EbenefitCat,
    ProcCode: ProcedureCodes.find((one) => one.CodeNum === CodeNum)?.ProcCode,
  };
  const isEmpty = (name: string, value: unknown) =>
    value === undefined || value === null || value === "None" || (name === "Quantity" && value === 0);
  return Object.fromEntries(Object.entries(all).filter(([name, value]) => !isEmpty(name, value)));
}

test.each(given.cases.map((one) => [one.name, one] as const))("%s", (_, { x12, network, expected, ...one }) => {
  const message = messageOf(x12.join(""));
  expect(message !== null).toBe(expected.isRead);
  if (!message) return;
  const answer = answerOf(message);
  const { refusals, isOfSeveral, hasDependent } = expected;
  expect(answer).toMatchObject({ refusals, isOfSeveral, hasDependent });
  const shown = answer.lines.map((line) => {
    const read = readingOf(
      line,
      message,
      { network, pays: one.IsCoinsuranceInverted ? "insurance" : "patient" },
      lists,
    );
    return {
      about: line.about,
      service: line.segment[3] ?? "",
      more: line.more.map((segment) => segment.join("*")),
      group: read.group,
      what: read.what,
      value: read.value,
      notes: read.notes.toSorted(),
      benefit: read.benefit && named(read.benefit),
      why: read.why,
      lastVisit: lastVisitOf(line, given.today),
    };
  });
  expect(shown).toEqual(
    expected.lines.map(({ segments: [segment = "", ...more], service, notes = [], dates = [], ...line }) => ({
      about: line.about,
      service: service ?? segment.split("*")[3] ?? "",
      more,
      group: line.group,
      what: line.what,
      value: line.value,
      notes: [
        ...notes,
        ...dates.map(({ text, from, to }) => `${text}: ${[from, ...(to ? [to] : [])].map(shortDate).join("-")}`),
      ].toSorted(),
      benefit: line.benefit ?? null,
      why: line.why ?? null,
      lastVisit: line.lastVisit ?? null,
    })),
  );
});
