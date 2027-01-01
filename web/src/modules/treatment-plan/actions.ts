// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done on the page, by its old names and in the old order, and where each thing stands now: one filled button, two others, the
// button at the list, and all the rest under "...". Nothing is missing there, and what can't be done says why.
import type { Permission, Rights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import type { Decided, Plan } from "./answers";

/**
 * The toolbar of the Windows app, then its buttons. The practice's consent forms belong under Consent and its program links behind Add Procs;
 * both are in the lists and not here.
 */
const toolbar = [
  "PreAuthorization",
  "Discount",
  "Update Fees",
  "Lab Case",
  "Consent",
  "Print TP",
  "Email TP",
  "Sign TP",
  "Add Procs",
  "New TP",
  "Save TP",
  "Delete",
  "Plan Appt",
  "Plan + Release",
  "Schedule",
] as const;
export type ActionName = (typeof toolbar)[number] | "Set Priority" | "Open" | "Withdraw Predetermination...";
export const actionNames: readonly ActionName[] = toolbar;

export interface Action extends Blocked {
  name: ActionName;
  /** What it does, where the old name doesn't say it. */
  hint?: string;
  /** The key that does the same. */
  keys?: string;
}

const hints: Partial<Record<ActionName, string>> = {
  "Print TP": "Print the treatment plan",
  "Email TP": "E-mail the treatment plan",
  "Sign TP": "Sign the treatment plan",
  "Add Procs": "Add procedures to the active treatment plan",
  "New TP": "New treatment plan",
  "Save TP": "Save a copy of this treatment plan, to be signed",
  "Plan Appt": "Plan an appointment without a day",
  "Plan + Release": "Plan an appointment and open its scheduling",
  Schedule: "Find a time in the appointment book",
};
const keys: Partial<Record<ActionName, string>> = { Delete: "Delete", Open: "Enter" };

export type PlanState = "none" | "unassigned" | "active" | "inactive" | "saved" | "signed" | "declined";

/** `signed` is signed by both; with one signature there is another one to come. */
export function stateOf(plan: Plan | undefined): PlanState {
  if (!plan) return "none";
  if (plan.IsUnassigned) return "unassigned";
  if (plan.TPStatus !== "Saved") return plan.TPStatus === "Active" ? "active" : "inactive";
  if (plan.DateTDeclined !== null) return "declined";
  return plan.IsSignedByPatient && plan.IsSignedByPractice ? "signed" : "saved";
}

export interface Situation {
  plan: Plan | undefined;
  /** Whether the patient has an active plan, be it this one or another. */
  hasActive: boolean;
  rows: number;
  selected: number;
  today: Day;
  rights: Pick<Rights, "missing" | "missingAny">;
  /** Why the plan can't be saved as it shows (`savedOtherwise`). */
  whyNotSaved?: string | undefined;
  /** One of the selected procedures is on a planned appointment (`plannedAlready`). */
  isPlanned?: boolean;
  /** The adjustment type of the practice's discount: somebody may be allowed only some of them. */
  discountType?: number | null;
  /** What this app can do already. Everything else is in the Windows app. */
  built: ReadonlySet<ActionName>;
  /** The server makes the procedures of what one picks in Add Procs. */
  addsPicked?: boolean;
  /** The signed copy of this plan is kept: that can be printed, as nothing has to be drawn for it. */
  hasPaper?: boolean;
  /** It is signed, and no copy of it is kept (`paperOf`). */
  whyNoPaper?: string | undefined;
  /** The plan is drawn on the practice's layout. */
  drawsPaper?: boolean;
}

const needed: Partial<Record<ActionName, readonly Permission[]>> = {
  PreAuthorization: ["ClaimView"],
  "Update Fees": ["TPModule"],
  "Print TP": ["TPModule"],
  "Email TP": ["EmailSend"],
  "Add Procs": ["ChartModule"],
  "New TP": ["TPModule", "ChartModule"],
  "Save TP": ["TPModule", "TreatPlanEdit"],
  "Set Priority": ["TPModule", "ChartModule"],
  "Withdraw Predetermination...": ["PredeterminationDecide"],
  Delete: ["ProcDelete"],
  "Plan Appt": ["AppointmentCreate"],
  "Plan + Release": ["AppointmentCreate"],
  Schedule: ["AppointmentCreate"],
};
const ofCurrent: ReadonlySet<ActionName> = new Set(["PreAuthorization", "Discount", "Update Fees", "Save TP"]);
const ofActive: ReadonlySet<ActionName> = new Set(["Delete", "Plan Appt", "Plan + Release", "Schedule"]);
/** Discount and Save TP take all procedures when none is selected. */
const ofSelected: ReadonlySet<ActionName> = new Set([
  "PreAuthorization",
  "Delete",
  "Plan Appt",
  "Plan + Release",
  "Schedule",
  "Set Priority",
]);

export const comesLater = "This comes with a later version of the server. Until then it is in the Windows app.";

/**
 * What this server can't do yet, for a line on the page: a button that isn't there says nothing. Empty when it can do all of it.
 */
export function waitsForServer({
  plan,
  addsPicked = false,
  drawsPaper = false,
  hasPaper = false,
  whyNoPaper,
}: Pick<Situation, "plan" | "addsPicked" | "drawsPaper" | "hasPaper" | "whyNoPaper">): string {
  const names = [
    ...(addsPicked ? [] : ["Add Procs"]),
    ...(drawsPaper || hasPaper || whyNoPaper || !plan ? [] : ["Print TP", "Email TP"]),
  ];
  return names.length > 0
    ? `With a later version of the server: ${names.join(", ")}. Until then use the Windows app for this.`
    : "";
}

/** Why it can't be done with this plan and selection, in words that say what to do. */
function obstacle(
  name: ActionName,
  { plan, hasActive, rows, selected, whyNotSaved, isPlanned = false, addsPicked = false }: Situation,
): string | undefined {
  const state = stateOf(plan);
  if (name === "Lab Case" || name === "Consent" || name === "New TP") return undefined;
  if (name === "Add Procs") {
    if (hasActive && state !== "active") return "Select the Active treatment plan first.";
    return addsPicked ? undefined : comesLater;
  }
  if (!plan) return "There is no treatment plan yet.";
  const isSavedPlan = plan.TPStatus === "Saved";
  if (name === "Sign TP") {
    if (!isSavedPlan) return "You may only sign a saved TP. Use Save TP first.";
    return state === "declined" ? "The patient declined this plan by signing another one." : undefined;
  }
  if (ofCurrent.has(name) && isSavedPlan)
    return "A saved plan is a record and does not change. Select the active plan.";
  if (name === "Delete" && isSavedPlan)
    return "Procedures are deleted from the active plan. To delete this saved plan, use Open.";
  if (ofActive.has(name) && state !== "active") return "Select the Active treatment plan first.";
  if (name === "Set Priority" && (plan.IsSignedByPatient || plan.IsSignedByPractice)) return "The plan is signed.";
  if ((name === "Discount" || name === "Save TP") && rows === 0) return "There are no procedures on this plan.";
  if (ofSelected.has(name) && selected === 0) return "Select procedures first.";
  if (name === "Save TP") return whyNotSaved;
  if ((name === "Plan Appt" || name === "Plan + Release") && isPlanned)
    return "Some of these are on a planned appointment already. Detach them from it first.";
  return undefined;
}

export const notHere = "In the Windows app.";

/**
 * What this app can do by now. Lab Case, Plan Appt and Schedule open the panel of another place, which says itself when it isn't there yet.
 * Print TP and Email TP go by the server and the plan (`drawsPaper`, `hasPaper`).
 */
export const builtByNow: ReadonlySet<ActionName> = new Set([
  "PreAuthorization",
  "Discount",
  "Update Fees",
  "Lab Case",
  "Consent",
  "Sign TP",
  "Add Procs",
  "New TP",
  "Save TP",
  "Delete",
  "Plan Appt",
  "Schedule",
  "Set Priority",
  "Open",
  "Withdraw Predetermination...",
]);

function blocked(name: ActionName, situation: Situation): Blocked {
  // First what no click on this page would change.
  const isOfPaper = name === "Print TP" || name === "Email TP";
  if (isOfPaper && situation.whyNoPaper) return { why: situation.whyNoPaper };
  const isHere = situation.built.has(name) || (isOfPaper && (situation.hasPaper || situation.drawsPaper));
  if (!isHere) return { why: isOfPaper ? comesLater : notHere };
  const why = obstacle(name, situation);
  if (why) return { why };
  const { plan, today, rights, discountType } = situation;
  const ofPlan = { day: plan?.DateTP ?? undefined };
  if (name === "Sign TP") return rights.missing("TreatPlanSign", ofPlan);
  if (name === "Discount") return rights.missing("AdjustmentCreate", { day: today, key: discountType ?? undefined });
  if (name === "Set Priority" && plan?.TPStatus === "Saved") return rights.missing("TreatPlanEdit", ofPlan);
  return needed[name] ? rights.missingAny(needed[name]) : {};
}
const isFree = ({ needs, why }: Blocked) => !needs && !why;

const make = (name: ActionName, situation: Situation): Action => ({
  name,
  ...(hints[name] && { hint: hints[name] }),
  ...(keys[name] && { keys: keys[name] }),
  ...blocked(name, situation),
});

/** What comes next, by the state of the plan. It isn't there when it can't be done: no other takes its place. */
function nextStep(state: PlanState, rows: number, hasPaper = false): ActionName | null {
  if (state === "none") return "Add Procs";
  if (state === "active" || state === "inactive") return rows > 0 ? "Save TP" : state === "active" ? "Add Procs" : null;
  // With its copy kept nobody signs it any more.
  if (hasPaper) return "Print TP";
  return state === "saved" ? "Sign TP" : state === "signed" ? "Print TP" : null;
}

/** Opens the plan's own panel, as a double click on the plan does. */
const openPlan = "Heading, note, type and procedures of this plan";

export interface Arranged {
  /** The one filled button. */
  first: Action | null;
  /** At most two beside it. */
  others: readonly Action[];
  /** In the head of the list of procedures. */
  atList: readonly Action[];
  /** At the end of the plans. */
  atPlans: readonly Action[];
  /** Under "...": the plan's own panel, then all the rest in the old order, also what can't be done now, with the reason. */
  more: readonly Action[];
}

export function arrange(situation: Situation): Arranged {
  const all = new Map(actionNames.map((name) => [name, make(name, situation)]));
  const take = (name: ActionName | null): Action[] => {
    const action = name && all.get(name);
    if (!action || !isFree(action)) return [];
    all.delete(name);
    return [action];
  };
  const state = stateOf(situation.plan);
  const [first = null] = take(nextStep(state, situation.rows, situation.hasPaper));
  const atList = take("Add Procs");
  const atPlans = take("New TP");
  const others = [...take("Print TP"), ...take("Email TP")];
  const open = situation.plan ? [{ ...make("Open", situation), hint: openPlan }] : [];
  return { first, others, atList, atPlans, more: [...open, ...all.values()] };
}

/** What is done with selected procedures. On a right click and under the "..." of a row; the bar at the foot has the same. */
const ofRows: readonly ActionName[] = [
  "Set Priority",
  "PreAuthorization",
  "Discount",
  "Lab Case",
  "Consent",
  "Save TP",
  "Delete",
  "Plan Appt",
  "Plan + Release",
  "Schedule",
];

/**
 * The menu of a row. First what a double click does; then the buttons in their old order; the old entry of the right click where it was,
 * before those for copying, which the list adds itself. `decided`: where the predetermination of this one procedure is.
 */
export function rowActions(situation: Situation, decided?: Decided): readonly Action[] {
  const isSavedPlan = situation.plan?.TPStatus === "Saved";
  const open = make("Open", situation);
  const names = isSavedPlan ? (["Set Priority", "Delete", "Lab Case", "Consent"] as const) : ofRows;
  return [
    situation.selected > 1 ? { ...open, why: "Select one procedure." } : open,
    ...names.map((name) => (isSavedPlan && name === "Delete" ? deleteSaved(situation) : make(name, situation))),
    ...(decided === "Sent" && !isSavedPlan ? [make("Withdraw Predetermination...", situation)] : []),
  ];
}

/** A row of a saved plan is taken out of the copy; the procedure itself stays. */
function deleteSaved(situation: Situation): Action {
  const { plan, rights, built } = situation;
  const action: Action = { name: "Delete", hint: "Delete this row of the saved plan. The procedure itself stays" };
  if (!built.has("Delete")) return { ...action, why: notHere };
  if (plan?.IsSignedByPatient || plan?.IsSignedByPractice) return { ...action, why: "The plan is signed." };
  return { ...action, ...rights.missing("TreatPlanEdit", { day: plan?.DateTP ?? undefined }) };
}

/** The bar at the foot while several are selected: what one comes for stands in it, the rest under its "...". */
export function selectionActions(situation: Situation): Pick<Arranged, "others" | "more"> {
  const all = rowActions(situation).filter((action) => action.name !== "Open");
  const inBar = all.filter(
    (action) => ["Set Priority", "Plan Appt", "Schedule"].includes(action.name) && isFree(action),
  );
  return { others: inBar, more: all.filter((action) => !inBar.includes(action)) };
}

// ---- The panels of a plan ---------------------------------------------------------------------------------------------------------

/** The buttons of the panel of an active, inactive or new plan. */
export function currentPlanActions(
  { isActive, isNew, isUnassigned }: { isActive: boolean; isNew: boolean; isUnassigned: boolean },
  rights: Pick<Rights, "missing" | "missingAny">,
): Record<"save" | "makeActive" | "remove", Blocked> {
  const own = rights.missingAny(["TPModule", "ChartModule"]);
  return {
    save:
      isUnassigned && !isActive
        ? { why: "This plan is only for procedures on no other plan. Make it active first." }
        : own,
    makeActive: isActive ? { why: "This is the active plan." } : own,
    remove: isNew
      ? { why: "The plan isn't saved yet." }
      : isActive
        ? { why: "The active plan can't be deleted. Make another plan active first." }
        : isUnassigned
          ? { why: "This plan is only for procedures on no other plan. It goes by itself." }
          : own,
  };
}

/** What can be done in the panel of a saved plan, field by field. */
export function savedPlanActions(
  { DateTP, isSigned, isLocked }: { DateTP: string | null | undefined; isSigned: boolean; isLocked: boolean },
  rights: Pick<Rights, "missing" | "missingAny">,
): Record<"fields" | "heading" | "presenter" | "clearSignature" | "remove", Blocked> {
  const edit = rights.missing("TreatPlanEdit", { day: DateTP ?? undefined });
  const locked = { why: "The plan is signed. Nothing can be changed until the signature is cleared." };
  const when = (blocked: Blocked): Blocked => (isLocked ? locked : blocked);
  const sign = rights.missing("TreatPlanSign", { day: DateTP ?? undefined });
  const presenter = rights.missing("TreatPlanPresenterEdit");
  return {
    fields: when(edit),
    // For the heading alone the right to sign is enough.
    heading: when(isFree(sign) ? {} : edit),
    presenter: when(isFree(edit) ? presenter : edit),
    clearSignature: isSigned ? edit : { why: "The plan isn't signed." },
    remove: isSigned ? { why: isLocked ? "Clear the signature first." : "Save first, then delete the plan." } : edit,
  };
}
