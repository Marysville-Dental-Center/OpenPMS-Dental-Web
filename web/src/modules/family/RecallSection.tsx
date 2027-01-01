// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Button } from "../../ui/Button";
import { type Day, useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { MenuEntries } from "../../ui/Menu";
import type { DisplayField } from "./display-fields";
import { later, laterEntry } from "./later";
import { useLinks } from "./links";
import type { Lists } from "./lists";
import { overdue } from "./looks";
import { Part, Whole } from "./Part";
import { recallNotes } from "./recalls";
import { date, interval, isPast } from "./words";

type Recall = Schemas["Recall"];

/** So many letters of the notes mostly fit in their column. */
const usualRoom = 40;

const rowKey = (row: Recall) => row.RecallNum ?? 0;

const day = (name: "DateDue" | "DateScheduled" | "DatePrevious"): Pick<Column<Recall>, "text" | "sortBy"> => ({
  text: (row) => date(row[name]),
  sortBy: (row) => row[name] ?? null,
});

function columnFor(field: DisplayField, isLast: boolean, lists: Lists, today: Day): Column<Recall> {
  const kinds: Record<string, Partial<Column<Recall>>> = {
    Type: { text: (row) => lists.find("RecallTypes", "RecallTypeNum", row.RecallTypeNum)?.Description ?? "" },
    "Due Date": { ...day("DateDue"), look: (row) => (isPast(row.DateDue, today) ? overdue() : undefined) },
    "Sched Date": day("DateScheduled"),
    Notes: {
      text: (row) => recallNotes(row, lists),
      hint: (row) => {
        const notes = recallNotes(row, lists);
        return notes.length > usualRoom ? notes : undefined;
      },
    },
    "Previous Date": day("DatePrevious"),
    Interval: { text: (row) => interval(row.RecallInterval) },
  };
  return {
    id: field.InternalName,
    head: field.Description || field.InternalName,
    // A day must not be cut: it would look like another one.
    width: Math.max(field.ColumnWidth || 80, field.InternalName.endsWith("Date") ? 96 : 0),
    text: () => "",
    ...kinds[field.InternalName],
    // It takes the room that is left, and needs no more than this.
    ...(isLast && { grow: 1, width: Math.min(field.ColumnWidth || 200, 200) }),
  };
}

export function RecallSection({ answer, lists }: { answer: Schemas["FamilyModule"]; lists: Lists }) {
  const today = useToday();
  const links = useLinks();
  const columns = useMemo(() => {
    const fields = lists.fields("FamilyRecallGrid");
    // The notes take the room that is left; without them the last column does.
    const notes = fields.findIndex((field) => field.InternalName === "Notes");
    const rest = notes < 0 ? fields.length - 1 : notes;
    return fields.map((field, at) => columnFor(field, at === rest, lists, today));
  }, [lists, today]);
  const rows = useMemo(
    () => (answer.Recalls ?? []).filter((recall) => recall.PatNum === answer.PatNum),
    [answer.Recalls, answer.PatNum],
  );
  const menu = useCallback(
    (chosen: readonly Recall[]): MenuEntries => [
      laterEntry("Open recalls"),
      ...links(chosen.map((row) => row.Note ?? "")),
    ],
    [links],
  );
  return (
    <Part title="Recall" actions={<Button {...later}>Open recalls</Button>}>
      <Whole>
        <Grid label="Recall" rows={rows} columns={columns} rowKey={rowKey} menu={menu} empty="No recalls." />
      </Whole>
    </Part>
  );
}
