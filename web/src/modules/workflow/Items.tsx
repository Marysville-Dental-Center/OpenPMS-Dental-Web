// SPDX-License-Identifier: AGPL-3.0-or-later
// What was done line by line: of one run, or everything for one patient.
import { useRouter } from "@tanstack/react-router";
import { useInPractice } from "../../app/clock";
import { usePatient } from "../../app/patient";
import { openingOf, recordAt } from "../../app/places";
import { named } from "../../app/recordNames";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Status } from "../../ui/Mark";
import { aboutOf, type Names, patientOf, useNames } from "./names";
import styles from "./Workflow.module.css";
import { type InPractice, momentText, outcomeMarks, type RunItem, word } from "./words";

/** When it was, or when it is due. */
const momentOf = ({ Outcome, ScheduledFor, DateTimeOccurred }: RunItem): string =>
  ScheduledFor && (Outcome === "Pending" || Outcome === "Deferred") ? ScheduledFor : DateTimeOccurred;

const columnsOf = (names: Names, inPractice: InPractice, isOfPatient: boolean): readonly Column<RunItem>[] => [
  ...(isOfPatient
    ? [
        {
          id: "job",
          head: "Job",
          width: 150,
          grow: 1,
          isWrapped: true,
          text: (one: RunItem) => one.JobName ?? word(one.JobType),
        },
      ]
    : []),
  {
    id: "when",
    head: "When",
    width: 104,
    isWrapped: true,
    text: (one) => momentText(momentOf(one), inPractice),
    sortBy: (one) => Date.parse(momentOf(one)),
  },
  ...(isOfPatient
    ? []
    : [
        {
          id: "patient",
          head: "Patient",
          width: 120,
          grow: 1,
          isWrapped: true,
          text: (one: RunItem) => patientOf(one, names),
          look: () => ({ isBold: true }),
        },
      ]),
  { id: "about", head: "About", width: 140, grow: 2, isWrapped: true, text: (one) => aboutOf(one, names) },
  { id: "step", head: "Step", width: 84, isWrapped: true, text: ({ Step }) => Step ?? "" },
  { id: "channel", head: "Channel", width: 74, text: ({ Channel }) => word(Channel) },
  { id: "to", head: "Sent to", width: 116, isWrapped: true, text: ({ Recipient }) => Recipient ?? "" },
  {
    id: "outcome",
    head: "Outcome",
    width: 92,
    text: ({ Outcome }) => word(Outcome),
    show: ({ Outcome }) => <Status kind={outcomeMarks[Outcome] ?? "plain"}>{word(Outcome)}</Status>,
  },
  {
    id: "reason",
    head: "Reason",
    width: 110,
    grow: 1,
    isWrapped: true,
    text: ({ Reason }) => (Reason === "None" ? "" : word(Reason)),
  },
];

export function Items({
  label,
  items,
  isOfPatient = false,
  empty,
}: {
  label: string;
  items: readonly RunItem[];
  isOfPatient?: boolean;
  empty: string;
}) {
  const names = useNames(items);
  const inPractice = useInPractice();
  const { select } = usePatient();
  const router = useRouter();
  /** The claim when there is one, otherwise the patient. */
  const open = async ({ ClaimNum, PatNum }: RunItem) => {
    if (ClaimNum) return router.history.push(recordAt("claim", ClaimNum) ?? "/");
    if (!PatNum) return;
    await select(PatNum);
    router.history.push(openingOf(PatNum));
  };
  return (
    <div className={styles.list}>
      <Grid
        label={label}
        rows={items}
        columns={columnsOf(names, inPractice, isOfPatient)}
        rowKey={({ RunItemNum }) => RunItemNum}
        // Below its line, over the whole width: what lacks on a claim can be very long.
        note={({ ReasonDetail, References }) => named(ReasonDetail, References, { isShort: true }) || undefined}
        noteFrom="about"
        onOpen={(one) => void open(one)}
        menu={([one]) =>
          one && (one.ClaimNum || one.PatNum)
            ? [{ text: one.ClaimNum ? "Open Claim" : "Open Patient", keys: "Enter", onSelect: () => void open(one) }]
            : []
        }
        empty={empty}
      />
    </div>
  );
}
