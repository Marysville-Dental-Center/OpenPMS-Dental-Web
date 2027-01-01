// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of one statement: its days, its boxes, and what a save sends.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";

type Statement = Schemas["Statement"];
export type Edit = Partial<
  Pick<
    Statement,
    | "DateSent"
    | "DateRangeFrom"
    | "DateRangeTo"
    | "Mode_"
    | "IsReceipt"
    | "IsInvoice"
    | "IsInvoiceCopy"
    | "HidePayment"
    | "SinglePatient"
    | "Intermingled"
    | "ShowTransSinceBalZero"
    | "IsServiceDateView"
    | "Note"
    | "NoteBold"
    | "IsSent"
  >
>;

/** In the order of the panel. */
export const modes = [
  { value: "Mail", text: "Mail" },
  { value: "InPerson", text: "In Person" },
  { value: "Email", text: "Email" },
  { value: "Electronic", text: "Electronic" },
] as const;

/** Beside the two days. They take away "All transactions since zero or negative balance". */
export const periods = [
  { name: "Today", days: 0 },
  { name: "Last 45 Days", days: 45 },
  { name: "Last 90 Days", days: 90 },
  { name: "All Dates", days: null },
] as const;
export const periodEdit = ({ days }: { days: number | null }, today: Day): Edit => ({
  DateRangeFrom: days === null ? null : addDays(today, -days),
  DateRangeTo: today,
  ShowTransSinceBalZero: false,
});

/** One box takes another away: one patient alone, or the family in one list. */
export function withBox(edit: Edit, name: "SinglePatient" | "Intermingled", isOn: boolean): Edit {
  const other = name === "SinglePatient" ? "Intermingled" : "SinglePatient";
  return { ...edit, [name]: isOn, ...(isOn && { [other]: false }) };
}

export function statementFault({ DateSent }: Edit): string | undefined {
  return DateSent === null || DateSent === "" ? "Please enter a Date." : undefined;
}

/** Only what was changed; nothing when nothing was. */
export function statementUpdate(stored: Statement, edit: Edit): Schemas["StatementUpdate"] | undefined {
  const changed = Object.entries(edit).filter(
    ([name, value]) => value !== undefined && (value || null) !== (stored[name as keyof Statement] || null),
  );
  return changed.length > 0 ? Object.fromEntries(changed) : undefined;
}

/** With "All transactions since zero or negative balance" the API works out the first day, each time the statement is saved. */
export const isSinceBalZero = ({ ShowTransSinceBalZero, IsInvoice }: Statement): boolean =>
  ShowTransSinceBalZero === true && !IsInvoice;
export type Update = Operations["updateStatement"]["Body"];
export function updateBody(now: Statement, update: Update): Update {
  if (!isSinceBalZero(now)) return update;
  const { DateRangeFrom: _, ...rest } = update;
  return { ...rest, IsSinceBalZero: true };
}

/** What has an archived copy shows that, and not what was changed: it has to be made anew. */
export const needsNewDocument = ({ DocNum }: Statement, update: object | undefined): boolean =>
  Boolean(DocNum) && update !== undefined;
export const newDocumentQuestion =
  "Warning. This will immediately delete the archived copy of the statement. Continue anyway?";

/** Takes back a statement that was made and not kept. */
type Deleting = Operations["deleteStatements"]["Body"];
export const takeBackBody = (StatementNum: number): Deleting => ({
  StatementNums: [StatementNum],
  Documents: "Cancelled",
  From: "AccountModule",
});
export const deleteBody = (StatementNum: number): Deleting => ({
  StatementNums: [StatementNum],
  Documents: "WhenPermitted",
  From: "StatementWindow",
});

type Preview = Schemas["StatementEmailPreview"];
type Text = Pick<Preview, "ToAddress" | "Subject" | "BodyText">;

/** Why it can't go from here. */
export function emailFault(
  { IsSenderReady, EmailAddressNum, HtmlType }: Preview,
  { ToAddress }: Text,
): string | undefined {
  if (!IsSenderReady || !EmailAddressNum) return "No e-mail address is set up to send from.";
  // The client would have to turn the practice's own markup into a page, and this one can't yet.
  if (HtmlType === "Html") return "Its text has formatting. Send it from the Windows app for now.";
  return ToAddress.trim() ? undefined : "Please enter an address.";
}

/** The autograph is in the text already, so none is named. */
export const emailBody = (
  { EmailAddressNum, FromAddress, HtmlType, PatNum, AttachmentName }: Preview,
  { ToAddress, Subject, BodyText }: Text,
  DocNum: number,
): Schemas["EmailMessageSend"] => ({
  EmailAddressNum: EmailAddressNum ?? 0,
  FromAddress,
  ToAddress: ToAddress.trim(),
  Subject,
  BodyText,
  HtmlType,
  PatNum,
  Attachments: [{ DisplayedFileName: AttachmentName, DocNum }],
});
