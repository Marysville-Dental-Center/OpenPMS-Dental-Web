// SPDX-License-Identifier: AGPL-3.0-or-later
// From the click on Save to the saved patient. What asks somebody or the API is given to it, so the order can be tested without a screen.

import type { Operations, Schemas } from "../../../api/types";
import type { Saved } from "../../../app/saving";
import type { Day } from "../../../ui/dates";
import { type Address, addressOf, type Checked, checked, notChecked, prepare } from "./address";
import type { TimeAt } from "./dates";
import type { Draft, Field } from "./draft";
import { isOn } from "./lists";
import { appointmentsGone, consentNote, optOutNote, refusalOf } from "./refusals";
import { sentBoxes, tickedHere } from "./same";
import { type Said, saveOf } from "./save";
import { type Answered, type Editing, nextStep, withAddress } from "./steps";

type Answer<Name extends keyof Operations> = Promise<Saved<Name>>;

export interface Tools {
  ask: (question: { title?: string; text: string; yes: string; no: string }) => Promise<boolean>;
  /** Yes takes the recommended address, No keeps the typed one, and closing it goes back to the window. */
  compare: (typed: Address, recommended: Address, note: string) => Promise<"Yes" | "No" | "back">;
  checkAddress: (body: Address) => Answer<"checkPostalAddress">;
  nameOf: (PatNum: number) => string;
  /** Who has values of their own that the boxes "Same for entire family" would replace: a line for each. */
  own: (body: Schemas["PatientEditSave"]) => Promise<readonly string[]>;
  /** With the `ETag` of the last answer. */
  save: (body: Schemas["PatientEditSave"], etag: string | null) => Answer<"savePatientEdit">;
  deleteAppointments: (inputs: Pick<Operations["deleteAppointments"], "Body">) => Answer<"deleteAppointments">;
  /** Tells the prescribing service that the patient agreed. */
  share: (body: Operations["shareErxMedicationHistory"]["Body"]) => Answer<"shareErxMedicationHistory">;
  /** What the practice has set to happen after another billing type. */
  billingTypeSet: () => Promise<void>;
}

export type Outcome =
  /** `now` has the address that was chosen, also when nothing was saved. */
  | { kind: "stays"; now: Draft; fault?: { field?: Field; title?: string; text: string } }
  /** `notes`: what didn't go as wanted, although the patient is saved. */
  | { kind: "saved"; answer: Schemas["PatientEdit"]; etag: string | null; notes: readonly string[] };

/** Nobody is asked for a clinic that was only guessed. */
const unknownClinic =
  "The patient is saved, but the consent did not reach the prescribing service: it is not known in which clinic you work. Press Retry at Clinic in the header, and tick it again.";

export interface Opened {
  PatNum: number;
  /** Of the answer with which the window opened. */
  etag: string | null;
  today: Day;
  timeAt: TimeAt;
  /** The clinic one works in. */
  worksIn: number | undefined;
}

const anyway = { yes: "Yes", no: "No" };

/** The address to go on with, or nothing when somebody wants to go back. */
async function checkAddress(now: Draft, { lists }: Editing, tools: Tools): Promise<Draft | undefined> {
  const typed = addressOf(now);
  const prepared = prepare(typed, lists);
  const goOn = async (text: string) => ((await tools.ask({ text, ...anyway })) ? now : undefined);
  if ("ask" in prepared) return goOn(prepared.ask);
  const answer = await tools.checkAddress(prepared.send);
  const found: Checked = answer.ok ? checked(answer.data) : notChecked(answer.error);
  if (found.kind === "off") return now;
  if (found.kind === "ask") return goOn(found.text);
  const choice = await tools.compare(prepared.send, found.recommended, found.note);
  if (choice === "back") return undefined;
  return withAddress(now, choice === "Yes" ? found.recommended : prepared.send);
}

async function ownToReplace(
  { before, isNew, lists }: Editing,
  now: Draft,
  { today, timeAt }: Opened,
  tools: Tools,
): Promise<readonly string[]> {
  const body = saveOf(before, now, { lists, isNew, today, timeAt });
  const SameForFamily = tickedHere(before, body.SameForFamily ?? {});
  return Object.keys(SameForFamily).length > 0 ? await tools.own({ ...body, SameForFamily }) : [];
}

export async function runSave(editing: Editing, opened: Opened, tools: Tools): Promise<Outcome> {
  const answered: Answered = {};
  let { now } = editing;
  for (let step = nextStep(editing, answered); step.kind !== "save"; step = nextStep({ ...editing, now }, answered)) {
    if (step.kind === "fault") return { kind: "stays", now, fault: step };
    if (step.kind === "ask") {
      if (!(await tools.ask({ text: step.text, yes: "OK", no: "Cancel" }))) return { kind: "stays", now };
      answered[step.answer] = true;
      continue;
    }
    const next = await checkAddress(now, editing, tools);
    if (!next) return { kind: "stays", now };
    now = next;
    answered.isAddressDone = true;
  }

  const own = await ownToReplace(editing, now, opened, tools);
  if (own.length > 0) {
    const text = `"Same for entire family" is checked, and some have something else:\n${own.join("\n")}\nSaving puts this patient's in place of it.`;
    const question = { title: "Replace what others have?", text, yes: "Replace", no: "Back" };
    if (!(await tools.ask(question))) return { kind: "stays", now };
  }

  const said: Said = { ...(answered.isMissingOk && { isMissingOk: true }) };
  let AptNums: readonly number[] = [];
  // Each question comes once: who was asked and said yes isn't asked again.
  for (;;) {
    const { before, isNew, lists } = editing;
    const saved = await tools.save(
      saveOf(before, now, { lists, isNew, said, today: opened.today, timeAt: opened.timeAt }),
      opened.etag,
    );
    if (saved.ok)
      return {
        kind: "saved",
        answer: saved.data,
        etag: saved.etag,
        notes: await finish({ ...editing, now }, opened, AptNums, saved, tools),
      };
    const refusal = refusalOf(saved.error);
    if (refusal.kind === "say") return { kind: "stays", now, fault: refusal };
    const isAsked = Object.keys(refusal.said).some((name) => said[name as keyof Said]);
    if (isAsked || !(await tools.ask(refusal))) return { kind: "stays", now };
    Object.assign(said, refusal.said);
    AptNums = refusal.AptNums ?? AptNums;
  }
}

/** What follows the save. The patient is saved whatever becomes of it. */
async function finish(
  { before, now, lists }: Editing,
  { PatNum, worksIn }: Opened,
  AptNums: readonly number[],
  { data: answer, etag }: { data: Schemas["PatientEdit"]; etag: string | null },
  tools: Tools,
): Promise<readonly string[]> {
  // Only a newer server says it: whom a box left as they are, since they have something else.
  const { MembersNotChanged = [] } = answer as { MembersNotChanged?: readonly number[] };
  const boxes = sentBoxes(before, now);
  const kept = MembersNotChanged.map(tools.nameOf).join(", ");
  const notes = [
    optOutNote(answer.OptOutText),
    kept ? `Kept as it was: ${kept}${boxes.length === 1 ? `, ${boxes[0]}` : ""}` : undefined,
  ];
  if (AptNums.length > 0) {
    const gone = await tools.deleteAppointments(appointmentsGone(AptNums));
    if (!gone.ok) {
      const { text } = refusalOf(gone.error);
      notes.push(`The patient was saved, but the scheduled appointments were not deleted. ${text}`);
    }
  }
  if (now.SharesHistory && !before.SharesHistory) {
    const isOwnClinic = !isOn(lists, "EasyNoClinics") && !isOn(lists, "ElectronicRxClinicUseSelected");
    const ClinicNum = isOwnClinic ? now.ClinicNum : worksIn;
    if (ClinicNum === undefined) notes.push(unknownClinic);
    else {
      const shared = await tools.share({ PatNum, ClinicNum });
      // It is stored only once the service knows of it.
      const stored = shared.ok ? await tools.save({ Note: { Consent: ["ShareMedicationHistoryErx"] } }, etag) : shared;
      if (!stored.ok) notes.push(consentNote(stored.error));
    }
  }
  if (now.BillingType !== before.BillingType) await tools.billingTypeSet();
  return notes.filter((note) => note !== undefined);
}
