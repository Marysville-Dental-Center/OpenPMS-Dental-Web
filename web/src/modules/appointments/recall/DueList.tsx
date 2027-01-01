// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is due for a recall, as a list: on the Recall page, and those marked ASAP beside the appointments that wait for a time.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useMemo, useState } from "react";
import type { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { addressFor as pageFor } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { type Blocked, Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import type { Arrangement, Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { type Called, useCalls } from "../act/useCalls";
import styles from "../pages/lists.module.css";
import { columnNames, contactOf, type Due, type Filter, intervalText, isProphyOrPerio } from "./rows";
import { type Marked, StatusPanel } from "./StatusPanel";
import { useAsap } from "./useAsap";
import { useMail } from "./useMail";
import { usePost } from "./usePost";
import { useScheduling } from "./useScheduling";

export const named = [
  "Prefs",
  "Defs",
  "RecallTypes",
  "DisplayFields",
  "Providers",
  "Clinics",
  "LanguagePats",
  "EmailAddresses",
] as const;
export type Named = NonNullable<ReturnType<typeof useLists<(typeof named)[number]>>["lists"]>;

/** What the three lists share: one grid, the patient's pages in the menu, and the family that stands out. */
export function PeopleGrid<Row extends Called & { PatNum: number; Guarantor?: number | null }>({
  grid,
  label,
  rows,
  columns,
  rowKey,
  isOld,
  menu,
  actions,
  email,
  onOpen,
  empty,
}: {
  grid: RefObject<GridHandle | null>;
  label: string;
  rows: readonly Row[];
  columns: readonly Column<Row>[];
  rowKey: (row: Row) => Key;
  isOld: boolean;
  menu: (rows: readonly Row[]) => MenuEntries;
  actions?: (rows: readonly Row[]) => ReactNode;
  /** Of those that can be written to: how many it is for when none are marked. */
  email?: {
    count: number;
    why: Blocked;
    run: (marked: readonly Row[]) => Promise<void>;
    onPaper: { count: number; entries: (marked: readonly Row[]) => MenuEntries };
  };
  /** Otherwise the family's page opens, where the recalls and their edit stand. */
  onOpen?: (row: Row) => void;
  empty: string;
}) {
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const { select } = usePatient();
  const router = useRouter();
  const { missing } = useRights();
  const callsOf = useCalls();
  const [only] = selected.size === 1 ? rows.filter((row) => selected.has(rowKey(row))) : [];
  const family = only?.Guarantor;
  const isAlone = !family || rows.filter((row) => row.Guarantor === family).length < 2;
  const go = (place: string, row: Row) =>
    void select(row.PatNum).then(() => router.history.push(pageFor(place, "", row.PatNum) ?? "/"));
  const all = (chosen: readonly Row[]): MenuEntries => {
    const last = chosen.at(-1);
    if (!last) return [];
    return [
      ...menu(chosen),
      ...(email
        ? [
            { text: "Email", ...email.why, onSelect: () => void email.run(chosen) },
            { text: "Mail", entries: email.onPaper.entries(chosen) },
          ]
        : []),
      "line",
      ...callsOf(last),
      { text: "Select Patient", onSelect: () => void select(last.PatNum) },
      { text: "Go to Family", ...missing("FamilyModule"), onSelect: () => go("family", last) },
      { text: "Go to Account", ...missing("AccountModule"), onSelect: () => go("account", last) },
      { text: "See Chart", ...missing("ChartModule"), onSelect: () => go("chart", last) },
    ];
  };
  return (
    <>
      {email && (
        <div className={styles.tools}>
          <Button icon="mail" {...email.why} onPress={() => void email.run([])}>
            {`Email: ${email.count}`}
          </Button>
          <MenuButton icon="letter" entries={email.onPaper.entries([])}>
            {`Mail: ${email.onPaper.count}`}
          </MenuButton>
          <span className={styles.quiet}>Those without a status who want it so. Or mark the rows yourself.</span>
        </div>
      )}
      <div className={styles.list} aria-busy={isOld}>
        <Grid
          handle={grid}
          label={label}
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selection="many"
          hasChecks
          selected={selected}
          onSelect={setSelected}
          arrangement={arrangement}
          onArrange={setArrangement}
          rowLook={(row) => (!isAlone && row.Guarantor === family ? { strip: "#c0262d" } : undefined)}
          onOpen={onOpen ?? ((row) => go("family", row))}
          menu={all}
          {...(actions && {
            actions: (chosen: readonly Row[]) => (
              <>
                {actions(chosen)}
                {email && (
                  <Button icon="mail" {...email.why} onPress={() => void email.run(chosen)}>
                    Email
                  </Button>
                )}
                <MenuButton icon="more" iconOnly entries={all(chosen)}>
                  More for the selected rows
                </MenuButton>
              </>
            ),
          })}
          empty={empty}
        />
      </div>
    </>
  );
}

/** For the buttons above either list. */
export function useEmail<Row extends { PreferRecallMethod: Due["PreferRecallMethod"] }>(
  isRecall: boolean,
  { isGrouped }: Filter,
  lists: Named,
  rows: readonly Row[],
  keyOf: (row: Row) => number,
  statusOf: (row: Row) => number | null,
) {
  const { missing } = useRights();
  const { mail, whyNot } = useMail(isRecall, isGrouped, lists);
  const { post, whyNot: whyNoPost } = usePost(isRecall, isGrouped, lists);
  const open = rows.filter((row) => !statusOf(row));
  const usual = open.filter((row) => row.PreferRecallMethod === "Email");
  // Who hasn't said how gets mail, as before.
  const mailed = open.filter((row) => row.PreferRecallMethod === "Mail" || row.PreferRecallMethod === "None");
  const right = missing("EmailSend");
  return {
    count: usual.length,
    why: right.needs || right.why ? right : whyNot ? { why: whyNot } : {},
    run: (marked: readonly Row[]) => mail(marked.map(keyOf), usual.map(keyOf)),
    onPaper: {
      count: mailed.length,
      entries: (marked: readonly Row[]): MenuEntries =>
        (["postcards", "labels"] as const).map((kind) => ({
          text: kind === "postcards" ? "Postcards" : "Labels",
          icon: kind === "postcards" ? "letter" : "print",
          ...(whyNoPost && { why: whyNoPost }),
          onSelect: () => void post(kind, marked.map(keyOf), mailed.map(keyOf)),
        })),
    },
  };
}

export const definition = (lists: Named, number: number | null | undefined) =>
  lists.Defs.find((one) => one.DefNum === number)?.ItemName ?? "";
export const typeOf = (lists: Named, number: number | null | undefined) =>
  lists.RecallTypes.find((one) => one.RecallTypeNum === number)?.Description ?? "";

export function DueList({
  grid,
  rows,
  filter,
  lists,
  isOld,
  isAsap = false,
}: {
  grid: RefObject<GridHandle | null>;
  rows: readonly Due[];
  filter: Filter;
  lists: Named;
  isOld: boolean;
  /** Those marked ASAP. */
  isAsap?: boolean;
}) {
  const { missing } = useRights();
  const { scheduleAll, scheduleFamily } = useScheduling();
  const takeOff = useAsap();
  const { select } = usePatient();
  const { open } = useSidePanel();
  const openPanel = useOpenPanel();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const { isGrouped } = filter;

  const email = useEmail(
    true,
    filter,
    lists,
    rows,
    (row) => row.RecallNum,
    (row) => row.RecallStatus,
  );

  const columns = useMemo((): readonly Column<Due>[] => {
    const own = columnNames(lists.DisplayFields);
    const all: readonly (Column<Due> & { old: string })[] = [
      {
        old: "Due Date",
        id: "due",
        head: "Due",
        width: 84,
        text: (row) => shortDate(row.DateDue),
        sortBy: (row) => row.DateDue ?? "",
      },
      {
        old: "Patient",
        id: "patient",
        head: "Patient",
        width: 150,
        grow: 1,
        text: nameOf,
        look: () => ({ isBold: true }),
      },
      { old: "Age", id: "age", head: "Age", width: 40, text: (row) => String(row.AgeYears ?? "") },
      { old: "Type", id: "type", head: "Type", width: 90, text: (row) => typeOf(lists, row.RecallTypeNum) },
      {
        old: "Interval",
        id: "interval",
        head: "Interval",
        width: 64,
        ...(isNarrow && { isExtra: true }),
        text: (row) => intervalText(row.RecallInterval),
      },
      {
        old: "#Remind",
        id: "reminders",
        head: "#Remind",
        width: 64,
        align: "right",
        text: (row) => (row.NumReminders ? String(row.NumReminders) : ""),
        sortBy: (row) => row.NumReminders,
      },
      {
        old: "LastRemind",
        id: "last",
        head: "LastRemind",
        width: 84,
        ...(isUpright && { isExtra: true }),
        text: (row) => shortDate(row.DateLastReminder?.slice(0, 10)),
        sortBy: (row) => row.DateLastReminder ?? "",
      },
      {
        old: "Contact",
        id: "contact",
        head: "Reach by",
        width: 150,
        text: (row) => contactOf(row, row.GuarantorEmail ?? "", isGrouped),
      },
      {
        old: "Status",
        id: "status",
        head: "Status",
        width: 100,
        text: (row) => definition(lists, row.RecallStatus),
      },
      {
        old: "Note",
        id: "note",
        head: "Note",
        width: 140,
        grow: 1,
        isWrapped: true,
        ...(isUpright && { isExtra: true }),
        text: (row) => row.Note,
      },
      {
        old: "BillingType",
        id: "billing",
        head: "Billing Type",
        width: 110,
        ...(own.length === 0 && { isExtra: true }),
        text: (row) => definition(lists, row.BillingType),
      },
      {
        old: "Carrier Name",
        id: "carrier",
        head: "Carrier Name",
        width: 130,
        ...(own.length === 0 && { isExtra: true }),
        text: (row) => (row.CarrierNames ?? []).join(", "),
      },
    ];
    if (own.length === 0) return all;
    // Those that the practice has chosen, in its order; the others are in the menu of a head.
    return [
      ...own.flatMap((name) => all.find((column) => column.old === name) ?? []),
      ...all.filter((column) => !own.includes(column.old)).map((column) => ({ ...column, isExtra: true })),
    ];
  }, [lists, isGrouped, isNarrow, isUpright]);

  const marked = (chosen: readonly Due[]): Marked[] =>
    chosen.map((row) => ({
      PatNum: row.PatNum,
      RecallNum: row.RecallNum,
      name: nameOf(row),
      about:
        row.NumReminders === 0
          ? "never reminded"
          : `reminded ${row.NumReminders} ${row.NumReminders === 1 ? "time" : "times"}`,
    }));
  const ask = (chosen: readonly Due[], hasStatus: boolean) =>
    void open(<StatusPanel rows={marked(chosen)} isRecall hasStatus={hasStatus} />);
  const create = missing("AppointmentCreate");
  const whyOne = (chosen: readonly Due[]) =>
    create.needs || create.why ? create : chosen.length === 1 ? {} : { why: "Please select one patient first." };
  const whyFamily = (chosen: readonly Due[]) => {
    const why = whyOne(chosen);
    const [row] = chosen;
    if (why.needs || why.why || !row) return why;
    return isProphyOrPerio(row.RecallTypeNum, lists.Prefs)
      ? {}
      : { why: "Only recall types of Prophy or Perio can be scheduled for families." };
  };
  return (
    <PeopleGrid
      grid={grid}
      label={isAsap ? "Recalls marked ASAP" : "Recalls that are due"}
      rows={rows}
      columns={columns}
      rowKey={(row) => row.RecallNum}
      isOld={isOld}
      email={email}
      // The recall itself, beside the list.
      onOpen={({ PatNum, RecallNum }) =>
        void select(PatNum).then(() => openPanel("patient-recall", { PatNum, RecallNum }))
      }
      empty={isAsap ? "No recall that is due in these days is marked ASAP." : "No recall is due in these days."}
      menu={(chosen) => [
        {
          text: chosen.length > 1 && isAsap ? `Schedule ${chosen.length} patients` : "Schedule Patient",
          ...(isAsap ? create : whyOne(chosen)),
          onSelect: () => void scheduleAll(chosen.map((row) => ({ ...row, name: nameOf(row) }))),
        },
        {
          text: "Schedule Family",
          ...whyFamily(chosen),
          onSelect: () => chosen[0] && void scheduleFamily(chosen[0].PatNum),
        },
        "line",
        { text: "Set Status", onSelect: () => ask(chosen, true) },
        { text: "Commlog", ...missing("CommlogCreate"), onSelect: () => ask(chosen, false) },
        {
          text: "Report",
          ...missing("UserQuery"),
          onSelect: () => void openPanel("report", { RecallNums: chosen.map((one) => one.RecallNum) }),
        },
        ...(isAsap ? [{ text: "Take off the ASAP list", onSelect: () => void takeOff(chosen) }] : []),
      ]}
      actions={(chosen) => (
        <>
          <Button kind="primary" onPress={() => ask(chosen, true)}>
            Set Status
          </Button>
          <Button onPress={() => ask(chosen, false)} {...missing("CommlogCreate")}>
            Commlog
          </Button>
        </>
      )}
    />
  );
}
