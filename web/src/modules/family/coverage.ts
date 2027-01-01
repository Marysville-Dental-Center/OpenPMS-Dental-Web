// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance in short: a card for each coverage. What is left of the year is the API's own number (getPatientInsuranceSummary).
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";
import { insuranceTable } from "./insurance-rows";
import type { Lists } from "./lists";
import { amount, isPast, nameFL, personOf, spaced } from "./words";

type Item = Schemas["PatPlanSummaryItem"];

type Answer = Schemas["FamilyModule"];

export interface PlanCard {
  key: string;
  title: string;
  /** The carrier, where the title is the group. */
  about: string;
  /** Primary, Secondary, Other 3, or Medical; and Pending or Ended. */
  marks: readonly string[];
  /** Nothing when the plan has no yearly maximum. */
  left?: {
    text: string;
    /** What is used of it, 0 to 1: the bar fills with that, as on the other pages. */
    used: number;
  };
  rows: readonly { label: string; value: string; isAlert?: boolean }[];
}

/** A medical plan isn't counted among the dental ones. */
export function marks(items: readonly Pick<Item, "InsPlan">[]): readonly string[] {
  let dental = 0;
  return items.map(({ InsPlan }) => {
    if (InsPlan.IsMedical) return "Medical";
    dental += 1;
    return ["Primary", "Secondary"][dental - 1] ?? `Other ${dental}`;
  });
}

/** Instead of a name, and of a place among the others. */
export const unfinished = { title: "Insurance that was not finished", mark: "Not finished" };
/** It was begun and never saved: no window saves a plan without a carrier. */
export const isBegun = ({ InsPlan, Carrier }: { InsPlan: Item["InsPlan"]; Carrier?: Item["Carrier"] }): boolean =>
  !InsPlan.CarrierNum && !Carrier?.CarrierName;

/** $1,050, and $1,050.50 where there are cents, as on Overview. */
const short = (dollars: number): string => amount(dollars).replace(/\.00$/, "");

/** After what was paid and what is pending, as the Windows app has it under "Remaining". */
export function leftOf({ AnnualMax, RemainingAfterPending: Remaining }: Item): PlanCard["left"] {
  if (typeof AnnualMax !== "number" || typeof Remaining !== "number") return undefined;
  return {
    text: `${short(Remaining)} of ${short(AnnualMax)} left`,
    used: AnnualMax > 0 ? Math.min(1, Math.max(0, 1 - Remaining / AnnualMax)) : 1,
  };
}

/** As it is written for people. */
export const relationship = (one: Schemas["Relat"] = "Self"): string => spaced(one);

/** Notes are there to be seen. */
const filled = (rows: PlanCard["rows"]): PlanCard["rows"] =>
  rows.filter((row) => row.value).map((row) => (row.label.endsWith("Note") ? { ...row, isAlert: true } : row));

export function coverageCards(items: readonly Item[]): readonly PlanCard[] {
  const inOrder = items.toSorted((one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0));
  const names = marks(inOrder);
  return inOrder.map((item, at) => {
    const { PatPlan, InsSub, InsPlan, Carrier } = item;
    const carrier = Carrier?.CarrierName ?? "";
    const left = leftOf(item);
    return {
      key: `coverage ${PatPlan.PatPlanNum}`,
      title: InsPlan.GroupName || carrier || (isBegun(item) ? unfinished.title : ""),
      about: InsPlan.GroupName ? carrier : "",
      marks: [
        isBegun(item) ? unfinished.mark : (names[at] ?? ""),
        PatPlan.IsPending ? "Pending" : "",
        item.IsTerminated ? "Ended" : "",
      ].filter(Boolean),
      ...(left && { left }),
      rows: filled([
        { label: "Subscriber", value: item.Subscriber ? nameFL(item.Subscriber) : (item.SubscriberName ?? "") },
        // The one of this patient counts, when there is one.
        { label: "Subscriber ID", value: PatPlan.PatID || InsSub.SubscriberID || "" },
        { label: "Rel'ship to Sub", value: relationship(PatPlan.Relationship) },
        { label: "Group Number", value: InsPlan.GroupNum ?? "" },
        { label: "Ins Plan Note", value: InsPlan.PlanNote ?? "" },
        { label: "Subscriber Note", value: InsSub.SubscNote ?? "" },
      ]),
    };
  });
}

const nameOf = (person: ReturnType<typeof personOf>): string => (person ? nameFL(person) : "");

/** What a patient entered and nobody has taken over yet. */
export const pendingCards = (answer: Answer): readonly PlanCard[] =>
  (answer.InsPendings ?? []).map((one) => ({
    key: `pending ${one.InsPendingNum}`,
    title: one.GroupName || one.CarrierName || "",
    about: one.GroupName ? (one.CarrierName ?? "") : "",
    marks: ["Pending"],
    rows: filled([
      { label: "Subscriber", value: nameOf(personOf(answer, one.PatNumSubscriber)) },
      { label: "Subscriber ID", value: one.SubscriberID ?? "" },
      { label: "Rel'ship to Sub", value: relationship(one.Relationship) },
      { label: "Group Number", value: one.GroupNum ?? "" },
    ]),
  }));

/** One or none. Its rows are those of the whole table; an empty one is left out until somebody asks for it. */
export function discountCard(answer: Answer, lists: Lists, today: Day): readonly PlanCard[] {
  const { DiscountPlanSub: sub, DiscountPlan: plan } = answer;
  if (!sub) return [];
  const rows = insuranceTable(answer, lists, today).rows.filter(
    (row) => "discount" in row.values && row.label !== "Description",
  );
  return [
    {
      key: "discount",
      title: plan?.Description ?? "Discount plan not found",
      about: "",
      marks: ["Discount Plan", ...(isPast(sub.DateTerm, today) ? ["Ended"] : [])],
      rows: rows.map(({ label, values, isNote, look }) => ({
        label,
        value: values.discount ?? "",
        isAlert: Boolean(isNote || look?.isAlert),
      })),
    },
  ];
}
