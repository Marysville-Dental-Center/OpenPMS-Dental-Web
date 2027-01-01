// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of Outstanding Insurance Claims (FormRpOutstandingIns of the Windows app): its columns as the practice has set them up, how a claim
// was delivered, who can be given one, and the list after a save.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import type { Named, Names } from "./names";
import type { Run } from "./run";
import type { Line } from "./table";

type Table = Run["Tables"][number];

/** What one row says, by the names of the report's columns. */
export type Claim = Readonly<Record<string, unknown>> & { ClaimNum: number; PatNum: number | null };

export function claimOf(table: Pick<Table, "Columns">, { cells }: Pick<Line, "cells">): Claim {
  return Object.fromEntries(table.Columns.map(({ Key }, at) => [Key, cells[at]])) as Claim;
}

// ---- Columns --------------------------------------------------------------------------------------------------------------------------

/** What the practice calls a column, and where the report has it. Heads are ours only where the practice has given none. */
const fields: Readonly<Record<string, { key: string; head: string; width: number; grow?: number }>> = {
  Carrier: { key: "Carrier", head: "Carrier", width: 120, grow: 2 },
  Phone: { key: "CarrierPhone", head: "Phone", width: 84 },
  Type: { key: "ClaimType", head: "Type", width: 52 },
  User: { key: "UserNum", head: "User", width: 58, grow: 1 },
  PatName: { key: "Patient", head: "Patient", width: 94, grow: 2 },
  Clinic: { key: "ClinicNum", head: "Clinic", width: 80 },
  DateService: { key: "DateService", head: "Service", width: 66 },
  DateSent: { key: "DateSent", head: "Sent", width: 66 },
  Delivery: { key: "Delivery", head: "Delivery", width: 66 },
  DateSentOrig: { key: "DateSentOrig", head: "Sent Orig", width: 66 },
  TrackStat: { key: "TrackingDefNum", head: "Track Stat", width: 88, grow: 1 },
  DateStat: { key: "TrackingDate", head: "Date Stat", width: 66 },
  Error: { key: "TrackingErrorDefNum", head: "Error", width: 64, grow: 1 },
  Amount: { key: "Amount", head: "Amount", width: 68 },
  GroupNum: { key: "GroupNum", head: "Group Num", width: 90 },
  GroupName: { key: "GroupName", head: "Group Name", width: 110 },
  SubName: { key: "Subscriber", head: "Subscriber", width: 120 },
  SubDOB: { key: "SubscriberBirthdate", head: "Sub Birthdate", width: 98 },
  SubID: { key: "SubscriberID", head: "Subscriber ID", width: 104 },
  PatDOB: { key: "PatientBirthdate", head: "Pat Birthdate", width: 98 },
};
const usual = Object.keys(fields).slice(0, 14);

const types: Readonly<Record<string, string>> = {
  P: "Pri",
  S: "Sec",
  PreAuth: "Preauth",
  Other: "Other",
  Cap: "Cap",
  Med: "Medical",
};
/** These say "-" where there is nothing. */
const dashed = new Set(["TrackingDefNum", "TrackingErrorDefNum"]);

/** The delivery of a claim that isn't on its way as it should be. */
export interface Delivery {
  text: "Held" | "To mail" | "Failed";
  why?: string | undefined;
}

export interface ColumnsFrom {
  table: Table;
  /** Every column of the report, by its key. */
  all: readonly Column<Line>[];
  setUp: readonly Partial<ListRows["DisplayFields"]>[];
  names: Names;
  withPatNum: boolean;
  deliveryOf: (claim: Claim) => Delivery | undefined;
}

export function claimColumns(from: ColumnsFrom): readonly Column<Line>[] {
  const { table, all, names, withPatNum, deliveryOf } = from;
  const ours = from.setUp
    .filter(({ Category }) => Category === "OutstandingInsReport")
    .toSorted((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0));
  const chosen = ours.length > 0 ? ours : usual.map((InternalName) => ({ InternalName, Description: "" }));
  const byKey = new Map(all.map((column) => [column.id, column]));
  const read = (line: Line) => claimOf(table, line);
  const hidden = new Set(names.lists.Userods.filter((one) => one.IsHidden).map((one) => one.UserNum));
  const textOf: Readonly<Record<string, (claim: Claim) => string>> = {
    // Anything else would be a fault in the claim, which must not look like nothing.
    ClaimType: ({ ClaimType }) => types[String(ClaimType)] ?? "Error",
    UserNum: ({ UserNum }) =>
      UserNum ? `${names.user(Number(UserNum))}${hidden.has(Number(UserNum)) ? " (hidden)" : ""}` : "",
    Patient: ({ PatNum, Patient }) => `${withPatNum ? `${PatNum}-` : ""}${Patient ?? ""}`,
    Delivery: (claim) => deliveryOf(claim)?.text ?? "",
  };
  return chosen.flatMap(({ InternalName = "", Description }, at): Column<Line>[] => {
    const field = fields[InternalName];
    const its = field && byKey.get(field.key);
    if (!field || !(its || field.key === "Delivery")) return [];
    const own = textOf[field.key];
    const said = own ? (line: Line) => own(read(line)) : its?.text;
    const text = dashed.has(field.key) ? (line: Line) => said?.(line) || "-" : said;
    return [
      {
        id: field.key,
        head: Description || field.head,
        width: field.width,
        ...(field.grow && { grow: field.grow }),
        align: its?.align ?? "left",
        text: text ?? (() => ""),
        // Names and words by their words, days and amounts by what they are.
        ...(its?.sortBy && !own && { sortBy: its.sortBy }),
        ...(field.key === "Delivery" && { hint: (line: Line) => deliveryOf(read(line))?.why }),
        ...(field.key === "Patient" && { look: () => ({ isBold: true }) }),
        ...(at === 0
          ? { total: countText(table.Rows.length) }
          : field.key === "Amount" && its?.total !== undefined && { total: its.total }),
      },
    ];
  });
}

export const countText = (count: number): string =>
  `${count.toLocaleString("en-US")} ${count === 1 ? "claim" : "claims"}`;

// ---- Delivery -------------------------------------------------------------------------------------------------------------------------

type Sent = Pick<Schemas["ClearinghouseDelivery"], "ClaimNum" | "FailReason">;
type Mailing = Pick<Schemas["ClearinghouseMailing"], "ClaimNum" | "State">;

/** Held goes before to mail, to mail before failed. `failed`: only where it is the claim's newest delivery. */
export function deliveriesOf(
  held: readonly Sent[],
  failed: readonly Sent[],
  mailings: readonly Mailing[],
): ReadonlyMap<number, Delivery> {
  const all = new Map<number, Delivery>();
  const put = (ClaimNum: number | null | undefined, delivery: Delivery) => ClaimNum && all.set(ClaimNum, delivery);
  for (const { ClaimNum, FailReason } of failed) put(ClaimNum, { text: "Failed", why: FailReason ?? undefined });
  for (const { ClaimNum, State } of mailings)
    if (State === "Waiting" || State === "Printed") put(ClaimNum, { text: "To mail" });
  for (const { ClaimNum } of held) put(ClaimNum, { text: "Held" });
  return all;
}

// ---- Who can be given a claim ---------------------------------------------------------------------------------------------------------

/** Only those with the permission to change a sent claim, as in the old window. */
export function usersFor(
  users: readonly Named[],
  rights: readonly Partial<ListRows["GroupPermissions"]>[],
  groups: readonly Partial<ListRows["UserGroupAttaches"]>[],
): readonly Named[] {
  const mayIn = new Set(rights.filter((one) => one.PermType === "ClaimSentEdit").map((one) => one.UserGroupNum));
  const may = new Set(groups.filter((one) => mayIn.has(one.UserGroupNum ?? null)).map((one) => one.UserNum));
  return users.filter(({ number }) => may.has(number));
}

// ---- The choices in the row above -----------------------------------------------------------------------------------------------------

/** So many days ago. */
export const ageOf = (day: string | null | undefined, today: string): number | undefined =>
  day ? Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000) || undefined : undefined;

/** "10/20", and "10/20/26" of another year: the list has four days in each row. Files and paper have them whole. */
export function briefDay(text: string, today: string): string {
  const found = /^(\d+\/\d+)\/(\d\d)(\d\d)$/.exec(text);
  if (!found) return text;
  return found[2] + (found[3] ?? "") === today.slice(0, 4) ? (found[1] ?? text) : `${found[1]}/${found[3]}`;
}

// ---- One claim beside the list --------------------------------------------------------------------------------------------------------

export function factsOf(claim: Claim): readonly { title: string; facts: readonly { name: string; value: string }[] }[] {
  const text = (key: string) => String(claim[key] ?? "");
  const day = (key: string) => (claim[key] ? shortDate(text(key)) : "");
  return [
    {
      title: "Carrier/Plan Info",
      facts: [
        { name: "Carrier", value: text("Carrier") },
        { name: "Phone", value: text("CarrierPhone") },
        { name: "Group Name", value: text("GroupName") },
        { name: "Group Number", value: text("GroupNum") },
      ],
    },
    {
      title: "Patient/Subscriber Info",
      facts: [
        { name: "Patient Birthdate", value: day("PatientBirthdate") },
        { name: "Subscriber", value: text("Subscriber") },
        { name: "Subscriber ID", value: text("SubscriberID") },
        { name: "Subscriber Birthdate", value: day("SubscriberBirthdate") },
      ],
    },
  ];
}

// ---- After a save ---------------------------------------------------------------------------------------------------------------------

/** With more patients than this the whole report is run again. */
export const mostPatients = 50;

const cents = (rows: readonly (readonly unknown[])[], at: number): number =>
  rows.reduce((sum, row) => sum + Math.round(Number(row[at] ?? 0) * 100), 0) / 100;

/**
 * The list after claims of these patients were saved: each stays in its place with what it says now, and goes when it isn't outstanding any
 * more. One that is new stands where the report would have it, by carrier and day of service.
 */
export function putIn(run: Run, part: Run, patients: ReadonlySet<number>): Run {
  const [table] = run.Tables;
  const [news] = part.Tables;
  const isSame =
    table && news && table.Columns.map(({ Key }) => Key).join() === news.Columns.map(({ Key }) => Key).join();
  if (!table || !news || !isSame) return part;
  const at = (key: string) => table.Columns.findIndex(({ Key }) => Key === key);
  const [claim, patient, carrier, day, amount] = [
    at("ClaimNum"),
    at("PatNum"),
    at("Carrier"),
    at("DateService"),
    at("Amount"),
  ];
  const left = new Map(news.Rows.map((row) => [row[claim], row]));
  const Rows = table.Rows.flatMap((row) => {
    if (!patients.has(Number(row[patient]))) return [row];
    const now = left.get(row[claim]);
    left.delete(row[claim]);
    return now ? [now] : [];
  });
  const place = (row: readonly unknown[]) => [row[carrier], row[day]].map((one) => String(one ?? "").toLowerCase());
  for (const row of left.values()) {
    const [name = "", date = ""] = place(row);
    const before = Rows.findIndex((one) => {
      const [itsName = "", itsDate = ""] = place(one);
      return itsName > name || (itsName === name && itsDate > date);
    });
    Rows.splice(before < 0 ? Rows.length : before, 0, row);
  }
  const Sums = { ...table.Sums, Amount: cents(Rows, amount) };
  return { ...run, Tables: [{ ...table, Rows, Count: Rows.length, Sums }] };
}
