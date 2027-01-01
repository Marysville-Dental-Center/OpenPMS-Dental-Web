// SPDX-License-Identifier: AGPL-3.0-or-later
// Changing a plan: its note, an active or inactive plan with its procedures, a saved plan, and a row of a saved one. Only what somebody has
// changed is sent, so that nothing of anybody else's is overwritten.
import type { Operations, Schemas } from "../../api/types";
import { toCents, toDollars } from "../../ui/money";
import type { EditWindow, SavedRow } from "./answers";

/** As the database holds it. */
const headingLength = 255;

// ---- An active, inactive or new plan ----------------------------------------------------------------------------------------------

export interface PlanWords {
  Heading: string;
  Note: string;
  TPType: Schemas["TreatPlanType"];
}
export interface PlanDraft extends PlanWords {
  /** What one has put on and taken off oneself. */
  added: ReadonlySet<number>;
  removed: ReadonlySet<number>;
  makesActive: boolean;
}

/** What the program itself called a plan changes with it; any other heading is somebody's own and stays. */
const ownHeadings = { Active: "Active Treatment Plan", Inactive: "Inactive Treatment Plan" } as const;

const isHeld = (row: EditWindow["Procedures"][number]): boolean => row.AptNum !== null || row.PlannedAptNum !== null;

/** What the panel begins with. `note` is the practice's for a new plan. */
export function draftOf(window: Pick<EditWindow, "TreatPlan" | "HasDiscountPlan">, note = ""): PlanDraft {
  const plan = window.TreatPlan;
  return {
    Heading: plan ? (plan.Heading ?? "") : ownHeadings.Inactive,
    Note: plan ? (plan.Note ?? "") : note,
    TPType: plan?.TPType ?? (window.HasDiscountPlan ? "Discount" : "Insurance"),
    added: new Set(),
    removed: new Set(),
    makesActive: false,
  };
}

export const isActiveDraft = (window: Pick<EditWindow, "TreatPlan">, draft: PlanDraft): boolean =>
  draft.makesActive || window.TreatPlan?.TPStatus === "Active";

/** The numbers of the procedures that are on the plan, with what one has changed oneself. */
export function onPlan(window: EditWindow, draft: PlanDraft): ReadonlySet<number> {
  const number = window.TreatPlan?.TreatPlanNum ?? 0;
  const isActive = isActiveDraft(window, draft);
  return new Set(
    window.Procedures.filter((row) => {
      // All that has an appointment belongs to the active plan.
      if (isActive && isHeld(row)) return true;
      if (draft.removed.has(row.ProcNum)) return false;
      return draft.added.has(row.ProcNum) || row.TreatPlanNums.includes(number);
    }).map((row) => row.ProcNum),
  );
}

const without = (numbers: ReadonlySet<number>, away: readonly number[]) =>
  new Set([...numbers].filter((number) => !away.includes(number)));

export function takeOn(draft: PlanDraft, ProcNums: readonly number[]): PlanDraft {
  return { ...draft, added: new Set([...draft.added, ...ProcNums]), removed: without(draft.removed, ProcNums) };
}

/** What is on an appointment stays on the active plan, and it is said once why. */
export function takeOff(
  window: EditWindow,
  draft: PlanDraft,
  ProcNums: readonly number[],
): { draft: PlanDraft; why: string } {
  const isActive = isActiveDraft(window, draft);
  const held = window.Procedures.filter((row) => isActive && ProcNums.includes(row.ProcNum) && isHeld(row));
  const away = ProcNums.filter((number) => !held.some((row) => row.ProcNum === number));
  const where = held.some((row) => row.AptNum !== null) ? "an Appointment" : "a Planned Appointment";
  return {
    draft: { ...draft, removed: new Set([...draft.removed, ...away]), added: without(draft.added, away) },
    why: held.length > 0 ? `Not allowed to move procedures to Available Procedures that are attached to ${where}.` : "",
  };
}

/** Nothing is saved by it yet. The plan of unassigned procedures becomes a plan like any other. */
export function makeActive(
  window: Pick<EditWindow, "TreatPlan" | "TreatPlanNumUnassigned">,
  draft: PlanDraft,
): PlanDraft {
  const number = window.TreatPlan?.TreatPlanNum;
  const isOwn =
    draft.Heading === ownHeadings.Inactive || (number !== undefined && number === window.TreatPlanNumUnassigned);
  return { ...draft, makesActive: true, Heading: isOwn ? ownHeadings.Active : draft.Heading };
}

export const headingFault = (Heading: string): string | null =>
  Heading.trim() === ""
    ? "Header name cannot be empty."
    : Heading.length > headingLength
      ? `No more than ${headingLength} characters.`
      : null;

const wordNames = ["Heading", "Note", "TPType"] as const;
/** What one has changed oneself. */
const changedWords = (before: PlanWords, draft: PlanWords) => wordNames.filter((name) => before[name] !== draft[name]);

export const isPlanChanged = (opened: PlanDraft, draft: PlanDraft): boolean =>
  draft.makesActive || draft.added.size > 0 || draft.removed.size > 0 || changedWords(opened, draft).length > 0;

const said: Readonly<Record<(typeof wordNames)[number], string>> = {
  Heading: "heading",
  Note: "note",
  TPType: "plan type",
};

export type PlanSave =
  | { Body: Operations["saveTreatPlanEdit"]["Body"]; etag: string | null; conflict: null }
  /** Somebody else has changed the same: both stand beside each other, and one chooses. */
  | { conflict: { fields: readonly string[]; theirs: PlanWords; text: string } };

/**
 * An existing plan, made from what was read right before the save: what somebody else has put on or taken off meanwhile stays so, what isn't
 * planned any more is left out.
 */
export function planSave(opened: PlanDraft, draft: PlanDraft, now: EditWindow): PlanSave {
  const theirs = draftOf(now);
  const changed = changedWords(opened, draft);
  const both = changed.filter((name) => theirs[name] !== opened[name] && theirs[name] !== draft[name]);
  if (both.length > 0) {
    const fields = both.map((name) => said[name]);
    return { conflict: { fields, theirs, text: `Someone else changed the ${fields.join(" and the ")} meanwhile.` } };
  }
  return {
    conflict: null,
    etag: now.TreatPlanETag,
    Body: {
      ...Object.fromEntries(changed.map((name) => [name, name === "Heading" ? draft.Heading.trim() : draft[name]])),
      ...(draft.makesActive && { MakeActive: true }),
      ProcNums: [...onPlan(now, draft)],
    },
  };
}

export const newPlanBody = (
  PatNum: number,
  draft: PlanDraft,
  window: EditWindow,
): Operations["createTreatPlan"]["Body"] => ({
  PatNum,
  Heading: draft.Heading.trim(),
  Note: draft.Note,
  TPType: draft.TPType,
  ProcNums: [...onPlan(window, draft)],
  ...(draft.makesActive && { MakeActive: true }),
});

// ---- A saved plan -----------------------------------------------------------------------------------------------------------------

type StoredPlan = Operations["getTreatPlan"]["Answer"];
export type SavedPlanDraft = Pick<
  Required<StoredPlan>,
  "DateTP" | "Heading" | "Note" | "ResponsParty" | "UserNumPresenter"
> & {
  clearsSignatures: boolean;
  detachesDocument: boolean;
};

export const savedDraftOf = (plan: StoredPlan): SavedPlanDraft => ({
  DateTP: plan.DateTP ?? null,
  Heading: plan.Heading ?? "",
  Note: plan.Note ?? "",
  ResponsParty: plan.ResponsParty ?? null,
  UserNumPresenter: plan.UserNumPresenter ?? null,
  clearsSignatures: false,
  detachesDocument: false,
});

export const isSigned = (plan: Pick<StoredPlan, "Signature" | "SignaturePractice">): boolean =>
  Boolean(plan.Signature || plan.SignaturePractice);

/** What a saved plan can't be without. */
export const savedFaults = (draft: SavedPlanDraft): { DateTP: string | null; Heading: string | null } => ({
  DateTP: draft.DateTP ? null : "Please enter a date first.",
  Heading: headingFault(draft.Heading),
});

/** Nothing can be changed as long as it is signed: that is what the signature is for. */
export const isLocked = (plan: StoredPlan, draft: Pick<SavedPlanDraft, "clearsSignatures">): boolean =>
  isSigned(plan) && !draft.clearsSignatures;

/** Null: nothing was changed, so nothing is sent. */
export function savedPlanBody(plan: StoredPlan, draft: SavedPlanDraft): Operations["updateTreatPlan"]["Body"] | null {
  const before = savedDraftOf(plan);
  const Body: Operations["updateTreatPlan"]["Body"] = {
    ...(draft.clearsSignatures && isSigned(plan) && { ClearSignatures: true }),
    ...(draft.DateTP !== before.DateTP && { DateTP: draft.DateTP }),
    ...(draft.Heading !== before.Heading && { Heading: draft.Heading.trim() }),
    ...(draft.Note !== before.Note && { Note: draft.Note }),
    ...(draft.ResponsParty !== before.ResponsParty && { ResponsParty: draft.ResponsParty ?? 0 }),
    ...(draft.UserNumPresenter !== before.UserNumPresenter && { UserNumPresenter: draft.UserNumPresenter ?? 0 }),
    ...(draft.detachesDocument && plan.DocNum && { DocNum: 0 }),
  };
  return Object.keys(Body).length > 0 ? Body : null;
}

/** Why a saved plan can't be deleted now, beside a missing permission. */
export const whyNotDeleted = (plan: StoredPlan, draft: Pick<SavedPlanDraft, "clearsSignatures">): string | undefined =>
  !isSigned(plan)
    ? undefined
    : draft.clearsSignatures
      ? "The signature is cleared but not saved. Save first, then delete the plan."
      : "Clear the signature first.";

export const deletePlanQuestion = (heading: string, isSaved: boolean): { title: string; text: string } => ({
  title: `Delete ${heading || "this treatment plan"}?`,
  text: isSaved
    ? "The saved plan goes with its rows. The procedures themselves stay as they are. Nothing brings the plan back."
    : "Its procedures stay planned. Nothing brings the plan back.",
});

// ---- A row of a saved plan --------------------------------------------------------------------------------------------------------

type RowChange = Operations["updateProcTP"]["Body"];
const texts = ["ToothNumTP", "Surf", "ProcCode", "Descript", "ProcAbbr", "Prognosis", "Dx"] as const;
const amounts = ["FeeAmt", "PriInsAmt", "SecInsAmt", "PatAmt", "Discount"] as const;

export type RowDraft = Record<(typeof texts)[number], string> &
  Record<(typeof amounts)[number], number | null> & {
    Priority: number | null;
    /** null: it isn't billed to insurance. */
    FeeAllowed: number | null;
  };

/** The amounts in cents. */
export function rowDraftOf(row: SavedRow): RowDraft {
  const words = Object.fromEntries(texts.map((name) => [name, row[name] ?? ""])) as Record<
    (typeof texts)[number],
    string
  >;
  const sums = Object.fromEntries(amounts.map((name) => [name, toCents(row[name] ?? 0)])) as Record<
    (typeof amounts)[number],
    number
  >;
  const allowed = row.FeeAllowed ?? 0;
  return { ...words, ...sums, Priority: row.Priority ?? null, FeeAllowed: allowed === -1 ? null : toCents(allowed) };
}

const limits: Partial<Record<(typeof texts)[number], number>> = { ProcCode: 15, ProcAbbr: 50 };
/** What the database can't hold, by field. */
export const rowFaults = (draft: RowDraft): Partial<Record<(typeof texts)[number], string>> =>
  Object.fromEntries(
    texts.flatMap((name) => {
      const most = limits[name] ?? 255;
      return draft[name].length > most ? [[name, `No more than ${most} characters.`]] : [];
    }),
  );

/** Null: nothing was changed. An amount that was emptied is 0, as it was in the window. No other amount follows one that changes. */
export function rowBody(row: SavedRow, draft: RowDraft): RowChange | null {
  const before = rowDraftOf(row);
  const Body: RowChange = {
    ...Object.fromEntries(texts.filter((name) => draft[name] !== before[name]).map((name) => [name, draft[name]])),
    ...Object.fromEntries(
      amounts.filter((name) => (draft[name] ?? 0) !== before[name]).map((name) => [name, toDollars(draft[name] ?? 0)]),
    ),
    ...(draft.Priority !== before.Priority && { Priority: draft.Priority }),
    ...(draft.FeeAllowed !== before.FeeAllowed && {
      FeeAllowed: draft.FeeAllowed === null ? -1 : toDollars(draft.FeeAllowed),
    }),
  };
  return Object.keys(Body).length > 0 ? Body : null;
}

export const deleteRowQuestion = "Delete this row of the saved plan? The procedure itself stays as it is.";
