// SPDX-License-Identifier: AGPL-3.0-or-later
// Emails to those of the Recall List (FormRecallList.butEmail_Click, Recalls.MakeAddrTable, Reactivations.MakeAddrTable): who gets one, with
// which of the practice's texts, and what stands in it.
import type { Schemas } from "../../../api/types";
import { isPrefOn, type Lists, prefOf } from "../../../app/lists";
import { hasAddress, type LeftOut, type Piece } from "../../../app/post/post";
import type { Day } from "../../../ui/dates";
import { phoneText } from "../../../ui/phone";
import { dayIn, type MessageLists, withPostalAddress } from "../reach/message";
import type { Text } from "../reach/ReachPanel";
import type { Due, Lost } from "./rows";

export type MailLists = MessageLists & Lists<"LanguagePats">;
type Address = Schemas["RecallListAddress"];

/** One row of either list, as far as an email needs it. */
export interface One {
  /** The recall; of somebody to win back the patient. */
  key: number;
  PatNum: number;
  Guarantor: number;
  FName: string;
  MiddleI: string;
  LName: string;
  Preferred: string;
  Email: string;
  GuarantorEmail: string;
  GuarantorLName: string;
  DateDue: Day | null;
  /** How often they were reminded, or contacted. */
  count: number;
  /** How far it is, as a number of the practice's statuses. */
  status: number | null;
  isScheduled: boolean;
  /** Of the recall. */
  ClinicNum: number | null;
  own: Address | undefined;
  /** Not when their record is gone. */
  guarantor: Address | undefined;
}
const shared = (row: Due | Lost) => ({
  PatNum: row.PatNum,
  Guarantor: row.Guarantor,
  FName: row.FName,
  MiddleI: row.MiddleI,
  LName: row.LName,
  Preferred: row.Preferred,
  Email: row.Email,
  GuarantorEmail: row.GuarantorEmail,
  GuarantorLName: row.GuarantorLName,
  own: row.PatientAddress,
  guarantor: row.GuarantorAddress,
});
export const oneDue = (row: Due): One => ({
  ...shared(row),
  key: row.RecallNum,
  DateDue: row.DateDue,
  count: row.NumReminders,
  status: row.RecallStatus || null,
  isScheduled: Boolean(row.DateScheduled),
  ClinicNum: row.ClinicNum,
});
export const oneLost = (row: Lost): One => ({
  ...shared(row),
  key: row.PatNum,
  DateDue: null,
  count: row.NumContacts,
  status: row.ReactivationStatus || null,
  isScheduled: false,
  ClinicNum: null,
});

export interface Mail {
  key: string;
  /** Whose email it is: with families together the guarantor's. */
  PatNum: number;
  to: string;
  name: string;
  rows: readonly One[];
  textId: string;
  /** For the address it comes from, and the practice's own below it. */
  ClinicNum: number | null;
}

const fullName = ({ FName, MiddleI, LName }: One) => [FName, MiddleI, LName].filter(Boolean).join(" ");
const levels = ["First reminder", "Second reminder", "Third reminder and later"];
const endings = ["", "2", "3"];
/** Each reminder has a text of its own, and those after the third have the third's. */
const levelOf = (rows: readonly One[]) => Math.min(Math.max(...rows.map((one) => one.count)), 2);

function languageText(language: string): string {
  try {
    return new Intl.DisplayNames(["en-US"], { type: "language" }).of(language) ?? language;
  } catch {
    return language;
  }
}

/** The practice's texts, in the language of whom one writes to where it has them so. Only recalls are written to in another language. */
const translator =
  ({ LanguagePats }: MailLists) =>
  (name: string, language: string): string | undefined => {
    const text = language
      ? LanguagePats.find((one) => one.PrefName === name && one.Language === language)?.Translation
      : "";
    return text?.trim() ? text : undefined;
  };
const inGroups = (rows: readonly One[], isGrouped: boolean): readonly One[][] => {
  const groups = new Map<number, One[]>();
  for (const row of rows) {
    const key = isGrouped ? row.Guarantor : row.key;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
};

/** Every email to be, and the texts that they need. */
export function mailsFor(
  isRecall: boolean,
  rows: readonly One[],
  isGrouped: boolean,
  lists: MailLists,
): { mails: readonly Mail[]; texts: readonly Text[]; left: readonly { key: string; name: string; why: string }[] } {
  const translation = translator(lists);
  const textFor = (name: string, language: string) => translation(name, language) ?? prefOf(lists.Prefs, name);

  const texts = new Map<string, Text>();
  const mails: Mail[] = [];
  const left: { key: string; name: string; why: string }[] = [];
  for (const all of inGroups(rows, isGrouped)) {
    const [first] = all;
    if (!first) continue;
    const isFamily = all.length > 1;
    const key = all.map((one) => one.key).join();
    const name = isFamily ? `${first.LName}: ${all.map((one) => one.FName).join(", ")}` : fullName(first);
    const to = (isGrouped ? first.GuarantorEmail : first.Email).trim();
    if (!to) {
      left.push({ key, name, why: "No email address" });
      continue;
    }
    const level = isRecall ? levelOf(all) : 0;
    const ending = endings[level] ?? "";
    const family = isFamily ? "FamMsg" : "Message";
    const subjectName = isRecall ? `RecallEmailSubject${ending}` : "ReactivationEmailSubject";
    const bodyName = isRecall ? `RecallEmail${family}${ending}` : `ReactivationEmail${family}`;
    const spoken = ((isGrouped && first.guarantor) || first.own)?.Language ?? "";
    // Only recalls are written to in the patient's language, where the practice has the text in it.
    const isTranslated = isRecall && [subjectName, bodyName].some((each) => translation(each, spoken) !== undefined);
    const language = isTranslated ? spoken : "";
    const textId = [level, family, language].join(" ");
    if (!texts.has(textId)) {
      const whom = isRecall
        ? `${levels[level]}${isFamily ? " to a family" : ""}`
        : `To ${isFamily ? "a family" : "one patient"}`;
      texts.set(textId, {
        id: textId,
        label: [whom, language && languageText(language)].filter(Boolean).join(", "),
        subject: textFor(subjectName, language),
        body: textFor(bodyName, language),
      });
    }
    mails.push({
      key,
      PatNum: isGrouped ? first.Guarantor : first.PatNum,
      to,
      name,
      rows: all,
      textId,
      ClinicNum: ((isFamily && first.guarantor) || first.own)?.ClinicNum ?? null,
    });
  }
  const used = [...texts.values()].toSorted((one, other) => one.id.localeCompare(other.id));
  return { mails, left, texts: used.length === 1 ? used.map((text) => ({ ...text, label: "Email" })) : used };
}

/** "1/12/2027", as Windows writes it to patients. */
const dueText = (day: Day | null) => (day ? dayIn(day, "d") : "");

/** What goes out. */
export function mailBody(
  isRecall: boolean,
  { rows, ClinicNum }: Mail,
  body: string,
  isGrouped: boolean,
  lists: MailLists,
  /** Whose postal address stands below. */
  sender: number | null,
): string {
  const number = isRecall ? (rows[0]?.ClinicNum ?? null) : ClinicNum;
  return withPostalAddress(filled(isRecall, rows, number, body, isGrouped, lists), sender, lists);
}

/** Only these fields are known here, with exactly these capitals, and no value is looked through for fields itself. */
function filled(
  isRecall: boolean,
  rows: readonly One[],
  number: number | null,
  body: string,
  isGrouped: boolean,
  lists: MailLists,
): string {
  const [first] = rows;
  if (!first) return "";
  const { Prefs, Clinics } = lists;
  const clinic = isPrefOn(Prefs, "EasyNoClinics") ? undefined : Clinics.find((one) => one.ClinicNum === number);
  const practice = prefOf(Prefs, "PracticeTitle");
  const mainPhone = phoneText(prefOf(Prefs, "PracticePhone"));
  const phone = clinic ? phoneText(clinic.Phone) : mainPhone;
  const ofPatients: Record<string, string> =
    rows.length > 1
      ? {
          FamilyList: isRecall
            ? rows.map((one) => `${one.FName}:  ${dueText(one.DateDue)}`).join("\r\n")
            : rows.map((one) => one.FName).join(", "),
        }
      : {
          DueDate: dueText(first.DateDue),
          // With families together a recall has the first name alone, as it always had.
          NameF: (!(isRecall && isGrouped) && first.Preferred) || first.FName,
          NameFL: fullName(first),
        };
  const fields: Record<string, string> = {
    ...ofPatients,
    ClinicName: clinic?.Abbr ?? practice,
    ClinicPhone: phone,
    PracticeName: practice,
    PracticePhone: mainPhone,
    OfficePhone: phone,
  };
  return body.replace(/\[([A-Za-z]+)\]/g, (found, name: string) =>
    Object.hasOwn(fields, name) ? (fields[name] ?? "") : found,
  );
}

/** One label or card for each, or for each family; with the text of a card. */
export function piecesFor(
  isRecall: boolean,
  rows: readonly One[],
  isGrouped: boolean,
  lists: MailLists,
): { pieces: readonly (Piece & { rows: readonly One[] })[]; left: readonly LeftOut[] } {
  const translation = translator(lists);
  const pieces: (Piece & { rows: readonly One[] })[] = [];
  const left: LeftOut[] = [];
  for (const all of inGroups(rows, isGrouped)) {
    const [first] = all;
    if (!first) continue;
    const isFamily = all.length > 1;
    const key = all.map((one) => one.key).join();
    const name = isFamily ? `${first.GuarantorLName || first.LName} Household` : fullName(first);
    // One of a family alone has the address of their own.
    const to = isFamily ? first.guarantor : first.own;
    if (!hasAddress(to)) {
      left.push({ key, name, why: "No address" });
      continue;
    }
    const ending = isRecall ? (endings[levelOf(all)] ?? "") : "";
    const pref = `${isRecall ? "Recall" : "Reactivation"}Postcard${isFamily ? "FamMsg" : "Message"}${ending}`;
    const spoken = ((isGrouped && first.guarantor) || first.own)?.Language ?? "";
    const text = (isRecall && translation(pref, spoken)) || prefOf(lists.Prefs, pref);
    pieces.push({
      key,
      name,
      address: to,
      ClinicNum: to.ClinicNum,
      body: filled(isRecall, all, to.ClinicNum, text, isGrouped, lists),
      rows: all,
    });
  }
  return { pieces, left };
}

/** The words of the commlog that each one gets who was written to. */
export function reminderNote(isRecall: boolean, count: number, status: string): string {
  const kind = isRecall ? "Recall" : "Reactivation";
  const words =
    count > 2 ? `${kind} reminder: ${count + 1}` : `${["", "Second ", "Third "][count] ?? ""}${kind} reminder.`;
  return `${words}  ${status || "Status None"}`;
}

/** Why an email about these isn't right any more. `null`: all is as it was. */
export function changedSince(isRecall: boolean, before: readonly One[], now: readonly One[]): string | null {
  for (const one of before) {
    const row = now.find(({ key }) => key === one.key);
    if (!row) return isRecall ? "The recall was deleted meanwhile" : "The patient isn't in the list any more";
    if (row.isScheduled && !one.isScheduled) return "The recall is scheduled by now";
    if (row.count !== one.count) return "Somebody has reminded them meanwhile";
    if (row.status !== one.status) return "The status was changed meanwhile";
  }
  return null;
}
