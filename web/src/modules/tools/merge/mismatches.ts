// SPDX-License-Identifier: AGPL-3.0-or-later
// Where two insurance plans differ: every field of Edit Insurance Plan, in its order, and the benefits as a whole (InsPlanMergeMismatches).
import type { Schemas } from "../../../api/types";
import { dollars } from "../../../ui/money";

type Plan = Schemas["InsPlan"];
type Benefit = Schemas["Benefit"];

/** By number: what the plan only names. */
export type NameList = readonly (readonly [num: number, name: string])[];
export interface Names {
  carriers: NameList;
  employers: NameList;
  feeScheds: NameList;
  claimForms: NameList;
  filingCodes: NameList;
  filingSubtypes: NameList;
  billingTypes: NameList;
}
export interface Mismatch {
  label: string;
  from: string;
  into: string;
}

const planTypes: Readonly<Record<string, string>> = {
  "": "Category Percentage",
  p: "PPO Percentage",
  f: "Medicaid or Flat Co-pay",
  c: "Capitation",
};
export const planTypeText = (type: string): string => planTypes[type] ?? type;

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const monthText = (month: number) => months[month - 1] ?? "Calendar Year";

const values: Readonly<Record<string, string>> = {
  PracticeDefault: "Practice Default",
  DoNothing: "Do Nothing",
  UseUcrFee: "Use Standard Provider Fee",
  InitialClaimOnly: "Initial Claim Only",
  InitialPlusVisit: "Initial Plus Visit",
  InitialPlusPeriodic: "Initial Plus Periodic",
};
const yesNo = (value: string) => (value === "Yes" || value === "No" ? value : "Use practice default");

type Show = (value: never) => string;
type Field = readonly [name: keyof Plan, label: string, show?: Show];

const fieldsFor = (names: Names): readonly Field[] => {
  const named =
    (list: NameList, none = "none") =>
    (num: number | null) =>
      num ? (list.find(([one]) => one === num)?.[1] ?? `#${num}`) : none;
  const feeSched = named(names.feeScheds);
  return [
    ["CarrierNum", "Carrier", named(names.carriers)],
    ["EmployerNum", "Employer", named(names.employers, "")],
    ["GroupName", "Group Name"],
    ["GroupNum", "Group Num"],
    ["DivisionNo", "Div. No."],
    ["TrojanID", "Trojan ID"],
    ["RxBIN", "BIN"],
    ["IsMedical", "Medical Insurance"],
    ["PlanType", "Plan Type", planTypeText],
    ["FeeSched", "Fee Schedule", feeSched],
    ["CopayFeeSched", "Patient Co-pay Amounts", feeSched],
    ["AllowedFeeSched", "Carrier Allowed Amounts: Out of Network", feeSched],
    ["ManualFeeSchedNum", "Carrier Allowed Amounts: Manual Blue Book", feeSched],
    ["IsBlueBookEnabled", "Use Blue Book"],
    ["ClaimFormNum", "Claim Form", named(names.claimForms)],
    ["FilingCode", "Filing Code", named(names.filingCodes)],
    ["FilingCodeSubtype", "Filing Code Subtype", named(names.filingSubtypes)],
    ["BillingType", "Billing Type", named(names.billingTypes)],
    ["CobRule", "COB Rule"],
    ["ExclusionFeeRule", "Exclusions"],
    ["InsPlansZeroWriteOffsOnAnnualMaxOverride", "Write-Offs for Non-Covered Services: Annual Max", yesNo],
    [
      "InsPlansZeroWriteOffsOnFreqOrAgingOverride",
      "Write-Offs for Non-Covered Services: Age or Frequency Limit",
      yesNo,
    ],
    ["HasPpoSubstWriteoffs", "PPO substitution calculate writeoffs"],
    ["UseAltCode", "Use Alternate Code"],
    ["ClaimsUseUCR", "Claims show standard fee, not billed fee"],
    ["ShowBaseUnits", "Claims show base units"],
    ["CodeSubstNone", "Don't Substitute Codes"],
    ["IsHidden", "Hidden"],
    ["HideFromVerifyList", "Don't Verify"],
    ["MonthRenew", "Benefit Year Renew Month", monthText],
    ["PerVisitPatAmount", "Per Visit Amounts: Patient Copay", dollars],
    ["PerVisitInsAmount", "Per Visit Amounts: Insurance", dollars],
    ["OrthoType", "Ortho Claim Type"],
    ["OrthoAutoProcFreq", "Ortho Auto Proc Period"],
    ["OrthoAutoProcCodeNumOverride", "Ortho Auto Proc", (num: number) => (num ? `CodeNum ${num}` : "default")],
    ["OrthoAutoFeeBilled", "Ortho Auto Fee", dollars],
    ["OrthoAutoClaimDaysWait", "Ortho: days to wait before the first automatic claim"],
    ["CanadianPlanFlag", "Canadian: Plan Flag"],
    ["CanadianDiagnosticCode", "Canadian: Diagnostic Code"],
    ["CanadianInstitutionCode", "Canadian: Institution Code"],
    ["DentaideCardSequence", "Canadian: Dentaide Card Sequence"],
    ["SopCode", "SOP Code"],
    ["PlanNote", "Plan Note"],
  ] as readonly Field[];
};

/** No number and 0 are the same, and so are no text and an empty one. */
const plain = (value: unknown): unknown => value || (value === false ? false : null);

function shown(value: unknown, show: Show | undefined): string {
  const text = show
    ? show(value as never)
    : typeof value === "boolean"
      ? value
        ? "Yes"
        : "No"
      : (values[String(value)] ?? String(value ?? ""));
  return text.trim() || "(blank)";
}

/** All that makes a benefit what it is, so that two lists can be compared in any order. */
const keyOf = (one: Benefit): string =>
  JSON.stringify([
    one.CovCatNum || null,
    one.BenefitType,
    one.Percent,
    one.MonetaryAmt?.toFixed(2),
    one.TimePeriod,
    one.QuantityQualifier,
    one.Quantity,
    one.CodeNum || null,
    one.CoverageLevel,
    one.CodeGroupNum || null,
    one.TreatArea,
    one.ToothRange ?? "",
    one.YearlyMaximum,
  ]);
/** Those of the plan itself. One that a single patient has for themselves doesn't count. */
const keysOf = (benefits: readonly Benefit[]) =>
  benefits
    .filter(({ PatPlanNum }) => !PatPlanNum)
    .map(keyOf)
    .sort();
const countText = (count: number) => (count === 1 ? "1 benefit" : `${count} benefits`);

interface Whole {
  plan: Plan;
  benefits: readonly Benefit[];
}
export function mismatchesOf(from: Whole, into: Whole, names: Names): readonly Mismatch[] {
  const found = fieldsFor(names)
    .filter(([name]) => plain(from.plan[name]) !== plain(into.plan[name]))
    .map(([name, label, show]) => ({
      label,
      from: shown(from.plan[name], show),
      into: shown(into.plan[name], show),
    }));
  const [own, kept] = [keysOf(from.benefits), keysOf(into.benefits)];
  if (own.join() === kept.join()) return found;
  return [
    ...found,
    { label: "Benefits", from: `${countText(own.length)}, not the same`, into: countText(kept.length) },
  ];
}
