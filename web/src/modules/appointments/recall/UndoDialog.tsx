// SPDX-License-Identifier: AGPL-3.0-or-later
// After a list was printed or sent by mistake: the commlogs about recalls of one day are deleted (FormRecallListUndo.cs).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Dialog } from "../../../ui/Dialog";
import { addDays, type Day, useToday } from "../../../ui/dates";

export function UndoDialog({ onClose }: { onClose: () => void }) {
  const today = useToday();
  const memory = useQueryClient();
  const tell = useTell();
  const [day, setDay] = useState<Day | null>(today);
  const [fault, setFault] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  const undoing = useSave("undoRecallCommlogs");
  const isRight = day !== null && !fault;
  const answer = useApi("getRecallUndoCount", { Query: { Date: day ?? today } }, { isOn: isRight, isReread: true });
  const count = isRight ? answer.data?.data.Count : undefined;
  const undo = async () => {
    if (day === null || count === undefined) return;
    setTrouble("");
    const saved = await undoing.save({ Body: { Date: day, ExpectedCount: count } });
    void memory.invalidateQueries({ queryKey: ["getRecallUndoCount"] });
    if (!saved.ok) {
      setTrouble(wordsFor(saved.error));
      return;
    }
    for (const name of ["listRecallList", "listRecallReminders"]) void memory.invalidateQueries({ queryKey: [name] });
    const { DeletedCount } = saved.data;
    tell({ kind: "done", text: DeletedCount === 1 ? "1 commlog is deleted" : `${DeletedCount} commlogs are deleted` });
    onClose();
  };
  const why = !isRight
    ? "Invalid date"
    : answer.error
      ? wordsFor(answer.error)
      : count === undefined
        ? "They are being counted."
        : count === 0
          ? "There are none on that day."
          : null;
  return (
    <Dialog
      title="Undo recall reminders"
      onClose={onClose}
      buttons={
        <>
          <Button kind="danger" busy={undoing.isSaving} onPress={() => void undo()} {...(why && { why })}>
            {count ? `Delete ${count} ${count === 1 ? "commlog" : "commlogs"}` : "Delete commlogs"}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <p>All commlogs about recalls of this day are deleted, whoever made them. The status of the recalls stays.</p>
      <DateField
        label="Date"
        value={day}
        onChange={(value, wrong) => {
          setDay(value);
          setFault(wrong ?? null);
        }}
      />
      {isRight && day < addDays(today, -7) && <Bar kind="warning">The date is from more than one week ago.</Bar>}
    </Dialog>
  );
}
