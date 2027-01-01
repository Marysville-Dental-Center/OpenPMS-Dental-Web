// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance that a patient typed without a field that picks one. The Windows app makes a plan of it at once. Here it goes to the patient's pending
// insurance, as what a picking field says does, and on the page Family somebody chooses the plan for it. What nobody can know from a name is said
// here first: who the subscriber is.
import type { Schemas } from "../../../api/types";
import { isSameName } from "./alike";
import { plainNumber, relations } from "./eform-rows";
import { type Around, type Edits, edited, hasNewInsurance, type Row } from "./rows";

type Person = Schemas["PatientNames"];
const sectionOf = (place: number) => `Insurance Policy ${place}`;
const nameOf = ({ FName = "", LName = "" }: Person): string => [FName, LName].filter(Boolean).join(" ");

/** Who is meant by a name as somebody writes it. Of several nobody can tell. */
export function subscriberNamed(said: string, people: readonly Person[]): number | null {
  const words = said.trim().replace(/\s+/g, " ");
  if (!words) return null;
  const isOne = (one: Person) =>
    [nameOf(one), `${one.LName}, ${one.FName}`, one.FName, one.Preferred].some(
      (name) => Boolean(name?.trim()) && isSameName(name, words),
    );
  const found = people.filter(isOne);
  return found.length === 1 ? (found[0]?.PatNum ?? null) : null;
}

/** Of each place with new insurance two lines below what the form says: whose it is, and the entry that is made of it. */
export function withPending(rows: readonly Row[], around: Around, edits: Edits = {}, EFormNum?: number): Row[] {
  return ([1, 2] as const).reduce<Row[]>(
    (all, place) => {
      const own = all.filter(({ section }) => section === sectionOf(place));
      const last = own.at(-1);
      if (!last || !hasNewInsurance(own)) return all;
      const at = all.indexOf(last) + 1;
      return [...all.slice(0, at), ...linesOf(place, own, around, edits, EFormNum), ...all.slice(at)];
    },
    [...rows],
  );
}

function linesOf(place: 1 | 2, own: readonly Row[], around: Around, edits: Edits, EFormNum?: number): Row[] {
  const { chart } = around;
  const said = (key: string) => own.find((row) => row.key === `ins${place}${key}`)?.given?.trim() ?? "";
  const people = [...new Map([...chart.Members, ...chart.OtherPatients].map((one) => [one.PatNum, one])).values()];
  const section = sectionOf(place);
  const relation = relations.find(({ value, text }) =>
    [value, text].some((one) => isSameName(one, said("Relat"))),
  )?.value;

  const named = subscriberNamed(said("Subscriber"), people);
  const usual = named ?? (relation === "Self" ? chart.PatNum : null);
  const who: Row = {
    ...{ key: `pending ${place} subscriber`, section, name: "Subscriber in the chart", kind: "choice" },
    ...{ now: "", nowText: "", given: said("Subscriber"), isTicked: false },
    value: usual ? String(usual) : "",
    valueText: people
      .filter(({ PatNum }) => PatNum === usual)
      .map(nameOf)
      .join(""),
    choices: people.map((one) => ({ value: String(one.PatNum), text: nameOf(one) })),
  };
  // It says only for whom the next line is.
  const chosen: Row = { ...edited(who, edits[who.key], around), isTicked: false, why: "It goes with the line below." };
  const PatNumSubscriber = Number(chosen.value) || null;

  const SubscriberID = said("SubscriberID").replace(/[- ]/g, "");
  const CarrierName = said("CarrierName");
  const row: Row = {
    ...{ key: `pending ${place}`, section, name: "Pending Insurance", kind: "shown" },
    ...{ now: "", nowText: chart.Coverages[place - 1]?.CarrierName ?? "" },
    given: [CarrierName || "A new insurance", SubscriberID && `ID: ${SubscriberID}`].filter(Boolean).join(", "),
    ...{ value: "", valueText: "", isTicked: false },
  };
  const only = (hint: string, isSettled = false): Row[] => [chosen, { ...row, hint, isSettled }];
  if (!PatNumSubscriber)
    return only("Choose the subscriber first. Who isn't in the chart yet is added on the page Family.");
  if (!SubscriberID)
    return only("The subscriber ID is blank, so it can't be added. Add the insurance on the page Family.");
  const isSame = (one: { Subscriber?: number | null; SubscriberID?: string; CarrierName?: string }) =>
    one.Subscriber === PatNumSubscriber &&
    plainNumber(one.SubscriberID ?? "") === plainNumber(SubscriberID) &&
    isSameName(one.CarrierName, CarrierName);
  if (chart.InsPendings.some(({ PatNumSubscriber: Subscriber = null, ...one }) => isSame({ ...one, Subscriber })))
    return only("It waits already among the pending insurance of the patient.", true);
  const isCovered = chart.Coverages.some(isSame);

  const isOwn = PatNumSubscriber === chart.PatNum;
  const choices = relations.filter(({ value }) => (value === "Self") === isOwn);
  const usualRelation = isOwn ? "Self" : relation === "Self" ? "" : (relation ?? "");
  const item: Omit<Schemas["InsPendingToCreate"], "Relationship"> = {
    ...{ PatNum: chart.PatNum, PatNumSubscriber, Ordinal: place, CarrierName, SubscriberID },
    ...Object.fromEntries(
      (
        [
          ["GroupName", said("GroupName")],
          ["GroupNum", said("GroupNum")],
          ["Employer", said("EmployerName")],
          ["Phone", said("CarrierPhone")],
        ] as const
      ).filter(([, text]) => text),
    ),
    ...(EFormNum && { EFormNum }),
  };
  const line: Row = {
    ...row,
    kind: "relation",
    choices,
    value: usualRelation,
    valueText: choices.find(({ value }) => value === usualRelation)?.text ?? "",
    // The same with another group or telephone is a question for a person, and no other insurance.
    isTicked: usualRelation !== "" && !isCovered,
    hint: isCovered
      ? "The patient has this insurance already, and something else of it differs."
      : "It goes to the patient's pending insurance. On the page Family somebody chooses the plan for it.",
    does: { to: "Insurance", item },
  };
  // Another subscriber: what was chosen for the one before isn't meant any more.
  const edit = edits[line.key];
  const isMeant = edit?.value === undefined || choices.some(({ value }) => value === edit.value);
  return [chosen, edited(line, isMeant ? edit : undefined, around)];
}

/** Insurance of the form that the chart doesn't have, and that isn't set to go there either. */
export const insuranceLeft = (rows: readonly Row[]): boolean =>
  [1, 2].some((place) => {
    const own = rows.filter(({ section }) => section === sectionOf(place));
    const isDone = own.some((row) => row.key === `pending ${place}` && (row.isTicked || row.isSettled));
    return hasNewInsurance(own) && !isDone;
  });
