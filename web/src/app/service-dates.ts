// SPDX-License-Identifier: AGPL-3.0-or-later
// An account by date of service: each day with its procedures, what was paid on them, and the day's total. Account shows it in place of its ledger
// (docs/pages/account.md, 1.7), and the Service Date View Window beside it. Which rows there are, their order and every amount are the API's.
// Here they get words.
import type { Schemas } from "../api/types";
import { type Day, shortDate } from "../ui/dates";
import type { Column } from "../ui/grid/arrange";
import type { RowLook } from "../ui/grid/Grid";
import { type Cents, showMoney, toCents } from "../ui/money";
import type { Numbering } from "../ui/tooth-chart/teeth";
import type { ListRows } from "./lists";
import { toothShown } from "./teeth";

export type ServiceItem = Schemas["AccountModuleServiceDateView"]["Items"][number];

export interface ServiceRow {
  key: string;
  /** Nothing in the heading above what is attached to no procedure, which the answer doesn't have. */
  item: ServiceItem | null;
  /** The day of service; blank in what stands for the whole account. */
  day: string;
  /** The day is settled or was closed by hand, and only its total shows. */
  isFolded?: boolean;
}

const ofOneDay = (item: ServiceItem) => item.RowType !== "OverallTotal" && item.RowType !== "BalanceForward";
/** A record, and no total or heading. */
export const isTransaction = ({ RowType }: ServiceItem) =>
  RowType === "Procedure" || RowType === "Attached" || RowType === "Unattached";

/** With the heading "Unallocated Trans" where the first row without a procedure follows another. */
export function serviceRows(items: readonly ServiceItem[]): readonly ServiceRow[] {
  const count = new Map<string, number>();
  let wasUnattached = false;
  return items.flatMap((item): ServiceRow[] => {
    const day = ofOneDay(item) ? (item.ServiceDate ?? "") : "";
    const record = [item.RowType, item.Type, item.PrimaryKey, day].map((one) => one ?? "").join(" ");
    const before = count.get(record) ?? 0;
    count.set(record, before + 1);
    const row = { key: before ? `${record} +${before}` : record, item, day };
    const isUnattached = item.RowType === "Unattached";
    const isFirst = isUnattached && !wasUnattached;
    wasUnattached = isUnattached;
    return isFirst ? [{ key: `Unallocated ${day}`, item: null, day }, row] : [row];
  });
}

export type ServiceField = Pick<
  ListRows["DisplayFields"],
  "InternalName" | "Description" | "DescriptionOverride" | "ColumnWidth"
>;

/** What the columns need of the practice's lists. */
export interface ServiceLists {
  numbering: Numbering;
  hasClinics: boolean;
  fields: (category: "AccountModuleServiceDateView") => readonly ServiceField[];
  provider: (ProvNum: number) => string;
  clinic: (ClinicNum: number) => { Abbr: string } | undefined;
}

/** What shows where the practice has no list of its own. */
export const usualServiceFields: readonly ServiceField[] = [
  "Service Date",
  "Trans Date",
  "Patient",
  "Reference",
  "Charge",
  "Production",
  "Prov",
  "InsBal",
  "AcctBal",
].map((InternalName) => ({
  InternalName,
  Description: "",
  DescriptionOverride: "",
  ColumnWidth: InternalName === "Patient" ? 90 : 0,
}));

/** What an everyday value needs here. A practice's narrower widths are made for the letters of the Windows app. */
const least = new Map([
  // With the button of its day.
  ["Service Date", 112],
  ["Trans Date", 84],
  ...["Prov", "Clinic"].map((name) => [name, 56] as const),
  ...["Charge", "Production", "InsBal", "AcctBal"].map((name) => [name, 62] as const),
]);
/** The reference gets all room that is left, so this is only the least. */
const widthOf = ({ InternalName, ColumnWidth }: ServiceField): number =>
  InternalName === "Reference" ? 120 : Math.max(ColumnWidth || 60, least.get(InternalName) ?? 0);
const headOf = (one: ServiceField): string =>
  one.DescriptionOverride?.trim() || one.Description?.trim() || one.InternalName;

const cents = (dollars: number | null | undefined): Cents => toCents(dollars ?? 0);
/** 1234.50 */
const plain = (of: Cents): string => showMoney(of).replaceAll(",", "");
/** A day before 1880 stands for none. */
const date = (day: Day | null | undefined): string => (day && day >= "1880" ? shortDate(day) : "");

function reference(row: ServiceRow, lists: ServiceLists, isFamily: boolean): string {
  const { item } = row;
  switch (item?.RowType) {
    case undefined:
      return "Unallocated Trans";
    case "DayTotal":
      return "Total for Date";
    case "OverallTotal":
      return isFamily ? "Family Total:" : "Patient Total:";
    case "BalanceForward":
      return "Balance Forward";
  }
  const text = item?.Description ?? "";
  if (text === "PayPlan Credit") return "PayPlan Production";
  if (item?.RowType !== "Procedure" || lists.numbering === "universal") return text;
  return text.replace(/#([^-]+)-/, (_, tooth: string) => `#${toothShown(tooth, lists.numbering)}-`);
}

/** The columns that the practice has chosen for this view. `hasDetails`: what is still open stands at each procedure too. */
export function serviceColumns({
  lists,
  people,
  isFamily,
  hasDetails,
}: {
  lists: ServiceLists;
  people: ReadonlyMap<number, { FName?: string }>;
  isFamily: boolean;
  hasDetails: boolean;
}): readonly Column<ServiceRow>[] {
  const ofTransaction =
    (text: (item: ServiceItem) => string) =>
    ({ item }: ServiceRow): string =>
      item && isTransaction(item) ? text(item) : "";
  const amount = (of: "Charge" | "Credit") => ({
    align: "right" as const,
    text: ({ item }: ServiceRow) => (item && item.RowType !== "BalanceForward" ? plain(cents(item[of])) : ""),
  });
  const open = (of: "InsBal" | "AcctBal") => ({
    align: "right" as const,
    text: ({ item }: ServiceRow) => {
      const shows = item && (!isTransaction(item) || (hasDetails && item.RowType === "Procedure"));
      return shows ? plain(cents(item[of])) : "";
    },
  });
  const hasDay = ({ item }: ServiceRow) => !item || item.RowType === "Procedure" || item.RowType === "DayTotal";
  const cells: Readonly<Record<string, Pick<Column<ServiceRow>, "text"> & Partial<Column<ServiceRow>>>> = {
    "Service Date": { text: (row) => (hasDay(row) ? date(row.day) : "") },
    "Trans Date": { text: ofTransaction((item) => (item.RowType === "Procedure" ? "" : date(item.TransDate))) },
    Patient: { text: ofTransaction((item) => people.get(item.PatNum ?? 0)?.FName ?? "") },
    Reference: { text: (row) => reference(row, lists, isFamily), isWrapped: true, grow: 1 },
    Charge: amount("Charge"),
    Production: amount("Credit"),
    Prov: { text: ofTransaction((item) => lists.provider(item.ProvNum ?? 0)) },
    InsBal: open("InsBal"),
    AcctBal: open("AcctBal"),
    Clinic: { text: ofTransaction((item) => lists.clinic(item.ClinicNum ?? 0)?.Abbr ?? "") },
  };
  return lists
    .fields("AccountModuleServiceDateView")
    .filter((field) => lists.hasClinics || field.InternalName !== "Clinic")
    .map((field) => ({
      id: field.InternalName,
      head: headOf(field),
      width: widthOf(field),
      text: () => "",
      ...cells[field.InternalName],
    }));
}

/** Totals stand out, and a line closes each day. */
export const serviceLook = ({ item }: ServiceRow): RowLook => ({
  isBold: item?.RowType === "DayTotal" || item?.RowType === "OverallTotal",
  isLast: item?.RowType === "DayTotal",
});

/** Only a transaction is a record that one can choose and open. */
export const isNoTransaction = ({ item }: ServiceRow): boolean => !item || !isTransaction(item);
/** What was paid on a procedure, or changed its price, stands a little to the right below it. */
export const isBelowProcedure = ({ item }: ServiceRow): boolean => item?.RowType === "Attached";
