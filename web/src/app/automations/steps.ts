// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice has set up to happen by itself when a procedure or an appointment is completed (Automations.Trigger in the Windows app). The
// API says which of them are to run, as it knows their conditions; here is what each does.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../lists";

export type Automation = ListRows["Automations"];
export type Trigger = Schemas["EnumAutomationTrigger"];

export interface Step {
  Trigger: Trigger;
  /** Of the completed procedures. */
  ProcCodes?: readonly string[];
  /** Those procedures themselves: where the stock of supplies is counted, what they took of it is asked about. */
  ProcNums?: readonly number[];
  /** The prescriptions that were written, for a step about them. */
  RxNums?: readonly number[];
}

const codesOf = ({ ProcCodes }: Automation): readonly string[] =>
  ProcCodes.split(",")
    .map((code) => code.trim())
    .filter(Boolean);

/** Whether it is worth asking: most practices have no automation for a step, and then nothing is asked. */
export function mayRun(automations: readonly Automation[], { Trigger, ProcCodes }: Step): boolean {
  const all = automations.filter((one) => one.Autotrigger === Trigger);
  if (Trigger !== "ProcedureComplete") return all.length > 0;
  return all.some((one) => codesOf(one).some((code) => ProcCodes?.includes(code)));
}

export type Doing =
  | { kind: "say"; text: string }
  /** A form to fill in, or a letter: it opens beside what one is at. */
  | { kind: "form"; text: string; SheetDefNum: number; isToReferral: boolean }
  /** Said once, and not again for this patient in the next ten minutes. */
  | { kind: "sayOnce"; text: string }
  | { kind: "commlog"; CommType: number | null; Note: string }
  | { kind: "restrict"; is: boolean }
  | { kind: "status"; PatStatus: Schemas["PatientStatus"] }
  | { kind: "nothing" };

/** `form`: the one that it shows or prints. */
export function doingOf(
  automation: Automation,
  lists: { form: (SheetDefNum: number | null) => { Description: string } | undefined },
): Doing {
  const { AutoAction, MessageContent, CommType, PatStatus, SheetDefNum, Description } = automation;
  const form = lists.form(SheetDefNum)?.Description;
  const toDo = (what: string, isToReferral = false): Doing => {
    const text = `${Description ? `${Description}: ` : ""}${what}`;
    return form && SheetDefNum
      ? { kind: "form", text: `${text} "${form}".`, SheetDefNum, isToReferral }
      : { kind: "say", text: `${text}. The practice doesn't have this layout any more.` };
  };
  switch (AutoAction) {
    case "PopUp":
      return { kind: "say", text: MessageContent };
    case "PopUpThenDisable10Min":
      return { kind: "sayOnce", text: MessageContent };
    case "CreateCommlog":
      return { kind: "commlog", CommType, Note: MessageContent };
    case "PatRestrictApptSchedTrue":
      return { kind: "restrict", is: true };
    case "PatRestrictApptSchedFalse":
      return { kind: "restrict", is: false };
    case "ChangePatStatus":
      return { kind: "status", PatStatus };
    case "PrintPatientLetter":
      return toDo("print the letter");
    case "PrintReferralLetter":
      return toDo("print the letter to who referred the patient", true);
    case "ShowExamSheet":
      return toDo("fill in the exam sheet");
    case "ShowConsentForm":
      return toDo("have the consent form signed");
    case "SetApptASAP":
    case "SetApptType":
      // As in the Windows app: these steps name no appointment.
      return { kind: "say", text: `${Description ? `${Description}: ` : ""}Invalid appointment for automation.` };
    default:
      return { kind: "nothing" };
  }
}

/** One that was said and is quiet now. */
export interface Quieted {
  AutomationNum: number;
  PatNum: number;
  /** When it was said, in milliseconds by this computer's clock. */
  at: number;
}

const quietFor = 10 * 60_000;

/** Ten minutes of quiet, for each automation and patient. */
export class Quiet {
  readonly #said = new Map<string, Quieted>();
  /** Whether it may be said now; from then on it is quiet. */
  take(AutomationNum: number, PatNum: number, now: number): boolean {
    const key = `${AutomationNum} ${PatNum}`;
    const last = this.#said.get(key);
    if (last && last.at + quietFor > now) return false;
    this.#said.set(key, { AutomationNum, PatNum, at: now });
    return true;
  }

  /** Those that are quiet at this time. It only reads. */
  all(now: number): readonly Quieted[] {
    return [...this.#said.values()].filter(({ at }) => at + quietFor > now);
  }
}
