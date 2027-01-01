// SPDX-License-Identifier: AGPL-3.0-or-later
// Maintenance History: who did what and when, of one item or of all, with what was found (FormMaintHistory).

import { useEffect, useMemo, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { asCsv, asText, keep } from "../../../app/exports";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { daysOnPaper, usePrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { addMonths, type Day, shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { useWhen } from "../alerts/useAlerts";
import { FileView } from "../FileView";
import styles from "./Maintenance.module.css";
import { useStaff } from "./names";
import { CorrectPanel } from "./RecordPanel";
import type { Item } from "./schedule";
import { checklistText, hasStepNotDone, resultsText, shownValue, type Value } from "./values";

type Record = Schemas["MaintRecord"];
interface Row {
  key: number;
  of: Record;
  values: readonly Value[];
}
const keyOf = ({ key }: Row) => key;
const noRecords: readonly Record[] = [];
const noValues: readonly Value[] = [];
const most = 1000;

const lateOf = ({ DateDone, DateDue }: Record): string =>
  DateDone && DateDue && DateDone > DateDue
    ? String(Math.round((Date.parse(DateDone) - Date.parse(DateDue)) / 86_400_000))
    : "";

/** So many completions in one question: their numbers stand in its address. */
const atOnce = 200;
/** All of them, a page after the other: a result that lacks would look like one that was left blank. */
async function valuesOfAll(numbers: readonly number[]): Promise<Value[]> {
  const all: Value[] = [];
  for (let at = 0; at < numbers.length; at += atOnce) {
    const MaintRecordNums = numbers.slice(at, at + atOnce);
    for (let Offset = 0; ; ) {
      const { data } = await read("listMaintRecordValues", { Query: { MaintRecordNums, Limit: most, Offset } });
      all.push(...data.Items);
      Offset += data.Items.length;
      if (!data.Next || data.Items.length === 0) break;
    }
  }
  return all;
}

export function History({ items, today, reread }: { items: readonly Item[]; today: Day; reread: () => void }) {
  const [address, setAddress] = useAddress();
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  const me = useApi("getAuthMe", {}).data?.data.User;
  const staff = useStaff();
  const when = useWhen();
  const tell = useTell();
  const MaintItemNum = Number(address.history) || null;
  const from = address.from ?? addMonths(today, -12);
  const to = address.to ?? today;
  const old = { types: ["maintrecord.*"] };
  const answer = useApi(
    "listMaintRecords",
    { Query: { DateFrom: from, DateTo: to, Limit: most, ...(MaintItemNum && { MaintItemNum }) } },
    { keepsLast: true, old },
  );
  const records = answer.data?.data.Items ?? noRecords;
  const results = useValues(records);
  const nameOf = (num: number | null | undefined): string =>
    items.find((one) => one.MaintItemNum === num)?.ItemName ?? "(deleted item)";
  const rows = useMemo<readonly Row[]>(() => {
    const byRecord = new Map<number, Value[]>();
    for (const one of results.values) {
      const num = one.MaintRecordNum ?? 0;
      byRecord.set(num, [...(byRecord.get(num) ?? []), one]);
    }
    return records
      .map((of) => ({
        key: of.MaintRecordNum ?? 0,
        of,
        values: [...(byRecord.get(of.MaintRecordNum ?? 0) ?? noValues)].sort(
          (one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0),
        ),
      }))
      .sort((one, other) => (other.of.DateDone ?? "").localeCompare(one.of.DateDone ?? "") || other.key - one.key);
  }, [records, results.values]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = rows.find(({ key }) => selected.has(key));

  const columns: readonly Column<Row>[] = [
    {
      id: "done",
      head: "Date Done",
      width: 92,
      text: ({ of }) => shortDate(of.DateDone),
      sortBy: ({ of }) => of.DateDone ?? "",
    },
    ...(MaintItemNum ? [] : [{ id: "item", head: "Item", width: 150, text: ({ of }: Row) => nameOf(of.MaintItemNum) }]),
    { id: "by", head: "Done By", width: 96, text: ({ of }) => staff.userName(of.UserNum) },
    {
      id: "due",
      head: "Due",
      width: 92,
      text: ({ of }) => shortDate(of.DateDue),
      sortBy: ({ of }) => of.DateDue ?? "",
    },
    {
      id: "late",
      head: "Late",
      width: 48,
      align: "right",
      text: ({ of }) => lateOf(of),
      sortBy: ({ of }) => Number(lateOf(of)),
    },
    {
      id: "flagged",
      head: "Flagged",
      width: 92,
      text: ({ of }) => (of.IsFlagged ? "X" : ""),
      show: ({ of }) => of.IsFlagged && <Status kind="danger">Flagged</Status>,
    },
    {
      id: "checklist",
      head: "Checklist",
      width: 130,
      isWrapped: true,
      text: ({ values }) => checklistText(values),
      show: ({ values }) =>
        hasStepNotDone(values) ? <span className={styles.soon}>{checklistText(values)}</span> : checklistText(values),
    },
    {
      id: "results",
      head: "Results",
      width: 200,
      grow: 1,
      isWrapped: true,
      text: ({ of, values }) => resultsText(values, of.CorrectiveActions),
    },
    { id: "note", head: "Note", width: 120, isWrapped: true, text: ({ of }) => of.Note ?? "" },
    {
      id: "recorded",
      head: "Recorded",
      width: 150,
      text: ({ of }) => when(of.SecDateTEntry),
      sortBy: ({ of }) => of.SecDateTEntry ?? "",
    },
    {
      id: "corrected",
      head: "Corrected",
      width: 120,
      isWrapped: true,
      text: ({ of }) =>
        of.DateTCorrected || of.UserNumCorrected
          ? [when(of.DateTCorrected), staff.userName(of.UserNumCorrected)].filter(Boolean).join(" by ")
          : "",
    },
  ];
  /** Who recorded it may correct it, and who sets maintenance up. */
  const mayCorrect = ({ of }: Row) => {
    const setup = missing("MaintenanceSetup");
    if (!setup.needs && !setup.why) return {};
    if (of.UserNum && of.UserNum === me?.UserNum) return missing("MaintenanceRecord");
    return { why: "Only the user who recorded this completion or a user with Maintenance Setup can correct it." };
  };
  const again = () => {
    void answer.refetch();
    reread();
  };
  const correct = ({ key, of }: Row) =>
    void open(
      <CorrectPanel
        MaintRecordNum={key}
        MaintItemNum={of.MaintItemNum ?? 0}
        doneBy={staff.userName(of.UserNum) || "?"}
        onDone={again}
        onClose={close}
      />,
      { name: `correct maintenance ${key}` },
    );
  const [shown, setShown] = useState<{ of: number; name: string; file: Blob } | null>(null);
  const openFile = async (value: Value) => {
    setShown(null);
    try {
      const Path = { MaintRecordValueNum: value.MaintRecordValueNum ?? 0 };
      const { data } = await read("getMaintRecordValueFile", { Path });
      setShown({ of: value.MaintRecordNum ?? 0, name: value.ValueText ?? "attachment", file: data });
    } catch (error) {
      tell({ kind: "danger", text: `The attached file could not be read: ${wordsFor(error)}` });
    }
  };
  const title = `Maintenance History - ${MaintItemNum ? nameOf(MaintItemNum) : "All maintenance items"}`;
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  return (
    <div className={styles.page}>
      {paper}
      <PageHead
        title="Maintenance History"
        about={MaintItemNum ? nameOf(MaintItemNum) : "All maintenance items"}
        actions={
          <>
            <Button icon="left" onPress={() => setAddress({ history: undefined, from: undefined, to: undefined })}>
              Back to the board
            </Button>
            <Button
              {...(chosen ? mayCorrect(chosen) : { why: "Please select a completion first." })}
              onPress={() => chosen && correct(chosen)}
            >
              Correct
            </Button>
            <MenuButton
              iconOnly
              icon="more"
              entries={[
                {
                  text: "Print",
                  icon: "print",
                  onSelect: () =>
                    void print({
                      grid,
                      log: { Kind: "MaintenanceHistory" },
                      title,
                      about: [daysOnPaper(from, to)],
                      isAcross: true,
                    }),
                },
                {
                  text: "Export .csv",
                  onSelect: () => keep(`${title}.csv`, asCsv([{ title, columns, lines: rows }]), "text/csv"),
                },
                {
                  text: "Export .txt",
                  onSelect: () => keep(`${title}.txt`, asText([{ title, columns, lines: rows }]), "text/plain"),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      />
      <div className={styles.filters}>
        <DateField
          label="From"
          value={from}
          onChange={() => {}}
          onDone={(day) => setAddress({ from: day ?? "1880-01-01" })}
        />
        <DateField
          label="To"
          value={to}
          onChange={() => {}}
          onDone={(day) => setAddress({ to: day ?? "9999-12-31" })}
        />
      </div>
      {answer.data?.data.Next && (
        <Bar kind="warning">There are more than these 1,000 completions. Choose fewer days.</Bar>
      )}
      {results.error !== null && (
        <Bar kind="danger" actions={<Button onPress={results.refetch}>Retry</Button>}>
          {`The checklists and results couldn't be read. ${wordsFor(results.error)}`}
        </Bar>
      )}
      {answer.data ? (
        <div className={styles.grid}>
          <Grid
            handle={grid}
            label="Maintenance History"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            selected={selected}
            onSelect={setSelected}
            onOpen={(row) => {
              const blocked = mayCorrect(row);
              if (!blocked.needs && !blocked.why) correct(row);
            }}
            menu={([row]) =>
              row ? [{ text: "Correct", icon: "edit", ...mayCorrect(row), onSelect: () => correct(row) }] : []
            }
            empty="Nothing was recorded in these days."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
      {chosen && <Results row={chosen} onFile={(value) => void openFile(value)} />}
      {shown && shown.of === chosen?.key && (
        <Card title={shown.name}>
          <FileView file={shown.file} name={shown.name} />
        </Card>
      )}
    </div>
  );
}

/** Of these completions, and anew whenever they were read anew: then somebody has recorded or corrected one. */
function useValues(records: readonly Record[]) {
  const [found, setFound] = useState<{ values: readonly Value[]; error: unknown }>({ values: noValues, error: null });
  const [tries, setTries] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each try reads again
  useEffect(() => {
    let isWanted = true;
    valuesOfAll(records.map(({ MaintRecordNum }) => MaintRecordNum ?? 0)).then(
      (values) => isWanted && setFound({ values, error: null }),
      (error: unknown) => isWanted && setFound((before) => ({ ...before, error })),
    );
    return () => {
      isWanted = false;
    };
  }, [records, tries]);
  return { ...found, refetch: () => setTries((count) => count + 1) };
}

function Results({ row: { of, values }, onFile }: { row: Row; onFile: (value: Value) => void }) {
  const isOpen = ({ FieldType, ValueText }: Value) => FieldType === "ChecklistStep" && ValueText !== "1";
  return (
    <Card title={`Checklist and results of ${shortDate(of.DateDone)}`}>
      {values.length === 0 && !of.CorrectiveActions && <Nothing>Nothing was ticked or entered.</Nothing>}
      <dl>
        {values.map((one) => (
          <div key={one.MaintRecordValueNum}>
            <dt>{one.Label}</dt>
            <dd>
              {one.FieldType === "Attachment" && one.ValueText ? (
                <Button kind="link" onPress={() => onFile(one)}>
                  {one.ValueText}
                </Button>
              ) : isOpen(one) ? (
                <Status kind="attention">Not done</Status>
              ) : one.IsFlagged ? (
                <Status kind="danger">{shownValue(one)}</Status>
              ) : (
                shownValue(one) || "-"
              )}
            </dd>
          </div>
        ))}
        {of.CorrectiveActions?.trim() && (
          <div>
            <dt>Corrective actions</dt>
            <dd>{of.CorrectiveActions}</dd>
          </div>
        )}
      </dl>
    </Card>
  );
}
