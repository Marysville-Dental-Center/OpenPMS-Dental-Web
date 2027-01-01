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

/** The two windows from which patients are added. */
export type AddingFrom = "Select Patient" | "Family";

/**
 * Whether patients come from the other program, so that none are added by hand. Where an HL7 definition is on, only what it says counts.
 * Without one the two windows ask for other modes of eClinicalWorks: Select Patient for tight and full (FrmPatientSelect), Family for full
 * alone (ControlFamily), as the Windows app has another, smaller Family module in tight mode.
 */
export function comeFromElsewhere(
  lists: Lists<"HL7Defs" | "Programs" | "ProgramProperties">,
  from: AddingFrom,
): boolean {
  const sender = patientInterface(lists);
  if (sender) return sender.ShowDemographics !== "ChangeAndAdd";
  return from === "Family" ? worksMode(lists) === "Full" : isWorksLinked(lists);
}

/** Why nobody is added then. */
export const elsewhere = "Patients come from the other program.";

/** For a button that adds patients. Until the lists are there nothing holds it back, as with permissions: the form waits for them too. */
export function useAdding(from: AddingFrom): Blocked {
  const { lists } = useLists("HL7Defs", "Programs", "ProgramProperties");
  return lists && comeFromElsewhere(lists, from) ? { why: elsewhere } : {};
}
