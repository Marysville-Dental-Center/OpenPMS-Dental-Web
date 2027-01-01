// SPDX-License-Identifier: AGPL-3.0-or-later
// A carrier as it is edited (FormCarrierEdit.cs): its tax ID, the procedures that need a preauthorization, and what differs between two that
// are combined (FormCarriers.VerifyCarrierCombineData).
import type { Schemas } from "../../../api/types";

export type Carrier = Required<Schemas["Carrier"]>;

/** How the Windows app stores that an appointment has no color of the carrier. */
const black = -0x1000000;

export interface Draft {
  CarrierName: string;
  Phone: string;
  CarrierGroupName: number | null;
  Address: string;
  Address2: string;
  City: string;
  State: string;
  Zip: string;
  ElectID: string;
  TIN: string;
  ApptTextBackColor: number;
  NoSendElect: NonNullable<Carrier["NoSendElect"]>;
  CobInsPaidBehaviorOverride: NonNullable<Carrier["CobInsPaidBehaviorOverride"]>;
  EraAutomationOverride: NonNullable<Carrier["EraAutomationOverride"]>;
  OrthoInsPayConsolidate: NonNullable<Carrier["OrthoInsPayConsolidate"]>;
  isTrusted: boolean;
  IsHidden: boolean;
  coinsurance: "patient" | "insurance";
  PreAuthCodes: string;
}

export const tinShown = (stored: string): string => stored.trim().replace(/^(\d{2})(\d{7})$/, "$1-$2");
/** Nine digits, with or without the hyphen; `null`: something else. */
export function tinStored(typed: string): string | null {
  const text = typed.replaceAll(" ", "").replace(/^(..)-(.{7})$/, "$1$2");
  return text === "" || /^\d{9}$/.test(text) ? text : null;
}

export const draftOf = (row: Partial<Carrier>): Draft => ({
  CarrierName: row.CarrierName ?? "",
  Phone: row.Phone ?? "",
  CarrierGroupName: row.CarrierGroupName ?? null,
  Address: row.Address ?? "",
  Address2: row.Address2 ?? "",
  City: row.City ?? "",
  State: row.State ?? "",
  Zip: row.Zip ?? "",
  ElectID: row.ElectID ?? "",
  TIN: tinShown(row.TIN ?? ""),
  ApptTextBackColor: row.ApptTextBackColor === black ? 0 : (row.ApptTextBackColor ?? 0),
  NoSendElect: row.NoSendElect ?? "SendElect",
  CobInsPaidBehaviorOverride: row.CobInsPaidBehaviorOverride ?? "Default",
  EraAutomationOverride: row.EraAutomationOverride ?? "UseGlobal",
  OrthoInsPayConsolidate: row.OrthoInsPayConsolidate ?? "Global",
  isTrusted: row.TrustedEtransFlags?.includes("RealTimeEligibility") ?? false,
  IsHidden: row.IsHidden ?? false,
  coinsurance: row.IsCoinsuranceInverted ? "insurance" : "patient",
  PreAuthCodes: row.PreAuthCodes ?? "",
});

/** Only what was changed. What an older import has stored stays as it is until somebody types there. */
export function changeOf(draft: Draft, first: Draft): Schemas["CarrierUpdate"] {
  const changed = (Object.keys(draft) as (keyof Draft)[]).filter((name) => draft[name] !== first[name]);
  const { isTrusted, coinsurance, TIN, PreAuthCodes, ApptTextBackColor, ...plain } = draft;
  const all = {
    ...plain,
    TIN: tinStored(TIN) ?? TIN,
    PreAuthCodes: preAuthOf(PreAuthCodes, () => true).codes,
    ApptTextBackColor: ApptTextBackColor || black,
    isTrusted: { TrustedEtransFlags: [isTrusted ? "RealTimeEligibility" : "None"] },
    coinsurance: { IsCoinsuranceInverted: coinsurance === "insurance" },
  } as const;
  return Object.assign(
    {},
    ...changed.map((name) => (name === "isTrusted" || name === "coinsurance" ? all[name] : { [name]: all[name] })),
  );
}

// ---- Procedures requiring preauthorization -------------------------------------------------------------------------------------------

const range = /^([A-Za-z]*)(\d+)-([A-Za-z]*)(\d+)$/;

/** Codes and ranges with commas between them. A code that the practice doesn't have may be there, but it is asked about. */
export function preAuthOf(
  typed: string,
  isCode: (code: string) => boolean,
): { codes: string; fault: string | null; unknown: readonly string[] } {
  const text = typed.replace(/[\u2010-\u2015\u2212]/g, "-").trim();
  if (!text) return { codes: "", fault: null, unknown: [] };
  const wrong = (fault: string) => ({ codes: text, fault, unknown: [] });
  if (/\s/.test(text))
    return wrong("Spaces are not allowed in the preauthorization list. Separate codes and ranges with commas only.");
  const entries: string[] = [];
  const unknown: string[] = [];
  const isIn = (list: readonly string[], one: string) =>
    list.some((other) => other.toLowerCase() === one.toLowerCase());
  for (const one of text.split(",")) {
    if (!one)
      return wrong(
        "The preauthorization list has an empty entry: two commas in a row, or a comma at the start or end.",
      );
    const [, letters = "", from = "", others = "", to = ""] = range.exec(one) ?? [];
    const isRange = from !== "" && from.length === to.length && letters.toLowerCase() === others.toLowerCase();
    if (isRange && Number(from) > Number(to)) return wrong(`The start of this range is after its end: ${one}`);
    if (!isRange && !isCode(one) && !isIn(unknown, one)) unknown.push(one);
    if (!isIn(entries, one)) entries.push(one);
  }
  return { codes: entries.join(","), fault: null, unknown };
}

/** With one more code at the end, unless it is there. */
export function withCode(codes: string, code: string): string {
  const entries = codes.split(",").filter((one) => one.trim());
  return entries.some((one) => one.trim().toLowerCase() === code.toLowerCase()) ? codes : [...entries, code].join(",");
}

export function carrierFault(draft: Draft, first: Draft): string | null {
  if (!draft.CarrierName.trim()) return "Carrier Name cannot be blank.";
  if (draft.TIN !== first.TIN && tinStored(draft.TIN) === null) return "The tax ID is nine digits (00-0000000).";
  return draft.PreAuthCodes === first.PreAuthCodes ? null : preAuthOf(draft.PreAuthCodes, () => true).fault;
}

// ---- Combining ----------------------------------------------------------------------------------------------------------------------

const compared: readonly (readonly [words: string, names: readonly (keyof Carrier)[], isText?: boolean])[] = [
  ["Carrier Name", ["CarrierName"], true],
  ["Carrier Address", ["Address", "Address2", "City", "State", "Zip"], true],
  ["Carrier Phone", ["Phone"], true],
  ["Carrier ElectID", ["ElectID"], true],
  ["Carrier TIN", ["TIN"], true],
  ["Carrier CDAnet Version", ["CDAnetVersion"], true],
  ["Carrier Is CDA", ["IsCDA"]],
  ["Canadian Network", ["CanadianNetworkNum"]],
  ["Send Elect", ["NoSendElect"]],
  ["Is Hidden", ["IsHidden"]],
  ["Canadian Encryption Method", ["CanadianEncryptionMethod"]],
  ["Canadian Supported Types", ["CanadianSupportedTypes"]],
];

/** In what the others differ from the one that stays. A blank text of theirs is no difference. */
export const mismatches = (kept: Carrier, others: readonly Carrier[]): readonly string[] =>
  compared
    .filter(([, names, isText]) =>
      names.some((name) =>
        others.some(
          (one) =>
            JSON.stringify(one[name] ?? null) !== JSON.stringify(kept[name] ?? null) &&
            !(isText && !String(one[name] ?? "").trim()),
        ),
      ),
    )
    .map(([words]) => words);
