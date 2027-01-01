// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounts go to the collection agency: which of the marked ones can't, what is asked before, and what came of it.
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";
import { type Cents, dollars } from "../../../ui/money";
import { momentOf, momentText } from "../moments";
import { type Account, dueOf, type Service, services, serviceText } from "./accounts";

// ---- The agency's services, as the practice has set them up -------------------------------------------------------------------------

interface Property {
  ProgramNum?: number | null;
  PropertyDesc?: string;
  PropertyValue?: string;
  ClinicNum?: number | null;
}
export type Served = (ClinicNum: number | null) => ReadonlySet<Service>;

/** By clinic; one without a setup of its own has the practice's. */
export function servedOf(properties: readonly Property[], ProgramNum: number | undefined, hasClinics: boolean): Served {
  const own = new Map(
    properties
      .filter((one) => one.ProgramNum === ProgramNum && one.PropertyDesc === "SelectedServices")
      .map((one) => [
        one.ClinicNum ?? 0,
        new Set(
          (one.PropertyValue ?? "")
            .split(",")
            .flatMap((at) => services[at.trim() === "" ? -1 : Number(at)]?.value ?? []),
        ),
      ]),
  );
  const none: ReadonlySet<Service> = new Set();
  return (ClinicNum) => (hasClinics ? own.get(ClinicNum ?? 0) : undefined) ?? own.get(0) ?? none;
}

// ---- Before ------------------------------------------------------------------------------------------------------------------------

export const totalOf = (accounts: readonly Account[]): Cents => accounts.reduce((sum, one) => sum + dueOf(one), 0);
export const countText = (count: number): string => `${count} ${count === 1 ? "account" : "accounts"}`;

/** So old may a balance be for a service; older ones are asked about. */
const limits: Partial<Record<Service, { days: number; instead: string }>> = {
  Accelerator: { days: 180, instead: "Profit Recovery or Professional Collections" },
  ProfitRecovery: { days: 365, instead: "Professional Collections" },
};
export function tooOld(accounts: readonly Account[], service: Service, today: Day): Account[] {
  const limit = limits[service];
  if (!limit) return [];
  const first = addDays(today, -limit.days);
  return accounts.filter(({ DateBalBegan }) => !DateBalBegan || DateBalBegan < first);
}
export function oldQuestion(old: number, service: Service): { title: string; text: string } {
  const limit = limits[service];
  return {
    title: `${countText(old)} over ${limit?.days} days old`,
    text: `${serviceText(service)} is recommended for accounts less than ${limit?.days} days old. You may wish to send the older ones directly to ${limit?.instead}.`,
  };
}

export const notPositive = (accounts: readonly Account[]): Account[] => accounts.filter((one) => dueOf(one) <= 0);

/** Those that the agency doesn't take, each once, with the reason. */
export function leftOut(
  accounts: readonly Account[],
  service: Service,
  served: Served,
): { why: string; accounts: Account[] }[] {
  const reasons: { why: string; is: (one: Account) => boolean }[] = [
    {
      why: `the clinic does not have the service ${serviceText(service)}`,
      is: (one) => !served(one.ClinicNum).has(service),
    },
    { why: "invalid birthdate, or under the age of 18", is: (one) => !one.IsAdult },
    { why: "bad address", is: (one) => !one.HasAddress },
  ];
  const seen = new Set<number>();
  return reasons.flatMap(({ why, is }) => {
    const found = accounts.filter((one) => !seen.has(one.PatNum) && is(one));
    for (const { PatNum } of found) seen.add(PatNum);
    return found.length > 0 ? [{ why, accounts: found }] : [];
  });
}
export const leftOutText = (groups: ReturnType<typeof leftOut>): string =>
  groups.map(({ why, accounts }) => `${countText(accounts.length)} will not be sent: ${why}.`).join(" ");

export const sumText = (accounts: readonly Account[]): string =>
  `${countText(accounts.length)}, ${dollars(totalOf(accounts) / 100)}`;

// ---- The server asks: one of them went out before ---------------------------------------------------------------------------------

export interface Before {
  PatNum: number;
  SentAt: string;
  IsUnsettled: boolean;
}
export function sentBefore(error: unknown, asked: readonly number[]): Before[] {
  if (!(error instanceof ApiError) || error.code !== "confirm_required" || error.problem.Reason !== "sent_before")
    return [];
  const found = new Map((error.problem.Accounts ?? []).map((one) => [one.PatNum, one]));
  return [...found.values()].filter(({ PatNum }) => asked.includes(PatNum));
}
const most = 20;
export function beforeText(before: readonly Before[], nameOf: (PatNum: number) => string): string {
  const lines = before.slice(0, most).map(({ PatNum, SentAt, IsUnsettled }) => {
    const unsettled = IsUnsettled ? " (not known yet whether it arrived)" : "";
    return `${nameOf(PatNum)}, sent ${momentText(momentOf(SentAt))}${unsettled}`;
  });
  return [
    before.length === 1
      ? "This account may be with the agency already:"
      : "These accounts may be with the agency already:",
    ...lines,
    ...(before.length > most ? [`and ${before.length - most} more`] : []),
    "Nothing has been sent now.",
  ].join("\n");
}

// ---- After -------------------------------------------------------------------------------------------------------------------------

export type Result = Schemas["SystemTransworldSendResult"];
export interface Outcome {
  sent: number;
  notSent: readonly number[];
  /** What is to be read, one line for each. Empty when all went well. */
  lines: readonly string[];
}
export function outcomeOf({ Items, ClinicProblems = [] }: Result, asked: readonly number[]): Outcome {
  const sent = new Set(Items.filter(({ Sent }) => Sent).map(({ PatNum }) => PatNum));
  const notSent = asked.filter((num) => !sent.has(num));
  const grouped = (texts: readonly (string | null | undefined)[]) => {
    const counts = new Map<string, number>();
    for (const text of texts) if (text?.trim()) counts.set(text.trim(), (counts.get(text.trim()) ?? 0) + 1);
    return [...counts];
  };
  return {
    sent: asked.length - notSent.length,
    notSent,
    lines: [
      ...(notSent.length > 0
        ? [`${countText(notSent.length)} not sent to the agency. Send ${notSent.length === 1 ? "it" : "them"} again.`]
        : []),
      ...grouped(Items.filter(({ Sent }) => !Sent).map(({ Reason }) => Reason)).map(([text, count]) =>
        count > 1 ? `${text} (${countText(count)})` : text,
      ),
      ...new Set(ClinicProblems.map((one) => one.trim()).filter(Boolean)),
      ...grouped(Items.filter(({ Sent }) => Sent).map(({ Note }) => Note)).map(
        ([text, count]) => `${countText(count)} sent, and not to be sent again. ${text}`,
      ),
    ],
  };
}
export const maybeSent = (count: number): string =>
  `${countText(count)} may have reached the agency. Look at the History before you send ${count === 1 ? "it" : "them"} again.`;

export const suspendText =
  "Accounts can be suspended for at most 50 days, and only in the stage of Accelerator or Profit Recovery. Those in the stage of Professional Collections are not suspended. Within the 50 days an account can be reinstated at any time by sending it again. After that it expires and can't be reinstated.";

// ---- The fields of a message -------------------------------------------------------------------------------------------------------

const patientTypes = [
  "Self/Default",
  "Spouse/Significant other",
  "Parent/Guardian",
  "Child",
  "Other (Grandparent/Grandchild/Sitter/Sibling/Friend/Other)",
];
const fixed: Readonly<Record<string, string>> = {
  "CLIENT NUMBER": "Number that the agency gave to the practice or clinic",
  "TRANSMITTAL NUMBER": "Not used",
  "DEBTOR REFERENCE": "Patient number of the guarantor",
  "TRANSMITTAL/REFERENCE NUMBER": "Patient number of the guarantor",
  "DEBTOR PHONE": "Home phone of the guarantor",
  "SECONDARY PHONE": "Wireless phone of the guarantor",
  PATIENTPHONE1: "Home phone of the patient",
  PATIENTPHONE2: "Wireless phone of the patient",
};
const dates = ["DEBTOR DATE OF BIRTH", "PATIENTDOB", "DATE OF DEBT", "DATE OF LAST PAY", "TRANSACTION DATE"];

/** What a field of the agency's file means, where that isn't plain. */
export function meaningOf(name: string, value: string | null, transText: (type: string) => string): string {
  const text = value?.trim() ?? "";
  if (fixed[name]) return fixed[name];
  if (!text) return "";
  if (name === "PATIENTTYPE") return patientTypes[Number(text)] ?? "";
  if (name === "SERVICETYPE") return { "1": "Accelerator/Profit Recovery", "2": "Collection" }[text] ?? "";
  if (name === "SERVICECODE") return ["Diplomatic", "Intensive", "Bad Check"][Number(text) - 1] ?? "";
  if (name === "TRANSACTION TYPE") return transText(text);
  const day = /^(\d\d)(\d\d)(\d{4})$/.exec(text);
  return dates.includes(name) && day ? `${day[1]}/${day[2]}/${day[3]}` : "";
}
