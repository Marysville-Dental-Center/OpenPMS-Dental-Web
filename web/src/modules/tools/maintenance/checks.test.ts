// SPDX-License-Identifier: AGPL-3.0-or-later
// The names of the checks are texts here; this holds them against what each operation takes.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { checks } from "./checks.data";
import { explanations } from "./explain.data";
import { areas } from "./runners";
import { viaChecks } from "./tools.data";

const types = readFileSync("src/api/types.ts", "utf8");
const line = (name: string) =>
  types.split("\n").find((one) => one.startsWith(`  ${name}: {`) || one.startsWith(`  ${name}: "`)) ?? "";
/** The names that the operation of an area takes. */
function takenBy(area: string): ReadonlySet<string> {
  // These have an operation each.
  if (area === "Recalls") return new Set(["RecallsWithInvalidRecallType", "RecallTriggerDeleteBadCodeNum"]);
  if (area === "Deposits") return new Set(["PreferenceDateDepositsStarted"]);
  const own = line(area === "Email" ? "runEmailMaintenance" : `run${area}MaintenanceCheck`);
  const field = /Body: \{ (?:Check|Name): (Schemas\["(\w+)"\]|[^;]+);/.exec(own);
  const union = field?.[2] ? line(field[2]) : (field?.[1] ?? "");
  return new Set([...union.matchAll(/"(\w+)"/g)].map(([, name = ""]) => name));
}

test("each check is run by operations that know it, and each stands there once", () => {
  const taken = new Map(areas.map((area) => [area, takenBy(area)]));
  const wrong = [
    ...checks.map(([name, own]) => [name, own] as const),
    ...viaChecks.map(({ check, area }) => [check, [area]] as const),
  ].flatMap(([name, own]) => own.filter((area) => !taken.get(area)?.has(name)).map((area) => `${area}: ${name}`));
  expect(wrong).toEqual([]);
  expect(new Set(checks.map(([name]) => name)).size).toBe(checks.length);
  expect(checks.every(([, own]) => own.length > 0)).toBe(true);
});

test("each explanation belongs to a check that is listed", () => {
  const known = new Set(checks.map(([name]) => name));
  expect(Object.keys(explanations).filter((name) => !known.has(name))).toEqual([]);
});

test("one that runs for one patient does so in all of its areas", () => {
  const noPatient = areas.filter(
    (area) => !line(area === "Email" ? "runEmailMaintenance" : `run${area}MaintenanceCheck`).includes("PatNum?"),
  );
  const wrong = checks.filter(
    ([, own, kinds]) => kinds.includes("patient") && own.some((area) => noPatient.includes(area)),
  );
  expect(wrong).toEqual([]);
});
