// SPDX-License-Identifier: AGPL-3.0-or-later
// "Same for entire family": a box that is ticked copies its fields to everybody. It opens ticked wherever all have the same, and goes along
// only when somebody has changed one of its fields or has ticked it. Of one that opened ticked the version of the patient says when somebody
// gets a value of their own. Of one that somebody ticks it doesn't, so who would lose something is named first.
import type { Schemas } from "../../../api/types";
import type { Draft, Field } from "./draft";

type Patient = Schemas["Patient"];
type Boxes = Schemas["PatientEditBoxes"];
export type Box = keyof Boxes;

const address = ["Address", "Address2", "City", "State", "Country", "Zip", "HmPhone"] as const;
/** What the API copies with each. */
const copied = {
  ArriveEarly: ["AskToArriveEarly"],
  Address: address,
  AddressSuperFamily: address,
  BillingAndProviders: ["CreditType", "SecProv", "FeeSched", "BillingType", "PriProv"],
  Notes: ["AddrNote"],
  Phones: ["WirelessPhone", "WkPhone", "TxtMsgOk"],
} as const satisfies Record<Box, readonly (Field & keyof Patient)[]>;

const boxNames: Record<Box, string> = {
  ArriveEarly: "Ask To Arrive Early",
  Address: "Address",
  AddressSuperFamily: "Address of the super family",
  BillingAndProviders: "Billing and Providers",
  Notes: "Address and Phone Notes",
  Phones: "Phones",
};
const names: Partial<Record<keyof Patient, string>> = {
  HmPhone: "Home Phone",
  WirelessPhone: "Wireless Phone",
  WkPhone: "Work Phone",
  AddrNote: "Address and Phone Notes",
  TxtMsgOk: "Text OK",
  AskToArriveEarly: "Ask To Arrive Early",
  CreditType: "Credit Type",
  SecProv: "Secondary Provider",
  PriProv: "Primary Provider",
  FeeSched: "Fee Schedule",
  BillingType: "Billing Type",
  Address2: "Address2",
};

/** The boxes as they go to the API: one that nobody has touched, nor anything of it, copies nothing. */
export function boxesToSend(before: Draft, now: Draft): Boxes {
  const isTouched = (box: Box) =>
    !before.Same[box] || copied[box].some((field) => JSON.stringify(before[field]) !== JSON.stringify(now[field]));
  return Object.fromEntries(
    (Object.entries(now.Same) as [Box, boolean][]).map(([box, isTicked]) => [box, isTicked && isTouched(box)]),
  );
}

/** Those that go along and did not open ticked. */
export const tickedHere = (before: Draft, sent: Boxes): Boxes =>
  Object.fromEntries(Object.entries(sent).filter(([box, is]) => is && !before.Same[box as Box]));

/** What goes along, by the names on the form. */
export const sentBoxes = (before: Draft, now: Draft): readonly string[] =>
  (Object.entries(boxesToSend(before, now)) as [Box, boolean][]).flatMap(([box, is]) => (is ? [boxNames[box]] : []));

/** Boxes that are no longer ticked after a colleague's save, as they stand on the form. */
export const unticked = (before: Draft, now: Draft): readonly string[] =>
  (Object.keys(copied) as Box[]).filter((box) => before.Same[box] && !now.Same[box]).map((box) => boxNames[box]);

const plain = (value: unknown): string => (value === null || value === undefined || value === 0 ? "" : String(value));

/**
 * Who of the family has something else than stood there when the form was opened, and would lose it. `shown`: the patient as they were read;
 * `next`: what is sent of them.
 */
export function ownValues(
  boxes: Boxes,
  { shown, next, members }: { shown: Patient; next: Partial<Patient>; members: readonly Patient[] },
): readonly { PatNum: number; what: readonly string[] }[] {
  const fields = (Object.keys(copied) as Box[]).flatMap((box) =>
    boxes[box] && box !== "AddressSuperFamily" ? copied[box] : [],
  );
  return members.flatMap((member) => {
    if (member.PatNum === shown.PatNum) return [];
    const what = fields.flatMap((field) => {
      const theirs = plain(member[field]);
      const isOwn = theirs !== plain(shown[field]) && theirs !== plain({ ...shown, ...next }[field]);
      if (!isOwn) return [];
      const isNumber = typeof member[field] === "number" && field !== "AskToArriveEarly";
      return [`${names[field] ?? field}${isNumber ? "" : ` ${theirs || "empty"}`}`];
    });
    return what.length > 0 ? [{ PatNum: member.PatNum ?? 0, what }] : [];
  });
}
