// SPDX-License-Identifier: AGPL-3.0-or-later
// Signing a saved plan: whether it can be signed, which others the patient could choose, what goes to the API, and what it says afterwards.
// The page makes no signature itself: it sends the strokes, and the API binds them to the plan as it was read.
import type { Operations } from "../../api/types";
import { shortDate } from "../../ui/dates";
import { toCents, toDollars } from "../../ui/money";
import { type Stroke, signatureSize } from "../../ui/SignatureBox";
import { isSaved, type Plan } from "./answers";
import { chosenInstead, dayOf } from "./plans";
import { type Outcome, useSend } from "./sending";

type Stored = Operations["getTreatPlan"]["Answer"];
type Body = Operations["signTreatPlan"]["Body"];
type Box = NonNullable<Body["Patient"]>;

// ---- Before -----------------------------------------------------------------------------------------------------------------------

export type Signable =
  | { is: "yes" }
  | { is: "no"; why: string }
  /** It is signed, and its copy is kept: that opens. */
  | { is: "signed"; DocNum: number; text: string }
  /** The copy is kept no more. Asked before, as the signature and the copy are one save. */
  | { is: "lost"; question: string };

export function signable(plan: Plan, plans: readonly Plan[], keepsCopy: boolean): Signable {
  if (!isSaved(plan)) return { is: "no", why: "You may only sign a saved TP, not an Active or Inactive TP." };
  if (plan.DateTDeclined !== null) {
    const instead = chosenInstead(plan, plans);
    const chose = instead && ` and chose ${instead}`;
    return {
      is: "no",
      why: `The patient declined this plan on ${shortDate(dayOf(plan.DateTDeclined))}${chose}. To offer it again, save the option again.`,
    };
  }
  if (plan.DocNum && plan.IsFileThere === false)
    return {
      is: "lost",
      question: "Unable to open saved treatment plan. Would you like to recreate document using current information?",
    };
  // As in the Windows app, the patient's signature counts; the practice may still sign as long as there is no copy.
  if (keepsCopy && plan.IsSignedByPatient && plan.DocNum && plan.IsFileThere)
    return {
      is: "signed",
      DocNum: plan.DocNum,
      text: "Document already signed and saved to PDF. Unsign treatment plan from edit window to enable resigning.",
    };
  return { is: "yes" };
}

/**
 * Whether something of a saved plan is still planned, as the API counts it: a procedure that was completed or deleted since, or that the row never had,
 * is no choice any more. What is planned stands on the current plans. Where those weren't read only what is done is known.
 */
function isStillPlanned({ SavedRows }: Plan, plans: readonly Plan[]): boolean {
  if (!SavedRows?.length) return true;
  const current = plans.filter((plan) => !isSaved(plan));
  const isKnown = current.length > 0 && current.every((plan) => plan.Rows && !plan.IsRowsLeftOut);
  if (!isKnown) return !SavedRows.every((row) => row.IsDone);
  const planned = new Set(current.flatMap((plan) => plan.Rows ?? []).map((row) => row.ProcNum));
  return SavedRows.some((row) => row.ProcNumOrig && planned.has(row.ProcNumOrig));
}

/** Saved, neither signed nor declined, and still to be chosen. */
const openBeside = (plans: readonly Plan[], TreatPlanNum: number): readonly Plan[] =>
  plans.filter(
    (plan) =>
      isSaved(plan) &&
      plan.TreatPlanNum !== TreatPlanNum &&
      plan.DateTDeclined === null &&
      !plan.IsSignedByPatient &&
      isStillPlanned(plan, plans),
  );

/**
 * The plans among which the patient can choose, the one to be signed first. With the patient's signature on one the API marks the others as declined,
 * but only when something of the signed one is still planned: else it chooses nothing, and stands here alone.
 */
export function optionsOf(plans: readonly Plan[], TreatPlanNum: number): readonly Plan[] {
  const own = plans.filter((plan) => plan.TreatPlanNum === TreatPlanNum);
  return own.every((plan) => isStillPlanned(plan, plans)) ? [...own, ...openBeside(plans, TreatPlanNum)] : own;
}

/** That a signature on this one leaves the patient's other open plans as they are. Empty where it doesn't, or there are none. */
export function staysOpenNote(plans: readonly Plan[], TreatPlanNum: number): string {
  const own = plans.find((plan) => plan.TreatPlanNum === TreatPlanNum);
  const isChoice = !own || isStillPlanned(own, plans);
  return isChoice || openBeside(plans, TreatPlanNum).length === 0
    ? ""
    : "Nothing of this plan is planned any more. Signing it declines no other plan of this patient.";
}

/** Under the options, so that nobody is surprised. Empty for a single one. */
export function choiceNote(options: readonly Pick<Plan, "Heading">[]): string {
  if (options.length < 2) return "";
  return options.length === 2
    ? "When this one is signed, the other is marked as declined."
    : "When this one is signed, the others are marked as declined.";
}

// ---- The two boxes ----------------------------------------------------------------------------------------------------------------

export interface BoxDraft {
  strokes: readonly Stroke[];
  /** "Clear" was pressed on a signature that was there. */
  isCleared: boolean;
  /** The practice's box: signed by a button, with the name and the time of who is signed in. */
  isElectronic: boolean;
  name: string;
}
export const emptyBox = (name: string | undefined): BoxDraft => ({
  strokes: [],
  isCleared: false,
  isElectronic: false,
  name: name ?? "",
});

/** A dot is a stroke too, but nothing at all is none. */
const drawn = (box: BoxDraft): number[][][] =>
  box.strokes.filter((stroke) => stroke.length > 0).map((stroke) => stroke.map(([x, y]) => [x, y]));

/** undefined: nothing was done in it, and it isn't touched. */
function boxOf(box: BoxDraft, before: { name: string | undefined; isSigned: boolean }): Box | undefined {
  const name = box.name !== (before.name ?? "") ? { SignatureText: box.name } : {};
  const strokes = drawn(box);
  if (box.isElectronic) return { ...name, Digital: true };
  if (strokes.length > 0)
    return { ...name, Strokes: strokes, BoxWidth: signatureSize.width, BoxHeight: signatureSize.height };
  if (box.isCleared && before.isSigned) return { ...name, Clear: true };
  return "SignatureText" in name ? name : undefined;
}

/** null: nobody signed or changed anything, so nothing is sent. */
export function signBody(
  plan: Pick<Stored, "Signature" | "SignatureText" | "SignaturePractice" | "SignaturePracticeText">,
  /** The patient's part as it was shown, in cents. */
  patient: number,
  boxes: { Patient: BoxDraft; Practice: BoxDraft },
  /** The clinic whose layout says who may sign in which box. */
  ClinicNum: number | null | undefined,
  { NoCopy = false }: { NoCopy?: boolean } = {},
): Body | null {
  const Patient = boxOf(boxes.Patient, { name: plan.SignatureText, isSigned: Boolean(plan.Signature) });
  const Practice = boxOf(boxes.Practice, {
    name: plan.SignaturePracticeText,
    isSigned: Boolean(plan.SignaturePractice),
  });
  if (!Patient && !Practice) return null;
  return {
    ...(Patient && { Patient }),
    ...(Practice && { Practice }),
    ExpectedPatAmt: toDollars(patient),
    ...(ClinicNum != null && { ClinicNum }),
    ...(NoCopy && { NoCopy }),
  };
}

/** What the patient pays by a saved plan, in cents. */
export const patientPart = (plan: Pick<Plan, "SavedRows">): number =>
  (plan.SavedRows ?? []).reduce((sum, row) => sum + toCents(row.PatAmt ?? 0), 0);

// ---- After ------------------------------------------------------------------------------------------------------------------------

type Signed = Operations["signTreatPlan"]["Answer"];

/** What became of it beside the signature. What wasn't completed stands first: it has to be finished by a person. */
export function signedLines(
  answer: Signed,
  plans: readonly Pick<Plan, "TreatPlanNum" | "Heading">[],
): { kind: "done" | "warning"; lines: readonly string[] } {
  const named = (numbers: readonly number[] = []) =>
    numbers.map((number) => plans.find((plan) => plan.TreatPlanNum === number)?.Heading || "a saved plan").join(", ");
  const problems = [answer.ChoiceProblem, answer.ArchiveProblem].filter(
    (text) => text != null && text !== "",
  ) as string[];
  const declined = named(answer.DeclinedTreatPlanNums);
  const changed = named(answer.ChangedTreatPlanNums);
  return {
    kind: problems.length > 0 ? "warning" : "done",
    lines: [
      ...(problems.length > 0 ? ["The plan is signed.", ...problems] : ["Signed"]),
      ...(declined ? [`Declined: ${declined}`] : []),
      ...(changed ? [`Changed for this one: ${changed}`] : []),
    ],
  };
}

export function useSigning(PatNum: number, plans: readonly Plan[]) {
  const { send, isSaving } = useSend("signTreatPlan", PatNum);
  /** What to say afterwards comes with the answer. */
  const sign = async (
    TreatPlanNum: number,
    Body: Body,
    sending: Parameters<typeof send>[1],
  ): Promise<Outcome<ReturnType<typeof signedLines>>> => {
    // The version is read anew after a lost answer; the same signature is the same save all the same.
    const done = await send({ Path: { TreatPlanNum }, Body }, { ...sending, about: [TreatPlanNum, Body] });
    if (done.is !== "done") return done;
    const isSigning = [Body.Patient, Body.Practice].some((box) => box?.Strokes || box?.Digital);
    const said = signedLines(done.data, plans);
    // The API says nothing of it: the plans that were to be declined are open.
    const isQuiet = !done.data.ChoiceProblem && !(done.data.DeclinedTreatPlanNums ?? []).length;
    if (Body.Patient?.Strokes && isQuiet && openBeside(plans, TreatPlanNum).length > 0)
      return {
        ...done,
        data: {
          kind: "warning",
          lines: [
            "The plan is signed.",
            ...said.lines.filter((one) => !/signed/i.test(one)),
            "No other plan was declined: nothing of the signed one is planned any more.",
          ],
        },
      };
    return { ...done, data: isSigning || said.kind === "warning" ? said : { ...said, lines: ["Saved"] } };
  };
  return { sign, isSaving };
}
