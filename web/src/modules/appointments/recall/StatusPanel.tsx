// SPDX-License-Identifier: AGPL-3.0-or-later
// One status and one commlog for all rows that are marked. In the Windows app the commlog of the first opens, and is copied to the others.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { defsOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, NoteField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";

export interface Marked {
  PatNum: number;
  RecallNum: number | null;
  name: string;
  about: string;
}
type Mode = "Phone" | "Email" | "Mail" | "InPerson" | "Text";
const modes: readonly { value: Mode; text: string }[] = [
  { value: "Phone", text: "Phone" },
  { value: "Email", text: "Email" },
  { value: "Mail", text: "Mail" },
  { value: "InPerson", text: "In Person" },
  { value: "Text", text: "Text" },
];

export function StatusPanel({
  rows,
  isRecall,
  hasStatus,
  status: first,
}: {
  rows: readonly Marked[];
  /** Otherwise these are patients to win back. */
  isRecall: boolean;
  /** Not for a commlog alone. */
  hasStatus: boolean;
  /** The one that was just saved: the commlog names it. */
  status?: number | null;
}) {
  const memory = useQueryClient();
  const tell = useTell();
  const { close } = useSidePanel();
  const { missing } = useRights();
  const { lists } = useLists("Defs");
  const ofRecalls = useSave("setRecallStatuses");
  const ofPatients = useSave("setReactivationStatus");
  const commlogs = useSave("createCommlogs");
  const [status, setStatus] = useState<number | null>(first ?? null);
  const right = missing("CommlogCreate");
  const isBlocked = Boolean(right.needs || right.why);
  const [hasCommlog, setCommlog] = useState(!isBlocked);
  const [mode, setMode] = useState<Mode>("Phone");
  /** As long as nobody has typed, the text names the status. */
  const [typed, setTyped] = useState<string | null>(hasStatus || first !== undefined ? null : "");
  const [trouble, setTrouble] = useState("");
  /** The status is saved, and only the commlogs are still to be written. */
  const [isHalf, setHalf] = useState(false);
  const statusName = defsOf(lists?.Defs ?? [], "RecallUnschedStatus").find((one) => one.DefNum === status)?.ItemName;
  const note = typed ?? `${isRecall ? "Recall" : "Reactivation"} reminder. ${statusName ?? "Status None"}`;
  const isSaving = ofRecalls.isSaving || ofPatients.isSaving || commlogs.isSaving;

  const save = async () => {
    const failed = (what: string, error: unknown) => {
      const { title, text } = troubleOf(error);
      setTrouble(`${what}: ${title}. ${text}`);
    };
    setTrouble("");
    let to = rows;
    let gone: readonly Marked[] = [];
    if (hasStatus && !isHalf) {
      if (isRecall) {
        const RecallNums = rows.flatMap((row) => row.RecallNum ?? []);
        const saved = await ofRecalls.save({ Body: { RecallNums, RecallStatus: status } });
        if (!saved.ok) {
          failed("The status wasn't saved", saved.error);
          return;
        }
        const lost = new Set(saved.data.NotSet.map((one) => one.RecallNum));
        gone = rows.filter((row) => lost.has(row.RecallNum ?? 0));
        // The others have their status, and they alone get the commlog that names it.
        to = rows.filter((row) => !lost.has(row.RecallNum ?? 0));
      } else {
        const PatNums = [...new Set(rows.map((row) => row.PatNum))];
        const saved = await ofPatients.save({ Body: { PatNums, ReactivationStatus: status } });
        if (!saved.ok) {
          failed("The status wasn't saved", saved.error);
          return;
        }
      }
    }
    if (hasCommlog && to.length > 0) {
      const saved = await commlogs.save({
        Body: {
          Origin: "Window",
          Items: to.map(({ PatNum }) => ({
            PatNum,
            TypeAuto: isRecall ? "RECALL" : "REACT",
            Mode_: mode,
            SentOrReceived: "Sent",
            Note: note,
          })),
        },
      });
      if (!saved.ok) {
        setHalf(hasStatus);
        failed(
          hasStatus ? "The status is saved, but the commlogs weren't" : "The commlogs weren't written",
          saved.error,
        );
        return;
      }
    }
    void memory.invalidateQueries({ queryKey: [isRecall ? "listRecallList" : "listReactivationList"] });
    void memory.invalidateQueries({ queryKey: ["listRecallReminders"] });
    tell({
      kind: gone.length > 0 ? "warning" : "done",
      text: [
        hasStatus && `${statusName ?? "No status"}: ${to.length} of ${rows.length}`,
        hasCommlog && (to.length === 1 ? "a commlog is written" : `${to.length} commlogs are written`),
        gone.length > 0 &&
          `no status for ${[...new Set(gone.map((row) => row.name))].join("; ")}, as their recall was deleted meanwhile`,
      ]
        .filter(Boolean)
        .join(", "),
    });
    close();
  };
  return (
    <Panel
      title={`${hasStatus ? "Status" : "Commlog"} for ${rows.length} ${rows.length === 1 ? "patient" : "patients"}`}
      message={trouble ? <Bar kind="danger">{trouble}</Bar> : undefined}
      onClose={close}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void save()}>
            {`Save for ${rows.length}`}
          </Button>
          <Button onPress={close}>Cancel</Button>
        </>
      }
    >
      {hasStatus && (
        <PickField
          label="Status"
          none="None"
          canBeNone
          value={status}
          choices={defsOf(lists?.Defs ?? [], "RecallUnschedStatus").map((one) => ({
            value: one.DefNum,
            text: one.ItemName,
          }))}
          onChange={setStatus}
        />
      )}
      {hasStatus && (
        <CheckField label="Write a commlog for each" checked={hasCommlog} readOnly={isBlocked} onChange={setCommlog} />
      )}
      {hasCommlog && (
        <>
          <ChoiceField label="Mode" value={mode} choices={modes} onChange={setMode} />
          <NoteField kind="CommLog" label="Note" rows={3} value={note} onChange={setTyped} />
        </>
      )}
      <Section title="For">
        <ul>
          {rows.map((row) => (
            <li key={`${row.PatNum} ${row.RecallNum}`}>{[row.name, row.about].filter(Boolean).join(": ")}</li>
          ))}
        </ul>
      </Section>
    </Panel>
  );
}
