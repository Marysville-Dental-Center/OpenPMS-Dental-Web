// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with planned appointments. Their procedures are let go when one is deleted, and stay planned.
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { counted, useChartSaves } from "../saves";
import { movedTo, type Planned, type PlannedLine } from "./planned";

export function usePlanned(PatNum: number, all: readonly Planned[]) {
  const ask = useAsk();
  const { screens, refused, done } = useChartSaves();
  const deleting = useSave("deleteAppointments");
  const ordering = useSave("reorderPlannedAppointments");
  const finishing = useSave("setPlannedAppointmentsDone");
  const creating = useSave("createPlannedAppointment");

  const remove = async (lines: readonly PlannedLine[]): Promise<boolean> => {
    const isYes = await ask({
      title: "Delete",
      text:
        lines.length === 1
          ? `Delete this planned appointment? ${lines[0]?.procedures ?? ""}`
          : `Delete ${lines.length} planned appointments?`,
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return false;
    const AptNums = lines.map(({ planned }) => planned.AptNum);
    const saved = await deleting.save({ Body: { AptNums, Source: "Chart" } }, { screens: screens() });
    if (saved.ok) done(`Deleted: ${counted(saved.data.AptNums.length, "planned appointment")}.`);
    else refused("Delete", saved.error);
    return saved.ok;
  };

  /** To the place of the one above or below it that shows. Those that are hidden keep theirs between them. */
  const move = async (AptNum: number, beside: number): Promise<void> => {
    const AptNums = movedTo(all, AptNum, beside);
    const saved = await ordering.save({ Body: { PatNum, AptNums: [...AptNums] } }, { screens: screens() });
    if (!saved.ok) refused("Order", saved.error);
  };

  /** The patient needs no more: all planned ones go. */
  const setDone = async (IsDone: boolean): Promise<void> => {
    if (IsDone && all.length > 0) {
      const isYes = await ask({
        title: "Done",
        text: "ALL planned appointment(s) will be deleted. Continue?",
        yes: "Delete them",
        isDanger: true,
      });
      if (!isYes) return;
    }
    const saved = await finishing.save({ Body: { PatNum, IsDone } }, { screens: screens() });
    if (!saved.ok) refused("Done", saved.error);
  };

  const create = async (ProcNums: readonly number[], Note: string): Promise<boolean> => {
    const Body = { PatNum, ProcNums: [...ProcNums], ...(Note.trim() && { Note: Note.trim() }) };
    const saved = await creating.save({ Body }, { screens: screens() });
    if (saved.ok) done(`Planned appointment with ${counted(ProcNums.length, "procedure")}.`);
    else refused("Planned appointment", saved.error);
    return saved.ok;
  };

  return {
    remove,
    move,
    setDone,
    create,
    isSaving: deleting.isSaving || ordering.isSaving || finishing.isSaving || creating.isSaving,
  };
}
