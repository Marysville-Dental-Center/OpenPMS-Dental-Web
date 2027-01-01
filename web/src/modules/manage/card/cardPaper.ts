// SPDX-License-Identifier: AGPL-3.0-or-later
// A time card on paper (FormTimeCard, FormTimeCardManage.PrintTimeCard): name and note, the rows, and the sums in both formats.
import { listOf, type ToList } from "../../../app/PrintList";
import { type Day, shortDate } from "../../../ui/dates";
import { cardColumns } from "./CardGrid";
import { type Card, rowsOf, totalsOf } from "./card";
import { type HoursLook, hoursText } from "./hours";
import type { Practice } from "./TimeCardPage";

export function cardPaper(
  card: Card,
  {
    name,
    from,
    to,
    firstDay,
    look,
    lists,
    isBreaks = false,
    log,
  }: {
    name: string;
    from: Day;
    to: Day;
    firstDay: number;
    look: HoursLook;
    lists: Pick<Practice, "Defs" | "Clinics" | "Prefs">;
    isBreaks?: boolean;
    log: ToList["log"];
  },
): ToList {
  const rows = rowsOf(card, { isBreaks, firstDay });
  const totals = totalsOf(card, rows, isBreaks);
  const columns = cardColumns({ look, totals, lists, isBreaks }).filter(({ isExtra }) => !isExtra);
  const hasChanged = rows.some((row) => columns.some(({ isByHand }) => isByHand?.(row)));
  const both = (seconds: number) =>
    `${hoursText(seconds, { ...look, isDecimal: false }, true)} (${hoursText(seconds, { ...look, isDecimal: true }, true)})`;
  const sums: readonly [string, number][] = isBreaks
    ? [["Breaks", totals.total]]
    : [
        ["Regular Time", totals.day],
        ["Overtime", totals.overtime],
        ["Rate 2 Time", totals.rate2],
        ["Rate 3 Time", totals.rate3],
        ["PTO Time", totals.pto],
        ["Protected Leave", totals.leave],
      ];
  return {
    // What staff changed is red on the page. Many printers have no red.
    grid: listOf(
      columns.map(({ head, align }) => ({ head, isRight: align === "right" })),
      rows.map((row) => ({
        key: row.key,
        cells: columns.map(({ text, isByHand }) => `${text(row)}${isByHand?.(row) && text(row) ? "*" : ""}`),
      })),
    ),
    log,
    title: name,
    about: [
      `${isBreaks ? "Breaks" : "Time Card"}, ${shortDate(from)} to ${shortDate(to)}`,
      ...(card.PayPeriodNote?.trim() ? [`Note: ${card.PayPeriodNote}`] : []),
    ],
    after: [
      ...sums.map(([words, seconds]) => `${words}: ${both(seconds)}`),
      ...(hasChanged ? ["* changed by hand"] : []),
    ],
  };
}
