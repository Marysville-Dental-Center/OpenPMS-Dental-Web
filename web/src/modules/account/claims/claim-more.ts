// SPDX-License-Identifier: AGPL-3.0-or-later
// What Edit Claim changes beside the claim's plain fields: the place and the prosthesis, which the claim's procedures have too; what says how the
// attachments go; and the codes of an institutional claim.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";
import type { Data } from "./claim-rows";
import type { Edit } from "./claim-save";

type Procedure = Data["Procedures"][number];
type Claim = Data["Claim"];

// ---- Crown, Bridge, or Denture -------------------------------------------------------------------------------------------------------------

const onClaim = ({ ClaimProcs, Procedures }: Data): readonly Procedure[] => {
  const numbers = new Set(ClaimProcs.map((one) => one.ProcNum).filter(Boolean));
  return Procedures.filter((one) => numbers.has(one.ProcNum));
};
const prostheses = (data: Data, lists: Lists): readonly Procedure[] =>
  onClaim(data).filter((one) => lists.find("ProcedureCodes", "CodeNum", one.CodeNum)?.IsProsth);

/** As the claim sends it: a procedure without a choice of its own takes the claim's. */
function asSent(one: Procedure, { IsProsthesis, PriorDate }: Claim): { code: string; prior: Day | null } {
  const own = { code: one.Prosthesis ?? "", prior: one.DateOriginalProsth || null };
  if (own.code || (IsProsthesis !== "I" && IsProsthesis !== "R")) return own;
  return { code: IsProsthesis, prior: IsProsthesis === "R" ? own.prior || PriorDate || null : own.prior };
}

export interface Prosthesis {
  /** N, I or R; nothing while a procedure on it has no choice. */
  code: string;
  /** The day of the one before, of a replacement: the earliest. */
  prior: Day | null;
  /** There is a crown, a bridge or a denture on the claim. Only then it is Initial or Replacement. */
  has: boolean;
}

/** Worked out from the claim's procedures, where it is kept. */
export function prosthesisOf(data: Data, lists: Lists): Prosthesis {
  const all = prostheses(data, lists).map((one) => asSent(one, data.Claim));
  if (all.length === 0) return { code: "N", prior: null, has: false };
  const replaced = all.filter((one) => one.code === "R");
  if (replaced.length > 0) {
    const [prior = null] = replaced.flatMap((one) => one.prior ?? []).toSorted();
    return { code: "R", prior, has: true };
  }
  return { code: all.every((one) => one.code === "I") ? "I" : "", prior: null, has: true };
}

// ---- What the procedures get ---------------------------------------------------------------------------------------------------------------

type ToProcedures = Operations["updateProcedures"]["Body"];
const numbersOf = (all: readonly Procedure[]) => all.flatMap(({ ProcNum }) => ProcNum ?? []);

/** What is saved on the claim's procedures before the claim itself. Nothing where neither the place nor the prosthesis was changed. */
export function procedureChanges(data: Data, edit: Edit, lists: Lists): readonly ToProcedures[] {
  const { Claim } = data;
  const changes: ToProcedures[] = [];
  const { PlaceService } = edit;
  if (PlaceService && PlaceService !== (Claim.PlaceService ?? "Office")) {
    const ProcNums = numbersOf(onClaim(data).filter((one) => one.PlaceService !== PlaceService));
    if (ProcNums.length > 0) changes.push({ ProcNums, Source: "EditClaim", PlaceService });
  }
  const before = prosthesisOf(data, lists);
  const code = edit.IsProsthesis ?? before.code;
  const prior = edit.PriorDate === undefined ? before.prior : edit.PriorDate;
  const isOther = code !== before.code;
  if ((code !== "I" && code !== "R") || (!isOther && (code === "I" || prior === before.prior))) return changes;
  const byDay = new Map<Day | null, number[]>();
  for (const one of prostheses(data, lists)) {
    const now = asSent(one, Claim);
    // Another day alone is that of the replacements.
    if (!isOther && now.code !== "R") continue;
    const day = code === "I" ? null : prior || now.prior;
    if (one.Prosthesis === code && (one.DateOriginalProsth || null) === day) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), one.ProcNum ?? 0]);
  }
  for (const [DateOriginalProsth, ProcNums] of byDay)
    changes.push({ ProcNums, Source: "EditClaim", Prosthesis: code, DateOriginalProsth });
  return changes;
}

/** The claim wasn't taken, so its procedures get the places back that they had. */
export function placesBack(data: Data, changes: readonly ToProcedures[]): readonly ToProcedures[] {
  const moved = new Set(changes.filter((one) => one.PlaceService).flatMap((one) => one.ProcNums));
  const places = new Map<Schemas["PlaceOfService"], number[]>();
  for (const { ProcNum = 0, PlaceService = "Office" } of onClaim(data))
    if (moved.has(ProcNum)) places.set(PlaceService, [...(places.get(PlaceService) ?? []), ProcNum]);
  return [...places].map(([PlaceService, ProcNums]) => ({ ProcNums, Source: "EditClaim", PlaceService }));
}

// ---- Attachments that are sent separately ---------------------------------------------------------------------------------------------------

export const attachedKinds = [
  { flag: "EoB", text: "EOB" },
  { flag: "Note", text: "Narrative" },
  { flag: "Perio", text: "Perio Chart" },
  { flag: "Misc", text: "Misc Support Data" },
] as const;
const ofBoxes: readonly string[] = [...attachedKinds.map((one) => one.flag), "Mail", "Elect"];
export const flagsOf = (text: string | undefined): readonly string[] =>
  (text ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);

/** Our own clearinghouse: the images go with the claim. */
export const goesThroughApi = ({ Sending }: Pick<Data, "Sending">): boolean => Sending.CommBridge === "OpenPmsApi";

/** By Mail, unless it says otherwise; with the claim where the clearinghouse takes them so. */
export const wayOf = (data: Data, flags: readonly string[]): "Mail" | "Elect" =>
  flags.includes("Elect") || (goesThroughApi(data) && !flags.includes("Mail")) ? "Elect" : "Mail";

/** With the words of others, such as that they were submitted already. */
export function flagsText(
  data: Data,
  stored: string | undefined,
  { kinds, way, AttachmentID }: { kinds: ReadonlySet<string>; way: "Mail" | "Elect"; AttachmentID: string },
): string {
  const others = flagsOf(stored).filter((one) => !ofBoxes.includes(one));
  const isNumbered = AttachmentID !== "" && !goesThroughApi(data);
  const own = attachedKinds.map((one) => one.flag).filter((one) => kinds.has(one) || (one === "Misc" && isNumbered));
  return [...own, way, ...others].join(",");
}

// ---- UB04 ----------------------------------------------------------------------------------------------------------------------------------

export interface ValueCode {
  ValCode: string;
  amount: Cents;
}
/** Twelve of them, as on the paper: 39a, 40a, 41a, 39b and so on. */
export const valuePlaces: readonly string[] = ["a", "b", "c", "d"].flatMap((row) =>
  [39, 40, 41].map((column) => `${column}${row}`),
);
export const valueCodes = ({ ValueCodes }: Pick<Data, "ValueCodes">): readonly ValueCode[] =>
  valuePlaces.map((_, at) => {
    const one = ValueCodes[at];
    return { ValCode: one?.ValCode ?? "", amount: cents(one?.ValAmount) };
  });
/** All of them, each at the place that it had. */
export const valueBody = (
  { ValueCodes }: Pick<Data, "ValueCodes">,
  all: readonly ValueCode[],
): NonNullable<Edit["ValueCodes"]> =>
  all.flatMap(({ ValCode, amount }, at) => {
    const stored = ValueCodes[at];
    if (!ValCode && !amount && !stored) return [];
    return [
      {
        ...(stored?.ClaimField && { ClaimField: stored.ClaimField }),
        ValCode,
        ValAmount: toDollars(amount),
        Ordinal: stored?.Ordinal ?? at,
      },
    ];
  });

export const conditionNames = [
  "Code0",
  "Code1",
  "Code2",
  "Code3",
  "Code4",
  "Code5",
  "Code6",
  "Code7",
  "Code8",
  "Code9",
  "Code10",
] as const;
export const conditionCodes = ({ ConditionCodes }: Pick<Data, "ConditionCodes">): Record<string, string> =>
  Object.fromEntries(conditionNames.map((name) => [name, ConditionCodes?.[name] ?? ""]));

/** A medical or institutional claim, or one that has something of it already. */
export function hasMedical({ Claim, ValueCodes, ConditionCodes }: Data, MedType: Schemas["EnumClaimMedType"]): boolean {
  const { UniformBillType, AdmissionTypeCode, AdmissionSourceCode, PatientStatusCode } = Claim;
  const own = [UniformBillType, AdmissionTypeCode, AdmissionSourceCode, PatientStatusCode];
  return MedType !== "Dental" || own.some(Boolean) || ValueCodes.length > 0 || ConditionCodes !== null;
}
