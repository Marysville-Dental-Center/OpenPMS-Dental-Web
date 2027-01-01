// SPDX-License-Identifier: AGPL-3.0-or-later
// The one list of alerts: the program's own, which each person reads for themself, and the workflow's, which are the same for everybody
// (FormAlerts, AlertLines.cs, AlertList.cs).
import type { Schemas } from "../../../api/types";
import { type Part, partsOf, type Reference, textOf } from "../../../app/recordNames";
import { labelled, type Names, referencesOf, subjectOf, withNames } from "./names";
import { programTab, programTarget, type Tab, type Target, workflowTarget } from "./target";

export type Program = Schemas["MyAlertItem"];
export type Workflow = Schemas["WorkflowAlert"];

interface Common {
  /** In the address, and in the list as "Alert #": "2204", and "W7" for one of the workflow. */
  key: string;
  /** Unread, or open. This is what the number at the bell counts. */
  isNew: boolean;
  isDanger: boolean;
  title: string;
  /** The line below the title. */
  about: string;
  /** What it says in full, with the names that open. */
  detail: readonly Part[];
  references: readonly Reference[];
  /** A moment as the API writes it. */
  at: string | null;
  tab: Tab;
  target: Target | null;
}
export type Line =
  | (Common & {
      from: "Program";
      of: Program /** All that say the same. */;
      nums: readonly number[];
      unread: readonly number[];
    })
  | (Common & { from: "Workflow"; of: Workflow });
export type ProgramLine = Extract<Line, { from: "Program" }>;
export type WorkflowLine = Extract<Line, { from: "Workflow" }>;
export const isProgram = (one: Line): one is ProgramLine => one.from === "Program";
export const isWorkflow = (one: Line): one is WorkflowLine => one.from === "Workflow";

// ---- The program's own -------------------------------------------------------------------------------------------------------------------

/** What stands before the description (FormAlerts.AlertMenuItemHelper). */
const kinds: Partial<Record<NonNullable<Program["Type"]>, string>> = {
  OnlinePaymentsPending: "Pending Online Payments",
  RadiologyProcedures: "Radiology Orders",
  CallbackRequested: "Patient would like a callback regarding this appointment",
  WebSchedNewPat: "eServices",
  WebSchedNewPatApptCreated: "New Web Sched New Patient Appointment",
  NumberBarredFromTexting: "Number Barred From Texting",
  MaxConnectionsMonitor: "MySQL Max Connections",
  WebSchedASAPApptCreated: "New Web Sched ASAP Appointment",
  MultipleEConnectors: "Multiple eConnectors",
  EConnectorDown: "eConnection Down",
  EConnectorError: "eConnection Error",
  DoseSpotProviderRegistered: "DoseSpot Provider Registered",
  DoseSpotClinicRegistered: "DoseSpot Clinic Registered",
  WebSchedRecallApptCreated: "New Web Sched Recall Appointment",
  ClinicsChanged: "Clinic Feature Changed",
  WebMailReceived: "Unread Web Mails",
  EconnectorEmailTooManySendFails: "eConnector Email Send Failures",
  SupplementalBackups: "Supplemental Backups",
  CareCreditBatchError: "CareCredit Batch Errors",
  PatientArrival: "Patient Arrival",
  EmailSecure: "New Secure Email",
  WebSchedExistingPatApptCreated: "Web Sched Existing Pat Appointment Created",
  WebFormsReady: "Web Forms Ready to Retrieve",
  Update: "Update Completed - Action Required",
  ReplicationMonitor: "Replication Monitor Warning",
  WebSchedRecallsNotSending: "Web Sched Recalls Not Sending",
  SignatureCleared: "Signature Cleared",
  Pearl: "Pearl AI Imaging Error",
  MaintenanceDueSoon: "Maintenance Due Soon",
  MaintenanceOverdue: "Maintenance Overdue",
  InventoryLowStock: "Inventory Low Stock",
  InventoryExpiring: "Inventory Expiring",
  PredeterminationNotSent: "Predetermination Not Sent",
};

/** Everything but the number, the time and who has read it (AlertItems.AreDuplicates). */
const sameness = (one: Program): string =>
  JSON.stringify([
    [...(one.Actions ?? [])].sort(),
    one.ClinicNum ?? 0,
    one.Description ?? "",
    one.FKey ?? 0,
    one.FormToOpen ?? "None",
    one.ItemValue ?? "",
    one.Severity ?? "Normal",
    one.Type ?? "Generic",
    one.UserNum ?? 0,
  ]);

/** Those that say the same are one line, read only when all of them are. */
function joined(items: readonly Program[]): readonly (readonly Program[])[] {
  const groups = new Map<string, Program[]>();
  // One kind isn't meant for people.
  for (const one of items.filter(({ Type }) => Type !== "ClinicsChangedInternal")) {
    const key = sameness(one);
    const group = groups.get(key);
    if (group) group.push(one);
    else groups.set(key, [one]);
  }
  return [...groups.values()];
}

const numOf = (one: Program) => one.AlertItemNum ?? 0;
const latest = (times: readonly (string | null | undefined)[]): string | null =>
  times.reduce<string | null>((best, one) => (one && (!best || Date.parse(one) > Date.parse(best)) ? one : best), null);

function programLine(group: readonly Program[], names: Names): ProgramLine {
  const of = group[0] as Program;
  const description = of.Description ?? "";
  const kind = of.Type && kinds[of.Type];
  const references = withNames(labelled(description), names);
  const words = textOf(partsOf(description, references, { isShort: true }));
  const unread = group.filter((one) => !one.IsRead).map(numOf);
  return {
    from: "Program",
    key: String(numOf(of)),
    of,
    nums: group.map(numOf),
    unread,
    isNew: unread.length > 0,
    isDanger: unread.length > 0 && of.Severity === "High",
    title: kind || words,
    about: kind ? words : "",
    detail: [...partsOf(description, references), ...(of.ItemValue ? [{ text: `\n\n${of.ItemValue}` }] : [])],
    references,
    at: latest(group.map((one) => one.SecDateTEntry)),
    tab: programTab(of),
    target: programTarget(of),
  };
}

// ---- The workflow's ----------------------------------------------------------------------------------------------------------------------

const longest = 160;
const inOneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const cut = (text: string): string => (text.length > longest ? `${text.slice(0, longest).trimEnd()}…` : text);

function workflowLine(of: Workflow, names: Names): WorkflowLine {
  const references = withNames(referencesOf(of), names);
  const title = inOneLine(textOf(partsOf(of.Title, references, { isShort: true })));
  const subject = subjectOf(references, title);
  const detail = of.Detail ?? "";
  const times = of.Occurrences > 1 ? `${of.Occurrences} times` : "";
  const below = subject || inOneLine(textOf(partsOf(detail, references, { isShort: true })));
  return {
    from: "Workflow",
    key: `W${of.AlertNum}`,
    of,
    isNew: of.State === "Open",
    isDanger: of.State === "Open" && of.Severity === "Error",
    title,
    about: cut([times, below].filter(Boolean).join(" · ")),
    detail: partsOf(detail, references),
    references,
    at: latest([of.DateTimeRaised, of.DateTimeLastOccurred]),
    tab: workflowTarget(of)?.tab ?? "system",
    target: workflowTarget(of),
  };
}

/** Whose turn it is: an alert for a provider or a user. */
export const isMine = (one: Line, me: { UserNum: number; ProvNum: number | null }): boolean => {
  if (!isWorkflow(one) || !one.of.For) return false;
  const { ProvNum, UserNum } = one.of.For;
  return Boolean((ProvNum && ProvNum === me.ProvNum) || (UserNum && UserNum === me.UserNum));
};

// ---- Together ----------------------------------------------------------------------------------------------------------------------------

export const unresolved = (alerts: readonly Workflow[]): readonly Workflow[] =>
  alerts.filter(({ State }) => State !== "Resolved");

/** What is new stands first, and in each half the latest. */
export function linesOf(items: readonly Program[], alerts: readonly Workflow[], names: Names): readonly Line[] {
  const all: Line[] = [
    ...joined(items).map((group) => programLine(group, names)),
    ...unresolved(alerts).map((one) => workflowLine(one, names)),
  ];
  const time = ({ at }: Line) => (at ? Date.parse(at) : 0);
  return all.sort((one, other) => Number(other.isNew) - Number(one.isNew) || time(other) - time(one));
}

/** The number at the bell: what one hasn't read, and what is open. */
export const countNew = (items: readonly Program[], alerts: readonly Workflow[]): number =>
  joined(items).filter((group) => group.some((one) => !one.IsRead)).length +
  alerts.filter(({ State }) => State === "Open").length;

export const readText = (one: Line): string => {
  if (one.isNew) return "New";
  return isWorkflow(one) ? "Acknowledged" : "Read";
};

/** For one person, for a group or for who holds a permission: then these may acknowledge it too. */
const hasRecipient = ({ RecipientUserNum, RecipientUserGroupNum, RecipientPermission }: Workflow): boolean =>
  Boolean(RecipientUserNum || RecipientUserGroupNum || RecipientPermission?.trim());

/** The list has only what is for this person, so a recipient that it names is this person, or one of several. */
export const needsSetup = (alerts: readonly WorkflowLine[]): boolean => !alerts.every(({ of }) => hasRecipient(of));
export const isShared = ({ RecipientUserGroupNum, RecipientPermission }: Workflow): boolean =>
  Boolean(RecipientUserGroupNum || RecipientPermission?.trim());

export const canDelete = (one: Line): one is ProgramLine =>
  isProgram(one) && Boolean(one.of.Actions?.includes("Delete"));

/** Two kinds go by themselves once the work is done. */
export const notByHand = (one: Line): string | undefined => {
  if (!isWorkflow(one)) return "This one is the program's. It is read or deleted.";
  return one.of.Kind === "Reminder" || one.of.Kind === "Stock"
    ? "It goes away by itself once the work is done: the maintenance recorded, the stock received or counted."
    : undefined;
};
