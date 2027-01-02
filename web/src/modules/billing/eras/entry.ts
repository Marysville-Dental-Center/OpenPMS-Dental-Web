// SPDX-License-Identifier: AGPL-3.0-or-later
// What the payer pays on one claim, as it is entered on the account: the rows that the API proposes, what staff type in them, and the sums that
// have to be the payer's.
import type { Operations, Schemas } from "../../../api/types";
import type { InsideInputs } from "../../../app/Inside";
import type { Day } from "../../../ui/dates";
import { type Cents, readMoney, showMoney, toCents, toDollars } from "../../../ui/money";
import { centsOf, sumOf } from "./amounts";
import { type EraClaim, togetherWith } from "./era";

export type Preview = Schemas["EraClaimPreview"];
type Proposed = Preview["Rows"][number];
type Body = Operations["receiveEraClaim"]["Body"];
type SplitBody = Operations["splitEraClaim"]["Body"];
type Entry = NonNullable<Schemas["ClaimPaymentEntry"]["Procedures"]>[number];

/** The columns with an amount that can be typed. */
export type AmountColumn = "deduct" | "allowed" | "insPay" | "writeOff";
export const amountColumns: readonly AmountColumn[] = ["deduct", "allowed", "insPay", "writeOff"];

/** What has no column here, and can be changed in Edit Claim Procedure. */
const beside = [
  "ProvNum",
  "DateCP",
  "CodeSent",
  "FeeBilled",
  "DedEstOverride",
  "PaidOtherInsOverride",
  "InsEstTotalOverride",
  "WriteOffEstOverride",
] as const;
type Beside = Pick<Entry, (typeof beside)[number]>;

export interface Row {
  of: Proposed;
  /** Changed in Edit Claim Procedure, and what it was before the first change. */
  more: Beside;
  was: Beside;
  /** As they stand in the fields. */
  deduct: string;
  allowed: string;
  insPay: string;
  writeOff: string;
  /** The side of the payment that has no column: for a preauthorization what is paid, for a payment what was expected. */
  other: Cents;
  tracking: number;
  remarks: string;
  split: boolean;
}

/** What can't be known without the preview. */
export interface Window {
  preview: Preview;
  /** The claim of the ERA with the other parts that the payer made of ours. */
  claims: readonly EraClaim[];
  isSplit: boolean;
}
export const windowOf = (preview: Preview, all: readonly EraClaim[], claim: EraClaim): Window => ({
  preview,
  claims: togetherWith(all, claim),
  isSplit: claim.SplitWith.length > 0,
});

/** In dollars, as the API has it. */
export const feeOf = ({ of, more }: Row): number => more.FeeBilled ?? of.FeeBilled ?? 0;
export const providerOf = ({ of, more }: Row): number => more.ProvNum ?? of.ProvNum ?? 0;
/** The procedure's day; a total payment has that of the payment. */
export const dayOf = (row: Row): string | null => (isTotal(row) ? row.more.DateCP : undefined) ?? row.of.Date ?? null;

/** Only what is missing of a payment that stood on the claim before the ERA came. Then the rows are less than what the payer wrote. */
export const isRest = ({ EnteredAs }: Pick<Preview, "EnteredAs">): boolean => EnteredAs === "SamePayment";

/** What stood there for the procedure of a row; its amounts leave that out. */
export function thereBefore({ of: { TypedBefore } }: Row): string {
  if (!TypedBefore) return "";
  const { InsPayAmt, DedApplied, WriteOff } = TypedBefore;
  return [
    showMoney(toCents(InsPayAmt)),
    ...(DedApplied === 0 ? [] : [`deductible ${showMoney(toCents(DedApplied))}`]),
    ...(WriteOff === 0 ? [] : [`write-off ${showMoney(toCents(WriteOff))}`]),
  ].join(", ");
}

export const keyOf = ({ of: { ClaimProcNum, RowKey } }: Row): string => (ClaimProcNum > 0 ? `${ClaimProcNum}` : RowKey);
export const isPreauth = ({ of: { Status } }: Row): boolean => Status === "Preauth";
export const isTotal = ({ of: { ProcNum } }: Row): boolean => ProcNum === 0;

const memberOf = (
  row: Proposed,
  column: AmountColumn,
): "DedApplied" | "AllowedOverride" | "InsPayEst" | "InsPayAmt" | "WriteOff" =>
  column === "deduct"
    ? "DedApplied"
    : column === "allowed"
      ? "AllowedOverride"
      : column === "writeOff"
        ? "WriteOff"
        : row.Status === "Preauth"
          ? "InsPayEst"
          : "InsPayAmt";

/** An amount that can't be read leaves its field empty, for staff to fill. */
function proposedText(row: Proposed, column: AmountColumn): string {
  const member = memberOf(row, column);
  const value = row[member];
  if (value === null || value === undefined) return column === "allowed" ? "" : showMoney(0);
  return value === 0 && row.UnknownAmounts?.includes(member) ? "" : showMoney(toCents(value));
}

/** With the box for write-offs off they count as none. */
export const writeOffsAtFirst = ({ CanLeaveOutWriteOffs, IncludeWriteOffs }: Preview): boolean =>
  !CanLeaveOutWriteOffs || IncludeWriteOffs !== false;

export const rowsOf = (preview: Preview): Row[] =>
  preview.Rows.map((of) => ({
    of,
    more: {},
    was: {},
    deduct: proposedText(of, "deduct"),
    allowed: proposedText(of, "allowed"),
    insPay: proposedText(of, "insPay"),
    writeOff: writeOffsAtFirst(preview) ? proposedText(of, "writeOff") : showMoney(0),
    other: toCents((of.Status === "Preauth" ? of.InsPayAmt : of.InsPayEst) ?? 0),
    tracking: of.ClaimPaymentTracking ?? 0,
    remarks: of.Remarks ?? "",
    split: false,
  }));

/** Turned on, the payer's write-offs stand there again; turned off, none. */
export const withWriteOffs = (rows: readonly Row[], isOn: boolean): Row[] =>
  rows.map((row) => ({ ...row, writeOff: isOn ? proposedText(row.of, "writeOff") : showMoney(0) }));

const mayEdit = ({ Rows }: Preview): boolean => Rows.every(({ MayEditWriteOff }) => MayEditWriteOff === true);
export const writeOffsLeftOut = "WriteOffs cannot be edited when Include Writeoffs checkbox is not checked.";
/** Why write-offs can't be typed, or null. */
export const writeOffsOff = (preview: Preview, areIncluded: boolean): string | null =>
  !mayEdit(preview)
    ? "Not authorized for Insurance Write-off Edit on every procedure of this payment."
    : areIncluded
      ? null
      : writeOffsLeftOut;

const statusWords: Partial<Record<Proposed["Status"], string>> = {
  Received: "Recd",
  Preauth: "PreA",
  Supplemental: "Supp",
  CapClaim: "Cap",
};
export const statusText = ({ of: { Status } }: Row): string => statusWords[Status] ?? "";

/** A new payment of a claim that the payer split, among all procedures of the claim. */
export const isMarked = ({ of }: Row, { isSplit }: Window): boolean =>
  isSplit && !!of.IsNew && (of.Status === "Received" || of.Status === "Supplemental");

/** Where typing begins: the allowed amount only where the plan has a fee schedule for it. */
export function startOf(rows: readonly Row[], window: Window): { row: number; column: AmountColumn } | null {
  if (rows.length === 0) return null;
  const marked = rows.findIndex((row) => isMarked(row, window));
  return { row: Math.max(marked, 0), column: window.preview.HasAllowedFeeSched ? "allowed" : "insPay" };
}

/** The payer's procedures that stand in this row. */
export const linesIn = ({ of }: Row): readonly { ClpSegmentIndex: number; SegmentIndex: number }[] =>
  of.EraProcedures ?? [];

const typed = (text: string): Cents | null => readMoney(text).value;
const isMissing = (row: Row, column: AmountColumn): boolean =>
  row[column].trim() === "" && !!row.of.UnknownAmounts?.includes(memberOf(row.of, column));

export interface Totals {
  fee: Cents;
  deduct: Cents | null;
  allowed: Cents | null;
  insPay: Cents | null;
  writeOff: Cents | null;
}

/** What the payer's message has for them. Null: it can't be read. A further payment has no fee. */
export function eraTotals({ preview, claims }: Window): Record<"fee" | "deduct" | "allowed" | "insPay", Cents | null> {
  const isPre = claims.some(({ IsPreauth }) => IsPreauth);
  return {
    fee: preview.IsSupplemental ? 0 : sumOf(claims, "Fee"),
    deduct: sumOf(claims, "Deductible"),
    allowed: sumOf(claims, "Allowed"),
    insPay: sumOf(claims, isPre ? "PreauthEstimate" : "Paid"),
  };
}

/** While an amount that can't be read is still missing in its field, the sum is not known, unless it is the payer's already. */
function totalOf(rows: readonly Row[], column: AmountColumn, theirs: Cents | null): Cents | null {
  const sum = rows.reduce((all, row) => all + (typed(row[column]) ?? 0), 0);
  return rows.some((row) => isMissing(row, column)) && sum !== theirs ? null : sum;
}

export function totalsOf(rows: readonly Row[], window: Window): Totals {
  const theirs = eraTotals(window);
  return {
    fee: rows.reduce((all, row) => all + toCents(feeOf(row)), 0),
    deduct: totalOf(rows, "deduct", theirs.deduct),
    allowed: totalOf(rows, "allowed", theirs.allowed),
    insPay: totalOf(rows, "insPay", theirs.insPay),
    writeOff: totalOf(rows, "writeOff", null),
  };
}

/**
 * Which sums aren't the payer's. Of a claim that the payer split, only the new payments count. Where only the rest of a payment is entered, they are
 * held against what the API proposed as the rest. The API asks the same question at the save.
 */
export function unequalOf(rows: readonly Row[], window: Window): ("fee" | "deduct" | "allowed" | "insPay")[] {
  if (isRest(window.preview)) {
    const now = totalsOf(rows, window);
    const proposed = totalsOf(rowsOf(window.preview), window);
    return (["deduct", "allowed", "insPay"] as const).filter(
      (name) => now[name] === null || now[name] !== proposed[name],
    );
  }
  const status = window.preview.IsSupplemental ? "Supplemental" : "Received";
  const counted = window.isSplit ? rows.filter(({ of }) => of.IsNew && of.Status === status) : rows;
  const ours = totalsOf(counted, window);
  const theirs = eraTotals(window);
  return (["fee", "deduct", "allowed", "insPay"] as const).filter(
    (name) => ours[name] === null || ours[name] !== theirs[name],
  );
}

const reasons: Record<Schemas["EraLineWithoutRow"]["Reason"], string> = {
  Received: "its procedure is received already",
  OnSplitOffClaim: "its procedure is on a claim that was split off",
  Unclear: "it fits a procedure of this claim and one on a claim that was split off",
  NoProcedure: "no procedure of this claim fits it",
};
const most = 3;
const mostUnread = 4;

function lineText(line: Schemas["EraLineWithoutRow"]): string {
  const fee = centsOf(line, "Fee");
  const paid = centsOf(line, "Paid");
  const reason = reasons[line.Reason];
  return [
    `Not in a procedure's row: ${line.CodeBilled}, ${fee === null ? "" : `fee ${showMoney(fee)}, `}paid ${paid === null ? "?" : showMoney(paid)}.`,
    ...(reason ? [`Reason: ${reason}.`] : []),
  ].join(" ");
}

function unreadWords({ Unreadable = [] }: Preview): string[] {
  const words = [...new Set(Unreadable.filter(({ Leaves }) => Leaves !== "Nothing").map(({ Words }) => Words))];
  return words.length <= mostUnread
    ? words
    : [...words.slice(0, mostUnread - 1), `And ${words.length - mostUnread + 1} more.`];
}

/** What the rows put on the claim as they stand. A row that was paid before counts with what this payment adds. */
export const addedBy = (rows: readonly Row[]): Cents =>
  rows.reduce(
    (all, row) =>
      all + (typed(row.insPay) ?? 0) - (row.of.Status === "NotReceived" ? 0 : toCents(row.of.Stored?.InsPayAmt ?? 0)),
    0,
  );

/** What stands above the rows when something of the ERA is in none of them, or can't be read. Nothing when every line has its row. */
export function notice(rows: readonly Row[], window: Window): string[] {
  const { preview, claims } = window;
  const lines = preview.WithoutRow ?? [];
  const unread = unreadWords(preview);
  if (lines.length === 0 && unread.length === 0) return [];
  const inTotal = addedBy(rows.filter(isTotal));
  const entered = addedBy(rows);
  const paid = sumOf(claims, "Paid");
  const missing = paid === null ? 0 : paid - entered;
  const begin = paid === null ? "" : `The ERA paid ${showMoney(paid)} on the claim. `;
  const totals = totalsOf(rows, window);
  const sumsText = (): string =>
    [
      `${begin}Entered below from this ERA: ${showMoney(entered)}${inTotal ? `, of it ${showMoney(inTotal)} in the Total Payment row` : ""}.`,
      ...(missing > 0 ? [`${showMoney(missing)} of this ERA is not entered yet: check where it belongs.`] : []),
      ...(missing < 0 ? [`The rows have ${showMoney(-missing)} more than the ERA paid.`] : []),
    ].join(" ");
  return [
    ...unread,
    ...lines.slice(0, most).map(lineText),
    ...(lines.length > most
      ? [`And ${lines.length - most} more, marked in the list of the ERA's procedures above.`]
      : []),
    // What stood there before is in no row here, so the rows and the payer's sum can't be held against each other.
    ...(isRest(preview) ? [] : [sumsText()]),
    ...(amountColumns.some((column) => totals[column] === null)
      ? ["A total stays empty until the amount that can't be read is entered in its column."]
      : []),
  ];
}

const begins: Record<AmountColumn, string> = {
  deduct: "Deductible not valid: ",
  allowed: "Allowed amt not valid: ",
  insPay: "Ins Pay not valid: ",
  writeOff: "Writeoff not valid: ",
};
export interface Fault {
  key: string;
  column: AmountColumn | "remarks";
  text: string;
}

/** The first thing that can't be saved as it is typed. Only a payment taken back has write-offs below zero. */
export function faultOf(rows: readonly Row[], { claims }: Window, longestRemark: number): Fault | null {
  const isReversal = claims.some(({ IsReversal }) => IsReversal);
  for (const row of rows) {
    const key = keyOf(row);
    for (const column of amountColumns) {
      const { value, fault } = readMoney(row[column]);
      if (fault) return { key, column, text: begins[column] + row[column] };
      if (column === "writeOff" && (value ?? 0) < 0 && !isReversal)
        return { key, column, text: `Writeoff cannot be negative: ${row[column]}` };
    }
    if (row.remarks.length > longestRemark)
      return {
        key,
        column: "remarks",
        text: `Remarks can have ${longestRemark} characters. These have ${row.remarks.length}.`,
      };
  }
  return null;
}

/** Deductible: all of it goes on the chosen row, and the payments change with it. */
export function withDeductibleOn(rows: readonly Row[], key: string | null): { rows: Row[] } | { refused: string } {
  if (key === null || !rows.some((row) => keyOf(row) === key))
    return { refused: "Please select one payment line. Then click this button to assign the deductible to that line." };
  const has = (row: Row): Cents => Math.max(typed(row.deduct) ?? 0, 0);
  const all = rows.reduce((sum, row) => sum + has(row), 0);
  if (all === 0)
    return {
      refused: "There does not seem to be a deductible to apply. You can still type a deductible in a payment line.",
    };
  return {
    rows: rows.map((row) => {
      const gets = keyOf(row) === key ? all : 0;
      const change = has(row) - gets;
      if (change === 0 && gets === 0) return row;
      return {
        ...row,
        deduct: showMoney(gets),
        insPay: showMoney((typed(row.insPay) ?? 0) + change),
        other: row.other + change,
      };
    }),
  };
}

// ---- Edit Claim Procedure on a row ------------------------------------------------------------------------------------------------------

/** What the payer's -1 is: nobody allowed an amount. */
const none = -1;
type Given = InsideInputs["claim-procedure-of-payment"];

/**
 * The row as it stands here, as that form takes it. What is entered with this payment is paid and entered today; of a claim that the payer
 * split the other procedures stand beside it, and keep their own days and plan.
 */
export function toEdit(row: Row, { preview, isSplit }: Window, today: Day): Given["row"] {
  const { ClaimProcNum, ProcNum, Status, CodeSent, FeeBilled, ProvNum, ClaimAdjReasonCodes } = row.of;
  const pay = toDollars(typed(row.insPay) ?? 0);
  const other = toDollars(row.other);
  const allowed = typed(row.allowed);
  const isEntered = !isSplit || row.of.IsNew === true;
  return {
    ClaimProcNum,
    ProcNum,
    Status,
    ...(isEntered && { DateCP: today, DateEntry: today }),
    // A further payment stays on the plan of the one that it follows.
    ...(isEntered && Status === "Received" && { PayPlanNum: preview.InsPayPlanNum ?? 0 }),
    ...(CodeSent !== undefined && { CodeSent }),
    ...(FeeBilled !== undefined && { FeeBilled }),
    ...(ProvNum && { ProvNum }),
    ...(ClaimAdjReasonCodes && { ClaimAdjReasonCodes }),
    ...row.more,
    DedApplied: toDollars(typed(row.deduct) ?? 0),
    AllowedOverride: allowed === null ? none : toDollars(allowed),
    InsPayAmt: isPreauth(row) ? other : pay,
    InsPayEst: isPreauth(row) ? pay : other,
    WriteOff: toDollars(typed(row.writeOff) ?? 0),
    ClaimPaymentTracking: row.tracking,
    Remarks: row.remarks,
  } as Given["row"];
}

/** What came back stands in the row. The overrides of the estimate change none of its amounts but the allowed one, as in the Windows app. */
export function edited(row: Row, ...[changes, before]: Parameters<Given["onBack"]>): Row {
  const has = (name: string) => name in changes;
  const only = (of: typeof changes) =>
    Object.fromEntries(beside.filter((name) => has(name)).map((name) => [name, of[name]])) as Beside;
  // Somebody typed it, so 0 is an amount, also where the payer's can't be read.
  const textOf = (column: AmountColumn): string => {
    const value = changes[memberOf(row.of, column)];
    return value === undefined || value === null || (column === "allowed" && value === none)
      ? ""
      : showMoney(toCents(value));
  };
  const texts = amountColumns
    .filter((column) => has(memberOf(row.of, column)))
    .map((column) => [column, textOf(column)]);
  const other = isPreauth(row) ? changes.InsPayAmt : changes.InsPayEst;
  return {
    ...row,
    ...Object.fromEntries(texts),
    more: { ...row.more, ...only(changes) },
    was: { ...only(before), ...row.was },
    ...(other !== undefined && { other: toCents(other) }),
    ...(changes.Remarks !== undefined && { remarks: changes.Remarks }),
    ...(has("ClaimPaymentTracking") && { tracking: changes.ClaimPaymentTracking ?? 0 }),
  };
}

/** Only what the payment itself makes can leave it. */
export const without = (rows: readonly Row[], key: string): Row[] => rows.filter((row) => keyOf(row) !== key);

export const writeOffQuestion = "Write off unpaid amount on each procedure?";

/** Write-off: what the payer leaves open of each procedure's fee. */
export const withUnpaidWrittenOff = (rows: readonly Row[]): Row[] =>
  rows.map((row) => {
    if (isTotal(row)) return row;
    const paid = isPreauth(row) ? row.other : (typed(row.insPay) ?? 0);
    const unpaid = toCents(row.of.ProcFee ?? 0) - (typed(row.deduct) ?? 0) - paid;
    return unpaid > 0 ? { ...row, writeOff: showMoney(unpaid) } : row;
  });

/** Why the chosen procedures can't go on a claim of their own, or null. */
export function splitOff(rows: readonly Row[]): string | null {
  const chosen = rows.filter(({ split }) => split);
  if (chosen.length === 0) return "Please use the Split column to select at least one procedure.";
  if (chosen.some((row) => !isTotal(row) && (isPreauth(row) ? row.other : (typed(row.insPay) ?? 0)) !== 0))
    return "All selected procedures must have zero insurance payment amounts.";
  if (chosen.some(isTotal)) return "Only procedures can be selected. No total payments allowed.";
  return chosen.length === rows.length ? "At least one procedure must remain on this claim after splitting." : null;
}

/** Why the payment can't be saved while a procedure waits for the split, or null: its 0.00 would be entered as what the payer paid. */
export const stillMarked = (rows: readonly Row[]): string | null =>
  rows.some(({ split }) => split)
    ? "A procedure is marked in the Split column, and it was not split off. Put it on a claim of its own, or take the mark away: then its payment stands there again."
    : null;

/**
 * Not split after all: what was set to 0 for it stands there again. `before`: the rows when the splitting began; `proposed`: as the payer has them, for a
 * marked one whose payment was 0 by then.
 */
export const notSplit = (rows: readonly Row[], before: readonly Row[], proposed: readonly Row[]): Row[] =>
  rows.map((row) => {
    const isNone = (one: Row | undefined, column: AmountColumn) => !one || !typed(one[column]);
    const of = (some: readonly Row[]) => some.find((one) => keyOf(one) === keyOf(row));
    const was = of(before);
    const back = { ...row, split: false };
    for (const column of amountColumns)
      if (isNone(row, column) && was && !isNone(was, column)) back[column] = was[column];
    const payers = of(proposed);
    if (row.split && payers && isNone(back, "insPay") && !isNone(payers, "insPay")) back.insPay = payers.insPay;
    return back;
  });

/** They are gone from this claim; what is typed in the others stays. */
export const afterSplit = (rows: readonly Row[]): Row[] => rows.filter(({ split }) => !split);

/** The API set the chosen ones back to what the claim is, and split nothing. */
export const backToPreauth = (rows: readonly Row[]): Row[] =>
  rows.map((row) => (row.split ? { ...row, of: { ...row.of, Status: "Preauth" } } : row));

const nameOf = ({ of: { ClaimProcNum, RowKey } }: Row): { ClaimProcNum: number; RowKey?: string } =>
  ClaimProcNum > 0 ? { ClaimProcNum } : { ClaimProcNum, RowKey };

function entryOf(row: Row): Entry {
  // The window has no column for the status: the server gives it, and refuses a payment that names one (`not_for_era`).
  const { ClaimPaymentTracking, InsPayEst } = row.of;
  const typedPay = typed(row.insPay) ?? 0;
  const paid = isPreauth(row) ? row.other : typedPay;
  const expected = isPreauth(row) ? typedPay : row.other;
  const allowed = typed(row.allowed);
  return {
    ...nameOf(row),
    InsPayAmt: toDollars(paid),
    ...((isPreauth(row) || expected !== toCents(InsPayEst ?? 0)) && { InsPayEst: toDollars(expected) }),
    DedApplied: toDollars(typed(row.deduct) ?? 0),
    AllowedOverride: allowed === null ? null : toDollars(allowed),
    WriteOff: toDollars(typed(row.writeOff) ?? 0),
    Remarks: row.remarks,
    ...Object.fromEntries(
      beside.filter((name) => row.more[name] !== row.was[name]).map((name) => [name, row.more[name]]),
    ),
    ...(row.tracking !== (ClaimPaymentTracking ?? 0) && { ClaimPaymentTracking: row.tracking }),
  };
}

const paymentOf = (rows: readonly Row[], preview: Preview, answers: Record<string, string>) => ({
  Mode: preview.IsSupplemental || isRest(preview) ? ("Supplemental" as const) : ("ByProcedure" as const),
  Procedures: rows.map(entryOf),
  ...(Object.keys(answers).length > 0 && { Answers: answers }),
});

export const receiveBody = (
  rows: readonly Row[],
  { preview }: Window,
  which: { ClpSegmentIndex: number; ClaimNum: number },
  includeWriteOffs: boolean,
  answers: Record<string, string> = {},
): Body => ({
  ...which,
  Payment: paymentOf(rows, preview, answers),
  ...(preview.InsPayPlanNum && { InsPayPlanNum: preview.InsPayPlanNum }),
  IncludeWriteOffPercCoPay: includeWriteOffs,
});

export const splitBody = (
  rows: readonly Row[],
  { preview }: Window,
  which: { ClpSegmentIndex: number; ClaimNum: number },
  answers: Record<string, string> = {},
): SplitBody => ({
  ...which,
  Split: rows.filter(({ split }) => split).map(nameOf),
  Payment: paymentOf(rows, preview, {}),
  ...(Object.keys(answers).length > 0 && { Answers: answers }),
});
