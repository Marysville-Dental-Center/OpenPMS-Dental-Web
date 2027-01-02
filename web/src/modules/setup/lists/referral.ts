// SPDX-License-Identifier: AGPL-3.0-or-later
// A referral source: doctor, patient or something else (FrmReferralSelect.xaml.cs, FrmReferralEdit.xaml.cs, ReferralPhones.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Referral = ListRows["Referrals"];
/** What whoever takes one needs to know of it. */
export type Source = Pick<Referral, "ReferralNum" | "IsDoctor">;

// ---- Which ones show ----------------------------------------------------------------------------------------------------------------

export interface Sieve {
  Patient: boolean;
  Doctor: boolean;
  Other: boolean;
  "Preferred Only": boolean;
  Hidden: boolean;
}
/** `all`: every clinic that one may see; `none`: those of no clinic. */
export type ClinicSieve = "all" | "none" | number;

interface Link {
  ReferralNum?: number | null;
  ClinicNum?: number | null;
}

/** Without a link it is offered in every clinic. `may`: the clinics of somebody who is limited to some. */
export function isOfClinic(
  key: number,
  links: readonly Link[],
  clinic: ClinicSieve,
  may: readonly number[] | null,
): boolean {
  const own = links.filter(({ ReferralNum }) => ReferralNum === key).map(({ ClinicNum }) => ClinicNum ?? 0);
  if (typeof clinic === "number") return own.includes(clinic);
  if (own.length === 0) return true;
  return clinic === "all" && (may === null || own.some((one) => may.includes(one)));
}

export const showsReferral = (row: Referral, sieve: Sieve): boolean =>
  (sieve.Hidden || !row.IsHidden) &&
  (sieve.Patient || !row.PatNum) &&
  (sieve.Doctor || !row.IsDoctor) &&
  (sieve.Other || Boolean(row.PatNum) || row.IsDoctor) &&
  (!sieve["Preferred Only"] || row.IsPreferred);

/** What the question before a deletion says. */
export const removeText = "Not while a patient, a claim or a procedure names it. Then it can be hidden instead.";

export const nameOf = (row: Pick<Referral, "FName" | "LName">): string =>
  [row.FName, row.LName].filter(Boolean).join(" ");

/** Each word in the last name, the first name or the business name. */
export const wordsIn = (row: Referral): readonly string[] => [row.LName, row.FName, row.BusinessName];

// ---- Editing ------------------------------------------------------------------------------------------------------------------------

export interface Draft {
  LName: string;
  FName: string;
  MName: string;
  Title: string;
  Specialty: number | null;
  BusinessName: string;
  Telephone: string;
  Phone2: string;
  EMail: string;
  IsTrustedDirect: boolean;
  Address: string;
  Address2: string;
  City: string;
  ST: string;
  Zip: string;
  NationalProvID: string;
  SSN: string;
  UsingTIN: boolean;
  Slip: number | null;
  IsDoctor: boolean;
  NotPerson: boolean;
  IsPreferred: boolean;
  IsHidden: boolean;
  Note: string;
  DisplayNote: string;
  clinics: readonly number[];
  /** What was said with a source that isn't saved yet: it goes along with it. */
  entries: readonly NewEntry[];
  /** An entry of the Communications Log is being written. */
  isWriting: boolean;
}

/** (503)555-0101, also while it is typed. Anything else stays as it is. Where telephone numbers look otherwise, all of it does. */
export function phoneTyped(text: string, region: string): string {
  if (!/(US|CA)$/.test(region)) return text;
  const steps: readonly [RegExp, string][] = [
    [/^([2-9])$/, "($1"],
    [/^1(\d)$/, "1($1"],
    [/^(1?)\((\d{3})(\d)$/, "$1($2)$3"],
    [/^(1?)\((\d{3})\)(\d{3})(\d)$/, "$1($2)$3-$4"],
    [/^(1?)(\d{3})(\d{3})(\d{4})$/, "$1($2)$3-$4"],
  ];
  const step = steps.find(([form]) => form.test(text));
  return step ? text.replace(...step) : text;
}

/** Ten digits stand in the usual form, anything else as it is stored. */
export const phoneShown = (stored: string): string => stored.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1)$2-$3");
export const phoneStored = (typed: string): string => {
  const text = typed.trim();
  const digits = text.replace(/[\s().-]/g, "");
  return /^\d{10}$/.test(digits) ? digits : text;
};

/** Nine digits are stored without their dashes, anything else as it was typed. */
export const ssnStored = (typed: string): string => {
  const digits = typed.replace(/[-\s]/g, "");
  return /^\d{9}$/.test(digits) ? digits : typed.trim();
};

export const draftOf = (row: Partial<Schemas["Referral"]>, clinics: readonly number[] = []): Draft => ({
  LName: row.LName ?? "",
  FName: row.FName ?? "",
  MName: row.MName ?? "",
  Title: row.Title ?? "",
  Specialty: row.Specialty ?? null,
  BusinessName: row.BusinessName ?? "",
  Telephone: phoneShown(row.Telephone ?? ""),
  Phone2: row.Phone2 ?? "",
  EMail: row.EMail ?? "",
  IsTrustedDirect: row.IsTrustedDirect ?? false,
  Address: row.Address ?? "",
  Address2: row.Address2 ?? "",
  City: row.City ?? "",
  ST: row.ST ?? "",
  Zip: row.Zip ?? "",
  NationalProvID: row.NationalProvID ?? "",
  SSN: row.SSN ?? "",
  UsingTIN: row.UsingTIN ?? false,
  Slip: row.Slip ?? null,
  IsDoctor: row.IsDoctor ?? false,
  NotPerson: row.NotPerson ?? false,
  IsPreferred: row.IsPreferred ?? false,
  IsHidden: row.IsHidden ?? false,
  Note: row.Note ?? "",
  DisplayNote: row.DisplayNote ?? "",
  clinics,
  entries: [],
  isWriting: false,
});

/** A patient as a source: what the patient's record has, and nothing of it is changed here. */
export const ofPatient = (one: Partial<Schemas["Patient"]>): Partial<Schemas["Referral"]> => {
  const home = phoneStored(one.HmPhone ?? "");
  return {
    LName: one.LName ?? "",
    FName: one.FName ?? "",
    MName: one.MiddleI ?? "",
    Address: one.Address ?? "",
    Address2: one.Address2 ?? "",
    City: one.City ?? "",
    // The columns of a source are shorter than those of a patient.
    ST: (one.State ?? "").slice(0, 2),
    Zip: (one.Zip ?? "").slice(0, 10),
    EMail: one.Email ?? "",
    Telephone: home.length > 30 ? "" : home,
    Phone2: (one.WkPhone || one.WirelessPhone || "").slice(0, 30),
  };
};

export const referralFault = ({ LName, Telephone, SSN, isWriting }: Draft, first: Draft): string | null => {
  if (isWriting) return "The communication that you are writing isn't saved yet: Save Comm or Cancel Comm first.";
  if (phoneStored(Telephone).length > 30) return "Phone must be 30 characters or less.";
  if (!LName) return "Please enter a last name.";
  return SSN !== first.SSN && ssnStored(SSN).length > 9 ? "SSN or TIN has nine digits, without dashes." : null;
};

/** An address that shall be trusted and isn't yet. Nobody is asked again about one that stayed as it was. */
export const needsTrust = (draft: Draft, was: Draft | undefined): boolean =>
  draft.IsTrustedDirect && !(was?.IsTrustedDirect && was.EMail === draft.EMail);
export const notTrusted =
  "You elected to trust this email address for Direct messaging. Adding trust for the address failed, because we were unable to locate the public " +
  "certificate for the address. Check that the email address is correctly typed and is a valid Direct messaging address, then try again. " +
  "Otherwise, uncheck E-mail Trust for Direct.";

/** Only what was changed, as the API has it. */
export function changeOf(draft: Draft, first: Draft): Omit<Partial<Draft>, "clinics" | "entries" | "isWriting"> {
  const {
    clinics: _,
    entries: _entries,
    isWriting: _isWriting,
    ...all
  } = { ...draft, Telephone: phoneStored(draft.Telephone), SSN: ssnStored(draft.SSN) };
  return Object.fromEntries(
    Object.entries(all).filter(([name]) => draft[name as keyof Draft] !== first[name as keyof Draft]),
  );
}

// ---- What was said ------------------------------------------------------------------------------------------------------------------

export type NewEntry = Pick<
  Required<Schemas["Commlog"]>,
  "CommType" | "Mode_" | "SentOrReceived" | "Note" | "CommReferralBehavior"
>;

/** The anchored ones first, then the newest. The hidden ones only when somebody asks. */
export function entriesShown<Entry extends Pick<Schemas["Commlog"], "CommReferralBehavior" | "CommDateTime">>(
  entries: readonly Entry[],
  withHidden: boolean,
): readonly Entry[] {
  const place = ({ CommReferralBehavior }: Entry) => (CommReferralBehavior === "TopAnchored" ? 0 : 1);
  return entries
    .filter(({ CommReferralBehavior }) => withHidden || CommReferralBehavior !== "Hidden")
    .toSorted(
      (one, other) => place(one) - place(other) || (other.CommDateTime ?? "").localeCompare(one.CommDateTime ?? ""),
    );
}
