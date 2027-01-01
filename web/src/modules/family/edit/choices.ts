// SPDX-License-Identifier: AGPL-3.0-or-later
// What the lists of Edit patient and Add family offer. What is hidden stays in its list only as long as the patient has it.
import type { Schemas } from "../../../api/types";
import { defsOf, prefOf } from "../../../app/lists";
import type { Choice } from "../../../ui/PickField";
import { language, nameLF, pronoun, spaced } from "../words";
import type { Draft } from "./draft";
import { type EditLists, isOn, same } from "./lists";

interface Plain<Value extends string | number> {
  value: Value;
  text: string;
}
const inWords = <Name extends string>(names: readonly Name[]): readonly Plain<Name>[] =>
  names.map((value) => ({ value, text: spaced(value) }));

/** Deleted is there only for somebody who is. */
export const statuses = (now: Draft["PatStatus"]): readonly Plain<Draft["PatStatus"]>[] => {
  const all = ["Patient", "NonPatient", "Inactive", "Archived", "Deleted", "Deceased", "Prospective"] as const;
  return inWords(all.filter((one) => one !== "Deleted" || now === "Deleted"));
};
export const genders = inWords<Draft["Gender"]>(["Male", "Female", "Unknown", "Other"]);
export const positions = inWords<Draft["Position"]>(["Single", "Married", "Child", "Widowed", "Divorced"]);
export const pronouns: readonly Plain<Draft["Pronoun"]>[] = (["None", "HeHim", "SheHer", "TheyThem"] as const).map(
  (value) => ({ value, text: pronoun(value) }),
);
export const contactMethods = inWords<Draft["PreferContactMethod"]>([
  "None",
  "DoNotCall",
  "HmPhone",
  "WkPhone",
  "WirelessPh",
  "Email",
  "SeeNotes",
  "Mail",
  "TextMessage",
]);
export const grades = inWords<Draft["GradeLevel"]>([
  "Unknown",
  "First",
  "Second",
  "Third",
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
  "Ninth",
  "Tenth",
  "Eleventh",
  "Twelfth",
  "PrenatalWIC",
  "PreK",
  "Kindergarten",
  "Other",
]);
export const urgencies = inWords<Draft["Urgency"]>(["Unknown", "NoProblems", "NeedsCare", "Urgent"]);
export const yesNo: readonly Plain<Draft["TxtMsgOk"]>[] = [
  { value: "Unknown", text: " " },
  { value: "Yes", text: "Yes" },
  { value: "No", text: "No" },
];
export const studentStatuses: readonly Plain<string>[] = [
  { value: "N", text: "Nonstudent" },
  { value: "P", text: "Parttime" },
  { value: "F", text: "Fulltime" },
];
export const eligibilityCodes: readonly Plain<number>[] = [
  "Please Choose",
  "Full-time student",
  "Disabled",
  "Disabled student",
  "Code not applicable",
].map((text, value) => ({ value, text: `${value} - ${text}` }));
/** With the codes that are stored for them. */
export const orientations: readonly Plain<string>[] = [
  { value: "38628009", text: "Gay or Lesbian" },
  { value: "20430005", text: "Straight" },
  { value: "42035005", text: "Bisexual" },
  { value: "OTH", text: "Additional orientation" },
  { value: "UNK", text: "Don't know" },
  { value: "ASKU", text: "Choose not to disclose" },
];
export const identities: readonly Plain<string>[] = [
  { value: "446151000124109", text: "Male" },
  { value: "446141000124107", text: "Female" },
  { value: "407377005", text: "Transgender Male/Female-to-Male" },
  { value: "407376001", text: "Transgender Female/Male-to-Female" },
  { value: "446131000124102", text: "Genderqueer" },
  { value: "OTH", text: "Additional gender category" },
  { value: "ASKU", text: "Choose not to disclose" },
];

// ---- From the practice's lists ----

/** Of the category, with the one that the patient has although it is hidden. */
export const definitions = (
  { Defs }: EditLists,
  category: "BillingTypes" | "ClinicSpecialty",
  now: number,
): readonly Choice<number>[] =>
  defsOf(Defs, category, { withHidden: true })
    .filter((one) => !one.IsHidden || one.DefNum === now)
    .map((one) => ({ value: one.DefNum, text: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName }));

/** Without one no patient can be edited. */
export const noBillingTypes =
  "Error.  All billing types have been hidden.  Please go to Definitions and unhide at least one.";

/** Who works in this clinic: neither the provider nor the provider's user is kept to others. Without clinics everybody. */
function isIn(ClinicNum: number, ProvNum: number, lists: EditLists): boolean {
  if (isOn(lists, "EasyNoClinics")) return true;
  const links = lists.ProviderClinicLinks.filter((one) => one.ProvNum === ProvNum);
  if (links.length > 0 && !links.some((one) => one.ClinicNum === ClinicNum)) return false;
  const users = lists.Userods.filter((one) => one.ProvNum === ProvNum);
  return (
    users.length === 0 ||
    users.some(({ UserNum }) => {
      const own = lists.UserClinics.filter((one) => one.UserNum === UserNum);
      return own.length === 0 || own.some((one) => one.ClinicNum === ClinicNum);
    })
  );
}

export const providers = (lists: EditLists, ClinicNum: number, now: number): readonly Choice<number>[] =>
  lists.Providers.toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .filter((one) => one.ProvNum === now || (!one.IsHidden && isIn(ClinicNum, one.ProvNum, lists)))
    .map((one) => ({
      value: one.ProvNum,
      short: isOn(lists, "EasyHideDentalSchools") ? one.Abbr : String(one.ProvNum),
      text: [one.LName, one.FName].filter(Boolean).join(", ") + (one.IsHidden ? " (hidden)" : ""),
    }));

/** The patient's own stays among them, whoever looks. */
export const clinics = (
  { Clinics }: EditLists,
  now: number,
  mayChoose: (ClinicNum: number) => boolean,
): readonly Choice<number>[] =>
  // every clinic: `mayChoose` leaves out those that aren't theirs.
  Clinics.filter((one) => (!one.IsHidden && mayChoose(one.ClinicNum)) || one.ClinicNum === now)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({ value: one.ClinicNum, text: one.Abbr }));

export const feeSchedules = ({ FeeScheds }: EditLists, now: number): readonly Choice<number>[] =>
  FeeScheds.filter((one) => !one.IsHidden || one.FeeSchedNum === now)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({ value: one.FeeSchedNum, text: one.Description + (one.IsHidden ? " (hidden)" : "") }));

/** Those that the practice uses, and the patient's own. None is an empty text. */
export function languages({ Prefs }: EditLists, now: string): readonly Plain<string>[] {
  const used = prefOf(Prefs, "LanguagesUsedByPatients").split(",").filter(Boolean);
  const all = now && !used.includes(now) ? [...used, now] : used;
  return [{ value: "", text: "None" }, ...all.map((value) => ({ value, text: language(value) }))];
}

/** Names, as the draft has them too. One that isn't in the list any more is still there. */
export const named = (names: readonly string[], now: string): readonly Plain<string>[] =>
  (now && !names.some((one) => same(one, now)) ? [...names, now] : names).map((text) => ({ value: text, text }));
/** The value as the list writes it. */
export const inList = (choices: readonly Plain<string>[], now: string): string | null =>
  choices.find((one) => same(one.value, now))?.value ?? null;

/** At most so many names that begin with what is typed. Nothing once one of them stands there. */
export function beginning(names: readonly string[], typed: string, most = 5): readonly string[] {
  const begin = typed.trim().toLowerCase();
  const found = begin ? names.filter((one) => one.toLowerCase().startsWith(begin)) : [];
  return found.includes(typed) ? [] : found.slice(0, most);
}

// ---- Who ----

type Window = Schemas["PatientEditWindow"];

/** The family without those who were deleted, and whoever is chosen already. */
export function people({ Family, OtherPatients }: Window, now: number): readonly Choice<number>[] {
  const family = Family.Members.filter((one) => one.PatStatus !== "Deleted" || one.PatNum === now);
  const others = family.some((one) => one.PatNum === now) ? [] : OtherPatients.filter((one) => one.PatNum === now);
  return [...family, ...others].map((one) => ({ value: one.PatNum ?? 0, text: nameLF(one) }));
}

/** Model, Carla, DMD (doctor) (+2 more) */
export function referredFrom({ RefAttaches }: Pick<Window, "RefAttaches">, { Referrals }: EditLists): string {
  const all = RefAttaches.filter((one) => one.RefType === "RefFrom").toSorted(
    (one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0),
  );
  const [first] = all;
  if (!first) return "";
  const source = Referrals.find((one) => one.ReferralNum === first.ReferralNum);
  if (!source) return "Could not retrieve referral.";
  const name = [source.LName, [source.FName, source.MName].filter(Boolean).join(" "), source.Title]
    .filter(Boolean)
    .join(", ");
  const kind = source.PatNum ? " (patient)" : source.IsDoctor ? " (doctor)" : "";
  return `${name}${kind}${all.length > 1 ? ` (+${all.length - 1} more)` : ""}`;
}

// ---- The map ----

export const noAddress = "Please fill in Address, City, and ST before using maps.";
/** Where the map opens; nothing without street, town and state. */
export const mapOf = ({ Address, Address2, City, State }: Draft): string | undefined =>
  Address && City && State
    ? `https://maps.google.com/maps?t=m&q=${encodeURIComponent([Address, Address2, City, State].filter(Boolean).join(" "))}`
    : undefined;
