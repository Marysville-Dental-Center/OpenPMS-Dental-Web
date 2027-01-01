// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of insurance: what the lists can't be saved with, the rules of the blue book, and a claim form as a file.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

// ---- Insurance categories -----------------------------------------------------------------------------------------------------------

export type Category = ListRows["CovCats"];
export type Span = ListRows["CovSpans"];
export const benefits: readonly Category["EbenefitCat"][] = [
  "None",
  "General",
  "Diagnostic",
  "Periodontics",
  "Restorative",
  "Endodontics",
  "MaxillofacialProsth",
  "Crowns",
  "Accident",
  "Orthodontics",
  "Prosthodontics",
  "OralSurgery",
  "RoutinePreventive",
  "DiagnosticXRay",
  "Adjunctive",
];

/** -1 is stored for none. */
export const percentShown = (stored: number): string => (stored === -1 ? "" : String(stored));
export function percentStored(typed: string): number | null {
  const text = typed.trim();
  if (text === "") return -1;
  return /^\d{1,3}$/.test(text) && Number(text) <= 100 ? Number(text) : null;
}

export const spansOf = (category: Category, spans: readonly Span[]): readonly Span[] =>
  spans
    .filter(({ CovCatNum }) => CovCatNum === category.CovCatNum)
    .toSorted((one, other) => (one.FromCode < other.FromCode ? -1 : 1));

/** In the United States a code is a D with four signs. Another one is asked about. */
export const isUsualCode = (code: string): boolean => /^D\w{4}$/.test(code);

// ---- Blue book ----------------------------------------------------------------------------------------------------------------------

export type Rule = Required<Schemas["InsBlueBookRule"]>;
export type Feature = "None" | "LegacyBlueBook" | "BlueBook";
/** In the order of their numbers in the preference. */
export const features: readonly { value: Feature; text: string }[] = [
  { value: "None", text: "None" },
  { value: "LegacyBlueBook", text: "Legacy Blue Book (Ver. 20.2 and earlier)" },
  { value: "BlueBook", text: "Blue Book" },
];
export const methods = ["Median", "Average", "Most Recent"] as const;
const matching: Readonly<Record<Rule["RuleType"], string>> = {
  InsurancePlan: "Insurance Plan",
  GroupNumber: "Group Number",
  InsuranceCarrier: "Insurance Carrier",
  InsuranceCarrierGroup: "Insurance Carrier Group",
  ManualBlueBookSchedule: "Insurance Plan",
  ProviderFee: "All",
};
export const hasLimit = ({ RuleType }: Rule): boolean =>
  RuleType !== "ManualBlueBookSchedule" && RuleType !== "ProviderFee";

export const ruleWords = (rule: Rule, usesPlan: boolean): { type: string; matching: string } => ({
  type:
    rule.RuleType === "ManualBlueBookSchedule"
      ? "Manual blue book fee schedule"
      : rule.RuleType === "ProviderFee"
        ? "Standard provider fee"
        : rule.RuleType === "InsurancePlan" && !usesPlan
          ? "Disabled"
          : "Allowed fees from received claims",
  matching: matching[rule.RuleType],
});

export interface BlueBook {
  feature: Feature;
  percent: string;
  usesPlan: boolean;
  method: number;
  rules: readonly { rule: Rule; limit: string }[];
}

export function blueBookFault({ percent, rules }: BlueBook): string | null {
  if (!/^\d{1,3}$/.test(percent.trim()) || Number(percent) > 100)
    return "Please enter a Standard Provider Fee Percent between 0 and 100.";
  return rules.every(({ limit }) => /^\d{1,9}$/.test(limit.trim())) ? null : "Limit value is invalid.";
}

/** Without a kind of limit there is none. */
export const rulesTo = (rules: BlueBook["rules"]) =>
  rules.map(({ rule: { InsBlueBookRuleNum, LimitType }, limit }) => ({
    InsBlueBookRuleNum,
    LimitType,
    LimitValue: LimitType === "None" ? 0 : Number(limit),
  }));

// ---- A claim form as a file ---------------------------------------------------------------------------------------------------------

export type Form = Schemas["ClaimFormWhole"];
type Saving = Schemas["ClaimFormSave"];
const texts = ["Description", "FontName", "UniqueID"] as const;
const numbers = ["FontSize", "OffsetX", "OffsetY", "Width", "Height"] as const;
const switches = ["IsHidden", "PrintImages"] as const;
const itemTexts = ["ImageFileName", "FieldName", "FormatString"] as const;
const itemNumbers = ["XPos", "YPos", "Width", "Height"] as const;

/** A copy, as a new one: without the numbers of its rows. */
export const copyOf = (form: Form): Saving => ({
  ...Object.fromEntries([...texts, ...numbers, ...switches].map((name) => [name, form[name]])),
  Items: (form.Items ?? []).map((item) =>
    Object.fromEntries([...itemTexts, ...itemNumbers].map((name) => [name, item[name]])),
  ),
});

const signs: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escaped = (value: unknown): string => String(value ?? "").replace(/[&<>"]/g, (sign) => signs[sign] ?? sign);
const element = (name: string, value: unknown): string => `<${name}>${escaped(value)}</${name}>`;

/** As the Windows app writes it, so that either reads the other's. */
export function toXml(form: Form): string {
  const own = [...texts, ...numbers, ...switches].map((name) => `  ${element(name, form[name])}`);
  const items = (form.Items ?? []).map(
    (item) =>
      `    <ClaimFormItem>${[...itemTexts, ...itemNumbers].map((name) => element(name, item[name])).join("")}</ClaimFormItem>`,
  );
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<ClaimForm>",
    ...own,
    "  <Items>",
    ...items,
    "  </Items>",
    "</ClaimForm>",
    "",
  ].join("\r\n");
}

/** Nothing when the file is no claim form. */
export function fromXml(text: string): Saving | null {
  const read = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ""), "application/xml");
  const root = read.documentElement;
  if (read.querySelector("parsererror") || root?.nodeName !== "ClaimForm") return null;
  const rowOf = (
    from: Element,
    words: readonly string[],
    amounts: readonly string[],
    flags: readonly string[] = [],
  ): Record<string, string | number | boolean> | null => {
    const found: Record<string, string | number | boolean> = {};
    for (const child of from.children) {
      const name = child.nodeName;
      const value = child.textContent ?? "";
      if (words.includes(name)) found[name] = value;
      else if (flags.includes(name)) found[name] = value.trim() === "true" || value.trim() === "1";
      else if (amounts.includes(name)) {
        if (!Number.isFinite(Number(value))) return null;
        found[name] = Number(value);
      }
    }
    return found;
  };
  const own = rowOf(root, texts, numbers, switches);
  const items = [...root.children]
    .filter(({ nodeName }) => nodeName === "Items")
    .flatMap(({ children }) => [...children])
    .map((item) => rowOf(item, itemTexts, itemNumbers));
  if (!own || items.includes(null)) return null;
  return { ...own, Items: items as Saving["Items"] };
}

// ---- Payer IDs ----------------------------------------------------------------------------------------------------------------------

export type PayerId = ListRows["ElectIDs"];
const attributes: Partial<Record<PayerId["CommBridge"], readonly string[]>> = {
  ClaimConnect: [
    "ClaimIsSupported",
    "EligibilityIsSupported",
    "PatientAndSubscriberReqdForElig",
    "PatientReqdForElig",
    "BenefitsIsSupported",
    "ClaimStatusIsSupported",
    "ERAIsSupported",
    "RTClaimIsSupported",
    "DXCAttachmentIsSupported",
  ],
  EDS: ["DefaultClaimTP", "RealtimeClaimTP", "EligibilityTP", "ERATP", "ClaimEnrollment", "ERAEnrollment", "PayerType"],
};
/** What the clearinghouse says about the payer. Two of EDS are no yes or no. */
export function attributesOf({ CommBridge, Attributes }: PayerId): readonly { name: string; value: string }[] {
  const given = Attributes.split(",").map(Number);
  return (attributes[CommBridge] ?? []).map((name, at) => {
    const isOn = Attributes !== "" && given.includes(at);
    const words: Readonly<Record<string, readonly [string, string]>> = {
      DefaultClaimTP: ["ELEC", "PAPER"],
      PayerType: ["D", "M"],
    };
    const [yes, no] = words[name] ?? ["Yes", ""];
    return { name, value: isOn ? yes : no };
  });
}
