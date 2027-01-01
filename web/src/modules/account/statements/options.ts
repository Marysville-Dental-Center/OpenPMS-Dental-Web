// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of one statement: its days, its boxes, and what a save sends.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";

type Statement = Schemas["Statement"];
export type Edit = Partial<
  Pick<
    Statement,
    | "PatNum"
    | "SuperFamily"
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

/** What a payer's computer gets is always of the whole family, in one list. */
export const modeEdit = (Mode_: Schemas["StatementMode"]): Edit =>
  Mode_ === "Electronic" ? { Mode_, SinglePatient: false, Intermingled: true } : { Mode_ };

/** An invoice that went out says from then on that it is a copy. */
export const sentEdit = (IsSent: boolean, { IsInvoice }: Statement): Edit => ({
  IsSent,
  ...(IsInvoice && { IsInvoiceCopy: IsSent }),
});

/** To the head of the super family, with all of its families. Without it the statement is whose it was. */
export const superEdit = (isOn: boolean, stored: Statement, head: number): Edit =>
  isOn
    ? { PatNum: head, SuperFamily: head, SinglePatient: false, Intermingled: false, IsServiceDateView: false }
    : { PatNum: stored.PatNum ?? null, SuperFamily: stored.SuperFamily ?? null };

type Head = Schemas["StatementEditHead"];
export interface Rules {
  /** It went out: nothing of it can be changed until somebody takes Sent away. */
  isLocked: boolean;
  hasPeriod: boolean;
  hasReceipt: boolean;
  hasIntermingled: boolean;
  /** They are kept nowhere, so of one that went out they would say something wrong. */
  hasLastName: boolean;
  hasTransfers: boolean;
  canBeSingle: boolean;
  canBeIntermingled: boolean;
  hasServiceDateView: boolean;
  /** `fixed`: it shows, and can't be changed. */
  superFamily: "none" | "fixed" | "open";
}
/** What the window of the Windows app shows and allows for this kind of statement (FormStatementOptions). */
export function rulesOf(
  stored: Statement,
  now: Statement,
  {
    guarantor,
    superHead,
    isFresh,
    hasSuperFamilies,
  }: { guarantor: Head | null; superHead: Head | null; isFresh: boolean; hasSuperFamilies: boolean },
): Rules {
  const isLocked = stored.IsSent === true && now.IsSent === true;
  const isInvoice = now.IsInvoice === true;
  const isLimited = now.StatementType === "LimitedStatement";
  const isSuper = Boolean(superHead && now.SuperFamily && now.SuperFamily === superHead.PatNum);
  const isElectronic = now.Mode_ === "Electronic";
  const isOffered = isFresh && !stored.IsSent && guarantor?.HasSuperBilling && guarantor.SuperFamily;
  const isFree = !isLocked && !isElectronic && !isSuper;
  return {
    isLocked,
    hasPeriod: !isInvoice && !isLimited,
    hasReceipt: !isInvoice && !isLimited,
    hasIntermingled: !isInvoice,
    hasLastName: !isLocked,
    hasTransfers: !isLocked && isLimited,
    // An invoice is one patient's, and a limited statement says by its entries whose it is.
    canBeSingle: isFree && !isLimited && !(isInvoice && now.SinglePatient),
    canBeIntermingled: isFree && !(isLimited && now.SinglePatient),
    hasServiceDateView: !isLimited && !now.SuperFamily,
    superFamily:
      isLimited || !hasSuperFamilies ? "none" : isOffered && superHead?.HasSuperBilling && !isLocked ? "open" : "fixed",
  };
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
  csv: number | null = null,
): Schemas["EmailMessageSend"] => ({
  EmailAddressNum: EmailAddressNum ?? 0,
  FromAddress,
  ToAddress: ToAddress.trim(),
  Subject,
  BodyText,
  HtmlType,
  PatNum,
  Attachments: [
    { DisplayedFileName: AttachmentName, DocNum },
    ...(csv === null ? [] : [{ DisplayedFileName: "Statement.csv", DocNum: csv }]),
  ],
});
