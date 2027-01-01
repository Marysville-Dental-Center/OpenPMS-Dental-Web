// SPDX-License-Identifier: AGPL-3.0-or-later
// Which procedures of Procedures Not Billed to Insurance go on one claim, from what the report says of each (ProcsNotBilledGroups of the
// Windows app). Nothing more is read for it.
import type { Operations } from "../../api/types";
import type { Run } from "./run";
import type { Line } from "./table";

export interface Proc {
  ProcNum: number;
  PatNum: number;
  /** `null` for a patient who no longer exists. */
  patient: string | null;
  day: string;
  clinic: number;
  place: string;
  diagnoses: readonly string[];
  /** Primary, Secondary, Tertiary and Medical, those that the patient has. */
  coverages: readonly string[];
  /** Those of Primary, Secondary and Tertiary for which it is on a claim. */
  made: readonly string[];
}

export function procOf(table: Pick<Run["Tables"][number], "Columns">, { cells }: Pick<Line, "cells">): Proc {
  const value = (key: string) => cells[table.Columns.findIndex(({ Key }) => Key === key)];
  const list = (key: string) => (Array.isArray(value(key)) ? (value(key) as readonly string[]) : []);
  return {
    ProcNum: Number(value("ProcNum")),
    PatNum: Number(value("PatNum")),
    patient: typeof value("Patient") === "string" ? String(value("Patient")) : null,
    day: String(value("Date") ?? ""),
    clinic: Number(value("ClinicNum") ?? 0),
    place: String(value("PlaceService") ?? ""),
    diagnoses: list("DiagnosticCodes"),
    coverages: list("Coverages"),
    made: list("ClaimsMade"),
  };
}

export interface How {
  /** Only procedures with the same claims made go together, and of one clinic, or else of one place. */
  isAuto: boolean;
  /** The practice has clinics. */
  byClinic: boolean;
  /** The practice tells places of service apart. */
  byPlace: boolean;
  /** So many procedures fit on a claim; 0: as many as there are. */
  most: number;
}

export interface Group {
  PatNum: number;
  patient: string;
  procs: readonly Proc[];
  /** These claims exist and aren't made again. Only when they are grouped automatically: then all of a group have the same. */
  has: readonly string[];
  /** So many claims come of it at most. */
  count: number;
}

const dental = ["Primary", "Secondary", "Tertiary"];
/** Medical coverage and no dental one: the claim is a medical one. */
const isMedical = ({ coverages }: Proc): boolean =>
  coverages.includes("Medical") && !coverages.includes("Primary") && !coverages.includes("Secondary");
const countDiagnoses = (procs: readonly Proc[]): number =>
  new Set(procs.flatMap(({ diagnoses }) => diagnoses).filter(Boolean)).size;

function take(all: readonly Proc[], first: Proc, { isAuto, byClinic, byPlace, most }: How): readonly Proc[] {
  const fits = (one: Proc) =>
    dental.every((which) => one.made.includes(which) === first.made.includes(which)) &&
    (byClinic ? one.clinic === first.clinic : !byPlace || one.place === first.place);
  const group = isAuto ? all.filter(fits) : [...all];
  // So many different diagnoses fit on a claim. The others go on the next one.
  const room = isMedical(first) ? 12 : 4;
  while (group.length > 1 && countDiagnoses(group) > room) group.pop();
  return most > 0 ? group.slice(0, most) : group;
}

function countClaims(procs: readonly Proc[], first: Proc, { byClinic, byPlace }: How): number {
  // No claim has procedures of two clinics or places. The server refuses it, and says so.
  if (procs.some((one) => (byPlace && one.place !== first.place) || (byClinic && one.clinic !== first.clinic)))
    return 0;
  if (isMedical(first) && !first.made.includes("Primary")) return 1;
  return dental.filter((which) => first.coverages.includes(which) && !first.made.includes(which)).length;
}

/** By patient, in the order of the list. */
export function groupsOf(procs: readonly Proc[], how: How): readonly Group[] {
  const patients = new Map<number, Proc[]>();
  for (const one of procs) patients.set(one.PatNum, [...(patients.get(one.PatNum) ?? []), one]);
  const groups: Group[] = [];
  for (const own of patients.values()) {
    let left: readonly Proc[] = own;
    for (let first = left[0]; first; first = left[0]) {
      const group = take(left, first, how);
      left = left.filter((one) => !group.includes(one));
      groups.push({
        PatNum: first.PatNum,
        patient: first.patient ?? "",
        procs: group,
        has: how.isAuto ? dental.filter((which) => first.made.includes(which)) : [],
        count: countClaims(group, first, how),
      });
    }
  }
  return groups;
}

export const claimBody = (
  { PatNum, procs, has }: Group,
  Answers: Readonly<Record<string, string>>,
): Operations["createClaimsFromProcedures"]["Body"] => ({
  PatNum,
  ProcNums: procs.map(({ ProcNum }) => ProcNum),
  ClaimType: "P",
  Source: "ProcNotBilled",
  HasPriClaim: has.includes("Primary"),
  HasSecClaim: has.includes("Secondary"),
  HasTertiaryClaim: has.includes("Tertiary"),
  ...(Object.keys(Answers).length > 0 && { Answers }),
});
