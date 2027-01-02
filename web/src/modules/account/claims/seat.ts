// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim for a crown, bridge or denture that waits until the work is seated (ClaimsSeatDate): what it says of itself, and the completed procedures
// it can be dated on.
import { rangeShown } from "../../../app/teeth";
import { shortDate } from "../../../ui/dates";
import type { Lists } from "../lists";
import type { Data } from "./claim-rows";

type Seat = NonNullable<Data["SeatProcedures"]>[number];
const mostCodes = 4;

/** "EX001, EX002 and 3 more" */
const codesText = (codes: readonly string[]): string =>
  codes.length <= mostCodes
    ? codes.join(", ")
    : `${codes.slice(0, mostCodes).join(", ")} and ${codes.length - mostCodes} more`;

function teethText(of: readonly { ToothNum?: string; ToothRange?: string }[], lists: Lists): string {
  const named = of.map(({ ToothNum = "", ToothRange = "" }) => [ToothNum, ToothRange].filter(Boolean).join(","));
  const teeth = rangeShown(named.filter(Boolean).join(","), lists.numbering);
  return [teeth, named.includes("") && "all teeth"].filter(Boolean).join(", ");
}

const codesOf = ({ Claim }: Data): string[] => [
  ...new Set((Claim.SeatHold?.SeatCodes ?? []).map((code) => code.trim()).filter(Boolean)),
];

/** It waits for one of the procedures that are on the claim. */
export const isWaitingForSeat = ({ Claim: { SeatHold }, ClaimProcs }: Data): boolean =>
  SeatHold?.State === "Waiting" && ClaimProcs.some(({ ProcNum }) => !!ProcNum && SeatHold.ProcNums.includes(ProcNum));

/** What stands above the procedures. Nothing for a claim that never waited. */
export function seatText(
  data: Data,
  lists: Lists,
  userName: (UserNum: number) => string | undefined,
): { isWaiting: boolean; text: string } | null {
  const { Claim, ClaimNum, Procedures } = data;
  const { SeatHold: hold } = Claim;
  if (!hold) return null;
  const prepared = shortDate(hold.PrepDate);
  if (isWaitingForSeat(data)) {
    const teeth = teethText(
      Procedures.filter(({ ProcNum = 0 }) => hold.ProcNums.includes(ProcNum)),
      lists,
    );
    const what = [hold.Group?.trim(), [codesText(codesOf(data)), teeth && `on ${teeth}`].filter(Boolean).join(" ")];
    const booked = hold.SeatBooked
      ? `seat booked ${shortDate(hold.SeatBooked.AptDateTime.slice(0, 10))}`
      : "no seat booked";
    return {
      isWaiting: true,
      text: `Waiting for the seat: ${[...what, `prepared ${prepared}`].filter(Boolean).join(", ")}; ${booked}. It is sent by itself once the seat code is completed.`,
    };
  }
  const released = (hold.Released ?? []).findLast(
    ({ On, ClaimNums }) => On !== "ClaimGone" && !!ClaimNums?.includes(ClaimNum),
  );
  if (!released) return null;
  if (released.On === "Seat")
    return { isWaiting: false, text: `Dated on the seat ${shortDate(released.SeatDate)} (prepared ${prepared}).` };
  const user = released.UserNum ? userName(released.UserNum) : undefined;
  return {
    isWaiting: false,
    text: `Sent on the preparation date ${prepared}${user ? `, released by ${user}` : ""}.`,
  };
}

export const prepDateQuestion =
  "Send this claim dated on the preparation day? The payer may deny it until the work is delivered.";
/** Only a part of what waits was released: it is on `count` claims of its own now. `isHereToo`: this claim was released as well. */
export const splitText = (isOnSeat: boolean, count: number, isHereToo: boolean): string => {
  const how = isOnSeat ? "dated on the seat" : "dated on the preparation day";
  const own = count === 1 ? "a claim of its own" : `${count} claims of their own`;
  return isHereToo
    ? `The claim is ${how}, and waits to be sent. A part of it is on ${own} now, ${how} as well.`
    : `What was seated is on ${own} now, ${how}, and waits to be sent. This claim goes on waiting for the rest.`;
};
export const statusLocked =
  "It waits for the seat: the status stays as it is until the claim is released. Use Send on Prep Date to send it now.";
export const noSeat = (data: Data): string =>
  `No seat procedure of ${codesText(codesOf(data))} is completed for this patient. Complete the seat code in the Chart first.`;

/** The completed ones, the newest first, each with what tells it from the others. */
export const seatChoices = (seats: readonly Seat[], lists: Lists): { value: string; label: string }[] =>
  seats.map((one) => ({
    value: `${one.ProcNum}`,
    label: [
      shortDate(one.ProcDate),
      lists.code(one.CodeNum)?.ProcCode,
      teethText([one], lists),
      lists.provider(one.ProvNum),
    ]
      .filter(Boolean)
      .join(", "),
  }));
