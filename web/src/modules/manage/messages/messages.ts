// SPDX-License-Identifier: AGPL-3.0-or-later
// Short messages between the computers of the office, and the lights that they switch on (ControlManage, FormOpenDental.FillSignalButtons).
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { fromArgb } from "../../../ui/colors";
import { addDays, type Day, shortDate } from "../../../ui/dates";
import { clockText } from "../clock/standing";

export type Message = Schemas["SigMessage"];
export type Element = ListRows["SigElementDefs"];
export type ButtonDef = ListRows["SigButDefs"];
export type NewMessage = Operations["createSigMessage"]["Body"];

/** The elements of a kind, in the practice's order. */
export const elementsOf = (elements: readonly Element[], kind: Element["SigElementType"]): readonly Element[] =>
  elements.filter((one) => one.SigElementType === kind).sort((one, other) => one.ItemOrder - other.ItemOrder);

/** In this order: for whom, the extra, the message. */
const madeOf = (one: Message, elements: readonly Element[]): readonly Element[] =>
  [one.SigElementDefNumUser, one.SigElementDefNumExtra, one.SigElementDefNumMsg].flatMap(
    (number) => elements.find((element) => number && element.SigElementDefNum === number) ?? [],
  );

// ---- Sending -----------------------------------------------------------------------------------------------------------------------

export interface Draft {
  to: Element | null;
  from: Element | null;
  extra: Element | null;
  text: string;
}
export const emptyDraft: Draft = { to: null, from: null, extra: null, text: "" };

/** What goes out: with a message that stands ready, or only what was typed. */
export const bodyOf = ({ to, from, extra, text }: Draft, message: Element | null): NewMessage => ({
  SigText: text,
  ...(to && { ToUser: to.SigText, SigElementDefNumUser: to.SigElementDefNum }),
  ...(from && { FromUser: from.SigText }),
  ...(extra && { SigElementDefNumExtra: extra.SigElementDefNum }),
  ...(message && { SigElementDefNumMsg: message.SigElementDefNum }),
});

// ---- The history -------------------------------------------------------------------------------------------------------------------

/** What was typed, the extra and the message: "Ines is here. Urgent. Pt Ready". */
export function textOf(one: Message, elements: readonly Element[]): string {
  const extra = elements.find((element) => element.SigElementDefNum === one.SigElementDefNumExtra)?.SigText;
  const message = elements.find((element) => element.SigElementDefNum === one.SigElementDefNumMsg)?.SigText;
  return [one.SigText, extra, message].filter(Boolean).join(". ");
}

/** "9:08 AM", and with its date where it isn't today's. */
export function whenText(time: string | null | undefined, today: Day): string {
  if (!time) return "";
  const day = time.slice(0, 10);
  return day === today ? clockText(time) : `${shortDate(day)} ${clockText(time)}`;
}

/** What is open always; acknowledged ones of so many days, today being the first. One for nobody shows for everybody. */
export function shownOf(
  messages: readonly Message[],
  { days, toUser, today }: { days: number | null; toUser: string | null; today: Day },
): readonly Message[] {
  const since = days === null ? null : addDays(today, 1 - days);
  const at = (one: Message) => one.MessageDateTime ?? "";
  return messages
    .filter((one) => !one.AckDateTime || (since !== null && one.AckDateTime.slice(0, 10) >= since))
    .filter((one) => toUser === null || !one.ToUser || one.ToUser === toUser)
    .sort((one, other) => (Date.parse(at(other)) || 0) - (Date.parse(at(one)) || 0));
}

// ---- The lights --------------------------------------------------------------------------------------------------------------------

export interface Light {
  index: number;
  def: ButtonDef | undefined;
  /** The practice's color of the message that lit it; `null`: it is off. */
  color: string | null;
  since: string | null;
}

const white = "#ffffff";

/** The buttons of this computer in their places. Its own stand before those for all, and a place may be empty. */
export function buttonsOf(defs: readonly ButtonDef[], computer: string): readonly (ButtonDef | undefined)[] {
  const own = defs.filter((one) => !one.ComputerName || one.ComputerName.toUpperCase() === computer.toUpperCase());
  const count = Math.max(0, ...own.map((one) => one.ButtonIndex + 1));
  return Array.from({ length: count }, (_, index) => {
    const here = own.filter((one) => one.ButtonIndex === index);
    return here.find((one) => one.ComputerName) ?? here[0];
  });
}

/** The row and the color may come from two elements of a message. The last message of a row gives its color. */
export function lightsOf(
  messages: readonly Message[],
  { defs, elements, computer }: { defs: readonly ButtonDef[]; elements: readonly Element[]; computer: string },
): readonly Light[] {
  const lit = new Map<number, { color: string; since: string }>();
  const open = messages.filter((one) => !one.AckDateTime);
  open.sort((one, other) => Date.parse(one.MessageDateTime ?? "") - Date.parse(other.MessageDateTime ?? ""));
  for (const one of open) {
    const made = madeOf(one, elements);
    const row = made.findLast(({ LightRow }) => LightRow !== 0)?.LightRow;
    const color = made.map(({ LightColor }) => fromArgb(LightColor)).findLast((each) => each && each !== white);
    if (row && color) lit.set(row - 1, { color, since: one.MessageDateTime ?? "" });
  }
  return buttonsOf(defs, computer).map((def, index) => {
    const light = lit.get(index);
    return { index, def, color: light?.color ?? null, since: light?.since ?? null };
  });
}

/** What a button that is off sends; `null`: it only lights up. */
export function bodyOfButton(def: ButtonDef | undefined, elements: readonly Element[]): NewMessage | null {
  if (!def?.SigElementDefNumUser && !def?.SigElementDefNumExtra && !def?.SigElementDefNumMsg) return null;
  const { SigElementDefNumUser, SigElementDefNumExtra, SigElementDefNumMsg } = def;
  const to = elements.find((one) => one.SigElementDefNum === SigElementDefNumUser)?.SigText;
  return {
    ...(to && { ToUser: to }),
    ...(SigElementDefNumUser && { SigElementDefNumUser }),
    ...(SigElementDefNumExtra && { SigElementDefNumExtra }),
    ...(SigElementDefNumMsg && { SigElementDefNumMsg }),
  };
}

/** The sounds of a message, in their order, as the practice has recorded them. */
export const soundsOf = (one: Message, elements: readonly Element[]): readonly string[] =>
  one.AckDateTime ? [] : madeOf(one, elements).flatMap(({ Sound }) => (Sound ? [Sound] : []));
