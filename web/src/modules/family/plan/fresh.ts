// SPDX-License-Identifier: AGPL-3.0-or-later
// A new plan for a patient before anything of it is stored: how its page finds it, what stands in it, and how it gets to what a save has made.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { type Benefit, type Draft, mergeOf } from "./draft";

type Edit = Schemas["InsPlanEdit"];

/** Whom the plan is for. */
export interface Fresh {
  PatNum: number;
  Subscriber: number;
  /** `null`: to be chosen on the page. */
  Relationship: Schemas["Relat"] | null;
  Ordinal: number;
}

const relations: ReadonlySet<string> = new Set<Schemas["Relat"]>([
  "Self",
  "Spouse",
  "Child",
  "Employee",
  "HandicapDep",
  "SignifOther",
  "InjuredPlaintiff",
  "LifePartner",
  "Dependent",
]);

/** All of it stands in the address, so the page that is loaded anew is the same empty plan, and nothing has to be stored for it. */
export const freshAddress = ({ PatNum, Subscriber, Relationship, Ordinal }: Fresh): string =>
  `/insurance/plans/new?patient=${PatNum}&subscriber=${Subscriber}${Relationship ? `&relation=${Relationship}` : ""}&order=${Ordinal}`;

export function freshIn(search: string): Fresh | null {
  const query = new URLSearchParams(search);
  const number = (name: string) => {
    const value = Number(query.get(name));
    return Number.isInteger(value) && value > 0 ? value : 0;
  };
  const PatNum = number("patient");
  if (!PatNum) return null;
  const Subscriber = number("subscriber") || PatNum;
  const relation = query.get("relation") ?? "";
  // Self is the subscriber, and nobody else.
  const isRight = relations.has(relation) && (relation === "Self") === (Subscriber === PatNum);
  const Relationship = isRight ? (relation as Schemas["Relat"]) : Subscriber === PatNum ? "Self" : null;
  return { PatNum, Subscriber, Relationship, Ordinal: number("order") || 1 };
}

const benefit = (CovCatNum: number | undefined, more: Partial<Benefit>): Benefit =>
  ({
    BenefitType: "CoInsurance",
    CodeGroupNum: null,
    CodeNum: null,
    CovCatNum: CovCatNum ?? null,
    CoverageLevel: "None",
    IsPatientOwn: false,
    MonetaryAmt: null,
    Percent: null,
    Quantity: 0,
    QuantityQualifier: "None",
    TimePeriod: "CalendarYear",
    ToothRange: "",
    TreatArea: "None",
    YearlyMaximum: "Undecided",
    ...more,
  }) as Benefit;

/** What the practice begins every new plan with: a percentage for each category that has one, and no deductible for what prevents. */
export function firstBenefits(all: readonly ListRows["CovCats"][]): readonly Benefit[] {
  const shown = all.filter((one) => !one.IsHidden).toSorted((one, other) => one.CovOrder - other.CovOrder);
  const free = (["Diagnostic", "RoutinePreventive"] as const).flatMap((kind) => {
    const found = shown.find((one) => one.EbenefitCat === kind);
    return found ? [found] : [];
  });
  return [
    ...shown
      .filter((one) => one.DefaultPercent !== -1)
      .map((one) => benefit(one.CovCatNum, { Percent: one.DefaultPercent })),
    ...free.map((one) =>
      benefit(one.CovCatNum, { BenefitType: "Deductible", CoverageLevel: "Individual", MonetaryAmt: 0 }),
    ),
  ];
}

type Person = Schemas["Patient"];
const named = ({ PatNum = 0, LName = "", FName = "", MiddleI = "", Preferred = "" }: Person) => ({
  PatNum,
  LName,
  FName,
  MiddleI,
  Preferred,
});

/** As the API answers once it has made the plan, but with no numbers: there is nothing yet. */
export function freshEdit(
  { PatNum, Subscriber, Ordinal }: Fresh,
  {
    patient,
    family,
    Employers,
    CovCats,
  }: {
    patient: Person;
    /** The subscriber's. */
    family: readonly Person[];
    Employers: readonly ListRows["Employers"][];
    CovCats: readonly ListRows["CovCats"][];
  },
): Edit {
  const subscriber = family.find((one) => one.PatNum === Subscriber);
  const { EmployerNum } = subscriber ?? {};
  return {
    Plan: { IsBlueBookEnabled: true, HasPpoSubstWriteoffs: true },
    Carrier: null,
    EmployerName: (EmployerNum && Employers.find((one) => one.EmployerNum === EmployerNum)?.EmpName) || "",
    Benefits: [...firstBenefits(CovCats)],
    SubstitutionLinks: [],
    InsSub: { Subscriber, SubscriberID: subscriber?.MedicaidID ?? "", ReleaseInfo: true, AssignBen: true },
    PatPlan: { PatNum, Ordinal, Relationship: "Self", IsPending: false, PatID: "" },
    OtherSubscriptionCount: 0,
    OtherSubscribers: { Items: [], Count: 0, HasMore: false },
    Subscriber: subscriber ? named(subscriber) : null,
    SubscriberFamily: family.map((one) => ({ ...named(one), PatStatus: one.PatStatus ?? "Patient" })),
    Patient: named(patient),
    Adjustments: [],
    DateLastBenefitRequest: null,
    DateBenefitsVerified: null,
    DateEligibilityVerified: null,
    Covers: { PatNums: [PatNum] },
  };
}

/** A plan that was picked from the list instead: who is to be covered stays. */
export const forSame = (plan: Edit, whom: Edit): Edit => ({
  ...plan,
  InsSub: whom.InsSub ?? null,
  PatPlan: whom.PatPlan ?? null,
  Patient: whom.Patient,
  Subscriber: whom.Subscriber,
  SubscriberFamily: whom.SubscriberFamily,
  Covers: whom.Covers,
});

/** What a row says, without its number; a member that says nothing may be left out. */
const saying = ({ BenefitNum: _, YearlyMaximum = "Undecided", ...row }: Benefit) =>
  JSON.stringify(
    Object.entries({ YearlyMaximum, ...row })
      .filter(([, value]) => value !== null)
      .toSorted(([one], [other]) => (one < other ? -1 : 1)),
  );

/** The benefits as they stand on the page. One that the API has made just so is that one, and no new one in its place. */
export function asStored(rows: readonly Benefit[], stored: readonly Benefit[]): readonly Benefit[] {
  const left = [...stored];
  const now = rows.map((row) => {
    if (row.BenefitNum) return row;
    const at = left.findIndex((one) => saying(one) === saying(row));
    return at < 0 ? row : (left.splice(at, 1)[0] ?? row);
  });
  // The order says nothing: all the same rows are no change.
  const isAll = left.length === 0 && now.length === stored.length && now.every((one) => stored.includes(one));
  return isAll ? stored : now;
}

/** What stands on the page, put on what was made for it a moment ago. */
export function onMade(draft: Draft, before: Draft, made: Draft, isPicked: boolean): Draft {
  const next = mergeOf(draft, before, made);
  return isPicked ? next : { ...next, Benefits: asStored(draft.Benefits, made.Benefits) };
}

/**
 * A coverage that was begun and never saved: no window and no page saves a plan without a carrier. Whoever filled it in has closed the
 * browser, or is at it right now.
 */
export const isUnfinished = ({ Plan, PatPlan, OtherSubscriptionCount }: Edit): boolean =>
  Boolean(PatPlan) && !Plan.CarrierNum && OtherSubscriptionCount === 0;
