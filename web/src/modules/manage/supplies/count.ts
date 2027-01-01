// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of a stock count (FormSupplyCount): what is counted stands in the lines that the server has, and what isn't yet only here.
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";

export type Open = Schemas["SupplyCountOpen"];
type Line = NonNullable<Open["Lines"]>[number];

export interface Row {
  key: string;
  SupplyNum: number;
  name: string;
  /** `null`: the stock without a lot, or a lot that was found in the count and has no number in the program yet. */
  lotNum: number | null;
  lot: string;
  expires: Day | null;
  /** What the program had when it was counted, or has now. */
  program: number;
  /** `null`: not counted yet. */
  counted: number | null;
  /** The saved line. */
  lineNum: number | null;
}
/** A lot that somebody found on the shelf and that isn't counted yet. */
export interface Found {
  SupplyNum: number;
  lot: string;
  expires: Day | null;
}

const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();
const isOf = (row: Pick<Row, "SupplyNum" | "lotNum" | "lot">, other: Pick<Row, "SupplyNum" | "lotNum" | "lot">) =>
  row.SupplyNum === other.SupplyNum &&
  (row.lotNum !== null && other.lotNum !== null ? row.lotNum === other.lotNum : same(row.lot, other.lot));

const rowOfLine = (line: Line, name: string): Row => ({
  key: `line ${line.SupplyCountLineNum}`,
  SupplyNum: line.SupplyNum ?? 0,
  name,
  lotNum: line.SupplyLotNum || null,
  lot: line.LotNumber ?? "",
  expires: line.DateExpiry ?? null,
  program: line.QtyProgram ?? 0,
  counted: line.QtyCounted ?? 0,
  lineNum: line.SupplyCountLineNum ?? null,
});

/**
 * All rows, supply by supply as they came in (`order`), each with the lots that the program has of it, those counted in their place, then
 * what was found besides. `left`: rows without a count that somebody took away.
 */
export function rowsOf(
  { Lines, Supplies }: Pick<Open, "Lines" | "Supplies">,
  { order, found, left }: { order: readonly number[]; found: readonly Found[]; left: ReadonlySet<string> },
): readonly Row[] {
  const lines = Lines ?? [];
  const supplies = Supplies ?? [];
  const numbers = new Set([...order, ...lines.map((one) => one.SupplyNum ?? 0), ...found.map((one) => one.SupplyNum)]);
  return [...numbers].flatMap((SupplyNum) => {
    const supply = supplies.find((one) => one.Supply.SupplyNum === SupplyNum);
    const own = lines.filter((one) => one.SupplyNum === SupplyNum);
    const name = supply?.Supply.Descript ?? "(deleted supply)";
    const counted = own.map((one) => rowOfLine(one, name));
    const inProgram = (supply?.Rows ?? []).map((one): Row => {
      const plain = { SupplyNum, name, lotNum: one.SupplyLotNum, lot: one.LotNumber, expires: one.DateExpiry };
      const key = `supply ${SupplyNum} lot ${one.SupplyLotNum ?? 0}`;
      return { ...plain, key, program: one.QtyProgram, counted: null, lineNum: null };
    });
    const isCounted = (row: Row) => counted.find((one) => isOf(one, row));
    const first = inProgram.map((row) => isCounted(row) ?? row);
    const others = counted.filter((row) => !first.includes(row));
    const besides = found
      .filter((one) => one.SupplyNum === SupplyNum)
      .map((one): Row => {
        const plain = { SupplyNum, name, lotNum: null, lot: one.lot, expires: one.expires };
        return { ...plain, key: `found ${SupplyNum} ${one.lot}`, program: 0, counted: null, lineNum: null };
      })
      .filter((row) => ![...first, ...others].some((one) => isOf(one, row)));
    return [...first, ...others, ...besides].filter((row) => row.counted !== null || !left.has(row.key));
  });
}

/** Which row a scan counts: the marked one if it is that supply, else the first that the program has stock in, else its first. */
export function rowScanned(rows: readonly Row[], SupplyNum: number, marked: string | null): Row | undefined {
  const own = rows.filter((one) => one.SupplyNum === SupplyNum);
  return own.find((one) => one.key === marked) ?? own.find((one) => one.program > 0) ?? own[0];
}

/** Marked rows keep their mark when a count gives them another key: by what they are. */
export const rowLike = (rows: readonly Row[], row: Row | undefined): Row | undefined =>
  row && (rows.find((one) => one.key === row.key) ?? rows.find((one) => isOf(one, row)));

export const differenceOf = (row: Row): number =>
  row.counted === null ? 0 : Math.round((row.counted - row.program) * 100) / 100;
