// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with rows of the lists: to the pinboard, a time found, deleted, off the ASAP list.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { type Answer, ask as read } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { isSameVersion } from "../../../app/version";
import { Button } from "../../../ui/Button";
import { Dialog, useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { startOf } from "../act/rules";
import { useFindTime } from "../find/useFindTime";
import { nameIn, pinningOf, type Row, type Who } from "./rows";

export function useRowActs(whoOf: (PatNum: number) => Who | undefined) {
  const memory = useQueryClient();
  const router = useRouter();
  const tell = useTell();
  const ask = useAsk();
  const openPanel = useOpenPanel();
  const findTime = useFindTime();
  const { select } = usePatient();
  const deleting = useSave("deleteAppointments");
  const marking = useSave("setAppointmentsPriority");
  const lowering = useSave("updateSchedulingRelease");
  const [asked, setAsked] = useState<readonly Row[] | null>(null);
  const readAgain = () => void memory.invalidateQueries({ queryKey: ["listAppointmentWorklist"] });
  const refused = (error: unknown) => {
    const { title, text } = troubleOf(error);
    readAgain();
    tell({ kind: "danger", text: `${title}. ${text}`.replaceAll("..", ".") });
  };

  /** They go along to the book. With `finds` a time is looked for at once. */
  const toPinboard = async (rows: readonly Row[], finds = false) => {
    const { numbers, words } = pinningOf(rows, whoOf);
    if (words) tell({ kind: "warning", text: words });
    const [first] = numbers;
    if (first === undefined) return;
    // The first stands in front, as in the list.
    for (const number of [...numbers].reverse()) pin(number);
    await select(rows.find((row) => row.AptNum === first)?.PatNum ?? null);
    if (finds) findTime(first);
    else router.history.push("/appointments/book");
  };

  /** The deletion takes no version. So the list is read once more, and only those go that are as they were when the question was asked. */
  const unchanged = async (asked: readonly Row[]): Promise<readonly Row[]> => {
    await memory.refetchQueries({ queryKey: ["listAppointmentWorklist"], type: "active" });
    const answers = memory.getQueriesData<Answer<{ Items: readonly Row[] }>>({
      queryKey: ["listAppointmentWorklist"],
      type: "active",
    });
    const now = new Map(answers.flatMap(([, one]) => one?.data.Items ?? []).map((row) => [row.AptNum, row.ETag]));
    return asked.filter((row) => isSameVersion(now.get(row.AptNum), row.ETag));
  };
  const remove = async (asked: readonly Row[], keepsNotes: boolean) => {
    const rows = await unchanged(asked);
    const others = asked.filter((row) => !rows.includes(row)).map((row) => nameIn(whoOf(row.PatNum)));
    // The notices take each other's place, so this is said with what was done.
    const left =
      others.length > 0
        ? `Changed or taken away by someone else just now, so not deleted here: ${[...new Set(others)].join("; ")}`
        : "";
    if (rows.length === 0) return tell({ kind: "warning", text: left });
    const saved = await deleting.save({
      Body: { AptNums: rows.map((row) => row.AptNum), Source: "UnscheduledList", SaveNotesInCommlog: keepsNotes },
    });
    readAgain();
    if (saved.ok)
      tell({
        kind: left ? "warning" : "done",
        text: [rows.length === 1 ? "Appointment deleted" : `${rows.length} appointments deleted`, left]
          .filter(Boolean)
          .join(". "),
      });
    else refused(saved.error);
  };

  /** A planned one that staff are to schedule soon is no longer so urgent there either. */
  const lowerReleases = async (rows: readonly Row[]) => {
    let count = 0;
    for (const { AptNum } of rows) {
      try {
        const { data } = await read("listSchedulingReleases", { Query: { PlannedAptNum: AptNum } });
        const open = data.Items.find(
          ({ Mode, State, Preferences }) =>
            Mode === "StaffSchedule" &&
            ["Waiting", "Open", "Exhausted"].includes(State) &&
            Preferences?.Urgency === "Asap",
        );
        if (!open) continue;
        const Path = { ReleaseNum: open.ReleaseNum };
        const { etag } = await read("getSchedulingRelease", { Path });
        const Preferences = { ...open.Preferences, Urgency: "Routine" as const };
        const saved = await lowering.save({ Path, Body: { Preferences } }, { etag });
        if (!saved.ok) count += 1;
      } catch {
        count += 1;
      }
    }
    if (count > 0)
      tell({
        kind: "warning",
        text: `The priority was changed, but the scheduling release of ${count} planned appointment(s) still says ASAP.`,
      });
  };
  const takeOff = async (rows: readonly Row[]) => {
    const isYes = await ask({
      title: rows.length === 1 ? "Take it off the ASAP list?" : "Take them off the ASAP list?",
      text: "Change priority to normal for all selected appointments?",
      yes: "Take off",
    });
    if (!isYes) return;
    const AptNums = rows.map((row) => row.AptNum);
    const send = (Priority: "Normal" | "ASAP") =>
      marking.save({ Body: { AptNums, Priority, Source: Priority === "Normal" ? "AsapList" : "Schedule" } });
    const saved = await send("Normal");
    readAgain();
    if (!saved.ok) {
      refused(saved.error);
      return;
    }
    const planned = rows.filter((row) => row.AptStatus === "Planned");
    const undo = async () => {
      const again = await send("ASAP");
      readAgain();
      if (again.ok) tell({ kind: "done", text: "On the ASAP list again" });
      else refused(again.error);
    };
    tell({
      kind: "done",
      text: rows.length === 1 ? "Off the ASAP list" : `${rows.length} appointments are off the ASAP list`,
      // The release of a planned one would not become urgent again.
      ...(planned.length === 0 && { undo: () => void undo() }),
    });
    await lowerReleases(planned);
  };
  const open = async (row: Row) => {
    await select(row.PatNum);
    await openPanel("appointment", { AptNum: row.AptNum });
  };
  const dialog: ReactNode = asked && (
    <DeleteQuestion
      rows={asked}
      name={nameIn(whoOf(asked[0]?.PatNum ?? 0))}
      onAnswer={(keepsNotes) => {
        setAsked(null);
        if (keepsNotes !== null) void remove(asked, keepsNotes);
      }}
    />
  );
  return { toPinboard, takeOff, open, askToDelete: setAsked, dialog };
}

/** Whether the notes are kept; null: nothing is deleted. */
function DeleteQuestion({
  rows,
  name,
  onAnswer,
}: {
  rows: readonly Row[];
  name: string;
  onAnswer: (keepsNotes: boolean | null) => void;
}) {
  const notes = rows.flatMap((row) => row.Note.trim() || []);
  const [isKept, setKept] = useState(true);
  return (
    <Dialog
      title={rows.length === 1 ? "Delete Appointment?" : "Delete all selected appointments permanently?"}
      onClose={() => onAnswer(null)}
      buttons={
        <>
          <Button kind="danger" onPress={() => onAnswer(notes.length > 0 && isKept)}>
            Delete
          </Button>
          <Button isFirst onPress={() => onAnswer(null)}>
            Cancel
          </Button>
        </>
      }
    >
      <p>{rows.length === 1 ? name : `${rows.length} appointments`}</p>
      {notes.length > 0 && (
        <>
          <CheckField
            label={rows.length === 1 ? "Save appointment note in CommLog" : "Save appointment notes in CommLogs"}
            checked={isKept}
            onChange={setKept}
          />
          {rows.length === 1 && notes[0] && <p>{startOf(notes[0])}</p>}
        </>
      )}
    </Dialog>
  );
}
