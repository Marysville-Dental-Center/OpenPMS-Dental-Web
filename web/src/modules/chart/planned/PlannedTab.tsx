// SPDX-License-Identifier: AGPL-3.0-or-later
// The planned appointments: the visits that the patient needs, in their order. Note and scheduling stand below their row, so that nothing scrolls
// sideways.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { later } from "../../../app/later";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { pin } from "../../../app/pins";
import { useRights } from "../../../app/rights";
import { Button, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import styles from "../Chart.module.css";
import type { Lists } from "../lists";
import type { Live } from "../live";
import type { Chart } from "../rows";
import { NewPlannedPanel } from "./NewPlannedPanel";
import { besides, isPinAMove, numberToPin, type PlannedLine, pinQuestion, plannedLines, whyNotPin } from "./planned";
import { usePlanned } from "./usePlanned";

const columns: readonly Column<PlannedLine>[] = [
  { id: "place", head: "#", width: 32, align: "center", text: (line) => String(line.place) },
  { id: "minutes", head: "Min", width: 44, text: (line) => String(line.minutes) },
  { id: "procedures", head: "Procedures", width: 76, grow: 1, isWrapped: true, text: (line) => line.procedures },
  { id: "scheduled", head: "DateSched", width: 80, text: (line) => line.scheduled },
];
const rowKey = (line: PlannedLine) => line.planned.AptNum;
const lookOf = ({ ink, ground }: PlannedLine) => ({ ink, ground });
const noteOf = ({ planned: { Note }, release }: PlannedLine) =>
  [Note, release && `Scheduling: ${release}`].filter(Boolean).join("\n") || undefined;
const nothing: readonly never[] = [];
const noKeys: ReadonlySet<Key> = new Set();

export function PlannedTab({
  chart,
  lists,
  live,
  today,
  marked: markedRows,
  showsCompleted,
  onShowCompleted,
}: {
  chart: Chart;
  lists: Lists;
  live: Live;
  today: Day;
  /** Procedures that are marked in the progress notes: a new one begins with them. */
  marked: ReadonlySet<number>;
  showsCompleted: boolean;
  onShowCompleted: (shows: boolean) => void;
}) {
  const all = chart.PlannedAppts ?? nothing;
  const lines = useMemo(() => plannedLines(all, showsCompleted, lists, today), [all, showsCompleted, lists, today]);
  const [marked, setMarked] = useState(noKeys);
  const chosen = lines.filter((line) => marked.has(rowKey(line)));
  const { open: openSide } = useSidePanel();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const { remove, move, setDone, isSaving } = usePlanned(chart.PatNum, all);
  const person = chart.Family.Members.find((one) => one.PatNum === chart.PatNum);
  const isDone = person?.PlannedIsDone ?? false;
  const router = useRouter();
  const ask = useAsk();
  const pinBlocked = (some: readonly PlannedLine[]) => {
    const why = whyNotPin(some, person?.PatStatus);
    return why ? { why } : some.some(isPinAMove) ? missing("AppointmentMove") : {};
  };
  /** And to the appointment book, where they are given their time. */
  const sendToPinboard = async (some: readonly PlannedLine[]) => {
    const text = pinQuestion(some);
    if (text && !(await ask({ title: "Pinboard", text, yes: "Move", no: "Cancel" }))) return;
    // The first one is to stand first there too.
    for (const line of some.toReversed()) pin(numberToPin(line));
    router.history.push("/appointments/book");
  };

  const open = ({ planned }: PlannedLine) => void openPanel("appointment", { AptNum: planned.AptNum });
  const add = () =>
    void openSide(<NewPlannedPanel live={live} planned={all} marked={markedRows} />, { name: "new planned" });
  const needsOne = chosen.length !== 1 && { why: chosen.length === 0 ? "Mark one first." : "Mark only one." };
  const whyNotDelete = blockedText(missing("AppointmentDelete"));
  const { above, below } = besides(lines, chosen.length === 1 ? chosen[0] : undefined);
  const up = needsOne || (!above && { why: "It is the first one." });
  const down = needsOne || (!below && { why: "It is the last one." });
  const go = (beside: PlannedLine | undefined) => {
    const [one] = chosen;
    if (one && beside) void move(one.planned.AptNum, beside.planned.AptNum);
  };
  return (
    <>
      <div className={styles.list}>
        <Grid
          label="Planned Appointments"
          rows={lines}
          columns={columns}
          rowKey={rowKey}
          rowLook={lookOf}
          note={noteOf}
          noteFrom="minutes"
          keepsOrder
          selection="many"
          selected={marked}
          onSelect={setMarked}
          onOpen={open}
          menu={(rows) => {
            const [line] = rows;
            const isOne = rows.length === 1 && line;
            const single = isOne ? {} : { why: "Mark only one." };
            return [
              { text: "Open...", onSelect: () => line && open(line), ...single },
              {
                text: "Scheduling...",
                onSelect: () =>
                  line && void openPanel("appointment", { AptNum: line.planned.AptNum, opensAt: "Scheduling" }),
                // Until the appointment's panel has that part.
                why: later,
              },
              { text: "Pinboard", icon: "pin", onSelect: () => void sendToPinboard(rows), ...pinBlocked(rows) },
              {
                text: "Lab Case",
                onSelect: () =>
                  line && void openPanel("lab-case", { PatNum: chart.PatNum, AptNum: line.planned.AptNum }),
                ...single,
              },
              "line",
              { text: "Up", onSelect: () => go(above), ...up },
              { text: "Down", onSelect: () => go(below), ...down },
              "line",
              {
                text: "Delete",
                isDanger: true,
                onSelect: () => void remove(rows),
                ...(whyNotDelete && { why: whyNotDelete }),
              },
            ];
          }}
          startsCompact
          empty="No planned appointments."
        />
      </div>
      <div className={styles.row}>
        <Button icon="add" onPress={add} {...missing("AppointmentCreate")}>
          Add
        </Button>
        <Button
          busy={isSaving}
          onPress={() => void remove(chosen)}
          {...(chosen.length === 0 ? { why: "Mark one first." } : whyNotDelete && { why: whyNotDelete })}
        >
          Delete
        </Button>
        <Button onPress={() => void sendToPinboard(chosen)} {...pinBlocked(chosen)}>
          Pinboard
        </Button>
        <Button icon="up" iconOnly busy={isSaving} onPress={() => go(above)} {...up}>
          Up
        </Button>
        <Button icon="down" iconOnly busy={isSaving} onPress={() => go(below)} {...down}>
          Down
        </Button>
        <span className={styles.space} />
        <CheckField label="Show Completed" checked={showsCompleted} onChange={onShowCompleted} />
        <CheckField
          label="Done"
          checked={isDone}
          readOnly={!isDone && all.length > 0 && whyNotDelete !== undefined}
          onChange={(is) => void setDone(is)}
        />
      </div>
    </>
  );
}
