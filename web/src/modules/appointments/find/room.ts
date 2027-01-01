// SPDX-License-Identifier: AGPL-3.0-or-later
// Where an opening is, when the practice looks for the provider's time alone: then the API names no operatory.
import { type Appointment, type Block, type BookLists, lengthOf, minutesOf, type Operatory } from "../book/answers";
import { assignedTo } from "../move/rules";
import type { Opening } from "./finding";

/** The one the API names. Otherwise the first of the view in which this provider works then and nobody else is, or where they work at least. */
export function roomFor(
  opening: Opening,
  length: number,
  {
    operatories,
    appointments,
    blocks,
    lists,
  }: {
    operatories: readonly Operatory[];
    appointments: readonly Appointment[];
    blocks: readonly Block[];
    lists: Pick<BookLists, "Providers">;
  },
): Operatory | undefined {
  const named = operatories.find((one) => one.OperatoryNum === opening.OperatoryNum);
  if (opening.OperatoryNum !== null) return named;
  const day = opening.DateTimeAvail.slice(0, 10);
  const start = minutesOf(opening.DateTimeAvail);
  const here = blocks.filter((one) => one.SchedDate === day);
  const theirs = operatories.filter((one) =>
    [false, true].some((isSecondary) => assignedTo(one, here, lists.Providers, start, isSecondary) === opening.ProvNum),
  );
  const isFree = ({ OperatoryNum }: Operatory) =>
    !appointments.some((one) => {
      const from = minutesOf(one.AptDateTime);
      return (
        one.Op === OperatoryNum &&
        one.AptDateTime?.slice(0, 10) === day &&
        from < start + length &&
        start < from + lengthOf(one)
      );
    });
  return theirs.find(isFree) ?? operatories.find(isFree) ?? theirs[0];
}
