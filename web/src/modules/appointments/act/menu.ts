// SPDX-License-Identifier: AGPL-3.0-or-later
// The menu of an appointment in the order of the Windows app. What can't be done says why, in its place.
import type { Blocked } from "../../../ui/Button";
import type { MenuEntries, MenuEntry, MenuMore } from "../../../ui/Menu";
import type { Gap } from "../worklist/gap";
import { type Paper, want } from "./asked";
import { type Kind, kindText, type Next, type Subject } from "./rules";
import type { Acts } from "./useActs";

const places: readonly { value: Next; text: string }[] = [
  { value: "Unscheduled", text: "Send to Unscheduled List" },
  { value: "Pinboard", text: "Copy To Pinboard" },
  { value: "Stay", text: "Leave on Appt Book" },
];

const papers: readonly { paper: Paper; text: string }[] = [
  { paper: "label", text: "Print Label" },
  { paper: "card", text: "Print Card" },
  { paper: "family", text: "Print Card for Entire Family" },
  { paper: "slip", text: "Routing Slip" },
];

/** Missed and canceled, each with where it goes then. What is chosen here stands in the question, which has the charge. */
function breakEntries(one: Subject, kinds: readonly Kind[]): MenuEntries {
  return kinds.flatMap((kind, index) => [
    ...(index > 0 ? ["line" as const] : []),
    ...places.map(({ value, text }): MenuEntry => {
      const isDeleted = value === "Unscheduled" && one.isRecall;
      const next = isDeleted ? "Delete" : value;
      return {
        text: `${kindText[kind]} - ${isDeleted ? "Delete Appointment" : text}`,
        onSelect: () => want({ act: "break", one, kind, next }),
      };
    }),
  ]);
}

/** The program moves and copies an appointment only from itself. */
const atCopy: Blocked = { why: "This is its second copy. Do it at the appointment itself." };

interface Ways {
  /** The menu of its second copy, in the operatory of the other provider. */
  isMirror?: boolean;
  onAppointments: () => void;
  onTasks: () => void;
  /** Where the practice wants the chart of orthodontics in this menu (`ApptModuleShowOrthoChartItem`). */
  onOrtho?: (() => void) | undefined;
  onText: () => void;
  onConfirmText: () => void;
  /** The right to send texts. */
  texting: Blocked;
  /** The patient's numbers that can be dialed (`useCalls`). */
  calls: readonly MenuEntry[];
  /** CareCredit's offer or application (`useOffer`), where there is one. */
  offers?: readonly MenuEntry[];
  /** What it leaves free, when it is broken. */
  gap?: Gap | undefined;
}

export function menuOf(
  one: Subject,
  { blocked, kinds }: Acts,
  { isMirror = false, onAppointments, onTasks, onOrtho, onText, onConfirmText, texting, calls, offers = [], gap }: Ways,
): MenuEntries {
  const there = isMirror ? atCopy : {};
  const broken = { text: "Break Appointment", ...blocked("break", one), ...there };
  const isAsap = one.Priority === "ASAP";
  const print: MenuMore = {
    text: "Print",
    note: "Label, card, routing slip",
    entries: papers.map(({ paper, text }) => ({ text, onSelect: () => want({ act: "print", one, paper }) })),
  };
  return [
    { text: "Copy to Pinboard", ...blocked("pin", one), ...there, onSelect: () => want({ act: "pin", one }) },
    {
      text: "Send to Unscheduled List",
      ...blocked("unschedule", one),
      ...there,
      onSelect: () => want({ act: "unschedule", one }),
    },
    kinds.length > 0
      ? {
          ...broken,
          note: kinds.map((kind) => (kind === kinds[0] ? kindText[kind] : kindText[kind].toLowerCase())).join(", "),
          entries: breakEntries(one, kinds),
        }
      : { ...broken, onSelect: () => want({ act: "break", one }) },
    ...(gap
      ? [{ text: "Who could come?", note: `From the ASAP list, up to ${gap.minutes} minutes`, onSelect: gap.onWho }]
      : []),
    {
      text: isAsap ? "Take off the ASAP list" : "Mark as ASAP",
      ...blocked("asap", one),
      onSelect: () => want({ act: "asap", one, to: isAsap ? "Normal" : "ASAP" }),
    },
    { text: "Set Complete", ...blocked("complete", one), onSelect: () => want({ act: "complete", one }) },
    { text: "Delete", ...blocked("delete", one), onSelect: () => want({ act: "delete", one }) },
    { text: "Patient Appointments", onSelect: onAppointments },
    "line",
    print,
    { text: "Appointment Tasks", onSelect: onTasks },
    ...(onOrtho ? [{ text: "Go To Ortho Chart", onSelect: onOrtho }] : []),
    "line",
    ...calls,
    { text: "Send Text", ...texting, onSelect: onText },
    { text: "Send Confirmation Text", ...texting, onSelect: onConfirmText },
    ...(offers.length > 0 ? ["line" as const, ...offers] : []),
  ];
}
