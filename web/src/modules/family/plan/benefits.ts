// SPDX-License-Identifier: AGPL-3.0-or-later
// The benefits of a plan as the simplified view has them: a box for each common one, which reads from the list and writes into it. What has
// no box stays a row. What a benefit pays is worked out by the API; here is only what it says.
import type { Schemas } from "../../../api/types";
import { isPrefOn, type ListRows } from "../../../app/lists";
import { toothShown } from "../../../app/teeth";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import type { Benefit } from "./draft";

type Category = ListRows["CovCats"]["EbenefitCat"];
type Level = Schemas["BenefitCoverageLevel"];

export interface BenefitLists {
  CovCats: readonly ListRows["CovCats"][];
  CodeGroups: readonly ListRows["CodeGroups"][];
}

// ---- What kind a benefit is ----

const none = (value: number | string | null | undefined): boolean => !value;
const noAmount = (one: Benefit) => one.MonetaryAmt === null || one.MonetaryAmt === undefined;
const noPercent = (one: Benefit) => one.Percent === null || one.Percent === undefined;
const isOfYear = ({ TimePeriod }: Benefit) => TimePeriod === "CalendarYear" || TimePeriod === "ServiceYear";
const hasNoQuantity = (one: Benefit) => none(one.Quantity) && (one.QuantityQualifier ?? "None") === "None";
const isForAllCodes = (one: Benefit) => none(one.CodeNum) && none(one.CodeGroupNum);

/** The category that the practice uses for it: the first that isn't hidden. */
export const categoryNum = ({ CovCats }: BenefitLists, category: Category): number | undefined =>
  CovCats.filter((one) => !one.IsHidden)
    .toSorted((one, other) => one.CovOrder - other.CovOrder)
    .find((one) => one.EbenefitCat === category)?.CovCatNum;

/** How often something is paid for, as "two in a calendar year". */
export function isFrequency(one: Benefit): boolean {
  if (one.BenefitType !== "Limitations" || !noAmount(one) || !noPercent(one) || one.CoverageLevel !== "None")
    return false;
  const period = one.TimePeriod ?? "None";
  if (one.QuantityQualifier === "Months" || one.QuantityQualifier === "Years") return period === "None";
  return (
    one.QuantityQualifier === "NumberOfServices" &&
    ["ServiceYear", "CalendarYear", "NumberInLast12Months"].includes(period)
  );
}
const isGroupFrequency = (one: Benefit) => isFrequency(one) && !none(one.CodeGroupNum);

/** Up to which age something is paid for. */
export const isAgeLimit = (one: Benefit): boolean =>
  !none(one.CodeGroupNum) &&
  one.BenefitType === "Limitations" &&
  noAmount(one) &&
  noPercent(one) &&
  !one.IsPatientOwn &&
  one.QuantityQualifier === "AgeLimit" &&
  one.CoverageLevel === "None";

/** A limit in dollars on a part of the work, which may count toward the yearly maximum or not. */
export function isLimitOfItsOwn(one: Benefit, lists: BenefitLists): boolean {
  const general = lists.CovCats.find((row) => row.CovCatNum === one.CovCatNum)?.EbenefitCat === "General";
  return (
    one.BenefitType === "Limitations" &&
    (one.QuantityQualifier ?? "None") === "None" &&
    !noAmount(one) &&
    !(isForAllCodes(one) && (none(one.CovCatNum) || general)) &&
    (isOfYear(one) || one.TimePeriod === "Lifetime")
  );
}

// ---- The yearly maximum ----

interface CodeLists extends BenefitLists {
  CovSpans: readonly Pick<ListRows["CovSpans"], "CovCatNum" | "FromCode" | "ToCode">[];
  ProcedureCodes: readonly Pick<ListRows["ProcedureCodes"], "CodeNum" | "ProcCode">[];
}

const isInCategory = (code: string, CovCatNum: number, { CovSpans }: CodeLists): boolean =>
  CovSpans.some((one) => one.CovCatNum === CovCatNum && one.FromCode <= code && code <= one.ToCode);

/** A group lists codes and ranges: "D0120,D0150-D0180". Both ends have the same letters and as many digits. */
function isInGroup(code: string, ProcCodes: string): boolean {
  const upper = code.toUpperCase();
  return ProcCodes.split(",").some((part) => {
    const entry = part.trim().toUpperCase();
    const [, letters, from = "", lettersTo, to = ""] = /^([A-Z]*)(\d+)-([A-Z]*)(\d+)$/.exec(entry) ?? [];
    if (from === "" || letters !== lettersTo || from.length !== to.length) return entry === upper;
    const digits = upper.slice(letters?.length);
    return (
      upper === `${letters}${digits}` &&
      /^\d+$/.test(digits) &&
      digits.length === from.length &&
      from <= digits &&
      digits <= to
    );
  });
}

/** The codes of a group as the practice has them, with their short names. */
export const codesOfGroup = (
  ProcCodes: string | undefined,
  codes: readonly Pick<ListRows["ProcedureCodes"], "ProcCode" | "AbbrDesc">[],
): readonly string[] =>
  codes
    .filter(({ ProcCode }) => isInGroup(ProcCode, ProcCodes ?? ""))
    .map(({ ProcCode, AbbrDesc }) => (AbbrDesc && AbbrDesc !== ProcCode ? `${ProcCode} - ${AbbrDesc}` : ProcCode));

const isSameLimit = (one: Benefit, other: Benefit, lists: BenefitLists): boolean => {
  const category = ({ CovCatNum }: Benefit) =>
    lists.CovCats.find((row) => row.CovCatNum === CovCatNum)?.EbenefitCat === "General" ? 0 : CovCatNum || 0;
  const kind = (row: Benefit) =>
    [
      row.CoverageLevel === "Family",
      row.TimePeriod === "Lifetime",
      category(row),
      row.CodeNum || 0,
      row.CodeGroupNum || 0,
    ].join();
  return kind(one) === kind(other);
};

/**
 * Whether a limit that somebody adds uses up the yearly maximum too, as the Windows app begins it: it does. Not decided is one on codes
 * that the category General doesn't have, such as orthodontics, which most plans keep apart. A patient's own begins as the plan's.
 */
export function yearlyOfNew(
  one: Benefit,
  benefits: readonly Benefit[],
  lists: CodeLists,
): NonNullable<Benefit["YearlyMaximum"]> {
  if (!isLimitOfItsOwn(one, lists)) return "Undecided";
  const ofPlan = one.IsPatientOwn
    ? benefits.find((row) => !row.IsPatientOwn && isLimitOfItsOwn(row, lists) && isSameLimit(row, one, lists))
    : undefined;
  if (ofPlan) return ofPlan.YearlyMaximum ?? "Undecided";
  const general = lists.CovCats.filter((row) => !row.IsHidden && row.EbenefitCat === "General").toSorted(
    (row, other) => row.CovOrder - other.CovOrder,
  )[0];
  const group = lists.CodeGroups.find((row) => row.CodeGroupNum === one.CodeGroupNum);
  const codes = lists.ProcedureCodes.filter(({ CodeNum, ProcCode }) =>
    one.CodeNum
      ? CodeNum === one.CodeNum
      : one.CodeGroupNum
        ? group && isInGroup(ProcCode, group.ProcCodes ?? "")
        : isInCategory(ProcCode, one.CovCatNum ?? 0, lists),
  );
  const isApart =
    general && codes.length > 0 && !codes.some(({ ProcCode }) => isInCategory(ProcCode, general.CovCatNum, lists));
  return isApart ? "Undecided" : "Counts";
}

// ---- The boxes ----

export type Box =
  | { kind: "max"; level: Level; category?: Category }
  | { kind: "deductible"; level: Level; category?: Category }
  | { kind: "percent"; category: Category }
  | { kind: "wait"; category: Category }
  | { kind: "ortho max" }
  | { kind: "ortho age" };

/** A percentage, months, years of age, or dollars: whatever the box is for. */
const amountOf = (box: Box): "Percent" | "Quantity" | "MonetaryAmt" =>
  box.kind === "percent" ? "Percent" : box.kind === "wait" || box.kind === "ortho age" ? "Quantity" : "MonetaryAmt";

export function isOfBox(box: Box, one: Benefit, lists: BenefitLists): boolean {
  if (!none(one.CodeGroupNum) || one.IsPatientOwn) return false;
  const isIn = (category: Category) => one.CovCatNum === categoryNum(lists, category) && !none(one.CovCatNum);
  if (box.kind === "ortho age")
    return (
      one.BenefitType === "Limitations" &&
      isIn("Orthodontics") &&
      noAmount(one) &&
      noPercent(one) &&
      one.QuantityQualifier === "AgeLimit"
    );
  if (!none(one.CodeNum)) return false;
  switch (box.kind) {
    case "wait":
      return one.BenefitType === "WaitingPeriod" && isIn(box.category);
    case "percent":
      return (
        one.BenefitType === "CoInsurance" && isIn(box.category) && noAmount(one) && hasNoQuantity(one) && isOfYear(one)
      );
    case "ortho max":
      return (
        one.BenefitType === "Limitations" &&
        isIn("Orthodontics") &&
        noPercent(one) &&
        hasNoQuantity(one) &&
        one.CoverageLevel !== "Family" &&
        one.TimePeriod === "Lifetime"
      );
    default:
      return (
        one.BenefitType === (box.kind === "max" ? "Limitations" : "Deductible") &&
        (box.category ? isIn(box.category) : none(one.CovCatNum) || isIn("General")) &&
        hasNoQuantity(one) &&
        isOfYear(one) &&
        one.CoverageLevel === box.level
      );
  }
}

const percents = [
  ["Diagnostic", "Diagnostic (includes x-ray)"],
  ["DiagnosticXRay", "X-Ray (if different)"],
  ["RoutinePreventive", "Routine Preventive"],
  ["Restorative", "Restorative"],
  ["Endodontics", "Endo"],
  ["Periodontics", "Perio"],
  ["OralSurgery", "Oral Surgery"],
  ["Crowns", "Crowns"],
  ["Prosthodontics", "Prosthodontics"],
  ["MaxillofacialProsth", "Maxillofacial Prosth"],
  ["Accident", "Accident"],
] as const satisfies readonly (readonly [Category, string])[];
const waits: ReadonlySet<Category> = new Set([
  "Restorative",
  "Endodontics",
  "Periodontics",
  "OralSurgery",
  "Crowns",
  "Prosthodontics",
]);

export const categoryRows: readonly { label: string; percent: Box; wait?: Box }[] = percents.map(
  ([category, label]) => ({
    label,
    percent: { kind: "percent", category },
    ...(waits.has(category) && { wait: { kind: "wait", category } }),
  }),
);

const both = (label: string, kind: "max" | "deductible", category?: Category) => ({
  label,
  individual: { kind, level: "Individual", ...(category && { category }) } as Box,
  family: { kind, level: "Family", ...(category && { category }) } as Box,
});
export const amountRows: readonly { label: string; individual: Box; family?: Box }[] = [
  both("Annual Max", "max"),
  both("General Deductible", "deductible"),
  both("Deductible, Diagnostic", "deductible", "Diagnostic"),
  both("Deductible, X-Ray", "deductible", "DiagnosticXRay"),
  both("Deductible, Preventive", "deductible", "RoutinePreventive"),
  { label: "Ortho Lifetime Max", individual: { kind: "ortho max" } },
  { label: "Ortho Percentage", individual: { kind: "percent", category: "Orthodontics" } },
  { label: "Ortho Through Age", individual: { kind: "ortho age" } },
];

/** One number for several categories that are mostly the same. */
export const quickGroups: readonly { label: string; boxes: readonly Box[] }[] = (
  [
    ["Diagnostic, x-ray, preventive", ["Diagnostic", "DiagnosticXRay", "RoutinePreventive"]],
    ["Restorative, endo, perio, oral surgery", ["Restorative", "Endodontics", "Periodontics", "OralSurgery"]],
    ["Crowns, prosthodontics", ["Crowns", "Prosthodontics"]],
  ] as const
).map(([label, categories]) => ({
  label,
  boxes: categories.map((category) => ({ kind: "percent" as const, category })),
}));

const allBoxes: readonly Box[] = [
  ...categoryRows.flatMap((row) => [row.percent, ...(row.wait ? [row.wait] : [])]),
  ...amountRows.flatMap((row) => [row.individual, ...(row.family ? [row.family] : [])]),
];

/** What stands in a box: dollars, a percentage, an age, or months also where it was entered in years. */
export function boxValue(box: Box, benefits: readonly Benefit[], lists: BenefitLists): number | null {
  const one = benefits.findLast((row) => isOfBox(box, row, lists));
  if (!one) return null;
  const value = one[amountOf(box)] ?? null;
  return box.kind === "wait" && one.QuantityQualifier === "Years" && value !== null ? value * 12 : value;
}

const yearOf = (MonthRenew: number) =>
  (MonthRenew === 0 ? "CalendarYear" : "ServiceYear") as "CalendarYear" | "ServiceYear";

function newFor(box: Box, lists: BenefitLists, MonthRenew: number): Benefit {
  const TimePeriod = yearOf(MonthRenew);
  const ofCategory = (category: Category) => ({ CovCatNum: categoryNum(lists, category) ?? null });
  const empty = {
    CoverageLevel: "None",
    Percent: null,
    MonetaryAmt: null,
    Quantity: 0,
    QuantityQualifier: "None",
  } as const;
  switch (box.kind) {
    case "percent":
      return { ...empty, BenefitType: "CoInsurance", TimePeriod, ...ofCategory(box.category) };
    case "wait":
      return {
        ...empty,
        BenefitType: "WaitingPeriod",
        TimePeriod,
        QuantityQualifier: "Months",
        ...ofCategory(box.category),
      };
    case "ortho max":
      return { ...empty, BenefitType: "Limitations", TimePeriod: "Lifetime", ...ofCategory("Orthodontics") };
    case "ortho age":
      return {
        ...empty,
        BenefitType: "Limitations",
        TimePeriod: "None",
        QuantityQualifier: "AgeLimit",
        ...ofCategory("Orthodontics"),
      };
    default:
      return {
        ...empty,
        BenefitType: box.kind === "max" ? "Limitations" : "Deductible",
        TimePeriod,
        CoverageLevel: box.level,
        CovCatNum: null,
        ...(box.category && ofCategory(box.category)),
      };
  }
}

/** An empty box takes the benefit away. Filled again it is the stored one again, with its number. */
export function setBox(
  box: Box,
  value: number | null,
  benefits: readonly Benefit[],
  { stored, lists, MonthRenew }: { stored: readonly Benefit[]; lists: BenefitLists; MonthRenew: number },
): readonly Benefit[] {
  const isOf = (one: Benefit) => isOfBox(box, one, lists);
  const others = benefits.filter((one) => !isOf(one));
  if (value === null) return others;
  const base = benefits.findLast(isOf) ?? stored.find(isOf) ?? newFor(box, lists, MonthRenew);
  const next = {
    ...base,
    [amountOf(box)]: value,
    ...(box.kind === "wait" && { QuantityQualifier: "Months" as const }),
  };
  const at = benefits.findLastIndex(isOf);
  return at < 0
    ? [...benefits, next]
    : benefits.flatMap((one, index) => (index === at ? [next] : isOf(one) ? [] : [one]));
}

const isHiddenGroup = (one: Benefit, { CodeGroups }: BenefitLists): boolean =>
  !none(one.CodeGroupNum) && (CodeGroups.find((row) => row.CodeGroupNum === one.CodeGroupNum)?.IsHidden ?? false);

export interface Row {
  /** Where it stands in the whole list. */
  at: number;
  benefit: Benefit;
}

/** Every benefit, without those of code groups that were retired: these are kept and don't show. */
export const shownRows = (benefits: readonly Benefit[], lists: BenefitLists): readonly Row[] =>
  benefits.flatMap((benefit, at) => (isHiddenGroup(benefit, lists) ? [] : [{ at, benefit }]));

/** What has neither a box nor a line of its own in the simplified view. */
export const otherRows = (benefits: readonly Benefit[], lists: BenefitLists): readonly Row[] =>
  shownRows(benefits, lists).filter(
    ({ benefit }) =>
      !isAgeLimit(benefit) && !isGroupFrequency(benefit) && !allBoxes.some((box) => isOfBox(box, benefit, lists)),
  );

const needed: readonly Category[] = [...percents.map(([category]) => category), "General", "Orthodontics"];

/** Why the simplified view can't show this plan, or nothing. */
export function notSimple(
  benefits: readonly Benefit[],
  lists: BenefitLists,
  prefs: readonly ListRows["Prefs"][],
): string | undefined {
  if (isPrefOn(prefs, "PracticeIsMedicalOnly")) return "The simplified view is for dental plans.";
  if (needed.some((one) => categoryNum(lists, one) === undefined))
    return "The practice's insurance categories don't have all that the simplified view needs.";
  const text = (one: Benefit | undefined) => JSON.stringify({ ...one, BenefitNum: null });
  const isDouble = allBoxes.some((box) => {
    const [first, ...others] = benefits.filter((one) => isOfBox(box, one, lists));
    return others.some((one) => text(one) !== text(first));
  });
  if (isDouble) return "This plan has two different benefits for one box of the simplified view.";
  if (benefits.some((one) => one.YearlyMaximum === "Counts" && isOfBox({ kind: "ortho max" }, one, lists)))
    return "The simplified view does not show whether the limit for orthodontics counts toward the yearly maximum, and this plan has one that does.";
  return undefined;
}

// ---- Frequencies and ages ----

export const frequencies = ["Every # Years", "# Per Benefit Year", "Every # Months", "# in Last 12 Months"] as const;
export type Frequency = (typeof frequencies)[number];

export function frequencyOf(one: Benefit): Frequency {
  if (one.QuantityQualifier === "Years") return "Every # Years";
  if (isOfYear(one)) return "# Per Benefit Year";
  return one.QuantityQualifier === "Months" ? "Every # Months" : "# in Last 12 Months";
}

export function withFrequency(one: Benefit, frequency: Frequency, MonthRenew: number): Benefit {
  const kind: Record<Frequency, Pick<Benefit, "QuantityQualifier" | "TimePeriod">> = {
    "Every # Years": { QuantityQualifier: "Years", TimePeriod: "None" },
    "# Per Benefit Year": { QuantityQualifier: "NumberOfServices", TimePeriod: yearOf(MonthRenew) },
    "Every # Months": { QuantityQualifier: "Months", TimePeriod: "None" },
    "# in Last 12 Months": { QuantityQualifier: "NumberOfServices", TimePeriod: "NumberInLast12Months" },
  };
  return { ...one, ...kind[frequency] };
}

const limitOf = (CodeGroupNum: number): Benefit => ({
  BenefitType: "Limitations",
  CoverageLevel: "None",
  CodeGroupNum,
  CovCatNum: null,
  CodeNum: null,
  Percent: null,
  MonetaryAmt: null,
  TreatArea: "None",
  TimePeriod: "None",
  Quantity: 0,
});
export const newFrequency = (CodeGroupNum: number): Benefit => ({
  ...limitOf(CodeGroupNum),
  QuantityQualifier: "Years",
});
export const newAgeLimit = (CodeGroupNum: number): Benefit => ({
  ...limitOf(CodeGroupNum),
  QuantityQualifier: "AgeLimit",
});

export interface GroupRow {
  group: ListRows["CodeGroups"];
  /** `null`: nothing is entered for this group yet. */
  at: number | null;
  benefit: Benefit;
}

/** A line for each that is entered, and an empty one for each group that the practice wants to be asked for. */
function groupRows(
  benefits: readonly Benefit[],
  { CodeGroups }: BenefitLists,
  isOf: (one: Benefit) => boolean,
  isAsked: (group: ListRows["CodeGroups"]) => boolean,
  make: (CodeGroupNum: number) => Benefit,
): readonly GroupRow[] {
  return CodeGroups.filter((one) => !one.IsHidden)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .flatMap((group): GroupRow[] => {
      const rows = benefits.flatMap((benefit, at) =>
        benefit.CodeGroupNum === group.CodeGroupNum && isOf(benefit) ? [{ group, at, benefit }] : [],
      );
      if (rows.length > 0) return rows;
      return isAsked(group) ? [{ group, at: null, benefit: make(group.CodeGroupNum) }] : [];
    });
}
export const frequencyRows = (benefits: readonly Benefit[], lists: BenefitLists): readonly GroupRow[] =>
  groupRows(benefits, lists, isGroupFrequency, (one) => one.ShowInFrequency, newFrequency);
export const ageRows = (benefits: readonly Benefit[], lists: BenefitLists): readonly GroupRow[] =>
  groupRows(benefits, lists, isAgeLimit, (one) => one.ShowInAgeLimit, newAgeLimit);

/** `at` null adds it; `next` null takes it away. */
export const put = (benefits: readonly Benefit[], at: number | null, next: Benefit | null): readonly Benefit[] =>
  at === null
    ? next
      ? [...benefits, next]
      : benefits
    : benefits.flatMap((one, index) => (index !== at ? [one] : next ? [next] : []));

/**
 * The same for one that was opened a while ago. The list may have another order since, and after a save its rows have numbers. `null`: it
 * isn't there any more.
 */
export function placeOf(one: Benefit, benefits: readonly Benefit[]): number | null {
  const text = (row: Benefit) => JSON.stringify({ ...row, BenefitNum: null });
  const at = [
    benefits.indexOf(one),
    benefits.findIndex((row) => !none(row.BenefitNum) && row.BenefitNum === one.BenefitNum),
    benefits.findIndex((row) => none(one.BenefitNum) && text(row) === text(one)),
  ].find((index) => index >= 0);
  return at ?? null;
}

// ---- The benefit year ----

/** All yearly benefits follow the year of the plan. */
export const inYear = (benefits: readonly Benefit[], MonthRenew: number): readonly Benefit[] => {
  const TimePeriod = yearOf(MonthRenew);
  return benefits.map((one) => (isOfYear(one) && one.TimePeriod !== TimePeriod ? { ...one, TimePeriod } : one));
};

/** What is stored: a frequency or an age without a number is none. */
export const toStore = (benefits: readonly Benefit[], MonthRenew: number): readonly Benefit[] =>
  inYear(benefits, MonthRenew).filter((one) => !((isGroupFrequency(one) || isAgeLimit(one)) && none(one.Quantity)));

// ---- One benefit in full ----

export const canHaveTeeth = (one: Benefit): boolean =>
  one.BenefitType === "Exclusions" || (one.BenefitType === "Limitations" && one.QuantityQualifier === "AgeLimit");

/** Why it can't be taken, in the order in which the Windows app looks. */
export function benefitFault(one: Benefit, hasPatient: boolean): string | undefined {
  const { Percent, MonetaryAmt, Quantity = 0, QuantityQualifier = "None", BenefitType } = one;
  const named = [one.CovCatNum, one.CodeNum, one.CodeGroupNum].filter((value) => !none(value)).length;
  const isLimit = isFrequency(one) || isAgeLimit(one);
  const faults: readonly (readonly [boolean, string])[] = [
    [
      QuantityQualifier === "AgeLimit" && Quantity === 0,
      "Enter an age greater than 0 to denote coverage through that year.",
    ],
    [named > 1, "You may only enter one of Category, or Proc Code, or Code Group."],
    [Boolean(one.IsPatientOwn) && !hasPatient, "Not allowed to check the Pat box because no patient is available."],
    [
      BenefitType !== "CoInsurance" && (Percent ?? 0) > 0,
      "Not allowed to enter a percentage unless type is CoInsurance.",
    ],
    [(MonetaryAmt ?? 0) < 0, "Amount can not be negative."],
    [
      !noAmount(one) && !["Limitations", "Deductible", "CoPayment"].includes(BenefitType),
      "An amount is only allowed for limitations, deductibles and copayments.",
    ],
    [Quantity > 0 && QuantityQualifier === "None", "A quantity needs a quantity qualifier."],
    [
      BenefitType === "WaitingPeriod" && QuantityQualifier !== "Months" && QuantityQualifier !== "Years",
      "Waiting period must be months or years.",
    ],
    [
      BenefitType === "WaitingPeriod" && named === 0,
      "Waiting period must have a codegroup, category, or procedure code.",
    ],
    [
      isLimit && !none(one.CovCatNum),
      "Category cannot be used for this limitation benefit. Use Proc Code or Code Group instead.",
    ],
    [isLimit && Quantity <= 0, "Frequency Limitations cannot have a quantity of zero."],
    [
      !isFrequency(one) && (one.TreatArea ?? "None") !== "None",
      "Treatment Area can only be used for limitation benefits.",
    ],
    [
      Boolean(one.ToothRange?.trim()) && !canHaveTeeth(one),
      "Teeth can only be entered for exclusions and age limitations.",
    ],
  ];
  return faults.find(([is]) => is)?.[1];
}

/** As it goes into the list: a decision about the yearly maximum only where there can be one. */
export const finished = (one: Benefit, lists: BenefitLists): Benefit =>
  isLimitOfItsOwn(one, lists) || (one.YearlyMaximum ?? "Undecided") === "Undecided"
    ? one
    : { ...one, YearlyMaximum: "Undecided" };

/** What the benefit is for: a code group, a category, or a code. */
export function subjectOf(
  one: Benefit,
  { CovCats, CodeGroups }: BenefitLists,
  codes: readonly ListRows["ProcedureCodes"][],
): string {
  const group = CodeGroups.find((row) => row.CodeGroupNum === one.CodeGroupNum);
  if (group) return `${group.GroupName}${group.IsHidden ? " (hidden)" : ""}`;
  const category = CovCats.find((row) => row.CovCatNum === one.CovCatNum);
  if (category) return category.Description;
  const code = codes.find((row) => row.CodeNum === one.CodeNum);
  return code ? [code.ProcCode, code.AbbrDesc].filter(Boolean).join("-") : "";
}

// ---- Teeth ----

const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => String(from + at));
const letters = [..."ABCDEFGHIJKLMNOPQRST"];
/** Permanent, primary, and those that are one more than there should be. A range is of one kind. */
const kinds: readonly (readonly string[])[] = [upTo(1, 32), letters, upTo(51, 82), letters.map((one) => `${one}S`)];
const everyTooth = kinds.flat();

/** "2,15" or "23-26,7-10" in the practice's own numbers, as it is stored: each tooth, with commas between them. */
export function readTeeth(typed: string, numbering: Numbering): { stored: string; fault: string | null } {
  const toothOf = (text: string) => everyTooth.find((one) => toothShown(one, numbering) === text.toUpperCase());
  const found = new Set<string>();
  for (const entry of typed.replace(/\s+/g, "").split(",").filter(Boolean)) {
    const single = toothOf(entry);
    if (single) {
      found.add(single);
      continue;
    }
    // One numbering has dashes in its own numbers, so each dash may be the one between the two ends.
    const dashes = [...entry.matchAll(/-/g)].map(({ index }) => index);
    const [first, last] =
      dashes
        .map((at) => [toothOf(entry.slice(0, at)), toothOf(entry.slice(at + 1))] as const)
        .find(([one, other]) => one && other) ?? [];
    if (!first || !last) return { stored: "", fault: `${entry} is not a valid tooth number.` };
    const kind = kinds.find((one) => one.includes(first) && one.includes(last));
    if (!kind) return { stored: "", fault: `${entry} is not a valid range. Both ends must be the same kind of tooth.` };
    const [from = 0, to = 0] = [kind.indexOf(first), kind.indexOf(last)].toSorted((one, other) => one - other);
    for (const tooth of kind.slice(from, to + 1)) found.add(tooth);
  }
  return { stored: everyTooth.filter((one) => found.has(one)).join(","), fault: null };
}
