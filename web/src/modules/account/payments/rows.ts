// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of what is owed: which rows the filter leaves, and the groups of Group By with their sums.
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import type { ChargeRow } from "./splits";

export interface Filter {
  from: Day | null;
  to: Day | null;
  /** 0: everybody, every provider, every clinic. */
  PatNum: number;
  ProvNum: number;
  ClinicNum: number;
  /** The beginning of one code, or of several with commas between them. */
  codes: string;
  least: Cents | null;
  most: Cents | null;
}
export const noFilter: Filter = {
  from: null,
  to: null,
  PatNum: 0,
  ProvNum: 0,
  ClinicNum: 0,
  codes: "",
  least: null,
  most: null,
};
/** For "Filter (2)". */
export const countOf = (filter: Filter): number =>
  Object.entries(filter).filter(([name, value]) => value !== noFilter[name as keyof Filter]).length;

/** What this payment is on always shows. */
export function filtered(rows: readonly ChargeRow[], filter: Filter): readonly ChargeRow[] {
  const { from, to, PatNum, ProvNum, ClinicNum, least, most } = filter;
  const codes = filter.codes
    .toUpperCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  return rows.filter(({ charge, code, open, here }) => {
    if (here !== 0) return true;
    const day = charge.Date ?? "";
    return (
      (!from || day >= from) &&
      (!to || day <= to) &&
      (!PatNum || charge.PatNum === PatNum) &&
      (!ProvNum || charge.ProvNum === ProvNum) &&
      (!ClinicNum || charge.ClinicNum === ClinicNum) &&
      (codes.length === 0 || codes.some((one) => code.toUpperCase().startsWith(one))) &&
      (least === null || open >= least) &&
      (most === null || open <= most)
    );
  });
}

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
