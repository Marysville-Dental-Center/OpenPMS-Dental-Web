// SPDX-License-Identifier: AGPL-3.0-or-later
// What a prescription is on the page: its fields, what a template fills in, who can prescribe, what the paper lacks, and the words of an alert.
import type { Schemas } from "../../api/types";
import { isPrefOn, type Lists } from "../../app/lists";
import { toothShown } from "../../app/teeth";
import { type Day, shortDate } from "../../ui/dates";
import type { Numbering } from "../../ui/tooth-chart/teeth";

export type RxPat = Schemas["RxPat"];
export type Template = Schemas["RxDef"];
export type Window = Schemas["RxPatEditWindow"];
export type Alert = Schemas["RxAlertMatch"];
export type SendStatus = Schemas["RxSendStatus"];
type Providers = Lists<"Providers">["Providers"];

/** As long as the API takes them. */
export const longest = {
  Drug: 255,
  Sig: 255,
  Disp: 255,
  Refills: 30,
  Notes: 255,
  DosageCode: 255,
} as const;

export const statusNames: Record<SendStatus, string> = {
  Unsent: "Unsent",
  InElectQueue: "In Electronic Queue",
  SentElect: "Sent Electronically",
  Printed: "Printed",
  Faxed: "Faxed",
  CalledIn: "Called In",
  GaveScript: "Gave Script",
  Pending: "Pending",
};

// ---- The list ------------------------------------------------------------------------------------------------------------------------

/** The newest first, and the looks into a monitoring service by themselves: they are kept as prescriptions too, and no window shows them. */
export function parted(rows: readonly RxPat[]): { prescriptions: readonly RxPat[]; looks: readonly RxPat[] } {
  const inTurn = rows.toSorted(
    (one, other) => (other.RxDate ?? "").localeCompare(one.RxDate ?? "") || (other.RxNum ?? 0) - (one.RxNum ?? 0),
  );
  const isOwn = ({ RxType = "Rx" }: RxPat) => RxType === "Rx";
  return { prescriptions: inTurn.filter(isOwn), looks: inTurn.filter((one) => !isOwn(one)) };
}

/** Whether the practice, and the clinic, want a procedure on their prescriptions. */
export const asksForProcedure = (
  { Prefs, Clinics }: Lists<"Prefs" | "Clinics">,
  ClinicNum: number | null | undefined,
): boolean =>
  isPrefOn(Prefs, "RxHasProc") &&
  (!ClinicNum || Boolean(Clinics.find((one) => one.ClinicNum === ClinicNum)?.HasProcOnRx));

/** What has to be there before it can be printed. */
export const missingIn = ({ IsProcRequired, ProcNum, DaysOfSupply = 0 }: RxPat, isAsked: boolean): readonly string[] =>
  isAsked && IsProcRequired ? [...(ProcNum ? [] : ["Procedure"]), ...(DaysOfSupply > 0 ? [] : ["Days of Supply"])] : [];

// ---- One of them ---------------------------------------------------------------------------------------------------------------------

export interface RxFields {
  RxDate: Day | null;
  Drug: string;
  Sig: string;
  Disp: string;
  Refills: string;
  /** As it is typed. */
  DaysOfSupply: string;
  ProvNum: number | null;
  PharmacyNum: number | null;
  ProcNum: number;
  PatientInstruction: string;
  Notes: string;
  IsControlled: boolean;
  IsProcRequired: boolean;
  DosageCode: string;
  SendStatus: SendStatus;
  ClinicNum: number | null;
}
export const fieldNames: Record<keyof RxFields, string> = {
  RxDate: "Date",
  Drug: "Drug",
  Sig: "Sig",
  Disp: "Disp",
  Refills: "Refills",
  DaysOfSupply: "Days of Supply",
  ProvNum: "Provider",
  PharmacyNum: "Pharmacy",
  ProcNum: "Procedure",
  PatientInstruction: "Patient Instructions",
  Notes: "Notes",
  IsControlled: "Controlled Substance",
  IsProcRequired: "Is Proc Required",
  DosageCode: "Dosage Code",
  SendStatus: "Send Status",
  ClinicNum: "Clinic",
};
export const fieldsOf = (rx: RxPat): RxFields => ({
  RxDate: rx.RxDate ?? null,
  Drug: rx.Drug ?? "",
  Sig: rx.Sig ?? "",
  Disp: rx.Disp ?? "",
  Refills: rx.Refills ?? "",
  DaysOfSupply: rx.DaysOfSupply ? String(rx.DaysOfSupply) : "",
  ProvNum: rx.ProvNum || null,
  PharmacyNum: rx.PharmacyNum || null,
  ProcNum: rx.ProcNum ?? 0,
  PatientInstruction: rx.PatientInstruction ?? "",
  Notes: rx.Notes ?? "",
  IsControlled: rx.IsControlled ?? false,
  IsProcRequired: rx.IsProcRequired ?? false,
  DosageCode: rx.DosageCode ?? "",
  SendStatus: rx.SendStatus ?? "Unsent",
  ClinicNum: rx.ClinicNum || null,
});

/** `undefined`: that is no number of days. */
const daysIn = (text: string): number | undefined => {
  const typed = text.trim();
  return typed === "" ? 0 : /^\d{1,6}(?:\.\d{1,3})?$/.test(typed) ? Number(typed) : undefined;
};

/** As the API takes them: what is different, or for a new one all of them. */
export function bodyOf({ DaysOfSupply, ...others }: Partial<RxFields>): Partial<RxPat> {
  return { ...others, ...(DaysOfSupply !== undefined && { DaysOfSupply: daysIn(DaysOfSupply) ?? 0 }) };
}

export type Faults = { [Field in keyof RxFields]?: string | null };

/** The one field of several lines that has an end: it says so while one types. */
export const sigFault = (Sig: string): string | null =>
  Sig.length > longest.Sig ? `At most ${longest.Sig} letters; these are ${Sig.length}.` : null;

/** Said at the fields when somebody saves. One that came from elsewhere without a date may stay without. */
export const faultsOf = (mine: RxFields, hadNoDate: boolean): Faults => ({
  Sig: sigFault(mine.Sig),
  RxDate: mine.RxDate || hadNoDate ? null : "Please enter a date.",
  ProvNum: mine.ProvNum ? null : "Please select a provider.",
  DaysOfSupply: daysIn(mine.DaysOfSupply) === undefined ? "Enter the days as a number, like 7." : null,
});

/** What a template fills in. Its own notes stay with it: they are about the drug and not about the patient. */
export const filledBy = (template: Template, isAsked: boolean): Partial<RxFields> => ({
  Drug: template.Drug ?? "",
  Sig: template.Sig ?? "",
  Disp: template.Disp ?? "",
  Refills: template.Refills ?? "",
  PatientInstruction: template.PatientInstruction ?? "",
  IsControlled: template.IsControlled ?? false,
  ...(isAsked && { IsProcRequired: template.IsProcRequired ?? false }),
});

/** As the old window searched: each word somewhere in the name of the drug, or in how much of it. */
export function templatesFor(
  templates: readonly Template[],
  typed: string,
  isControlledOnly: boolean,
): readonly Template[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return templates.filter(({ Drug = "", Disp = "", IsControlled }) => {
    const text = `${Drug}\n${Disp}`.toLowerCase();
    return (!isControlledOnly || IsControlled) && words.every((word) => text.includes(word));
  });
}

const procedureStates: Partial<Record<Schemas["ProcStatOfRow"], string>> = {
  TP: "Planned",
  TPi: "Planned",
  C: "Completed",
};
/** "Completed 05/14/2026 · Sample crown, 14" */
export function procedureText(
  { CodeNum, ProcStatus, DateTP, DateComplete, ToothNum, IsInProcess }: Schemas["RxPatProcedure"],
  codes: Lists<"ProcedureCodes">["ProcedureCodes"],
  numbering: Numbering,
): string {
  const state = IsInProcess ? "In Process" : (procedureStates[ProcStatus] ?? ProcStatus);
  const day = shortDate(ProcStatus === "C" ? DateComplete : DateTP);
  const code = codes.find((one) => one.CodeNum === CodeNum);
  const tooth = ToothNum && toothShown(ToothNum, numbering);
  return `${[state, day].filter(Boolean).join(" ")} · ${[code?.Descript || code?.ProcCode, tooth].filter(Boolean).join(", ")}`;
}

// ---- Who prescribes ------------------------------------------------------------------------------------------------------------------

export interface Prescribers {
  lists: Lists<"Providers" | "ProviderClinicLinks">;
  hasClinics: boolean;
  ClinicNum: number | null;
  /** The provider behind the person who is signed in. */
  own: number | null;
  /** Who is stored in it. */
  stored: number | null;
  /** Those with a DEA number, where the practice offers only them. */
  withDea: ReadonlySet<number> | null;
}

/** Who stands in the list: persons who aren't hidden and belong to the clinic, one's own self, and who is in it already. */
export function prescribers({ lists, hasClinics, ClinicNum, own, stored, withDea }: Prescribers): Providers {
  const isOfClinic = (ProvNum: number) => {
    const links = lists.ProviderClinicLinks.filter((one) => one.ProvNum === ProvNum);
    return !hasClinics || links.length === 0 || links.some((one) => one.ClinicNum === ClinicNum);
  };
  return lists.Providers.filter(
    ({ ProvNum, IsHidden, IsNotPerson }) =>
      !IsNotPerson &&
      (ProvNum === stored ||
        (((!IsHidden && isOfClinic(ProvNum)) || ProvNum === own) && (!withDea || withDea.has(ProvNum)))),
  );
}

/** Oneself, else the patient's provider, else the only one there is. Nobody else is guessed. */
export function usualPrescriber(choices: Providers, own: number | null, PriProv: number | null): number | null {
  const isThere = (number: number | null) => number !== null && choices.some((one) => one.ProvNum === number);
  if (isThere(own)) return own;
  if (isThere(PriProv)) return PriProv;
  return choices.length === 1 ? (choices[0]?.ProvNum ?? null) : null;
}

/** Somebody of the staff who acts for a provider at the prescribing service, and isn't one: also a hygienist without a number of their own. */
export function isStaff(
  user: { EmployeeNum?: number | null; ProvNum?: number | null } | null | undefined,
  providers: Providers,
): boolean {
  if (!user?.EmployeeNum) return false;
  const own = providers.find((one) => one.ProvNum === user.ProvNum);
  return !own || (Boolean(own.IsSecondary) && !own.NationalProvID);
}

// ---- Alerts --------------------------------------------------------------------------------------------------------------------------

const beginnings = [
  ["Problem", "This patient has the following medical problems: "],
  ["Allergy", "This patient has the following allergies: "],
  ["Medication", "This patient is taking the following medications: "],
] as const;

type History = Pick<Schemas["ChartModuleHealthHistory"], "Allergies" | "Problems">;
const isOther = (name: string | null | undefined): boolean => name?.trim().toLowerCase() === "other";
/**
 * What the patient has as "Other", in their own words, by the number of the entry. An import makes such ones of a name that the practice's list lacks:
 * "Other" alone would say nothing of them.
 */
export function ownWords({ Allergies, Problems }: History): {
  Allergy: Map<number, string>;
  Problem: Map<number, string>;
} {
  const said = (words: string | undefined) => words?.trim() || "without saying what";
  return {
    Allergy: new Map(
      Allergies.filter(
        ({ Allergy, AllergyDef }) => Allergy.StatusIsActive !== false && isOther(AllergyDef?.Description),
      ).map(({ Allergy }) => [Allergy.AllergyNum ?? 0, said(Allergy.Reaction)]),
    ),
    Problem: new Map(
      Problems.filter(({ DiseaseDef }) => isOther(DiseaseDef?.DiseaseName)).map(({ Disease }) => [
        Disease.DiseaseNum ?? 0,
        said(Disease.PatNote),
      ]),
    ),
  };
}
type OwnWords = ReturnType<typeof ownWords>;
/** The practice's alerts go by the names of its list. So nobody is warned of these, whatever the drug. */
export function uncheckedWords(own: OwnWords | null): string | null {
  const names = [...new Set(own?.Allergy.values() ?? [])];
  return names.length === 0
    ? null
    : `No alert can tell whether this drug is safe with what the patient has as “Other” allergy: ${names.map((name) => `“${name}”`).join(", ")}. Compare it yourself.`;
}

/** Never left out, also when nobody gave it a name. */
const nameOfAlert = ({ Name, Kind, RowNum }: Alert, own: OwnWords | null): string => {
  const words = Kind === "Medication" || !isOther(Name) ? undefined : own?.[Kind].get(RowNum);
  return Name === null ? "one that is gone" : words ? `Other (${words})` : Name?.trim() || "one without a name";
};

/**
 * What the practice's list says about this drug and this patient, a sentence each. An alert has its own words, or those of the old window.
 * Only of medications the practice can leave out the lesser ones.
 */
export function alertWords(
  alerts: readonly Alert[],
  isHighOnly: boolean,
  own: OwnWords | null = null,
): readonly string[] {
  const shown = shownAlerts(alerts, isHighOnly);
  const plain = shown.filter((one) => one.NotificationMsg === "");
  const sentences = beginnings.flatMap(([kind, beginning]) => {
    const names = new Set(plain.filter((one) => one.Kind === kind).map((one) => nameOfAlert(one, own)));
    return names.size > 0 ? [`${beginning}${[...names].join(", ")}.`] : [];
  });
  return [...sentences, ...new Set(shown.map((one) => one.NotificationMsg).filter(Boolean))];
}

export const shownAlerts = (alerts: readonly Alert[], isHighOnly: boolean): readonly Alert[] =>
  alerts.filter((one) => one.Kind !== "Medication" || !isHighOnly || one.IsHighSignificance);

/** So many lines a field is high that nothing of what stands in it is hidden: how a drug is taken is never cut off. */
export const linesOf = (text: string, least: number): number => {
  const needed = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 40)), 0);
  return Math.min(14, Math.max(least, needed));
};
