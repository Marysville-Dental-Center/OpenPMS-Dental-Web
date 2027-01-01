// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API says of the import that it does by itself: what went into the chart, and what waits for a person, each with its reason in words
// (docs/pages/eform-fill.md). Our types don't have it yet: where the server lists `ImportsByItself` on `/eforms`.
export interface Wait {
  EFormFieldNum?: number | null;
  Reason: string;
  /** Of an entry, and never of a value. */
  Name?: string | null;
}
export interface ByItself {
  /** Names of fields of the patient. */
  Filled: readonly string[];
  Added: readonly { Kind: string; Name: string }[];
  Waits: readonly Wait[];
  /** Nothing waits, so the form counts as imported. */
  IsImported: boolean;
  /** It was done before: nothing was written now. */
  IsRepeated: boolean;
}

const fieldNames: Readonly<Record<string, string>> = {
  LName: "Last Name",
  FName: "First Name",
  MiddleI: "Middle Initial",
  Preferred: "Preferred Name",
  SSN: "Social Security number",
  WkPhone: "Work Phone",
  WirelessPhone: "Wireless Phone",
  HmPhone: "Home Phone",
  Email: "E-mail",
  PreferContactMethod: "Preferred Contact",
  PreferConfirmMethod: "Preferred Confirmation",
  PreferRecallMethod: "Preferred Recall",
  StudentStatus: "Student Status",
  ICEName: "ICE Name",
  ICEPhone: "ICE Phone",
};
const kinds: Readonly<Record<string, string>> = {
  Allergy: "allergy",
  Problem: "problem",
  InsPending: "pending insurance",
  Referral: "referred from",
};

const asTheyAre = ["Address", "Address2", "City", "State", "Zip", "Birthdate", "Gender", "Position"];
/** A field of the patient as the chart calls it, and any other by what the form asks. */
export const fieldName = (DbLink: string | undefined, label: string): string =>
  fieldNames[DbLink ?? ""] ?? (asTheyAre.includes(DbLink ?? "") ? (DbLink ?? "") : label);

/** What is in the chart now, in one sentence. */
export function wentIn({ Filled, Added, IsRepeated }: ByItself): string {
  const filled = Filled.map((one) => fieldNames[one] ?? one).join(", ");
  const added = Added.map(({ Kind, Name }) => (Name ? `${Name} (${kinds[Kind] ?? Kind})` : (kinds[Kind] ?? Kind))).join(
    ", ",
  );
  const parts = [filled && `filled ${filled}`, added && `added ${added}`].filter(Boolean).join("; ");
  if (parts) return `Went into the chart by itself: ${parts}.`;
  return IsRepeated ? "What goes into the chart by itself is there already." : "Nothing went into the chart by itself.";
}

/** `it`: the entry, or the question. */
const reasons: Readonly<Record<string, (it: string) => string>> = {
  would_overwrite: (it) => `${it}: the chart has something else.`,
  differs: (it) => `${it}: the chart has another one.`,
  would_make_inactive: (it) => `${it}: the answer would make it inactive.`,
  none_while_active: (it) => `${it}: the form says "None", and the chart has it.`,
  none_and_named: (it) => `${it}: the form says "None" as well. Ask the patient.`,
  newer_in_chart: (it) => `${it}: it was entered or changed in the chart after the form.`,
  other: (it) => `${it}: the form says "Other", and not what. Ask the patient.`,
  not_in_list: (it) => `${it}: the practice's list doesn't have it.`,
  almost_in_list: (it) => `${it}: it looks almost like another name that the chart or the list has.`,
  email_on_other_chart: (it) => `${it}: another patient has this e-mail address.`,
  unreadable: (it) => `${it}: it can't be read.`,
  insurance_incomplete: (it) => `${it}: something of the insurance is missing.`,
  insurance_gone: (it) => `${it}: the insurance that was picked isn't there any more.`,
  medication: (it) => `${it}: the chart doesn't have this medication, or has it with another strength.`,
  belongs_together: (it) =>
    `${it}: an address and an emergency contact are taken as a whole, and a part of it differs.`,
};
/** Said before all else: the chart has it, and the patient's list on the form doesn't. Nobody makes it inactive for that. */
const isLacking = ({ Reason }: Wait) => Reason === "not_on_form";
/** It could be imported and isn't marked for it. One sentence says how many there are. */
const isByHand = ({ Reason }: Wait) => Reason === "by_hand";

/** A field of the patient, and not an entry of a list: the chart has something else in it, or in another part of the same address or emergency contact. */
const isToCompare = ({ Reason, Name }: Wait) =>
  !Name?.trim() && ["would_overwrite", "differs", "belongs_together", "newer_in_chart"].includes(Reason);

export interface Words {
  /** In the words of the Windows app (EFormImport.GetNotImportedMessage). */
  toCompare: string;
  lacking: readonly string[];
  others: readonly string[];
  byHand: string;
}
/** `nameOf`: what the form calls a question. None is left out, also one whose reason this page doesn't know. */
export function waitWords(waits: readonly Wait[], nameOf: (EFormFieldNum: number) => string): Words {
  const it = ({ Name, EFormFieldNum }: Wait) =>
    Name?.trim() || (EFormFieldNum ? nameOf(EFormFieldNum) : "") || "An answer";
  const byHand = waits.filter(isByHand).length;
  const compared = [...new Set(waits.filter(isToCompare).map(it))];
  return {
    toCompare:
      compared.length === 0
        ? ""
        : `Patient information not imported: to be compared with the chart: ${compared.join(", ")}. Compare the two, then use Import on the form for what the chart is to have.`,
    lacking: waits.filter(isLacking).map(it),
    others: waits
      .filter((one) => !isLacking(one) && !isByHand(one) && !isToCompare(one))
      .map((one) => reasons[one.Reason]?.(it(one)) ?? `${it(one)}: please look at this answer.`),
    byHand:
      byHand === 0
        ? ""
        : `${byHand === 1 ? "One answer isn't" : `${byHand} answers aren't`} set to go in by itself: look at ${byHand === 1 ? "it" : "them"} in the import.`,
  };
}
