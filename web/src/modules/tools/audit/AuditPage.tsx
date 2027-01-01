// SPDX-License-Identifier: AGPL-3.0-or-later
// Audit Trail: who did what and when, for the practice or one patient (FormAudit). The filters stand in the address, as numbers, days and the
// names of permissions; what is found is only on the screen.
import { useMemo, useRef, useState } from "react";
import { ask } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useInPractice } from "../../../app/clock";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { daysOnPaper, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { narrow, useMedia } from "../../../app/useMedia";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { MenuEntries } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Loading, Nothing } from "../../../ui/States";
import styles from "../Tools.module.css";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { rowKey, trailColumns } from "./columns";
import { EntryPanel } from "./EntryPanel";
import { Rest } from "./Rest";
import {
  type Filter,
  filterFault,
  filterIn,
  type Line,
  mostRows,
  ofRecord,
  permissionChoices,
  queryOf,
  recordOf,
  sourceChoices,
} from "./trail";
import { type ReadPage, useTrail } from "./useTrail";

const title = "Audit Trail";

export function AuditPage() {
  const { missing } = useRights();
  const blocked = missing("AuditTrail");
  const { lists, error, refetch } = useLists("Prefs", "Userods");
  if (blocked.needs || blocked.why) return <ToolsFrame title={title} blocked={blocked} />;
  if (lists) return <Trail lists={lists} />;
  return <ToolsFrame title={title}>{error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}</ToolsFrame>;
}

const all = { value: "all", text: "All" };
/** What a field for one of a list gives the address: nothing for all. */
const inAddress = (value: string | null): string | undefined => (value === "all" ? undefined : (value ?? undefined));

function Trail({ lists }: { lists: Lists<"Prefs" | "Userods"> }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const usualRows = Number(prefOf(lists.Prefs, "AuditTrailEntriesDisplayed")) || 100;
  const filter = useMemo(() => filterIn(address, today, usualRows), [address, today, usualRows]);
  const fault = filterFault(filter);
  const read = useMemo<ReadPage | null>(
    () =>
      fault ? null : (page, signal) => ask("getAuditTrail", { Query: { ...queryOf(filter), ...page } }, { signal }),
    [filter, fault],
  );
  const { lines, hasMore, isReading, error, again } = useTrail(read, filter.rows);
  const inPractice = useInPractice();
  // The text says most, so it goes before the computer where there isn't room for both.
  const isNarrow = useMedia(narrow);
  const columns = useMemo(() => trailColumns(inPractice, isNarrow), [inPractice, isNarrow]);
  const { PatNum: selected } = usePatient();
  const { missingAny } = useRights();
  const openPanel = useOpenPanel();
  const grid = useRef<GridHandle>(null);
  const { open, close } = useSidePanel();

  const users = useMemo(
    () => [
      all,
      { value: "0", text: "None" },
      ...lists.Userods.map(({ UserNum, UserName, IsHidden }) => ({
        value: String(UserNum),
        text: UserName,
        isHidden: IsHidden,
      })).sort((one, other) => one.text.localeCompare(other.text, "en")),
    ],
    [lists.Userods],
  );

  const openEntry = (line: Line) =>
    void open(<EntryPanel line={line} onClose={close} />, { name: `entry ${line.SecurityLogNum}` });
  const menu = ([line]: readonly Line[]): MenuEntries => {
    if (!line) return [];
    const record = recordOf(line);
    return [
      { text: "Open", icon: "open", keys: "Enter", onSelect: () => openEntry(line) },
      {
        text: "Only this patient",
        icon: "person",
        ...(!line.PatNum && { why: "This entry is about no patient." }),
        onSelect: () => setAddress({ patient: String(line.PatNum) }),
      },
      ...(record
        ? [
            {
              text: `Audit Trail of this ${ofRecord[record.Kind].thing}`,
              icon: "history" as const,
              ...missingAny(ofRecord[record.Kind].rights),
              onSelect: () => void openPanel("audit", record),
            },
          ]
        : []),
    ];
  };

  return (
    <ToolsFrame
      title={title}
      isFull
      actions={
        <>
          <Button onPress={again} why={fault ? "Put the dates right first." : undefined}>
            Refresh
          </Button>
          <PrintList
            grid={grid}
            log={{ Kind: "AuditTrail" }}
            title={title}
            about={[
              daysOnPaper(filter.from, filter.to),
              ...(filter.PermType ? [`Permission: ${filter.PermType}`] : []),
              ...(filter.UserNum === null
                ? []
                : [
                    `User: ${users.find(({ value }) => value === String(filter.UserNum))?.text ?? `#${filter.UserNum}`}`,
                  ]),
              ...(filter.PatNum === null ? [] : [`Patient: #${filter.PatNum}`]),
              ...(filter.LogSource ? [`Log Source: ${filter.LogSource}`] : []),
              countText(lines?.length ?? 0, hasMore, filter),
            ].filter(Boolean)}
            isAcross
            isRead={lines !== undefined && !isReading && !fault}
          />
        </>
      }
    >
      <div className={styles.filters}>
        <DayFilter label="From Date" value={filter.from} onDay={(from) => setAddress({ from })} isNeeded />
        <DayFilter label="To Date" value={filter.to} fault={fault} onDay={(to) => setAddress({ to })} isNeeded />
        <PickField
          label="Permission"
          value={filter.PermType ?? "all"}
          choices={[all, ...permissionChoices]}
          onChange={(next) => setAddress({ permission: inAddress(next) })}
        />
        <PickField
          label="User"
          value={filter.UserNum === null ? "all" : String(filter.UserNum)}
          choices={users}
          none={filter.UserNum === null ? "All" : `#${filter.UserNum}`}
          showHidden="Show hidden"
          onChange={(next) => setAddress({ user: inAddress(next) })}
        />
        <PatientField
          label="Patient"
          value={filter.PatNum}
          none="All"
          onChange={(next) => setAddress({ patient: next === null ? undefined : String(next) })}
        />
        {selected !== null && selected !== filter.PatNum && (
          <Button onPress={() => setAddress({ patient: String(selected) })}>Current</Button>
        )}
        {filter.PatNum !== null && <Button onPress={() => setAddress({ patient: undefined })}>All patients</Button>}
        <PickField
          label="Log Source"
          value={filter.LogSource ?? "all"}
          choices={[all, ...sourceChoices]}
          onChange={(next) => setAddress({ source: inAddress(next) })}
        />
        <DayFilter
          label="Previous From Date"
          value={filter.editedFrom}
          onDay={(day) => setAddress({ editedFrom: day ?? undefined })}
        />
        <DayFilter
          label="Previous To Date"
          value={filter.editedTo}
          onDay={(day) => setAddress({ editedTo: day ?? undefined })}
        />
        <RowsField
          key={filter.rows}
          value={filter.rows}
          onRows={(rows) => setAddress({ rows: rows === usualRows ? undefined : String(rows) })}
        />
      </div>
      {fault ? (
        <p className={styles.quiet}>Put the dates right to see the entries.</p>
      ) : !lines ? (
        error ? (
          <Trouble error={error} onRetry={again} />
        ) : (
          <Loading>Reading the audit trail</Loading>
        )
      ) : (
        <>
          {error !== null && <Rest onRetry={again} />}
          <div className={`${styles.list} ${isReading ? styles.old : ""}`} aria-busy={isReading}>
            <Grid
              label={title}
              handle={grid}
              rows={lines}
              columns={columns}
              rowKey={rowKey}
              startsCompact
              onOpen={openEntry}
              menu={menu}
              empty={<Nothing>No entries fit these filters.</Nothing>}
            />
          </div>
          <p role="status" className={styles.quiet}>
            {isReading ? "Reading the audit trail" : countText(lines.length, hasMore, filter)}
          </p>
        </>
      )}
    </ToolsFrame>
  );
}

const number = new Intl.NumberFormat("en-US");
function countText(count: number, hasMore: boolean, { rows }: Filter): string {
  if (count === 0) return "";
  const entries = count === 1 ? "1 entry" : `${number.format(count)} entries`;
  return hasMore && count >= rows
    ? `The newest ${entries}. There are older ones: choose other dates, or raise Limit Rows.`
    : `${entries}, the newest first`;
}

/** A day that counts as soon as it stands, not with each letter. */
function DayFilter({
  label,
  value,
  fault,
  onDay,
  isNeeded = false,
}: {
  label: string;
  value: Day | null;
  fault?: string | null;
  onDay: (day: Day | undefined) => void;
  /** Without one everything would be read. */
  isNeeded?: boolean;
}) {
  const [isMissing, setMissing] = useState(false);
  return (
    <DateField
      label={label}
      value={value}
      fault={isMissing ? "Enter a date." : fault}
      onChange={() => setMissing(false)}
      onDone={(day) => {
        setMissing(isNeeded && day === null);
        if (day !== value && !(isNeeded && day === null)) onDay(day ?? undefined);
      }}
    />
  );
}

function RowsField({ value, onRows }: { value: number; onRows: (rows: number) => void }) {
  const [text, setText] = useState(String(value));
  const [fault, setFault] = useState<string | null>(null);
  const take = () => {
    const rows = /^\d+$/.test(text.trim()) ? Number(text) : 0;
    const isRight = rows >= 1 && rows <= mostRows;
    setFault(isRight ? null : `Enter a number from 1 to ${number.format(mostRows)}.`);
    if (isRight && rows !== value) onRows(rows);
  };
  return (
    <TextField
      label="Limit Rows"
      value={text}
      fault={fault}
      letters={6}
      maxLength={5}
      inputMode="numeric"
      onChange={setText}
      onBlur={take}
      onKeyDown={(event) => event.key === "Enter" && take()}
    />
  );
}
