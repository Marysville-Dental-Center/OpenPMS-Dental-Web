// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointments that would overlap after Combine (FormApptConflicts.cs): to print, to open, and to put on the pinboard for another place in the book.
import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import type { Lists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { PrintList } from "../../app/PrintList";
import { useOpenPanel } from "../../app/panels";
import { usePatient } from "../../app/patient";
import { pin } from "../../app/pins";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { shortDate, timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../ui/grid/Grid";
import { Failed, Loading } from "../../ui/States";
import type { Operatory } from "./operatory";
import styles from "./Setup.module.css";

export interface Conflicts {
  /** The first of them: the server names no more than 200. */
  AptNums: readonly number[];
  count: number;
}
type Appointment = Schemas["Appointment"];
/** So many the server names at a time. */
const most = 500;
const old = { types: ["appointment.*"] };

/** "01/04/2027  9:20 AM" */
const whenOf = ({ AptDateTime }: Appointment): string => {
  if (!AptDateTime || AptDateTime < "1880") return "";
  const [hours = 0, minutes = 0] = AptDateTime.slice(11, 16).split(":").map(Number);
  return `${shortDate(AptDateTime.slice(0, 10))}  ${timeText(hours * 60 + minutes)}`;
};

export function OperatoryConflicts({
  conflicts: { AptNums, count },
  operatories,
  Providers,
  onClose,
}: {
  conflicts: Conflicts;
  operatories: readonly Operatory[];
  Providers: Lists<"Providers">["Providers"];
  onClose: () => void;
}) {
  const answer = useApi("listAppointments", { Query: { AptNums: [...AptNums], Limit: most } }, { old });
  const items = (answer.data?.data.Items ?? []) as readonly Appointment[];
  const patients = [...new Set(items.flatMap(({ PatNum }) => (PatNum ? [PatNum] : [])))].slice(0, most);
  const names = useApi(
    "getRecordNames",
    { Body: { Records: patients.map((Num) => ({ Kind: "Patient" as const, Num })) } },
    { isOn: patients.length > 0, keepsLast: true, old: { types: ["patient.updated"] } },
  );
  const [pinned, setPinned] = useState<ReadonlySet<number>>(new Set());
  const grid = useRef<GridHandle>(null);
  const openPanel = useOpenPanel();
  const { select } = usePatient();
  const { history } = useRouter();
  const tell = useTell();

  const keyOf = (one: Appointment) => one.AptNum ?? 0;
  const nameOf = ({ PatNum }: Appointment) => {
    const one = names.data?.data.References.find(({ Num }) => Num === PatNum);
    return (one && !one.Withheld && one.Name) || (PatNum ? `#${PatNum}` : "");
  };
  const abbrOf = ({ IsHygiene, ProvHyg, ProvNum }: Appointment) =>
    Providers.find((one) => one.ProvNum === (IsHygiene ? ProvHyg : ProvNum))?.Abbr ?? "";
  const placeOf = ({ Op }: Appointment) => {
    const one = operatories.find(({ OperatoryNum }) => OperatoryNum === Op);
    return one?.Abbrev || one?.OpName || "";
  };
  const rows = items
    .filter((one) => !pinned.has(keyOf(one)))
    .toSorted(
      (one, other) => (one.AptDateTime ?? "").localeCompare(other.AptDateTime ?? "") || keyOf(one) - keyOf(other),
    );
  const columns: readonly Column<Appointment>[] = [
    { id: "patient", head: "Patient", width: 140, text: nameOf },
    { id: "date", head: "Date", width: 150, text: whenOf, sortBy: ({ AptDateTime }) => AptDateTime ?? "" },
    { id: "op", head: "Op", width: 80, text: placeOf },
    { id: "prov", head: "Prov", width: 60, text: abbrOf },
    { id: "procedures", head: "Procedures", width: 150, grow: 1, text: ({ ProcDescript }) => ProcDescript ?? "" },
    { id: "notes", head: "Notes", width: 150, grow: 1, text: ({ Note }) => Note ?? "" },
  ];
  const toPinboard = (some: readonly Appointment[]) => {
    // The first stands in front, as in the list.
    for (const one of some.toReversed()) pin(keyOf(one));
    setPinned(new Set([...pinned, ...some.map(keyOf)]));
    tell({ kind: "done", text: `On the pinboard of the appointment book: ${some.length}` });
  };
  const edit = (one: Appointment) => void openPanel("appointment", { AptNum: keyOf(one) });
  const isCut = count > AptNums.length;
  const trouble = answer.error && !answer.data ? troubleOf(answer.error) : null;
  return (
    <Card
      title="Appointment Conflicts"
      actions={
        <>
          <PrintList
            grid={grid}
            log={{ Kind: "AppointmentConflicts" }}
            title="Operatory Merge - Conflict Appointment List"
            about={isCut ? [`The first ${AptNums.length} of ${count}`] : []}
            isAcross
            isRead={answer.data !== undefined && (patients.length === 0 || names.data !== undefined)}
          />
          {pinned.size > 0 && <Button onPress={() => history.push("/appointments/book")}>Appointment book</Button>}
          <Button onPress={onClose}>Close</Button>
        </>
      }
    >
      <Bar kind="warning">
        {`Cannot merge operatories due to appointment conflicts: ${count} would overlap. Move them in the book first.${
          isCut ? ` These are the first ${AptNums.length}.` : ""
        }`}
      </Bar>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !answer.data ? (
        <Loading>Reading the appointments</Loading>
      ) : (
        <div className={styles.conflicts}>
          <Grid
            handle={grid}
            label="Appointment Conflicts"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            selection="many"
            hasChecks
            onOpen={edit}
            menu={(some) => [
              { text: "Send to Pinboard", onSelect: () => toPinboard(some) },
              ...(some[0] && some.length === 1
                ? [
                    { text: "Edit appointment", onSelect: () => edit(some[0] as Appointment) },
                    { text: "Select Patient", onSelect: () => void select(some[0]?.PatNum ?? null) },
                  ]
                : []),
            ]}
            actions={(some) => <Button onPress={() => toPinboard(some)}>Send to Pinboard</Button>}
            empty={pinned.size > 0 ? "All of them are on the pinboard." : "They are no longer in the book."}
          />
        </div>
      )}
    </Card>
  );
}
