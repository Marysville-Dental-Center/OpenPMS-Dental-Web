// SPDX-License-Identifier: AGPL-3.0-or-later
// One employee's time card in a pay period (docs/pages/time-card.md).

import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { MenuButton } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Empty, Failed, Loading } from "../../../ui/States";
import { type Employee, employeeName, shownEmployees } from "../clock/who";
import styles from "./Card.module.css";
import { CardGrid } from "./CardGrid";
import { rowsOf, totalsOf } from "./card";
import { cardPaper } from "./cardPaper";
import type { HoursLook } from "./hours";
import { NoteOfPeriod } from "./NoteOfPeriod";
import { PeriodBar } from "./PeriodBar";
import { closedFor, closedText, inOrder, type Period, periodFor } from "./periods";
import { useCalculating } from "./useCalculating";
import { useCardPanels } from "./useCardPanels";

export type Practice = Lists<"Employees" | "Prefs" | "PayPeriods" | "Defs" | "Clinics" | "Userods">;

export function TimeCardPage({ EmployeeNum }: { EmployeeNum: number }) {
  const { lists, error, refetch } = useLists("Employees", "Prefs", "PayPeriods", "Defs", "Clinics", "Userods");
  const me = useApi("getAuthMe", {});
  const wrong = error ?? me.error;
  const trouble = wrong ? troubleOf(wrong) : null;
  if (!lists || !me.data)
    return (
      <div className={styles.page}>
        <PageHead title="Time Card" />
        {trouble ? (
          <Failed
            title={trouble.title}
            request={trouble.request}
            onRetry={() => {
              refetch();
              void me.refetch();
            }}
          >
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </div>
    );
  const employee = lists.Employees.find((one) => one.EmployeeNum === EmployeeNum);
  if (!employee)
    return (
      <div className={styles.page}>
        <PageHead title="Time Card" />
        <Empty title="There is no such employee">
          <p>
            In <Link to="/manage">Manage</Link> you find all of them.
          </p>
        </Empty>
      </div>
    );
  return <OfEmployee lists={lists} employee={employee} isOwn={me.data.data.User?.EmployeeNum === EmployeeNum} />;
}

/** The next or the one before, in the order of the list that one came from; after the last comes the first. */
export function neighborOf(employees: readonly Employee[], EmployeeNum: number, step: 1 | -1, byLast: boolean): number {
  const all = byLast
    ? [...shownEmployees(employees)].sort(
        (one, other) => one.LName.localeCompare(other.LName) || one.FName.localeCompare(other.FName),
      )
    : shownEmployees(employees);
  const index = all.findIndex((one) => one.EmployeeNum === EmployeeNum);
  return all.at((index + step + all.length) % all.length)?.EmployeeNum ?? EmployeeNum;
}

function OfEmployee({ lists, employee, isOwn }: { lists: Practice; employee: Employee; isOwn: boolean }) {
  const { EmployeeNum } = employee;
  const { Prefs, PayPeriods } = lists;
  const router = useRouter();
  const today = useToday();
  const [address, setAddress] = useAddress();
  const { mayLeave } = useSidePanel();
  const { missing } = useRights();
  const hasBreaks = isPrefOn(Prefs, "ClockEventAllowBreak");
  const isBreaks = hasBreaks && address.view === "breaks";
  const periods = inOrder(PayPeriods);
  const current = periodFor(periods, today);
  const period = periods.find((one) => one.PayPeriodNum === Number(address.period)) ?? current;
  const name = [employee.FName, employee.LName].filter(Boolean).join(" ");
  const go = async (step: 1 | -1) => {
    if (!(await mayLeave())) return;
    const query = new URLSearchParams(router.history.location.search);
    const next = neighborOf(lists.Employees, EmployeeNum, step, address.by === "last");
    router.history.push(`/time-cards/${next}${query.size > 0 ? `?${query}` : ""}`);
  };
  const head = (
    <>
      <Button icon="left" iconOnly {...missing("TimecardsEditAll")} onPress={() => void go(-1)}>
        Previous employee
      </Button>
      <Button icon="right" iconOnly {...missing("TimecardsEditAll")} onPress={() => void go(1)}>
        Next employee
      </Button>
      {hasBreaks && (
        <Segments
          label="What is shown"
          value={isBreaks ? "breaks" : "card"}
          segments={[
            { value: "card", text: "Time Card" },
            { value: "breaks", text: "Breaks" },
          ]}
          onChange={(value) => setAddress({ view: value === "breaks" ? "breaks" : undefined }, { replace: true })}
        />
      )}
    </>
  );
  if (!period)
    return (
      <div className={styles.page}>
        <PageHead title={`Time Card for ${name}`}>{head}</PageHead>
        <Empty title="There are no pay periods yet">
          <p>
            The administrator needs to set up pay periods first, in{" "}
            <Link to="/setup/manage/time-cards">Setup &gt; Manage &gt; Time Cards</Link>.
          </p>
        </Empty>
      </div>
    );
  return (
    <InPeriod
      key={period.PayPeriodNum}
      {...{ lists, employee, isOwn, period, current, periods, isBreaks, name, head }}
      onPeriod={(next) =>
        setAddress({ period: next.PayPeriodNum === current?.PayPeriodNum ? undefined : String(next.PayPeriodNum) })
      }
    />
  );
}

function InPeriod({
  lists,
  employee,
  isOwn,
  period,
  current,
  periods,
  isBreaks,
  name,
  head,
  onPeriod,
}: {
  lists: Practice;
  employee: Employee;
  isOwn: boolean;
  period: Period;
  current: Period | undefined;
  periods: readonly Period[];
  isBreaks: boolean;
  name: string;
  head: React.ReactNode;
  onPeriod: (period: Period) => void;
}) {
  const { EmployeeNum } = employee;
  const { Prefs } = lists;
  const today = useToday();
  const { mayLeave } = useSidePanel();
  const { missing } = useRights();
  const [isDecimal, setDecimal] = useState(() => isPrefOn(Prefs, "TimeCardsUseDecimalInsteadOfColon"));
  const look: HoursLook = { isDecimal, withSeconds: isPrefOn(Prefs, "TimeCardShowSeconds") };
  const from = period.DateStart ?? today;
  const to = period.DateStop ?? today;
  const answer = useApi("getClockEventTimecard", { Query: { EmployeeNum, DateStart: from, DateEnd: to } });
  const card = answer.data?.data;
  const closed = closedFor({ isOwn, isCurrent: period.PayPeriodNum === current?.PayPeriodNum, Prefs, missing });
  const title = closedText(closed, current, today);
  const firstDay = Number(prefOf(Prefs, "TimeCardOvertimeFirstDayOfWeek")) || 0;
  const rows = card ? rowsOf(card, { isBreaks, firstDay }) : [];
  const panels = useCardPanels({ lists, EmployeeNum, isOwn, look, closed, period, read: answer.refetch });
  const calculating = useCalculating({ from, to, read: answer.refetch });
  const noAll = missing("TimecardsEditAll");
  const isClosed = closed.why !== undefined;
  // Of one's own card Calc Daily needs no more than the right to change it, where the security of time cards is on.
  const noDaily = isClosed ? closed : isOwn && isPrefOn(Prefs, "TimecardSecurityEnabled") ? {} : noAll;
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const notOwn = answer.error && !card ? trouble : null;

  return (
    <div className={styles.page}>
      <PageHead
        title={`Time Card for ${name}`}
        actions={
          <>
            {card ? (
              <PrintList
                {...cardPaper(card, {
                  name,
                  from,
                  to,
                  firstDay,
                  look,
                  lists,
                  isBreaks,
                  log: { Kind: "TimeCard", EmployeeNum },
                })}
                isRead={!answer.isPlaceholderData}
              />
            ) : (
              <Button icon="print" why="The time card is still being read.">
                Print
              </Button>
            )}
            {!isBreaks && (
              <Button kind="primary" icon="add" {...closed} onPress={() => panels.add()}>
                Add Adjustment
              </Button>
            )}
            {!isBreaks && (
              <MenuButton
                icon="more"
                iconOnly
                iconAfter={undefined}
                entries={[
                  {
                    text: "Calc Daily",
                    note: "Overtime, rates 2 and 3, and long breaks of each day",
                    ...noDaily,
                    onSelect: () => void calculating.run([EmployeeNum], "Daily"),
                  },
                  {
                    text: "Calc Week OT",
                    note: "Overtime of each week",
                    ...(isClosed ? closed : noAll),
                    onSelect: () => void calculating.run([EmployeeNum], "Weekly"),
                  },
                ]}
              >
                More for this time card
              </MenuButton>
            )}
          </>
        }
      >
        {head}
      </PageHead>
      {title && <Bar kind="info">{title}</Bar>}
      {calculating.said && (
        <Bar kind={calculating.said.kind} onClose={calculating.clear}>
          <span className={styles.lines}>{calculating.said.text}</span>
        </Bar>
      )}
      <PeriodBar
        period={period}
        periods={periods}
        onPeriod={(next) => void mayLeave().then((may) => may && onPeriod(next))}
      >
        <div className={styles.note}>
          {card && (
            <NoteOfPeriod
              key={`${EmployeeNum} ${period.PayPeriodNum}`}
              EmployeeNum={EmployeeNum}
              PayPeriodNum={period.PayPeriodNum}
              stored={card.PayPeriodNote ?? ""}
              why={
                closed.why ?? (closed.needs ? 'To change it you need the permission "Edit All Time Cards".' : undefined)
              }
              onSaved={() => answer.refetch()}
            />
          )}
        </div>
        <Segments
          label="Format of hours"
          value={isDecimal ? "decimal" : "colon"}
          segments={[
            { value: "colon", text: "Colon", hint: "Colon Format: 1:30" },
            { value: "decimal", text: "Decimal", hint: "Decimal Format: 1.50" },
          ]}
          onChange={(value) => setDecimal(value === "decimal")}
        />
      </PeriodBar>
      {trouble && card && (
        <Bar kind="danger" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {card ? (
        <div className={styles.grid} aria-busy={calculating.isBusy}>
          <CardGrid
            rows={rows}
            totals={totalsOf(card, rows, isBreaks)}
            look={look}
            lists={lists}
            isBreaks={isBreaks}
            onOpen={panels.open}
            closedOf={panels.closedOf}
          />
        </div>
      ) : notOwn ? (
        <Failed title={notOwn.title} request={notOwn.request} onRetry={() => void answer.refetch()}>
          <p>{notOwn.text || `The time card of ${employeeName(employee)} can't be read.`}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}
