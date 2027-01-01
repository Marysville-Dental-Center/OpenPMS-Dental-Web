// SPDX-License-Identifier: AGPL-3.0-or-later
// Manage Time Cards: the hours of everybody in a pay period, and what makes them ready for the payroll (docs/pages/time-cards.md).

import { useRouter } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { serverNow, useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { defsOf, isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { type ToList, usePrintList } from "../../../app/PrintList";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Mark, Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import styles from "../card/Card.module.css";
import { cardPaper } from "../card/cardPaper";
import { type HoursLook, hoursText } from "../card/hours";
import { PeriodBar } from "../card/PeriodBar";
import { inOrder, type Period, periodFor } from "../card/periods";
import { useCalculating } from "../card/useCalculating";
import { placesOf } from "../clock/who";
import {
  adpFile,
  adpRunFile,
  faultText,
  gridFile,
  keepFile,
  type Managed,
  type PayrollFile,
  secondsIn,
} from "./payroll";

type Practice = Lists<"Employees" | "Prefs" | "PayPeriods" | "Defs" | "Clinics">;
const keyOf = (one: Managed) => one.EmployeeNum;
const nobody: ReadonlySet<Key> = new Set();
const noRows: readonly Managed[] = [];

export function TimeCardsPage() {
  const { lists, error, refetch } = useLists("Employees", "Prefs", "PayPeriods", "Defs", "Clinics");
  const { isKnown, missing } = useRights();
  const today = useToday();
  const [address, setAddress] = useAddress();
  const blocked = missing("TimecardsEditAll");
  const trouble = error ? troubleOf(error) : null;
  const plain = (inside: React.ReactNode) => (
    <div className={styles.page}>
      <PageHead title="Manage Time Cards" />
      {inside}
    </div>
  );
  if (blocked.needs) return plain(<Locked {...blocked} />);
  if (trouble && !lists)
    return plain(
      <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
        <p>{trouble.text}</p>
      </Failed>,
    );
  if (!lists || !isKnown) return plain(<Loading />);
  const periods = inOrder(lists.PayPeriods);
  const current = periodFor(periods, today);
  const period = periods.find((one) => one.PayPeriodNum === Number(address.period)) ?? current;
  if (!period)
    return plain(
      <Empty title="There are no pay periods yet">
        <p>
          At least one pay period needs to exist before you can manage time cards:{" "}
          <Link to="/setup/manage/time-cards">Setup &gt; Manage &gt; Time Cards</Link>.
        </p>
      </Empty>,
    );
  return (
    <InPeriod
      key={period.PayPeriodNum}
      lists={lists}
      period={period}
      periods={periods}
      isCurrent={period === current}
      onPeriod={(next) =>
        setAddress({ period: next.PayPeriodNum === current?.PayPeriodNum ? undefined : String(next.PayPeriodNum) })
      }
    />
  );
}

function InPeriod({
  lists,
  period,
  periods,
  isCurrent,
  onPeriod,
}: {
  lists: Practice;
  period: Period;
  periods: readonly Period[];
  isCurrent: boolean;
  onPeriod: (period: Period) => void;
}) {
  const { Prefs, Employees, Defs, Clinics } = lists;
  const router = useRouter();
  const ask = useAsk();
  const inPractice = useInPractice();
  const [address, setAddress] = useAddress();
  const me = useApi("getAuthMe", {}).data?.data;
  const places = me ? placesOf(me.Clinics, Clinics) : [];
  const clinic = address.clinic !== undefined && places.length > 0 ? Number(address.clinic) : null;
  const from = period.DateStart ?? "";
  const to = period.DateStop ?? "";
  const answer = useApi(
    "listTimeCardsManaged",
    { Query: { DateStart: from, DateEnd: to, ...(clinic !== null && { ClinicNum: clinic }) } },
    { keepsLast: true },
  );
  const rows = answer.data?.data.Items ?? noRows;
  const isDecimal = isPrefOn(Prefs, "TimeCardsUseDecimalInsteadOfColon");
  const withSeconds = isPrefOn(Prefs, "TimeCardShowSeconds");
  const look: HoursLook = { isDecimal, withSeconds };
  const [selected, setSelected] = useState(nobody);
  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  const [isReading, setReading] = useState(false);
  const tell = useTell();
  const calculating = useCalculating({ from, to, read: answer.refetch });
  const { missing } = useRights();
  /** How many files of a name were made since the page was opened: each gets a name of its own. */
  const made = useRef(new Map<string, number>());
  const [file, setFile] = useState<PayrollFile | null>(null);
  const toCorrect = rows.filter((one) => one.Errors.length > 0).length;

  const columns = useMemo<readonly Column<Managed>[]>(() => {
    const how = { isDecimal, withSeconds };
    const hours = (id: string, head: string, field: Exclude<keyof Managed, "Errors">, width = 64): Column<Managed> => {
      const seconds = (one: Managed) => secondsIn(one[field] as number | null);
      return {
        id,
        head,
        width,
        align: "right",
        text: (one) => (one[field] === null ? "" : hoursText(seconds(one), how, true)),
        sortBy: seconds,
        look: () => (field === "Total" ? { isBold: true } : undefined),
      };
    };
    return [
      {
        id: "employee",
        head: "Employee",
        width: 140,
        grow: 1,
        text: (one) => `${one.LName}, ${one.FName}`,
        // The note may be out of sight on a small screen; that a card has to be corrected is not.
        show: (one) =>
          one.Errors.length > 0 ? (
            <Status kind="danger">{`${one.LName}, ${one.FName}`}</Status>
          ) : (
            `${one.LName}, ${one.FName}`
          ),
        hint: (one) => (one.Errors.length > 0 ? faultText(one) : undefined),
      },
      hours("total", "Total Hrs", "Total", 72),
      hours("rate1", "Rate1", "Rate1"),
      hours("rate1ot", "Rate1 OT", "Rate1Overtime", 72),
      hours("rate2", "Rate2", "Rate2"),
      hours("rate2ot", "Rate2 OT", "Rate2Overtime", 72),
      hours("rate3", "Rate3", "Rate3"),
      hours("rate3ot", "Rate3 OT", "Rate3Overtime", 72),
      hours("pto", "PTO", "Pto"),
      hours("leave", "PL Hrs", "ProtectedLeave"),
      {
        id: "note",
        head: "Notes",
        width: 150,
        grow: 3,
        isWrapped: true,
        text: (one) => (one.Errors.length > 0 ? faultText(one) : one.Note),
        show: (one) => (one.Errors.length > 0 ? <span className={styles.changed}>{faultText(one)}</span> : one.Note),
      },
    ];
  }, [isDecimal, withSeconds]);

  const open = (one: Managed) => {
    const query = new URLSearchParams({ by: "last", ...(!isCurrent && { period: String(period.PayPeriodNum) }) });
    router.history.push(`/time-cards/${one.EmployeeNum}?${query}`);
  };
  /** The marked ones; without any, everybody, after a question. */
  const calculate = async (part: "Daily" | "Weekly", marked: readonly Managed[]) => {
    const whom = marked.length > 0 ? marked : rows;
    const isAll =
      marked.length > 0 ||
      (await ask({
        title: "No employees selected",
        text: "Would you like to run calculations for all employees?",
        yes: part === "Daily" ? "Calculate daily" : "Calculate weekly",
      }));
    if (isAll && whom.length > 0) await calculating.run(whom.map(keyOf), part);
  };
  const clear = async (which: "Manual" | "Auto", marked: readonly Managed[]) => {
    const isSure = await ask(
      which === "Manual"
        ? {
            title: "Clear Manual Adjusts",
            text: "The adjustments, overtime and rate hours by hand of the selected employees are cleared for this pay period. This cannot be undone. Would you like to continue?",
            yes: "Clear",
            isCareful: true,
          }
        : {
            title: "Clear Auto Adjusts",
            text: "This cannot be undone, but you can run the Calc buttons again later. Would you like to continue?",
            yes: "Clear",
          },
    );
    if (isSure) await calculating.clearHours(marked.map(keyOf), which);
  };

  const give = (next: PayrollFile) => {
    keepFile(next);
    setFile(next);
  };
  const countOf = (name: string): number => {
    const count = made.current.get(name) ?? 0;
    made.current.set(name, count + 1);
    return count;
  };
  const exportGrid = () => {
    const at = serverNow() ?? Date.now();
    const { day, minutes } = inPractice(at);
    const two = (number: number) => String(number).padStart(2, "0");
    const time = `${two(Math.floor(minutes / 60))}${two(minutes % 60)}${two(Math.floor(at / 1000) % 60)}`;
    give(gridFile(rows, look, `${day.replaceAll("-", "")}_${time}`));
  };
  const exportAdp = () =>
    give(
      adpFile(rows, {
        company: prefOf(Prefs, "ADPCompanyCode"),
        withNames: isPrefOn(Prefs, "TimeCardADPExportIncludesName"),
        hasPto: defsOf(Defs, "TimeCardAdjTypes").length > 0,
        dateStop: to,
        nameOf: (number) => {
          const one = Employees.find(({ EmployeeNum }) => EmployeeNum === number);
          return one ? `${one.FName} ${one.MiddleI} ${one.LName}` : "";
        },
        count: countOf("EPI"),
      }),
    );
  const exportAdpRun = () =>
    give(
      adpRunFile(rows, {
        iid: prefOf(Prefs, "ADPRunIID"),
        interval: Number(prefOf(Prefs, "PayPeriodIntervalSetting")) || 0,
        from,
        to,
        count: countOf(`run ${from}`),
      }),
    );
  const isNothing = rows.length === 0 || answer.isPlaceholderData;
  const noFile = isNothing ? { why: "There are no hours to export yet." } : {};
  const noCards = isNothing ? { why: "No time cards to print." } : {};
  /** Each on a sheet of its own. One that can't be read stops all: a pile with one missing looks whole. */
  const printCards = async (whom: readonly Managed[]) => {
    setReading(true);
    try {
      const cards: ToList[] = [];
      for (const { EmployeeNum, FName, LName } of whom) {
        const { data } = await read("getClockEventTimecard", {
          Query: { EmployeeNum, DateStart: from, DateEnd: to },
        });
        cards.push(
          cardPaper(data, {
            name: [FName, LName].filter(Boolean).join(" "),
            from,
            to,
            firstDay: Number(prefOf(Prefs, "TimeCardOvertimeFirstDayOfWeek")) || 0,
            look,
            lists,
            log: { Kind: "TimeCards" },
          }),
        );
      }
      await print(cards);
    } catch (error) {
      tell({ kind: "danger", text: `Nothing is printed. ${troubleOf(error).title}` });
    } finally {
      setReading(false);
    }
  };
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const marked = rows.filter((one) => selected.has(one.EmployeeNum));
  const clearing = (whom: readonly Managed[]) => [
    { text: "Clear Manual Adjusts", onSelect: () => void clear("Manual", whom) },
    { text: "Clear Auto Adjusts", onSelect: () => void clear("Auto", whom) },
  ];

  return (
    <div className={styles.page}>
      {paper}
      <PageHead
        title="Manage Time Cards"
        actions={
          <>
            <Button icon="print" {...noCards} busy={isReading} onPress={() => void printCards(rows)}>
              Print All
            </Button>
            <MenuButton
              entries={[
                { text: "Export Grid", note: "What stands here, with tabs", ...noFile, onSelect: exportGrid },
                { text: "Export ADP", ...noFile, onSelect: exportAdp },
                { text: "Export ADP Run", ...noFile, onSelect: exportAdpRun },
              ]}
            >
              Export
            </MenuButton>
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                {
                  text: "Print Selected",
                  ...(marked.length === 0 ? { why: "Select the employees first." } : noCards),
                  onSelect: () => void printCards(marked),
                },
                {
                  text: "Print Grid",
                  ...noCards,
                  onSelect: () =>
                    void print({
                      grid,
                      log: { Kind: "TimeCardGrid" },
                      title: `Pay Period: ${shortDate(from)} - ${shortDate(to)}`,
                      about: [
                        `Paycheck Date: ${shortDate(period.DatePaycheck)}`,
                        ...(places.length > 0
                          ? [`Clinic: ${places.find(({ value }) => value === clinic)?.text ?? "All"}`]
                          : []),
                      ],
                      isAcross: true,
                    }),
                },
                "line",
                {
                  text: "Setup",
                  icon: "settings",
                  ...missing("TimecardsEditAll"),
                  onSelect: () => router.history.push("/setup/manage/time-cards"),
                },
              ]}
            >
              More for time cards
            </MenuButton>
          </>
        }
      />
      <PeriodBar period={period} periods={periods} onPeriod={onPeriod}>
        {places.length > 0 && (
          <PickField
            label="Clinic"
            none="All"
            canBeNone
            value={clinic}
            choices={places}
            onChange={(value) => setAddress({ clinic: value === null ? undefined : String(value) }, { replace: true })}
          />
        )}
        <div className={styles.calculations}>
          <span>Calculations</span>
          <Button busy={calculating.isBusy} onPress={() => void calculate("Daily", marked)}>
            Daily
          </Button>
          <Button busy={calculating.isBusy} onPress={() => void calculate("Weekly", marked)}>
            Weekly
          </Button>
          <MenuButton
            entries={clearing(marked).map((one) => ({
              ...one,
              ...(marked.length === 0 && { why: "Select the employees first." }),
            }))}
          >
            Clear Adjusts
          </MenuButton>
        </div>
        {toCorrect > 0 && (
          <Mark kind="danger">{toCorrect === 1 ? "1 card to correct" : `${toCorrect} cards to correct`}</Mark>
        )}
      </PeriodBar>
      {calculating.said && (
        <Bar kind={calculating.said.kind} onClose={calculating.clear}>
          <span className={styles.lines}>{calculating.said.text}</span>
        </Bar>
      )}
      {file && <FileSaid file={file} onClose={() => setFile(null)} />}
      {trouble && answer.data && (
        <Bar kind="danger" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {answer.data ? (
        <div className={styles.grid} aria-busy={answer.isPlaceholderData || calculating.isBusy}>
          <Grid
            handle={grid}
            label="Time Cards"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            selection="many"
            hasChecks
            selected={selected}
            onSelect={setSelected}
            onOpen={open}
            menu={(of) => {
              const [one] = of;
              return one ? [{ text: "Open time card", icon: "clock", onSelect: () => open(one) }] : [];
            }}
            empty="No employee has hours here."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}

/** What was written, and what the payroll service won't like about it. */
function FileSaid({ file, onClose }: { file: PayrollFile; onClose: () => void }) {
  const parts = [
    `File created: ${file.name}`,
    ...(file.errors.length > 0
      ? ["The following errors will prevent ADP from properly processing this export:", ...file.errors]
      : []),
    ...(file.warnings.length > 0 ? ["The following warnings were detected:", ...file.warnings] : []),
  ];
  const kind = file.errors.length > 0 ? "danger" : file.warnings.length > 0 ? "warning" : "done";
  return (
    <Bar kind={kind} onClose={onClose}>
      <span className={styles.lines}>{parts.join("\n")}</span>
    </Bar>
  );
}
