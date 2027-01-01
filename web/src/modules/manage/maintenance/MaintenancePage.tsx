// SPDX-License-Identifier: AGPL-3.0-or-later
// Maintenance: what has to be tested, cleaned or serviced, overdue first (FormMaintBoard; docs/pages/maintenance.md).

import { useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { asCsv, asText, keep } from "../../../app/exports";
import { usePrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { type Day, shortDate } from "../../../ui/dates";
import { SwitchField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { type MarkKind, Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { History } from "./History";
import { ItemPanel } from "./ItemPanel";
import styles from "./Maintenance.module.css";
import { equipmentOf, useStaff } from "./names";
import { RecordPanel } from "./RecordPanel";
import { assigneeOf, type Calendar, calendarOf, isMine, type Row, rowsOf } from "./schedule";
import { WorkDaysPanel } from "./WorkDaysPanel";

const keyOf = ({ key }: Row) => key;
const kinds: Partial<Record<Row["status"], MarkKind>> = { Overdue: "danger", "Due soon": "attention" };

export function MaintenancePage() {
  const [address] = useAddress();
  const answer = useApi("getMaintBoard", {});
  const board = answer.data?.data;
  const calendar = useMemo(() => board && calendarOf(board.WorkDays), [board]);
  const reread = () => void answer.refetch();
  if (!board || !calendar) {
    const trouble = answer.error ? troubleOf(answer.error) : null;
    return (
      <div className={styles.page}>
        <PageHead title="Maintenance" />
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={reread}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </div>
    );
  }
  const items = board.Items.map(({ Item }) => Item);
  if (address.history !== undefined)
    return <History key={address.history} items={items} today={board.DateToday} reread={reread} />;
  return (
    <Board
      rows={rowsOf(board.Items, calendar, board.DateToday)}
      equipment={board.Equipments}
      calendar={calendar}
      today={board.DateToday}
      wrong={answer.error ? troubleOf(answer.error).title : null}
      reread={reread}
    />
  );
}

function Board({
  rows: all,
  equipment,
  calendar,
  today,
  wrong,
  reread,
}: {
  rows: readonly Row[];
  equipment: Parameters<typeof equipmentOf>[1];
  calendar: Calendar;
  today: Day;
  wrong: string | null;
  reread: () => void;
}) {
  const [address, setAddress] = useAddress();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const me = useApi("getAuthMe", {}).data?.data.User;
  const staff = useStaff();
  // A reminder leads here with its item, also when that is hidden.
  const wanted = Number(address.item) || null;
  const [withHidden, setWithHidden] = useState(all.some(({ key, item }) => key === wanted && item.IsHidden));
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set(wanted ? [wanted] : []));
  const assigned = address.assigned ?? "all";
  const own = { UserNum: me?.UserNum ?? 0, groups: me?.UserGroupNums ?? [] };
  const rows = all.filter(
    ({ item }) =>
      (withHidden || !item.IsHidden) &&
      (!address.mine || isMine(item, own)) &&
      (assigned === "all" || assigneeOf(item) === assigned),
  );
  const assignees = [...new Set(all.map(({ item }) => assigneeOf(item)))].filter((one) => one !== "none");
  const choices = [
    { value: "all", text: "All" },
    { value: "none", text: "Unassigned" },
    ...assignees
      .map((value) => ({ value, text: staff.assigneeText(value) }))
      .sort((one, other) => one.text.localeCompare(other.text)),
  ];
  const columns: readonly Column<Row>[] = [
    {
      id: "status",
      head: "Status",
      width: 108,
      text: ({ status }) => status,
      show: ({ status }) => <Status kind={kinds[status] ?? "plain"}>{status}</Status>,
    },
    { id: "due", head: "Due", width: 92, text: ({ due }) => shortDate(due), sortBy: ({ due }) => due ?? "9" },
    {
      id: "days",
      head: "Days",
      width: 84,
      text: ({ days }) => days,
      show: ({ days, status }) => (
        <span className={status === "Overdue" ? styles.overdue : status === "Due soon" ? styles.soon : undefined}>
          {days}
        </span>
      ),
      sortBy: ({ due }) => due ?? "9",
    },
    {
      id: "item",
      head: "Item",
      width: 180,
      grow: 2,
      text: ({ item }) => item.ItemName ?? "",
      look: () => ({ isBold: true }),
    },
    { id: "assigned", head: "Assigned To", width: 130, text: ({ item }) => staff.assignedTo(item) },
    { id: "schedule", head: "Schedule", width: 190, grow: 1, text: ({ schedule }) => schedule },
    {
      id: "last",
      head: "Last Done",
      width: 150,
      text: ({ last }) => (last ? `${shortDate(last.DateDone)} ${staff.userName(last.UserNum)}`.trim() : ""),
      sortBy: ({ last }) => last?.DateDone ?? "",
    },
    { id: "equipment", head: "Equipment", width: 130, grow: 1, text: ({ item }) => equipmentOf(item, equipment) },
  ];
  const record = (row: Row) =>
    void open(<RecordPanel MaintItemNum={row.key} due={row.due} onDone={reread} onClose={close} />, {
      name: `record maintenance ${row.key}`,
    });
  const edit = (key: number | null) =>
    void open(<ItemPanel MaintItemNum={key} today={today} calendar={calendar} onDone={reread} onClose={close} />, {
      name: `maintenance item ${key ?? "new"}`,
    });
  const history = (key: number | "all") => setAddress({ history: String(key) });
  const mayRecord = (row: Row) => {
    const blocked = missing("MaintenanceRecord");
    if (blocked.needs || blocked.why) return blocked;
    return row.item.IsHidden
      ? { why: "This item is hidden. Show it again in Edit Item before recording a completion." }
      : {};
  };
  const setup = missing("MaintenanceSetup");
  const title = "Maintenance Board";
  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  const overdue = rows.filter(({ status }) => status === "Overdue").length;
  const soon = rows.filter(({ status }) => status === "Due soon").length;
  const chosen = rows.find(({ key }) => selected.has(key));
  return (
    <div className={styles.page}>
      {paper}
      <PageHead
        title="Maintenance"
        about={`${overdue} overdue, ${soon} due soon. Today is ${shortDate(today)}.`}
        actions={
          <>
            <Button icon="add" {...setup} onPress={() => edit(null)}>
              Add Item
            </Button>
            <Button onPress={() => history("all")}>All History</Button>
            <MenuButton
              iconOnly
              icon="more"
              entries={[
                {
                  text: "Work Days...",
                  ...setup,
                  onSelect: () =>
                    void open(<WorkDaysPanel onDone={reread} onClose={close} />, { name: "maintenance work days" }),
                },
                "line",
                {
                  text: "Print",
                  icon: "print",
                  onSelect: () =>
                    void print({
                      grid,
                      log: { Kind: "MaintenanceBoard" },
                      title,
                      about: [`${overdue} overdue, ${soon} due soon. Today is ${shortDate(today)}.`],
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
        <PickField
          label="Assigned to"
          value={assigned}
          choices={choices}
          onChange={(value) => setAddress({ assigned: !value || value === "all" ? undefined : value })}
        />
        <SwitchField
          label="Mine only"
          checked={Boolean(address.mine)}
          onChange={(is) => setAddress({ mine: is ? "1" : undefined })}
        />
        <SwitchField label="Show hidden" checked={withHidden} onChange={setWithHidden} />
        <div className={styles.end}>
          <Button
            kind="primary"
            {...(chosen ? mayRecord(chosen) : { why: "Please select an item first." })}
            onPress={() => chosen && record(chosen)}
          >
            Record
          </Button>
          <Button
            {...(!chosen && { why: "Please select an item first." })}
            onPress={() => chosen && history(chosen.key)}
          >
            History
          </Button>
          <Button
            {...(chosen ? setup : { why: "Please select an item first." })}
            onPress={() => chosen && edit(chosen.key)}
          >
            Edit Item
          </Button>
        </div>
      </div>
      {wrong && (
        <Bar kind="danger" actions={<Button onPress={reread}>Retry</Button>}>
          {`${wrong}. What you see may have changed since.`}
        </Bar>
      )}
      <div className={styles.grid}>
        <Grid
          handle={grid}
          label="Maintenance"
          rows={rows}
          columns={columns}
          rowKey={keyOf}
          selected={selected}
          onSelect={setSelected}
          onOpen={(row) => {
            const blocked = mayRecord(row);
            if (!blocked.needs && !blocked.why) record(row);
          }}
          menu={([row]) =>
            row
              ? [
                  { text: "Record", ...mayRecord(row), onSelect: () => record(row) },
                  { text: "History", icon: "history", onSelect: () => history(row.key) },
                  { text: "Edit Item", icon: "edit", ...setup, onSelect: () => edit(row.key) },
                ]
              : []
          }
          empty={all.length === 0 ? "No item is set up yet." : "No item fits."}
        />
      </div>
    </div>
  );
}
