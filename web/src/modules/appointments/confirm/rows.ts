// SPDX-License-Identifier: AGPL-3.0-or-later
// The Confirmation List: which days, who is still to be reached, and how (FormConfirmList.cs, AppointmentLists.ReadConfirmations).
import type { Operations, Schemas } from "../../../api/types";
import type { InAddress } from "../../../app/address";
import { defsOf, isPrefOn, type Lists, prefOf } from "../../../app/lists";
import { addDays, type Day, weekday } from "../../../ui/dates";
import { type Chosen, clinicIn } from "../clinicFilter";
import type { MessageLists } from "../reach/message";
import { familyLine, filled, withPostalAddress } from "../reach/message";
import type { Text } from "../reach/ReachPanel";

export type Row = Schemas["ConfirmationListRow"];
export type Who = Schemas["ConfirmationListPatient"];
type Prefs = Lists<"Prefs">["Prefs"];

/** So many working days on. */
export function workDay(day: Day, count: number): Day {
  let to = day;
  for (let left = count; left > 0; left--) {
    to = addDays(to, 1);
    while (weekday(to) === 0 || weekday(to) === 6) to = addDays(to, 1);
  }
  return to;
}

export type Kind = "todo" | "all" | "recall" | "other" | "hygiene";
const kinds = { recall: "Recall", other: "NotRecall", hygiene: "HygienePrescheduled" } as const;
export const kindNames: readonly { value: Kind; text: string }[] = [
  { value: "todo", text: "To do" },
  { value: "all", text: "All" },
  { value: "recall", text: "Recall" },
  { value: "other", text: "Not recall" },
  { value: "hygiene", text: "Hygiene Prescheduled" },
];

export interface Filter {
  from: Day;
  to: Day;
  kind: Kind;
  provider: number | null;
  clinic: number | null;
  status: number | null;
  isGrouped: boolean;
}

const numberIn = (text: string | undefined): number | null => (/^\d+$/.test(text ?? "") ? Number(text) : null);
const isDay = (text: string | undefined): text is Day => /^\d{4}-\d\d-\d\d$/.test(text ?? "");

/** The next two working days from tomorrow. */
export function filterOf(address: InAddress, prefs: Prefs, today: Day, usualClinic: Chosen = null): Filter {
  const from = isDay(address.from) ? address.from : workDay(today, 1);
  const to = isDay(address.to) ? address.to : workDay(today, 2);
  return {
    from,
    // A first day that somebody chose may lie behind the usual last one.
    to: [from, to].toSorted()[1] ?? to,
    kind: kindNames.find(({ value }) => value === address.kind)?.value ?? "todo",
    provider: numberIn(address.provider),
    clinic: clinicIn(address.clinic, prefs, usualClinic),
    status: numberIn(address.status),
    isGrouped: address.families === undefined ? isPrefOn(prefs, "ConfirmGroupByFamily") : address.families === "1",
  };
}

export function queryFor(filter: Filter): NonNullable<Operations["listConfirmations"]["Query"]> {
  const { kind, provider, clinic, status } = filter;
  return {
    DateFrom: filter.from,
    DateTo: filter.to,
    ...(kind !== "todo" && kind !== "all" && { Kind: kinds[kind] }),
    ...(provider !== null && { ProvNum: provider }),
    ...(clinic !== null && { ClinicNum: clinic }),
    ...(status !== null && { Confirmed: status }),
    ...(filter.isGrouped && { IsGroupedByFamily: true }),
    Limit: 1000,
  };
}

/** The statuses after which nobody has to be reached any more: confirmed by the patient, and those of somebody who is here. */
export function doneStatuses({ Prefs, Defs }: Lists<"Prefs" | "Defs">): ReadonlySet<number> {
  const names = [
    "ApptEConfirmStatusAccepted",
    "AppointmentTimeArrivedTrigger",
    "AppointmentTimeSeatedTrigger",
    "AppointmentTimeDismissedTrigger",
  ];
  const done = new Set(names.map((name) => Number(prefOf(Prefs, name))).filter((number) => number > 0));
  // A practice that has not said which one the patient's own answer sets has at least one that is called so.
  if (!Number(prefOf(Prefs, "ApptEConfirmStatusAccepted")))
    for (const one of defsOf(Defs, "ApptConfirmed", { withHidden: true }))
      if (/^(appointment )?confirmed\b/i.test(one.ItemName.trim())) done.add(one.DefNum);
  return done;
}

export const medicalOf = ({ Premed, MedUrgNote }: Who): string =>
  [Premed && "Premedicate", MedUrgNote].filter(Boolean).join("\n");

const ofGuarantor = new Set<Who["PreferConfirmMethod"]>(["WirelessPh", "TextMessage", "Email"]);

/** How to reach somebody, in the words of the old list. With families together by the guarantor, where they want it so. */
export function contactOf(
  who: Who,
  guarantor: Who | undefined,
  isGrouped: boolean,
): { way: Who["PreferConfirmMethod"]; text: string } {
  const reached = isGrouped && guarantor && ofGuarantor.has(guarantor.PreferConfirmMethod) ? guarantor : who;
  const way = reached.PreferConfirmMethod;
  const texts: Partial<Record<typeof way, string>> = {
    None: `Hm:${who.HmPhone}`,
    HmPhone: `Hm:${who.HmPhone}`,
    WkPhone: `Wk:${who.WkPhone}`,
    WirelessPh: `Cell:${reached.WirelessPhone}`,
    TextMessage: `Text:${reached.WirelessPhone}`,
    Email: reached.Email,
    DoNotCall: "Do Not Call",
    SeeNotes: "See Notes",
    Mail: "Mail",
  };
  return { way, text: texts[way] ?? "" };
}

// ---- Messages to several ----

export type Way = "text" | "email";
export const wayWords = {
  text: { noun: "Text", pref: "ConfirmStatusTextMessaged" },
  email: { noun: "Email", pref: "ConfirmStatusEmailed" },
} as const;

/** One message: to one patient, or with families together to the guarantor, for all visits of the family that were chosen. */
export interface Message {
  PatNum: number;
  /** The number or the address. */
  to: string;
  name: string;
  AptNums: readonly number[];
  rows: readonly Row[];
  isFamily: boolean;
  /** Who is meant, and the first visit, for the fields of the text. */
  who: Who;
  visit: Row;
}
export interface LeftOut {
  PatNum: number;
  name: string;
  why: string;
}

/** With nothing marked: those of the list who want it this way, can be reached so, and haven't had it. */
export function usualFor(
  way: Way,
  rows: readonly Row[],
  whoOf: (PatNum: number) => Who | undefined,
  isGrouped: boolean,
  prefs: Prefs,
): readonly Row[] {
  const sent = Number(prefOf(prefs, wayWords[way].pref));
  return rows.filter((row) => {
    const who = whoOf(row.PatNum);
    const reached = isGrouped ? whoOf(who?.Guarantor ?? 0) : who;
    if (!who || !reached || row.Confirmed === sent) return false;
    if (way === "text")
      return (
        reached.PreferConfirmMethod === "TextMessage" &&
        contactOf(who, whoOf(who.Guarantor), isGrouped).way === "TextMessage"
      );
    return reached.PreferConfirmMethod === "Email" && emailOf(who, reached, isGrouped) !== "";
  });
}

/** A child without an address of their own has the guarantor's. */
const emailOf = (who: Who, guarantor: Who | undefined, isGrouped: boolean): string =>
  isGrouped ? (guarantor?.Email ?? "") : who.Email || (guarantor?.Email ?? "");

/** Whom a message reaches, and who gets none and why, as far as it can be known here. The API has the last word. */
export function messagesFor(
  way: Way,
  rows: readonly Row[],
  whoOf: (PatNum: number) => Who | undefined,
  isGrouped: boolean,
  nameOf: (who: Who) => string,
  prefs: Prefs,
): { messages: readonly Message[]; left: readonly LeftOut[] } {
  const groups = new Map<number, Row[]>();
  for (const row of rows) {
    const key = isGrouped ? (whoOf(row.PatNum)?.Guarantor ?? row.PatNum) : -row.AptNum;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const messages: Message[] = [];
  const left: LeftOut[] = [];
  for (const all of groups.values()) {
    const [visit] = all;
    const who = visit && whoOf(visit.PatNum);
    if (!visit || !who) continue;
    const guarantor = whoOf(who.Guarantor);
    const reached = (isGrouped && guarantor) || who;
    const to = way === "text" ? reached.WirelessPhone : emailOf(who, guarantor, isGrouped);
    const isUnsure = reached.TxtMsgOk === "Unknown" && isPrefOn(prefs, "TextMsgOkStatusTreatAsNo");
    const why =
      to.trim() === ""
        ? way === "text"
          ? "No wireless phone number"
          : "No email address"
        : way === "text" && (reached.TxtMsgOk === "No" || isUnsure)
          ? `${to}: not OK to text`
          : null;
    const name = nameOf(reached);
    if (why) left.push({ PatNum: reached.PatNum, name, why });
    else
      messages.push({
        PatNum: reached.PatNum,
        to,
        name,
        AptNums: all.map((row) => row.AptNum),
        rows: all,
        isFamily: all.length > 1,
        who,
        visit,
      });
  }
  return { messages, left };
}

/** The practice's texts to begin with. An email to a family has the one of the postcard, as it always had. */
export function textsOf(way: Way, hasFamilies: boolean, prefs: Prefs): readonly Text[] {
  const pref = (name: string) => prefOf(prefs, name);
  const { noun } = wayWords[way];
  const isText = way === "text";
  const one = {
    id: "one",
    label: hasFamilies ? `${noun} to one patient` : noun,
    subject: isText ? null : pref("ConfirmEmailSubject"),
    body: pref(isText ? "ConfirmTextMessage" : "ConfirmEmailMessage"),
  };
  const family = {
    id: "family",
    label: `${noun} to a family, with [FamilyApptList]`,
    subject: null,
    body: pref(isText ? "ConfirmTextFamMessage" : "ConfirmPostcardFamMessage"),
  };
  return hasFamilies ? [one, family] : [one];
}

/** What goes out to this one. */
export function bodyOf(
  way: Way,
  { isFamily, rows, who, visit }: Message,
  texts: readonly Pick<Text, "id" | "body">[],
  whoOf: (PatNum: number) => Who | undefined,
  lists: MessageLists,
): string {
  const bodyFor = (id: string) => texts.find((text) => text.id === id)?.body ?? "";
  const visitOf = (row: Row) => ({ ...row, ProvNum: row.ProvNum });
  const body = isFamily
    ? bodyFor("family").replaceAll("[FamilyApptList]", () =>
        rows.flatMap((row) => whoOf(row.PatNum) ?? []).length === 0
          ? ""
          : rows
              .map((row) => {
                const each = whoOf(row.PatNum);
                return each ? familyLine(each, visitOf(row), lists) : "";
              })
              .filter(Boolean)
              .join("\r\n"),
      )
    : filled(bodyFor("one"), who, visitOf(visit), lists);
  return way === "email" ? withPostalAddress(body, visit.ClinicNum ?? who.ClinicNum, lists) : body;
}

const statusWords: Partial<Record<Row["AptStatus"], string>> = {
  Broken: "The appointment was broken meanwhile",
  Complete: "The appointment is complete by now",
  UnschedList: "The appointment is on the unscheduled list by now",
};
/** Why a message about these visits isn't right any more. `null`: all is as it was when they were marked. */
export function changedSince(before: readonly Row[], now: readonly Row[], defs: Lists<"Defs">["Defs"]): string | null {
  for (const one of before) {
    const row = now.find(({ AptNum }) => AptNum === one.AptNum);
    if (!row) return "The appointment was deleted meanwhile";
    if (row.AptStatus !== one.AptStatus)
      return statusWords[row.AptStatus] ?? "The appointment isn't scheduled any more";
    if (row.AptDateTime?.slice(0, 10) !== one.AptDateTime?.slice(0, 10))
      return "The appointment was moved to another day meanwhile";
    if (row.Confirmed !== one.Confirmed) {
      const name = defs.find(({ DefNum }) => DefNum === row.Confirmed)?.ItemName ?? "another one";
      return `The status was changed meanwhile: ${name}`;
    }
  }
  return null;
}
