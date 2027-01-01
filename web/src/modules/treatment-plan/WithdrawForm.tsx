// SPDX-License-Identifier: AGPL-3.0-or-later
// Withdraw Predetermination: nobody can take back by a click what the payer has already. A task asks a person to do it.
import { useState } from "react";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { ChoiceField } from "../../ui/Field";
import { Loading } from "../../ui/States";
import type { Predetermination } from "./answers";
import { type PredetRow, taskLists, withdrawBody, withdrawText } from "./predetermination";
import { Trouble } from "./Read";
import { type NotDone, useSend } from "./sending";

export function WithdrawForm({
  PatNum,
  row,
  state,
  onClose,
}: {
  PatNum: number;
  row: Pick<PredetRow, "code" | "tooth">;
  state: Predetermination;
  onClose: () => void;
}) {
  const read = useApi("getTaskListTree", {});
  const { send, isSaving } = useSend("createTask", PatNum);
  const tell = useTell();
  const [chosen, setChosen] = useState(0);
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const lists = read.data && taskLists(read.data.data.Items);
  const text = withdrawText(row, state);
  const save = async () => {
    const done = await send({ Body: withdrawBody(PatNum, chosen, text) }, { makes: "the task" });
    if (done.is !== "done") return setTrouble(done);
    onClose();
    tell({ kind: "done", text: `The task is in ${lists?.find((one) => one.value === chosen)?.text ?? "its list"}` });
  };
  const unread = read.error && !lists ? troubleOf(read.error) : null;
  return (
    <Dialog
      title="Withdraw Predetermination"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            why={chosen ? undefined : "Choose a task list first."}
            onPress={() => void save()}
          >
            Create Task
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <Trouble of={trouble} />
      <p>The payer has it already. A task asks somebody to withdraw it there:</p>
      <p>{text}</p>
      {unread ? (
        <Bar kind="danger" actions={<Button onPress={() => void read.refetch()}>Retry</Button>}>
          {`${unread.title}. ${unread.text}`}
        </Bar>
      ) : lists ? (
        <ChoiceField
          label="Task list"
          value={chosen}
          choices={[{ value: 0, text: "" }, ...lists]}
          onChange={setChosen}
        />
      ) : (
        <Loading>Reading the task lists</Loading>
      )}
    </Dialog>
  );
}
