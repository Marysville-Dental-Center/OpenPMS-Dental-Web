// SPDX-License-Identifier: AGPL-3.0-or-later
// Another program that the practice works with and that has the patients: one that sends them by HL7, or eClinicalWorks.
import type { Blocked } from "../ui/Button";
import { type ListRows, type Lists, useLists } from "./lists";

/** Tight Integration, Standalone and Full in its setup. */
export type WorksMode = "Tight" | "Alone" | "Full";
const modes: Readonly<Record<string, WorksMode>> = { "0": "Tight", "1": "Alone", "2": "Full" };

/** How eClinicalWorks is set up, or nothing while it is off. */
export function worksMode({ Programs, ProgramProperties }: Lists<"Programs" | "ProgramProperties">): WorksMode | null {
  const works = Programs.find((one) => one.ProgName === "eClinicalWorks" && one.Enabled);
  const mode = ProgramProperties.find(
    (one) => works && one.ProgramNum === works.ProgramNum && one.PropertyDesc === "eClinicalWorksMode",
  );
  return modes[mode?.PropertyValue ?? ""] ?? null;
}

/** Programs.UsingEcwTightOrFullMode: what most windows ask. */
export const isWorksLinked = (lists: Lists<"Programs" | "ProgramProperties">): boolean =>
  ["Tight", "Full"].includes(worksMode(lists) ?? "");

/** The HL7 definition that is on and has to do with patients. The one for a laboratory's results hasn't. */
export const patientInterface = ({ HL7Defs }: Lists<"HL7Defs">): ListRows["HL7Defs"] | undefined =>
  HL7Defs.find((one) => one.IsEnabled && one.InternalType !== "MedLabv2_3");

/**
 * Whether patients come from the other program, so that none are added by hand. Where an HL7 definition is on, only what it says counts, and
 * without one eClinicalWorks in tight or full mode. Select Patient asks for both modes (FrmPatientSelect). Family asks for full alone
 * (ControlFamily), but in tight mode the Windows app shows a smaller module in its place, and nobody is added there either.
 */
export function comeFromElsewhere(lists: Lists<"HL7Defs" | "Programs" | "ProgramProperties">): boolean {
  const sender = patientInterface(lists);
  return sender ? sender.ShowDemographics !== "ChangeAndAdd" : isWorksLinked(lists);
}

/**
 * Whether the Windows app shows its small Family module, which has the fee schedule and nothing else (FormOpenDental.SetModuleSelectedCore): for
 * an HL7 definition that hides the demographics, and without one in tight mode of eClinicalWorks. Nobody moves or leaves a family there.
 */
export function hasSmallFamily(lists: Lists<"HL7Defs" | "Programs" | "ProgramProperties">): boolean {
  const sender = patientInterface(lists);
  return sender ? sender.ShowDemographics === "Hide" : worksMode(lists) === "Tight";
}

/** The fee schedule of a patient is the one thing in that small module, and eClinicalWorks says in its setup whether it is chosen here (ContrFamilyEcw). */
export const mayChooseFees = (lists: Lists<"HL7Defs" | "Programs" | "ProgramProperties">): boolean => {
  const works = lists.Programs.find((one) => one.ProgName === "eClinicalWorks");
  const set = lists.ProgramProperties.find(
    (one) => works && one.ProgramNum === works.ProgramNum && one.PropertyDesc === "FeeSchedulesSetManually",
  );
  return !hasSmallFamily(lists) || /^(1|true)$/i.test(set?.PropertyValue ?? "");
};

/** Why it can't be done here then. */
export const elsewhere = "Patients come from the other program.";

/** For a button that adds patients. Until the lists are there nothing holds it back, as with permissions: the form waits for them too. */
export function useAdding(): Blocked {
  const { lists } = useLists("HL7Defs", "Programs", "ProgramProperties");
  return lists && comeFromElsewhere(lists) ? { why: elsewhere } : {};
}

/** The same for what the small Family module doesn't have: insurance, recall and payor types are only shown then. */
export function useOnlyShown(): Blocked {
  const { lists } = useLists("HL7Defs", "Programs", "ProgramProperties");
  return lists && hasSmallFamily(lists) ? { why: elsewhere } : {};
}
