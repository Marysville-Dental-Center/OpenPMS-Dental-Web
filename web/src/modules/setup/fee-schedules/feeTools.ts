// SPDX-License-Identifier: AGPL-3.0-or-later
// The fee tools: what an increase will make of a fee, and the file of a schedule (Fees.cs, FeeScheds.cs). The server does the work; this
// shows it beforehand, and reads and writes the file.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { readMoney, showMoney, toCents, toDollars } from "../../../ui/money";
import { type Fee, type FeeIndex, feeOf, indexOf, noFee, type Place } from "../procedure-codes/fees";

export type Start = Operations["startFeeToolRun"]["Body"];
export type Run = Schemas["FeeToolRun"];
export type Line = NonNullable<Start["Lines"]>[number];

/** Places after the point: dollars, dimes, pennies. */
export type Places = 0 | 1 | 2;

/** In cents. Whole dollars round half away from zero, the others to the even one, as the program does it. */
export function increased(cents: number, percent: number, places: Places): number {
  if (cents === 0 || cents === noFee * 100) return cents;
  const exact = cents * (100 + percent);
  const unit = { 0: 10_000, 1: 1_000, 2: 100 }[places];
  const size = Math.abs(exact);
  const whole = Math.floor(size / unit);
  const rest = size - whole * unit;
  const isUp = rest * 2 > unit || (rest * 2 === unit && (places === 0 || whole % 2 === 1));
  return (Math.sign(exact) * (whole + Number(isUp)) * unit) / 100;
}

export interface Change {
  fee: Fee;
  now: number;
  next: number;
}
/** What an increase changes: only the fees of this very clinic and provider. */
export const changesOf = (index: FeeIndex, place: Place, percent: number, places: Places): readonly Change[] =>
  [...index.values()].flatMap((fee) => {
    const isOwn = (fee.ClinicNum ?? 0) === place.clinic && (fee.ProvNum ?? 0) === place.provider;
    const now = toCents(fee.Amount ?? 0);
    if (!isOwn || fee.FeeSched !== place.sched || now === 0 || now === noFee * 100) return [];
    return [{ fee, now, next: increased(now, percent, places) }];
  });

// ---- The file ------------------------------------------------------------------------------------------------------------------------

type Code = { CodeNum: number; ProcCode: string; AbbrDesc: string; Descript: string; ProcCat: number };

const isDated = (day: string | null | undefined): day is string => Boolean(day && day > "1880");

/** Every code has its line, also one without a fee: on import that one deletes what is there. */
export function fileOf(
  codes: readonly Code[],
  fees: readonly Fee[],
  place: Place,
  { isGlobal, withFuture, today }: { isGlobal: boolean; withFuture: boolean; today: Day },
): string {
  const now = indexOf(fees, today);
  const later = withFuture
    ? [...new Set(fees.map(({ DateEffective }) => DateEffective).filter(isDated))].filter((day) => day > today).sort()
    : [];
  const ahead = later.map((day) => indexOf(fees, day));
  const lineOf = ({ ProcCode, AbbrDesc, Descript }: Code, fee: Fee | undefined) => {
    const amount = fee && fee.Amount !== noFee ? showMoney(toCents(fee.Amount ?? 0)) : "";
    const day = isDated(fee?.DateEffective) ? fee.DateEffective : "";
    return [ProcCode, amount, AbbrDesc, Descript, ...(withFuture ? [day] : [])].join("\t");
  };
  const sorted = [...codes].sort(
    (one, other) => one.ProcCat - other.ProcCat || (one.ProcCode < other.ProcCode ? -1 : 1),
  );
  return sorted
    .flatMap((code) => {
      let last = feeOf(now, code.CodeNum, place, isGlobal);
      const lines = [lineOf(code, last)];
      for (const index of ahead) {
        const fee = feeOf(index, code.CodeNum, place, isGlobal);
        if (!fee || fee.FeeNum === last?.FeeNum) continue;
        lines.push(lineOf(code, fee));
        last = fee;
      }
      return lines;
    })
    .map((line) => `${line}\r\n`)
    .join("");
}

/** Letters, digits and spaces only. */
export const fileName = (sched: string): string => `Fees${sched.replaceAll(/[^a-z0-9 ]/gi, "")}.txt`;

/** Of two lines with the same code and day the first counts. `wrong`: amounts that are none. */
export function linesOf(text: string, day: Day | null): { lines: readonly Line[]; wrong: readonly string[] } {
  const seen = new Set<string>();
  const wrong: string[] = [];
  const lines = text.split(/\r\n|\r|\n/).flatMap((line): Line[] => {
    const [ProcCode = "", amount, , , from = ""] = line.split("\t");
    if (amount === undefined || !ProcCode) return [];
    const DateEffective = /^\d{4}-\d\d-\d\d$/.test(from.trim()) ? from.trim() : null;
    const key = `${ProcCode} ${DateEffective ?? day ?? ""}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const { value, fault } = readMoney(amount);
    if (fault) {
      wrong.push(`${ProcCode}: ${amount.trim()}`);
      return [];
    }
    return [{ ProcCode, Amount: value === null ? null : toDollars(value), DateEffective }];
  });
  return { lines, wrong };
}
export const mostLines = 20_000;

// ---- How it went ---------------------------------------------------------------------------------------------------------------------

export const isRunning = (run: Run): boolean => run.State === "Running";

export function endText(kind: Start["Kind"], run: Run): string {
  const count = (number: number, words: string) => (number ? `${number} ${words}` : "");
  const counts = [
    kind === "CopyCode" && count(run.FeeScheds, "fee schedules copied"),
    count(run.Inserted, "fees added"),
    count(run.Updated, "fees changed"),
    count(run.Deleted, "fees deleted"),
    count(run.Unchanged, "fees already the same"),
    count(run.Skipped, "lines with an unknown code left out"),
    count(run.Procedures, "procedures changed"),
  ].filter(Boolean);
  const words = counts.length > 0 ? `${counts.join(", ")}.` : "Nothing was changed.";
  if (run.State === "Done") return `Done: ${words}`;
  if (run.State === "Cancelled") return `Stopped. What was written stays: ${words}`;
  return `It ended before its time. ${run.Message} What was written stays: ${words}`;
}
