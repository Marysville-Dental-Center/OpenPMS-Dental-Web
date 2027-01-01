// SPDX-License-Identifier: AGPL-3.0-or-later
// The procedures that belong together over several visits, and the way out of the group (FormMultiVisitGroup in the Windows app).
import { useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel, Section } from "../../../ui/Panel";
import { type Live, useNow } from "../live";
import type { Line } from "../rows";
import styles from "./Acts.module.css";
import { useActs } from "./useActs";

const columns: readonly Column<Line>[] = [
  { id: "date", head: "Date", width: 84, text: (line) => shortDate(line.day), sortBy: (line) => line.day },
  { id: "status", head: "Stat", width: 50, text: (line) => line.status },
  { id: "tooth", head: "Th", width: 40, text: (line) => line.tooth },
  { id: "description", head: "Description", width: 130, grow: 1, text: (line) => line.description },
];
const rowKey = (line: Line) => line.key;
const groupOf = ({ row }: Line) => row.Procedure?.MultiVisit?.GroupProcMultiVisitNum;

/** Each group of which one is marked, whole. */
export function visitGroups(keys: readonly string[], lines: ReadonlyMap<string, Line>): readonly (readonly Line[])[] {
  const numbers = new Set(keys.flatMap((key) => groupOf(lines.get(key) ?? ({ row: {} } as Line)) ?? []));
  return [...numbers].map((number) => [...lines.values()].filter((line) => groupOf(line) === number));
}

export function VisitsPanel({ live, keys, isAudit }: { live: Live; keys: readonly string[]; isAudit: boolean }) {
  const { close } = useSidePanel();
  const { lines } = useNow(live);
  // Once a group is gone its rows don't say any more that they were in one.
  const groups = visitGroups(keys, lines);
  return (
    <Panel title={groups.length > 1 ? "Multivisit Groups" : "Multivisit Group"} onClose={close}>
      {groups.length === 0 && <p>These procedures are in no group any more.</p>}
      {groups.map((group) => (
        <Group key={groupOf(group[0] as Line)} group={group} isAudit={isAudit} />
      ))}
    </Panel>
  );
}

function Group({ group, isAudit }: { group: readonly Line[]; isAudit: boolean }) {
  const { ungroupVisits, isSaving } = useActs();
  const [marked, setMarked] = useState<ReadonlySet<Key>>(() => new Set(group.map(rowKey)));
  const taken = group.filter((line) => marked.has(line.key));
  const isInProcess = group.some((line) => line.row.Procedure?.MultiVisit?.IsInProcess);
  return (
    <Section
      title={isInProcess ? "In process" : "Complete"}
      actions={
        <Button
          busy={isSaving}
          onPress={() => void ungroupVisits(group, taken)}
          {...(isAudit ? { why: "Not allowed in audit mode." } : taken.length === 0 && { why: "Mark a row first." })}
        >
          Ungroup
        </Button>
      }
    >
      <div className={styles.list}>
        <Grid
          label="Procedures of the group"
          rows={group}
          columns={columns}
          rowKey={rowKey}
          selection="many"
          selected={marked}
          onSelect={setMarked}
          startsCompact
        />
      </div>
    </Section>
  );
}
