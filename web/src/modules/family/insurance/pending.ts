// SPDX-License-Identifier: AGPL-3.0-or-later
// Pending insurance, as the patient entered it: which carrier and which plan it could be, and what it needs before it becomes a plan.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

type Pending = Schemas["InsPending"];
type Carrier = ListRows["Carriers"];
type Plan = Schemas["InsPlan"];

/** What one may change. */
export interface Entry {
  PatNumSubscriber: number | null;
  Relationship: Schemas["Relat"];
  Ordinal: number;
  CarrierName: string;
  Phone: string;
  GroupName: string;
  GroupNum: string;
  Employer: string;
  SubscriberID: string;
}

export const entryOf = (one: Pending): Entry => ({
  PatNumSubscriber: one.PatNumSubscriber ?? null,
  Relationship: one.Relationship ?? "Self",
  Ordinal: one.Ordinal ?? 0,
  CarrierName: one.CarrierName ?? "",
  Phone: one.Phone ?? "",
  GroupName: one.GroupName ?? "",
  GroupNum: one.GroupNum ?? "",
  Employer: one.Employer ?? "",
  SubscriberID: one.SubscriberID ?? "",
});

/** Without dashes and spaces. */
export const plainID = (text: string): string => text.replaceAll(/[- ]/g, "").trim();
const plain = (text: string | undefined): string => (text ?? "").trim().toLowerCase();

export const tidy = (entry: Entry): Entry => ({
  ...entry,
  SubscriberID: plainID(entry.SubscriberID),
  CarrierName: entry.CarrierName.trim(),
  Phone: entry.Phone.trim(),
  GroupName: entry.GroupName.trim(),
  GroupNum: entry.GroupNum.trim(),
  Employer: entry.Employer.trim(),
});

/** Only what was typed. */
export function changesOf(entry: Entry, before: Entry): Partial<Entry> {
  const tidied = tidy(entry);
  const typed = Object.keys(entry).filter((name) => entry[name as keyof Entry] !== before[name as keyof Entry]);
  return Object.fromEntries(typed.map((name) => [name, tidied[name as keyof Entry]]));
}

/** Why it can't be saved, or nothing. */
export function faultOf(entry: Entry, PatNum: number): string | undefined {
  if (!entry.PatNumSubscriber) return "A subscriber is required.";
  if (!plainID(entry.SubscriberID)) return "The subscriber ID is blank.";
  const isSelf = entry.Relationship === "Self";
  if (entry.PatNumSubscriber === PatNum && !isSelf)
    return "The patient is the subscriber, so the relationship must be Self.";
  if (entry.PatNumSubscriber !== PatNum && isSelf)
    return "The relationship is Self, so the subscriber must be the patient.";
  return undefined;
}

const firstWord = (name: string): string => name.split(" ").find(Boolean) ?? "";
const byName = (one: Carrier, other: Carrier) => one.CarrierName.localeCompare(other.CarrierName);

/** Those of exactly this name first, then those that are like it. */
export function carriersLike(name: string, carriers: readonly Carrier[]): { isExact: boolean; carrier: Carrier }[] {
  const wanted = plain(name);
  if (!wanted) return [];
  const shown = carriers.filter((one) => !one.IsHidden).toSorted(byName);
  const isNear = (one: Carrier) => {
    const own = plain(one.CarrierName);
    if (!own || own === wanted) return false;
    if (own.includes(wanted) || wanted.includes(own)) return true;
    return firstWord(wanted).length >= 3 && firstWord(own) === firstWord(wanted);
  };
  return [
    ...shown.filter((one) => plain(one.CarrierName) === wanted).map((carrier) => ({ isExact: true, carrier })),
    ...shown.filter(isNear).map((carrier) => ({ isExact: false, carrier })),
  ];
}

/** Of the carrier's plans those with the group number and the employer that were entered. */
export function plansLike(
  { GroupNum, Employer }: Pick<Entry, "GroupNum" | "Employer">,
  plans: readonly Plan[],
  employers: readonly ListRows["Employers"][],
): readonly Plan[] {
  const group = plainID(GroupNum).toLowerCase();
  const employer = plain(Employer);
  const nameOf = (one: Plan) => plain(employers.find((row) => row.EmployerNum === one.EmployerNum)?.EmpName);
  return plans.filter(
    (one) => (!group || plainID(one.GroupNum ?? "").toLowerCase() === group) && (!employer || nameOf(one) === employer),
  );
}

/** What others of the family entered for the same insurance. */
export const sameInsurance = (
  now: Pending,
  all: readonly Schemas["InsPendingToChoose"][],
): readonly Schemas["InsPendingToChoose"][] =>
  all.filter(
    (one) =>
      one.InsPendingNum !== now.InsPendingNum &&
      one.PatNum !== now.PatNum &&
      one.PatNumSubscriber === now.PatNumSubscriber &&
      plainID(one.SubscriberID).toLowerCase() === plainID(now.SubscriberID ?? "").toLowerCase() &&
      plain(one.CarrierName) === plain(now.CarrierName),
  );

/** What was done, a line for each thing. */
export const convertedText = (done: Schemas["InsPendingConvertResult"]): string =>
  [
    "Converted to insurance.",
    done.IsCarrierCreated && "A new carrier was created.",
    done.IsPlanCreated && "A new plan was created with default benefits.",
    (done.PatNumsChanged?.length ?? 0) > 1 && `Patients with new coverage: ${done.PatNumsChanged?.length}`,
    ...(done.Notes ?? []),
  ]
    .filter(Boolean)
    .join("\n");
