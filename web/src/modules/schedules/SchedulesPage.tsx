// SPDX-License-Identifier: AGPL-3.0-or-later
// Schedules: who works when, month by month (FormSchedule). What is shown stands in the address, as days and numbers.
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { isPrefOn } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { addMonths, type Day, monthName, shortDate, useToday } from "../../ui/dates";
import { CheckField, ChoiceField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { PickManyField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import { Calendar } from "./Calendar";
import { ClearPanel } from "./ClearPanel";
import { CopyPanel } from "./CopyPanel";
import { DayPanel, Trouble } from "./DayPanel";
import { monthsAhead, monthsFrom, type View, views, weeksOf } from "./days";
import type { Scope } from "./effect";
import { monthOnPaper } from "./month";
import { PrintMonth } from "./PrintMonth";
import { oneOf, type People, usePeople } from "./people";
import styles from "./Schedules.module.css";
import { choicesOf } from "./ScopeFields";

const lengths = [1, 3, 6, 12].map((value) => ({ value, text: value === 1 ? "1 month" : `${value} months` }));

export function SchedulesPage() {
  const { people, error, refetch } = usePeople();
  if (people) return <Schedules people={people} />;
  return (
    <div className={styles.page}>
      <PageHead title="Schedules" />
      {error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}
    </div>
  );
}

const dayIn = (text: string | undefined): Day | null => {
  const day = /^\d{4}-\d\d-\d\d$/.test(text ?? "") ? new Date(`${text}T00:00:00Z`) : null;
  return day && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text ?? " ") ? (text ?? null) : null;
};
const numbersIn = (text: string | undefined): readonly number[] | null =>
  text === undefined || !/^(\d{1,15}(,\d{1,15})*)?$/.test(text) ? null : text ? text.split(",").map(Number) : [];

function Schedules({ people }: { people: People }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const { missing, isKnown } = useRights();
  const blocked = missing("Schedules");
  const { open, close } = useSidePanel();
  const { lists, hasClinics } = people;

  const start = dayIn(address.date) ?? today;
  const length = lengths.find(({ value }) => String(value) === address.months)?.value ?? 1;
  const view: View = views.find(({ value }) => value === address.view)?.value ?? "WorkWeek";
  const ClinicNum = people.clinicFor(numbersIn(address.clinic)?.[0]);
  const inClinicOnly = ClinicNum > 0 && address.only === "1";
  const providers = useMemo(() => people.providersIn(ClinicNum), [people, ClinicNum]);
  const employees = useMemo(() => people.employeesIn(ClinicNum), [people, ClinicNum]);
  const isAll = isPrefOn(lists.Prefs, "ScheduleProvEmpSelectAll");

  const scope = useMemo<Scope>(() => {
    const only = (chosen: readonly number[] | null, all: readonly { num: number }[], usual: boolean) =>
      all.map(({ num }) => num).filter((num) => (chosen ? chosen.includes(num) : usual));
    return {
      ProvNums: only(inClinicOnly ? null : numbersIn(address.providers), providers, true),
      EmployeeNums: only(inClinicOnly ? null : numbersIn(address.employees), employees, isAll || inClinicOnly),
      withPractice: address.notes !== "0",
      withClinic: hasClinics && address.clinicNotes !== "0",
      ClinicNum,
    };
  }, [
    address.providers,
    address.employees,
    address.notes,
    address.clinicNotes,
    providers,
    employees,
    isAll,
    inClinicOnly,
    hasClinics,
    ClinicNum,
  ]);
  // Until somebody goes to a day, who only reads has the weeks from this one on.
  const isAhead = isKnown && Boolean(blocked.needs || blocked.why) && !dayIn(address.date);
  const { from, to } = isAhead ? monthsAhead(today, length) : monthsFrom(start, length);
  const weeks = useMemo(() => weeksOf(from, to, view), [from, to, view]);
  const isEmpty = scope.ProvNums.length + scope.EmployeeNums.length === 0;
  const answer = useApi(
    "getScheduleMonth",
    {
      Query: {
        DateFrom: weeks[0]?.[0] ?? from,
        DateTo: weeks.at(-1)?.at(-1) ?? to,
        ProvNums: [...scope.ProvNums],
        EmployeeNums: [...scope.EmployeeNums],
        WithPracticeNotes: scope.withPractice,
        WithClinicNotes: scope.withClinic,
        ClinicNum,
        ...(inClinicOnly && { InClinicOnly: true }),
      },
    },
    { keepsLast: true },
  );
  const rows = answer.data?.data.Items;
  /** The day whose panel is open. */
  const [opened, setDay] = useState<Day | null>(null);
  const closeDay = () => {
    setDay(null);
    close();
  };
  /** Of one person alone the day shows that one, as the window does. */
  const looksFor = oneOf(scope, people);
  const openDay = async (day: Day) => {
    const isOpen = await open(
      <DayPanel day={day} ClinicNum={ClinicNum} looksFor={looksFor} onDay={setDay} onClose={closeDay} />,
      { name: `schedule ${day} ${ClinicNum}` },
    );
    if (isOpen) setDay(day);
  };
  const other = async (panel: React.ReactNode, name: string) => {
    if (await open(panel, { name })) setDay(null);
  };
  const proposed = opened ?? (today >= from && today <= to ? today : (weeks[0]?.[0] ?? from));
  const shared = { people, view, day: proposed, scope };
  const notHere = inClinicOnly ? { why: "Schedules cannot be edited in clinic view mode." } : blocked;
  const go = (date: Day) => setAddress({ date });
  const name = isAhead
    ? `${shortDate(from)} to ${shortDate(to)}`
    : length === 1
      ? monthName(from)
      : `${monthName(from)} – ${monthName(to)}`;
  return (
    <div className={styles.page}>
      <PageHead
        title="Schedules"
        about={name}
        actions={
          <>
            <PrintMonth
              calendar={rows && !answer.isPlaceholderData ? () => monthOnPaper(weeks, rows, people.names) : null}
              about={[name, ...(ClinicNum > 0 ? [people.names.clinic(ClinicNum)] : [])]}
            />
            <Button
              kind="primary"
              {...notHere}
              onPress={() =>
                void other(
                  <CopyPanel
                    {...shared}
                    onDone={(day) => {
                      close();
                      go(day);
                    }}
                    onClose={close}
                  />,
                  "copy hours",
                )
              }
            >
              Copy
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Clear hours",
                  ...notHere,
                  onSelect: () => void other(<ClearPanel {...shared} onClose={close} />, "clear hours"),
                },
                { text: "Refresh", onSelect: () => void answer.refetch() },
              ]}
            >
              More in Schedules
            </MenuButton>
          </>
        }
      >
        <Button icon="left" iconOnly onPress={() => go(addMonths(from, -length))}>
          Earlier
        </Button>
        <Button onPress={() => setAddress({ date: undefined })}>Today</Button>
        <Button icon="right" iconOnly onPress={() => go(addMonths(from, length))}>
          Later
        </Button>
      </PageHead>
      <div className={styles.filters}>
        <DateField label="Go to" value={start} onChange={() => {}} onDone={(day) => day && day !== start && go(day)} />
        <ChoiceField
          label="Show"
          value={length}
          choices={lengths}
          onChange={(next) => setAddress({ months: next === 1 ? undefined : String(next) })}
        />
        <ChoiceField
          label="Days"
          value={view}
          choices={views}
          onChange={(next) => setAddress({ view: next === "WorkWeek" ? undefined : next })}
        />
        {hasClinics && (
          <ChoiceField
            label="Clinic"
            value={ClinicNum}
            choices={people.toChoose}
            onChange={(next) =>
              setAddress({
                clinic: next ? String(next) : undefined,
                providers: undefined,
                employees: undefined,
                only: next ? address.only : undefined,
              })
            }
          />
        )}
        <PickManyField
          label="Providers"
          things="providers"
          none="None"
          values={new Set(scope.ProvNums)}
          choices={choicesOf(providers)}
          readOnly={inClinicOnly}
          onChange={(next) => setAddress({ providers: [...next].join(",") })}
        />
        <PickManyField
          label="Employees"
          things="employees"
          none="None"
          values={new Set(scope.EmployeeNums)}
          choices={choicesOf(employees)}
          readOnly={inClinicOnly}
          onChange={(next) => setAddress({ employees: [...next].join(",") })}
        />
        <CheckField
          label="Practice Holidays and Notes"
          checked={scope.withPractice}
          onChange={(next) => setAddress({ notes: next ? undefined : "0" })}
        />
        {hasClinics && (
          <CheckField
            label="Clinic Holidays and Notes"
            checked={scope.withClinic}
            onChange={(next) => setAddress({ clinicNotes: next ? undefined : "0" })}
          />
        )}
        {ClinicNum > 0 && (
          <CheckField
            label="Only this clinic's operatories"
            checked={inClinicOnly}
            onChange={(next) => setAddress({ only: next ? "1" : undefined })}
          />
        )}
      </div>
      {isKnown && (blocked.needs || blocked.why) && (
        <Bar kind="info">{`Only to read. ${blocked.why ?? `To change hours you need the permission "${blocked.needs}".`}`}</Bar>
      )}
      {isEmpty && <Bar kind="info">Nobody is chosen: only notes and holidays show.</Bar>}
      {!rows ? (
        answer.error ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading>Reading the schedules</Loading>
        )
      ) : (
        <>
          {answer.error && (
            <Bar kind="warning" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
              The schedules couldn't be read again. What stands here may be old.
            </Bar>
          )}
          <Calendar
            weeks={weeks}
            from={from}
            to={to}
            rows={rows}
            names={people.names}
            opened={opened}
            isOld={answer.isPlaceholderData}
            onOpen={(day) => void openDay(day)}
          />
        </>
      )}
    </div>
  );
}
