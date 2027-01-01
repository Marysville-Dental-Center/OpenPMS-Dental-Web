// SPDX-License-Identifier: AGPL-3.0-or-later
// The records that an alert speaks of: by name in its words, and where each of them opens (RecordNameText.cs, AlertList.GetReferences).
import type { Schemas } from "../../../api/types";
import type { Reference } from "../../../app/recordNames";

export type Kind = Reference["Kind"];
export interface Key {
  Kind: Kind;
  Num: number;
}
export const keyText = ({ Kind, Num }: Key): string => `${Kind} ${Num}`;
/** By `keyText`: what the server named when it was asked for the names alone. */
export type Names = ReadonlyMap<string, Reference>;

/** The words that stand before a number in the program's own texts: "claim #12", "PatNum: 2". */
const labels: readonly (readonly [Kind, label: string, word: string])[] = [
  ["Claim", "ClaimNum", "claim"],
  ["Patient", "PatNum", "patient"],
  ["Procedure", "ProcNum", "procedure"],
  ["Appointment", "AptNum", "appointment"],
  ["Task", "TaskNum", "task"],
  ["Payment", "PayNum", "payment"],
  ["Era", "EtransNum", "ERA"],
  ["InsPlan", "PlanNum", "plan"],
  ["Carrier", "CarrierNum", "carrier"],
  ["Supply", "SupplyNum", "supply"],
];

/** Only with a label or with "#": any other number may be an amount, or a payer's own. */
export function labelled(text: string): readonly Reference[] {
  return labels.flatMap(([Kind, label, word]) =>
    [...text.matchAll(new RegExp(`(?<![\\w])(?:${label}\\s*[#:]?\\s*|${word} #)([1-9]\\d{0,17})(?![\\w])`, "gi"))].map(
      ([Text, number]) => ({ Kind, Num: Number(number), Text }),
    ),
  );
}

const resources: readonly (readonly [Kind, path: string])[] = [
  ["Claim", "claims"],
  ["Patient", "patients"],
  ["Appointment", "appointments"],
  ["Procedure", "procedures"],
  ["Task", "tasks"],
  ["Payment", "payments"],
  ["Delivery", "clearinghouse/deliveries"],
  ["Mailing", "clearinghouse/mailings"],
  ["Supply", "supplies"],
];
/** "/supplies/40" without what stands before every address of the API. */
export function resourceOf(resource: string | null | undefined): { path: string; number: number } | null {
  const found = /^(?:\/api\/v1)?\/([a-z/]+?)(?:\/([1-9]\d{0,17}))?$/.exec(resource ?? "");
  return found ? { path: found[1] ?? "", number: Number(found[2] ?? 0) } : null;
}

type Alert = Pick<Schemas["WorkflowAlert"], "ActionKeys" | "Resource" | "References">;
/** What the alert is about, the most telling first: what the server refers to, then what its keys name. */
export function referencesOf({ ActionKeys, Resource, References = [] }: Alert): readonly Reference[] {
  const resource = resourceOf(Resource);
  const kind = resource?.number ? resources.find(([, path]) => path === resource.path)?.[0] : undefined;
  const keys: readonly (readonly [Kind, number | null | undefined])[] = [
    ["Claim", ActionKeys?.ClaimNum],
    ["Appointment", ActionKeys?.AptNum],
    ...(kind ? [[kind, resource?.number] as const] : []),
    ["Procedure", ActionKeys?.ProcNum],
    ["Task", ActionKeys?.TaskNum],
    ["Era", ActionKeys?.EtransNum],
    ["Delivery", ActionKeys?.DeliveryNum],
    ["Mailing", ActionKeys?.MailingNum],
    ["Patient", ActionKeys?.PatNum],
  ];
  const all = [...References];
  for (const [Kind, Num] of keys)
    if (Num && !all.some((one) => one.Kind === Kind && one.Num === Num)) all.push({ Kind, Num, Text: "" });
  return all;
}

/** Those to ask the server about: it neither named them nor said that one may not know. */
export const unnamed = (references: readonly Reference[]): readonly Key[] =>
  references.filter((one) => !one.Name && !one.Withheld).map(({ Kind, Num }) => ({ Kind, Num }));

/** With the names that were asked for. */
export const withNames = (references: readonly Reference[], names: Names): readonly Reference[] =>
  references.map((one) =>
    one.Name || one.Withheld ? one : { ...names.get(keyText(one)), Kind: one.Kind, Num: one.Num, Text: one.Text },
  );

/** What the alert is about, where its words don't say it: "Sample, Alex, 06/10/2026, Example Dental Benefits". */
export function subjectOf(references: readonly Reference[], shown: string): string {
  const names: string[] = [];
  for (const { Name, Short, Subject, Withheld, IsGone } of references) {
    const name = Subject ?? Short ?? Name;
    if (!name || Withheld || IsGone || shown.includes(name) || names.some((one) => one.includes(name))) continue;
    names.push(name);
  }
  return names.join("; ");
}

/** Where a named record opens, as a double click on its name does in the Windows app; null for one that opens nowhere. */
export function addressOf({ Kind, Num, PatNum, IsGone, Withheld }: Reference): string | null {
  if (IsGone || Withheld) return null;
  if (Kind === "Claim") return `/claims/${Num}`;
  if (Kind === "Patient") return `/patients/${Num}/account`;
  if (Kind === "Appointment") return `/appointments/${Num}`;
  if (Kind === "Procedure") return PatNum ? `/patients/${PatNum}/chart` : `/procedures/${Num}`;
  if (Kind === "Task") return `/tasks/${Num}`;
  if (Kind === "Payment") return `/payments/${Num}`;
  if (Kind === "Era") return `/insurance/eras?era=${Num}`;
  if (Kind === "Delivery") return "/insurance/held";
  if (Kind === "Mailing") return "/insurance/held?view=mail";
  if (Kind === "CardTransaction") return "/billing/card-transactions";
  if (Kind === "Supply") return `/supplies?supply=${Num}`;
  return null;
}
