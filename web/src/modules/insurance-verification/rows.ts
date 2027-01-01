// SPDX-License-Identifier: AGPL-3.0-or-later
// One row of the list: a coverage to verify, its plan's benefits, or both at once (InsVerifyGridRow).
import type { Schemas } from "../../api/types";
import type { Lists } from "../../app/lists";
import { nameOf } from "../../app/patient";
import { type Day, shortDate, timeText } from "../../ui/dates";

export type Row = Schemas["InsVerifyWorklistItem"];
type Verification = Schemas["InsVerify"];
export type Check = Schemas["WorkflowFrequencyCheck"];
export type Named = Lists<
  "Prefs" | "Defs" | "Userods" | "UserClinics" | "UserGroupAttaches" | "GroupPermissions" | "Clinics" | "Carriers"
>;

export const keyOf = ({ InsVerify }: Row): number => InsVerify.InsVerifyNum ?? 0;

/** What is due in this row: the patient's eligibility, the plan's benefits, or both. */
export function dueOf({ InsVerify, PlanInsVerify }: Row): { eligibility?: Verification; benefits?: Verification } {
  if (InsVerify.VerifyType === "InsuranceBenefit") return { benefits: InsVerify };
  return { eligibility: InsVerify, ...(PlanInsVerify && { benefits: PlanInsVerify }) };
}
export function dueText(row: Row): string {
  const { eligibility, benefits } = dueOf(row);
  return eligibility && benefits ? "Both" : eligibility ? "Patient" : "Plan";
}
/** The numbers for a save: of the coverage, of the plan, or both of each row. */
export const numbersOf = (rows: readonly Row[]): number[] =>
  rows.flatMap((row) => Object.values(dueOf(row)).flatMap((one) => one.InsVerifyNum ?? []));

const real = (day: string | null | undefined): string => (day && day >= "1880" ? day : "");
/** Of both the older one. Empty: one of them never was. */
export const lastVerified = (row: Row): Day =>
  Object.values(dueOf(row))
    .map((one) => real(one.DateLastVerified))
    .sort()[0] ?? "";
/** When somebody last assigned it or set its status: of both the newer one. */
export const lastTouched = (row: Row): string =>
  Object.values(dueOf(row))
    .map((one) => real(one.DateLastAssigned))
    .sort()
    .at(-1) ?? "";

/** Of a time of the API, which is that of the practice. */
export const whenText = (time: string | null | undefined): string => {
  if (!real(time) || !time) return "";
  const [hours = 0, minutes = 0] = time.slice(11, 16).split(":").map(Number);
  return `${shortDate(time.slice(0, 10))} ${timeText(hours * 60 + minutes)}`;
};

export const patientOf = ({ LName = "", FName = "", MiddleI = "", Preferred = "" }: Row): string =>
  nameOf({ LName, FName, MiddleI, Preferred });
/** Anna 'Annie' B Sample */
export const subscriberOf = (row: Row): string =>
  row.Subscriber
    ? [
        row.SubscriberFName,
        row.SubscriberPreferred && `'${row.SubscriberPreferred}'`,
        row.SubscriberMiddleI,
        row.SubscriberLName,
      ]
        .filter(Boolean)
        .join(" ")
    : "";

export const userName = (users: Named["Userods"], number: number | null | undefined): string => {
  const user = number ? users.find(({ UserNum }) => UserNum === number) : undefined;
  return user ? `${user.UserName}${user.IsHidden ? " (hidden)" : ""}` : "";
};

/** Who may be given a verification: whoever may work with the list and, where clinics are chosen, isn't kept to others (GetUsersToAssignVerify). */
export function assignable(lists: Named, clinics: readonly number[]): readonly { value: number; text: string }[] {
  const groups = new Set(
    lists.GroupPermissions.filter(({ PermType }) => PermType === "InsPlanVerifyList").map((one) => one.UserGroupNum),
  );
  const may = new Set(lists.UserGroupAttaches.filter((one) => groups.has(one.UserGroupNum)).map((one) => one.UserNum));
  const there = new Set(
    lists.UserClinics.filter((one) => clinics.includes(one.ClinicNum ?? 0)).map((one) => one.UserNum),
  );
  return lists.Userods.filter(
    (one) =>
      !one.IsHidden &&
      may.has(one.UserNum) &&
      (clinics.length === 0 || !one.ClinicIsRestricted || there.has(one.UserNum)),
  )
    .map(({ UserNum, UserName }) => ({ value: UserNum, text: UserName }))
    .sort((one, other) => one.text.localeCompare(other.text, "en-US"));
}

/** The clinics that somebody may see: their own ones for a user who is kept to some. What isn't theirs the server leaves out by itself. */
export function clinicsFor(lists: Named, me: number | undefined): Named["Clinics"] {
  if (!lists.Userods.some((one) => one.UserNum === me && one.ClinicIsRestricted)) return lists.Clinics;
  const own = new Set(lists.UserClinics.filter((one) => one.UserNum === me).map((one) => one.ClinicNum));
  return lists.Clinics.filter((one) => own.has(one.ClinicNum));
}

/** What the server has read from the payer by itself. */
export function payerText(check: Check | undefined): string {
  const day = shortDate(check?.DateTimeRead?.slice(0, 10));
  switch (check?.State) {
    case "Read":
    case "ReadEarlier":
      return `Read ${day}`;
    case "Waiting":
      return "Asked";
    case "Unread":
      return "No answer";
    case "Missed":
      return "Not read";
    default:
      return "";
  }
}
export function payerWords(check: Check): string {
  const read = whenText(check.DateTimeRead);
  return {
    Read: `Read from the payer on ${read}.`,
    ReadEarlier: `Read from the payer on ${read}. It is read once more before the visit.`,
    Waiting: "The payer was asked, and the answer isn't there yet.",
    Unread: "The payer gave no answer that could be used. It is asked again.",
    Missed: "The day of the visit passed before the payer answered.",
  }[check.State];
}
