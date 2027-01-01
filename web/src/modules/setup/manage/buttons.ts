// SPDX-License-Identifier: AGPL-3.0-or-later
// Messaging Buttons (FormMessagingButSetup.cs, SigButDefs.cs): forty places for all computers, and for each computer its own on top of them.
import type { ListRows } from "../../../app/lists";

export type SigButton = ListRows["SigButDefs"];
export type Element = ListRows["SigElementDefs"];
export const placesInAll = 40;

export interface Place {
  /** From 0. */
  at: number;
  button: SigButton | undefined;
  /** One of all computers that shows at a single one. */
  isOfAll: boolean;
}

const isAt = (button: SigButton, computer: string) => button.ComputerName.toUpperCase() === computer.toUpperCase();

/** `computer`: "" is all of them. A button of its own covers the one of all in the same place. */
export const placesOf = (all: readonly SigButton[], computer: string): readonly Place[] =>
  Array.from({ length: placesInAll }, (_, at) => {
    const here = all.filter(({ ButtonIndex }) => ButtonIndex === at);
    const own = here.find((one) => isAt(one, computer));
    const button = own ?? here.find((one) => one.ComputerName === "");
    return { at, button, isOfAll: button !== undefined && computer !== "" && !own };
  });

/** Dragged into another place. Only the buttons of this computer move; places may stay empty. */
export function movesOf(
  places: readonly Place[],
  order: readonly number[],
): readonly { SigButDefNum: number; ButtonIndex: number }[] {
  return order.flatMap((from, to) => {
    const place = places[from];
    if (!place?.button || place.isOfAll || place.button.ButtonIndex === to) return [];
    return [{ SigButDefNum: place.button.SigButDefNum, ButtonIndex: to }];
  });
}

/** What it sends: for whom, what is said first, and the message. */
export const sentBy = (button: SigButton, elements: readonly Element[]): readonly Element[] =>
  [button.SigElementDefNumUser, button.SigElementDefNumExtra, button.SigElementDefNumMsg].flatMap(
    (key) => elements.find(({ SigElementDefNum }) => SigElementDefNum === key) ?? [],
  );

export const numberIn = (text: string, most: number): number | null =>
  /^\d{1,3}$/.test(text.trim()) && Number(text) <= most ? Number(text) : null;
