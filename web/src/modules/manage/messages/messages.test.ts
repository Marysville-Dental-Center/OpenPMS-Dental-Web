// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { buttons, elements as madeUp } from "../made-up/messages.mjs";
import {
  type ButtonDef,
  bodyOf,
  bodyOfButton,
  buttonsOf,
  type Element,
  elementsOf,
  lightsOf,
  type Message,
  shownOf,
  textOf,
  whenText,
} from "./messages";

const elements = madeUp as unknown as readonly Element[];
const defs = buttons as unknown as readonly ButtonDef[];
const element = (number: number) => elements.find((one) => one.SigElementDefNum === number) as Element;
const message = (SigMessageNum: number, time: string, more: Partial<Message> = {}): Message => ({
  SigMessageNum,
  MessageDateTime: `2027-01-12T${time}:00-08:00`,
  AckDateTime: null,
  ToUser: "",
  SigText: "",
  ...more,
});
const acked = (day: string) => ({ AckDateTime: `2027-01-${day}T10:00:00-08:00` });

test("what goes out: with a message that stands ready, or only what was typed", () => {
  const draft = { to: element(1), from: element(3), extra: element(13), text: "Op 2" };
  expect(bodyOf(draft, element(24))).toEqual({
    SigText: "Op 2",
    ToUser: "Doctor",
    SigElementDefNumUser: 1,
    FromUser: "Front",
    SigElementDefNumExtra: 13,
    SigElementDefNumMsg: 24,
  });
  expect(bodyOf({ to: null, from: null, extra: null, text: "Lunch" }, null)).toEqual({ SigText: "Lunch" });
  expect(elementsOf(elements, "User").map((one) => one.SigText)).toEqual(["Doctor", "Assistant", "Front"]);
});

test("a message in words", () => {
  const one = message(1, "09:08", { SigText: "Ines is here", SigElementDefNumExtra: 13, SigElementDefNumMsg: 24 });
  expect(textOf(one, elements)).toBe("Ines is here. Urgent. Pt Ready");
  expect(whenText(one.MessageDateTime, "2027-01-12")).toBe("9:08 AM");
  expect(whenText(one.MessageDateTime, "2027-01-13")).toBe("01/12/2027 9:08 AM");
});

test("the history: what is open always, and acknowledged ones of so many days", () => {
  const all = [
    message(1, "08:00", acked("10")),
    message(2, "08:10", acked("11")),
    message(3, "08:20", acked("12")),
    message(4, "08:30"),
    message(5, "08:40", { ToUser: "Doctor" }),
    message(6, "08:50", { ToUser: "Front" }),
  ];
  const shown = (days: number | null, toUser: string | null = null) =>
    shownOf(all, { days, toUser, today: "2027-01-12" }).map((one) => one.SigMessageNum);
  expect(shown(null)).toEqual([6, 5, 4]);
  expect(shown(1)).toEqual([6, 5, 4, 3]);
  expect(shown(2)).toEqual([6, 5, 4, 3, 2]);
  // One for nobody is for everybody.
  expect(shown(null, "Doctor")).toEqual([5, 4]);
});

test("the last message that isn't acknowledged gives its light the color", () => {
  const all = [
    message(2, "09:08", { SigElementDefNumMsg: 24 }),
    message(1, "09:01", { SigElementDefNumMsg: 24 }),
    message(3, "09:09", { SigElementDefNumMsg: 22, ...acked("12") }),
    // No light belongs to this one.
    message(4, "09:10", { SigElementDefNumMsg: 30 }),
  ];
  const lights = lightsOf(all, { defs, elements, computer: "FRONT-1" });
  expect(lights).toHaveLength(6);
  expect(lights.map(({ color }) => color)).toEqual([null, null, null, "#2e8b57", null, null]);
  expect(lights[3]?.since).toBe("2027-01-12T09:08:00-08:00");
  expect(lights[4]?.def).toBeUndefined();
});

test("a computer's own button stands before the one for all", () => {
  const own = { ...defs[0], SigButDefNum: 9, ComputerName: "front-1", ButtonText: "Mine" } as ButtonDef;
  const others = { ...own, SigButDefNum: 10, ComputerName: "OP-2", ButtonText: "Not mine", ButtonIndex: 9 };
  const shown = buttonsOf([...defs, own, others], "FRONT-1");
  expect(shown).toHaveLength(6);
  expect(shown[0]?.ButtonText).toBe("Mine");
});

test("what a button sends, and one that only lights up", () => {
  expect(bodyOfButton(defs[3], elements)).toEqual({
    ToUser: "Doctor",
    SigElementDefNumUser: 1,
    SigElementDefNumMsg: 24,
  });
  expect(bodyOfButton(defs[4], elements)).toBeNull();
  expect(bodyOfButton(undefined, elements)).toBeNull();
});
