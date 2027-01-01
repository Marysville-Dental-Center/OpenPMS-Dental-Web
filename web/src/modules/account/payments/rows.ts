// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of what is owed: which rows the filter leaves, and the groups of Group By with their sums.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import type { ChargeRow } from "./splits";

type Invoice = NonNullable<Schemas["AccountCharges"]["Invoices"]>[number];
type Kind = ChargeRow["charge"]["Type"];

export interface Filter {
  from: Day | null;
  to: Day | null;
  /** None of them: everybody, every provider, every clinic, every kind. */
  patients: ReadonlySet<number>;
  providers: ReadonlySet<number>;
  clinics: ReadonlySet<number>;
  types: ReadonlySet<Kind>;
  /** What is on this invoice. 0: all. */
  StatementNum: number;
  /** Only what this payment is on. */
  isOwn: boolean;
  /** The beginning of one code, or of several with commas between them. */
  codes: string;
  least: Cents | null;
  most: Cents | null;
}
export const noFilter: Filter = {
  from: null,
  to: null,
  patients: new Set(),
  providers: new Set(),
  clinics: new Set(),
  types: new Set(),
  StatementNum: 0,
  isOwn: false,
  codes: "",
  least: null,
  most: null,
};
/** For "Filter (2)". */
export const countOf = (filter: Filter): number =>
  Object.entries(filter).filter(([name, value]) =>
    value instanceof Set ? value.size > 0 : value !== noFilter[name as keyof Filter],
  ).length;

/** The invoices that something in the list is still owed on, the newest first, and the one that is chosen. */
export const invoicesFor = (
  invoices: readonly Invoice[],
  rows: readonly ChargeRow[],
  chosen: number,
): readonly Invoice[] =>
  invoices.filter((one) => one.StatementNum === chosen || rows.some((row) => row.open !== 0 && isOnInvoice(row, one)));
const isOnInvoice = ({ charge }: ChargeRow, { ProcNums, AdjNums, PayPlanChargeNums }: Invoice): boolean => {
  if (charge.Type === "PayPlanCharge") return PayPlanChargeNums.includes(charge.PayPlanChargeNum ?? 0);
  return charge.Type === "Procedure" ? ProcNums.includes(charge.ProcNum ?? 0) : AdjNums.includes(charge.AdjNum ?? 0);
};

/** What this payment is on always shows. */
export function filtered(
  rows: readonly ChargeRow[],
  filter: Filter,
  invoices: readonly Invoice[] = [],
): readonly ChargeRow[] {
  const { from, to, patients, providers, clinics, types, least, most } = filter;
  const invoice = invoices.find((one) => one.StatementNum === filter.StatementNum);
  const codes = filter.codes
    .toUpperCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  return rows.filter((row) => {
    const { charge, code, open, here } = row;
    if (here !== 0) return true;
    if (filter.isOwn) return false;
    const day = charge.Date ?? "";
    return (
      (!from || day >= from) &&
      (!to || day <= to) &&
      (patients.size === 0 || patients.has(charge.PatNum)) &&
      (providers.size === 0 || providers.has(charge.ProvNum ?? 0)) &&
      (clinics.size === 0 || clinics.has(charge.ClinicNum ?? 0)) &&
      (types.size === 0 || types.has(charge.Type)) &&
      (!invoice || isOnInvoice(row, invoice)) &&
      (codes.length === 0 || codes.some((one) => code.toUpperCase().startsWith(one))) &&
      (least === null || open >= least) &&
      (most === null || open <= most)
    );
  });
}

// ---- In what order -------------------------------------------------------------------------------------------------------------------------

export type Column =
  "Date" | "Patient" | "Prov" | "Clinic" | "Code" | "Tth" | "Type" | "AmtOrig" | "AmtEnd" | "This payment";
export interface Order {
  by: Column;
  isDown: boolean;
}
/** A column once, then the other way round, and then the order of the API again: the oldest first. */
export const nextOrder = (now: Order | null, by: Column): Order | null => {
  if (now?.by !== by) return { by, isDown: false };
  return now.isDown ? null : { by, isDown: true };
};

export function sorted(
  rows: readonly ChargeRow[],
  order: Order | null,
  texts: (row: ChargeRow) => Pick<Record<Column, string>, "Patient" | "Clinic" | "Type">,
): readonly ChargeRow[] {
  if (!order) return rows;
  const valueIn = (row: ChargeRow): string | number => {
    switch (order.by) {
      case "Date":
        return row.charge.Date ?? "";
      case "Prov":
        return row.provider;
      case "Code":
        return row.code;
      case "Tth":
        return row.tooth;
      case "AmtOrig":
        return row.original;
      case "AmtEnd":
        return row.open;
      case "This payment":
        return row.here;
      default:
        return texts(row)[order.by];
    }
  };
  const way = order.isDown ? -1 : 1;
  return rows.toSorted((one, other) => {
    const [a, b] = [valueIn(one), valueIn(other)];
    if (typeof a === "number" && typeof b === "number") return way * (a - b);
    return way * String(a).localeCompare(String(b), "en-US", { numeric: true });
  });
}

// ---- Groups --------------------------------------------------------------------------------------------------------------------------------

export type GroupBy = "None" | "Provider" | "ClinicAndProvider";

export interface Group {
  key: string;
  /** Empty without a grouping. */
  name: string;
  rows: readonly ChargeRow[];
  open: Cents;
  here: Cents;
}

/** As the Windows app: a patient's charges with one provider, and in the third way one clinic, belong together. In the order of their first rows. */
export function grouped(
  rows: readonly ChargeRow[],
  by: GroupBy,
  lists: Lists,
  nameOf: (PatNum: number) => string,
): readonly Group[] {
  const groups = new Map<string, ChargeRow[]>();
  for (const row of rows) {
    const { PatNum, ProvNum, ClinicNum } = row.charge;
    const key = by === "None" ? "" : [PatNum, ProvNum ?? 0, by === "Provider" ? "" : (ClinicNum ?? 0)].join(" ");
    const own = groups.get(key);
    if (own) own.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([key, members]) => {
    const { charge, provider } = members[0] as ChargeRow;
    const clinic = by === "ClinicAndProvider" && (lists.clinic(charge.ClinicNum)?.Abbr ?? "Unassigned");
    return {
      key,
      name:
        by === "None"
          ? ""
          : [provider || "No provider", clinic, nameOf(charge.PatNum)].filter(Boolean).join(" \u00b7 "),
      rows: members,
      open: members.reduce((all, one) => all + one.open, 0),
      here: members.reduce((all, one) => all + one.here, 0),
    };
  });
}

/** So many charges stand in the list at first, and come with each "Show more": an old account of a large family has thousands. */
export const atOnce = 100;

/** The first `most` charges in their order, and all that this payment is on, as `shown`. `hidden`: the others, which wait below. */
export function firstOf(
  groups: readonly Group[],
  most: number,
): { groups: readonly (Group & { shown: readonly ChargeRow[] })[]; hidden: readonly ChargeRow[] } {
  const hidden: ChargeRow[] = [];
  let count = 0;
  const left = groups.map((group) => ({
    ...group,
    shown: group.rows.filter((row) => {
      if (++count <= most || row.here !== 0) return true;
      hidden.push(row);
      return false;
    }),
  }));
  return { groups: left.filter(({ shown }) => shown.length > 0), hidden };
}
