// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of taking X-rays: made-up lines of a series.
import type { ImageLine, Slot, StateLine } from "../../../api/helper";

export const slot = (number: number): Slot => ({ MountItemNum: 700 + number, Number: number, Bits: 8 });

const plain = { Is: "State" as const, Take: 7, Slot: slot(7), Next: [slot(8), slot(9)], IsTestDue: false };
export const state = (State: Exclude<StateLine["State"], "Ready" | "EndWaits" | "Failed">, more: object = {}) =>
  ({ ...plain, State, ...more }) as StateLine;
export const ready = (SaysSo = false, more: object = {}): StateLine =>
  ({ ...plain, State: "Ready", SaysSo, ...more }) as StateLine;
export const endWaits = (WasAsked: boolean): StateLine => ({ ...plain, State: "EndWaits", WasAsked });
export const failed = (Why: string, more: object = {}): StateLine =>
  ({
    ...plain,
    State: "Failed",
    Why,
    Code: null,
    MayBeExposed: false,
    MayHold: false,
    CanAskAgain: false,
    ...more,
  }) as StateLine;
export const image = (
  number: number,
  State: ImageLine["State"],
  Image = `image ${number}`,
  MissingRows: number | null = 0,
): ImageLine =>
  ({
    Is: "Image",
    Image,
    Slot: slot(number),
    State,
    MissingRows,
    ...(State === "Filed" && { DocNum: 5000 + number, LacksWord: false }),
  }) as ImageLine;
