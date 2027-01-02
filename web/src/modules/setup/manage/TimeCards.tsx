// SPDX-License-Identifier: AGPL-3.0-or-later
// Time Card Setup (FormTimeCardSetup.cs, FormPayPeriodEdit.cs, FormPayPeriodManager.cs, FormTimeCardRuleEdit.cs).

import { useState } from "react";
import { useClinicHere } from "../../../app/clinicHere";
import { type ListRows, type Lists, prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { addDays, addMonths, shortDate, timeText, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, SwitchField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { PickField, PickManyField } from "../../../ui/PickField";
import { TimeField } from "../../../ui/TimeField";
import { ifRead } from "../../../ui/wrong";
import { faultText, useListsAgain, useSaid } from "../asking";
import { changedSince, isLike, useNewest } from "../draft";
import { type EditColumn, EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { type Table, useTable } from "../table";
import { PreferencePage } from "./PreferencePage";
import { timeCardsPage } from "./pages";
import {
  hmsOf,
  hoursIn,
  hoursText,
  type Interval,
  inOrder,
  intervals,
  type Making,
  madeFault,
  make,
  makingFault,
  minutesIn,
  nextPeriod,
  type Period,
  periodFault,
  type Rule,
  type RuleDraft,
  ruleFault,
  rulesAtOdds,
  worksIn,
} from "./timeRules";

type PayPeriod = ListRows["PayPeriods"];
const needed = ["PayPeriods", "TimeCardRules", "Employees", "Prefs", "Userods", "UserClinics"] as const;
type Given = Lists<(typeof needed)[number]>;
const periods: Table<"PayPeriodNum"> = {
  lists: ["PayPeriods"],
  key: "PayPeriodNum",
  get: "getPayPeriod",
  create: "createPayPeriod",
  update: "updatePayPeriod",
  remove: "deletePayPeriod",
};
const rules: Table<"TimeCardRuleNum"> = {
  lists: ["TimeCardRules"],
  key: "TimeCardRuleNum",
  get: "getTimeCardRule",
  // New ones are made for several people at once.
  create: "createTimeCardRules",
  update: "updateTimeCardRule",
  remove: "deleteTimeCardRule",
};
const textOf = ({ DateStart, DateStop }: Period) => `${shortDate(DateStart)} to ${shortDate(DateStop)}`;

export function TimeCards() {
  const { lists, error } = useLists(...needed);
  return (
    <PreferencePage page={timeCardsPage} where="Setup > Manage > Time Cards">
      {lists ? (
        <>
          <PayPeriods lists={lists} />
          <Rules lists={lists} />
        </>
      ) : (
        error !== null && <p role="alert">{faultText(error)}</p>
      )}
    </PreferencePage>
  );
}

const useAllowed = () => useRights().missingAny(["Setup", "TimecardsEditAll"]);

function PayPeriods({ lists }: { lists: Given }) {
  const today = useToday();
  const allowed = useAllowed();
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const said = useSaid();
  const again = useListsAgain();
  const many = useSave("deletePayPeriods");
  const { remove } = useTable<"PayPeriodNum", PayPeriod>(periods);
  const [withOld, setOld] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const all = inOrder(lists.PayPeriods);
  const newest = useNewest(all);
  const from = addMonths(today, -6);
  const shown = all.filter(({ DateStart }) => withOld || (DateStart ?? "") >= from);
  const picked = shown.filter(({ PayPeriodNum }) => chosen.has(PayPeriodNum));
  const readOnly = Boolean(allowed.needs || allowed.why);
  const edit = (row?: PayPeriod) =>
    void open(<PeriodPanel key={row?.PayPeriodNum ?? 0} row={row} all={all} readOnly={readOnly} onClose={close} />);
  const eraseMany = async () => {
    const text = `${picked.map(textOf).join("; ")}. None of them may be over yet, and no time on the clock may be left without a period.`;
    if (!(await ask({ title: "Delete all selected pay periods?", text, yes: "Delete", isDanger: true }))) return;
    const now = new Map(newest().map((one) => [one.PayPeriodNum, one]));
    if (!picked.every((one) => isLike(now.get(one.PayPeriodNum), one))) return void said(changedSince);
    const sent = await many.save({ Body: { PayPeriodNums: picked.map(({ PayPeriodNum }) => PayPeriodNum) } });
    again("PayPeriods");
    if (said(sent, "The pay periods are deleted.")) setChosen(new Set());
  };
  const erase = async (row: PayPeriod) => {
    const text = "Time cards that are in it then show in no period.";
    if (!(await ask({ title: `Delete ${textOf(row)}?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    if (fault) await ask({ title: "It isn't deleted", text: fault, yes: "OK" });
  };
  return (
    <Card
      title="Pay Periods"
      actions={
        <>
          {picked.length > 0 && (
            <Button kind="danger" {...allowed} busy={many.isSaving} onPress={() => void eraseMany()}>
              Delete Selected
            </Button>
          )}
          <Button
            {...allowed}
            onPress={() => void open(<Manager key="many" all={all} prefs={lists.Prefs} onClose={close} />)}
          >
            Generate Many
          </Button>
          <Button icon="add" {...allowed} onPress={() => edit()}>
            Add One
          </Button>
        </>
      }
    >
      <CheckField label="Show those older than 6 months" checked={withOld} onChange={setOld} />
      <EditList<PayPeriod>
        label="Pay periods"
        rows={shown}
        rowKey={({ PayPeriodNum }) => PayPeriodNum}
        nameOf={textOf}
        nameAt={1}
        onOpen={edit}
        columns={[
          {
            id: "pick",
            head: "Select",
            width: "4.5rem",
            kind: "show",
            show: (row) => (
              <CheckField
                label={`Select ${textOf(row)}`}
                labelHidden
                checked={chosen.has(row.PayPeriodNum)}
                onChange={(is) => {
                  const next = new Set(chosen);
                  if (is) next.add(row.PayPeriodNum);
                  else next.delete(row.PayPeriodNum);
                  setChosen(next);
                }}
              />
            ),
          },
          { id: "start", head: "Start Date", kind: "show", show: ({ DateStart }) => shortDate(DateStart) },
          { id: "stop", head: "End Date", kind: "show", show: ({ DateStop }) => shortDate(DateStop) },
          { id: "pay", head: "Paycheck Date", kind: "show", show: ({ DatePaycheck }) => shortDate(DatePaycheck) },
          {
            id: "now",
            head: "Now",
            width: "5rem",
            kind: "show",
            isExtra: true,
            show: ({ DateStart, DateStop }) =>
              (DateStart ?? "9") <= today && (DateStop ?? "") >= today && <Mark>Now</Mark>,
          },
        ]}
        menu={(row) => [
          { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
          { text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(row) },
        ]}
      />
      {shown.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
    </Card>
  );
}

function PeriodFields({
  draft,
  readOnly = false,
  onChange,
}: {
  draft: Period;
  readOnly?: boolean;
  onChange: (change: Partial<Period>) => void;
}) {
  return (
    <Fields>
      <DateField
        label="Start Date"
        value={draft.DateStart}
        readOnly={readOnly}
        onChange={ifRead((DateStart) => onChange({ DateStart }))}
      />
      <DateField
        label="End Date"
        value={draft.DateStop}
        readOnly={readOnly}
        onChange={ifRead((DateStop) => onChange({ DateStop }))}
      />
      <DateField
        label="Paycheck Date"
        value={draft.DatePaycheck}
        readOnly={readOnly}
        onChange={ifRead((DatePaycheck) => onChange({ DatePaycheck }))}
      />
    </Fields>
  );
}

function PeriodPanel({
  row,
  all,
  readOnly,
  onClose,
}: {
  row: PayPeriod | undefined;
  all: readonly PayPeriod[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const today = useToday();
  const { save, isSaving } = useTable<"PayPeriodNum", PayPeriod>(periods);
  const { DateStart, DateStop, DatePaycheck } = row ?? nextPeriod(all, today);
  return (
    <RecordPanel<Period>
      title={row ? "Edit Pay Period" : "Add Pay Period"}
      first={{ DateStart, DateStop, DatePaycheck }}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={(draft) =>
        periodFault(
          draft,
          all.filter((one) => one !== row && one.PayPeriodNum !== row?.PayPeriodNum),
        )
      }
      onSave={(draft) => save(row, draft)}
      onClose={onClose}
      fields={() => [
        {
          kind: "own",
          label: "Dates",
          show: (draft, set) => <PeriodFields draft={draft} readOnly={readOnly} onChange={set} />,
        },
      ]}
    />
  );
}

const noDay = "None";
const weekdays = [noDay, "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Generate Many: first one sees them, and can still change each. */
function Manager({ all, prefs, onClose }: { all: readonly PayPeriod[]; prefs: Given["Prefs"]; onClose: () => void }) {
  const today = useToday();
  const again = useListsAgain();
  const { save, isSaving } = useSave("createPayPeriods");
  const usual = intervals[Number(prefOf(prefs, "PayPeriodIntervalSetting")) || 0] ?? intervals[0];
  const last = inOrder(all).at(-1)?.DateStop;
  const [making, setMaking] = useState<Making>({
    start: last ? addDays(last, 1) : today,
    interval: usual?.value ?? "Weekly",
    count: usual?.count ?? "52",
    payDay: usual?.value === "SemiMonthly" ? 0 : Number(prefOf(prefs, "PayPeriodPayDay")) || 0,
    daysAfter: prefOf(prefs, "PayPeriodPayAfterNumberOfDays") || "0",
    withoutWeekends: prefOf(prefs, "PayPeriodPayDateExcludesWeekends") === "1",
    isBefore: prefOf(prefs, "PayPeriodPayDateBeforeWeekend") === "1",
    first: "1",
    second: "16",
    isLast: false,
    isPayDate: false,
  });
  const [made, setMade] = useState<readonly Period[]>([]);
  const [opened, setOpened] = useState<number | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const set = (change: Partial<Making>) => {
    setMaking({ ...making, ...change });
    // They would be those of other choices.
    setMade([]);
    setOpened(null);
    setFault(null);
  };
  const isTwice = making.interval === "SemiMonthly";
  const generate = () => {
    const wrong = makingFault(making);
    setFault(wrong);
    if (!wrong) setMade(make(making));
  };
  const store = async (): Promise<boolean> => {
    const wrong = makingFault(making) ?? madeFault(made, all);
    setFault(wrong);
    if (wrong) return false;
    const sent = await save({
      Body: {
        Items: made.map(({ DateStart, DateStop, DatePaycheck }) => ({ DateStart, DateStop, DatePaycheck })),
        Settings: {
          PayPeriodIntervalSetting: making.interval,
          PayPeriodPayDay: isTwice ? 0 : making.payDay,
          PayPeriodPayAfterNumberOfDays: Number(making.daysAfter) || 0,
          PayPeriodPayDateExcludesWeekends: making.withoutWeekends,
          ...(making.withoutWeekends && { PayPeriodPayDateBeforeWeekend: making.isBefore }),
        },
      },
    });
    again("PayPeriods", "Prefs");
    if (!sent.ok) {
      setFault(faultText(sent.error));
      return false;
    }
    onClose();
    return true;
  };
  const now = opened === null ? undefined : made[opened];
  return (
    <Panel
      title="Pay Period Manager"
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onSave={store}
      isSaving={isSaving}
      isUnsaved={made.length > 0}
      onClose={onClose}
    >
      <Fields>
        <DateField label="Start Date" value={making.start} onChange={ifRead((start) => set({ start }))} />
        <ChoiceField
          label="Interval"
          value={making.interval}
          choices={intervals}
          onChange={(interval: Interval) =>
            set({
              interval,
              count: intervals.find(({ value }) => value === interval)?.count ?? "",
              ...(interval === "SemiMonthly" && { payDay: 0 }),
            })
          }
        />
        <TextField
          label="Pay Periods to Generate"
          letters={5}
          inputMode="numeric"
          value={making.count}
          onChange={(count) => set({ count })}
        />
      </Fields>
      {isTwice && (
        <>
          <Fields>
            <TextField
              label="Period 1 Day"
              letters={5}
              inputMode="numeric"
              value={making.first}
              onChange={(first) => set({ first })}
            />
            <TextField
              label="Period 2 Day"
              letters={5}
              inputMode="numeric"
              value={making.isLast ? "" : making.second}
              readOnly={making.isLast}
              onChange={(second) => set({ second })}
            />
            <ChoiceField
              label="These days are"
              value={making.isPayDate ? 1 : 0}
              choices={[
                { value: 0, text: "End Date" },
                { value: 1, text: "Pay Date" },
              ]}
              onChange={(next) => set({ isPayDate: next === 1 })}
            />
          </Fields>
          <SwitchField
            label="Period 2 ends with the last day of the month"
            checked={making.isLast}
            onChange={(isLast) => set({ isLast })}
          />
        </>
      )}
      <h3>Pay Day</h3>
      <Fields>
        {!isTwice && (
          <ChoiceField
            label="Day of Week"
            value={making.payDay}
            choices={weekdays.map((text, value) => ({ value, text }))}
            onChange={(payDay) => set({ payDay, ...(payDay > 0 && { daysAfter: "0", withoutWeekends: false }) })}
          />
        )}
        {(isTwice || making.payDay === 0) && (
          <TextField
            label="Days After Pay Period"
            letters={5}
            inputMode="numeric"
            value={making.daysAfter}
            onChange={(daysAfter) => set({ daysAfter })}
          />
        )}
        {making.withoutWeekends && (
          <ChoiceField
            label="On a weekend"
            value={making.isBefore ? 1 : 0}
            choices={[
              { value: 1, text: "Pay Before Weekend" },
              { value: 0, text: "Pay After Weekend" },
            ]}
            onChange={(next) => set({ isBefore: next === 1 })}
          />
        )}
      </Fields>
      {(isTwice || making.payDay === 0) && (
        <SwitchField
          label="Exclude Weekends"
          checked={making.withoutWeekends}
          onChange={(withoutWeekends) => set({ withoutWeekends })}
        />
      )}
      <div className={styles.line}>
        <Button onPress={generate}>Generate</Button>
      </div>
      {now && opened !== null && (
        <section aria-label={`Change ${textOf(now)}`}>
          <PeriodFields
            key={opened}
            draft={now}
            onChange={(change) => setMade(made.with(opened, { ...now, ...change }))}
          />
          <Button onPress={() => setOpened(null)}>Done</Button>
        </section>
      )}
      {made.length > 0 && (
        <EditList
          label="Generated"
          rows={made.map((one, at) => ({ ...one, at }))}
          rowKey={({ at }) => at}
          nameOf={textOf}
          now={opened}
          onOpen={({ at }) => setOpened(at)}
          columns={[
            { id: "start", head: "Start Date", kind: "show", show: ({ DateStart }) => shortDate(DateStart) },
            { id: "stop", head: "End Date", kind: "show", show: ({ DateStop }) => shortDate(DateStop) },
            { id: "pay", head: "Paycheck Date", kind: "show", show: ({ DatePaycheck }) => shortDate(DatePaycheck) },
          ]}
          menu={({ at }) => [
            { text: "Edit", onSelect: () => setOpened(at) },
            {
              text: "Leave it out",
              onSelect: () => {
                setMade(made.toSpliced(at, 1));
                setOpened(null);
              },
            },
          ]}
        />
      )}
    </Panel>
  );
}

const clock = (text: string | undefined) => {
  const minutes = minutesIn(text);
  return minutes === null ? "" : timeText(minutes);
};

function Rules({ lists }: { lists: Given }) {
  const { TimeCardRules, Employees } = lists;
  const clinic = useClinicHere();
  const allowed = useAllowed();
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const { remove } = useTable<"TimeCardRuleNum", Rule>(rules);
  const many = useSave("deleteTimeCardRules");
  const again = useListsAgain();
  const said = useSaid();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const readOnly = Boolean(allowed.needs || allowed.why);
  const employee = (key: number | null) => Employees.find(({ EmployeeNum }) => EmployeeNum === key);
  const nameOf = (key: number | null) => {
    if (!key) return "All Employees";
    const one = employee(key);
    return one ? `${one.FName} ${one.LName}`.trim() : "(deleted employee)";
  };
  const order = (one: Rule) =>
    `${one.IsOvertimeExempt ? 1 : 0}${one.EmployeeNum ? 1 : 0}${employee(one.EmployeeNum)?.LName ?? ""}`;
  const rows = TimeCardRules.toSorted((one, other) => order(one).localeCompare(order(other), "en-US"));
  const odd = rulesAtOdds(TimeCardRules, nameOf);
  const picked = rows.filter(({ TimeCardRuleNum }) => chosen.has(TimeCardRuleNum));
  const isNarrowed = prefOf(lists.Prefs, "EasyNoClinics") === "0" && clinic !== undefined;
  const isOffered = (one: Given["Employees"][number]) =>
    !one.IsHidden && (!isNarrowed || worksIn(one.EmployeeNum, clinic, lists.Userods, lists.UserClinics));
  const edit = (row?: Rule) =>
    void open(
      <RulePanel
        key={row?.TimeCardRuleNum ?? 0}
        row={row}
        // The rule's own one is always among them: Save would make it everybody's otherwise.
        employees={Employees.filter((one) => isOffered(one) || one.EmployeeNum === row?.EmployeeNum)}
        isNarrowed={isNarrowed}
        nameOf={nameOf}
        readOnly={readOnly}
        onClose={close}
      />,
    );
  const eraseMany = async () => {
    const text = picked.map(({ EmployeeNum }) => nameOf(EmployeeNum)).join("; ");
    if (!(await ask({ title: "Delete all selected rules?", text, yes: "Delete", isDanger: true }))) return;
    const sent = await many.save({ Body: { TimeCardRuleNums: picked.map(({ TimeCardRuleNum }) => TimeCardRuleNum) } });
    again("TimeCardRules");
    if (said(sent, "The rules are deleted.")) setChosen(new Set());
  };
  const erase = async (row: Rule) => {
    const title = "Delete this time card rule?";
    if (!(await ask({ title, text: nameOf(row.EmployeeNum), yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    if (fault) await ask({ title: "It isn't deleted", text: fault, yes: "OK" });
  };
  const text = (id: string, head: string, show: (row: Rule) => string, isExtra = false): EditColumn<Rule> => ({
    id,
    head,
    kind: "show",
    show,
    ...(isExtra && { isExtra }),
  });
  return (
    <Card
      title="Rules"
      actions={
        <>
          {picked.length > 0 && (
            <Button kind="danger" {...allowed} busy={many.isSaving} onPress={() => void eraseMany()}>
              Delete Selected
            </Button>
          )}
          <Button icon="add" {...allowed} onPress={() => edit()}>
            Add
          </Button>
        </>
      }
    >
      {odd.length > 0 && (
        <Bar kind="warning">
          {`Both a time of day rule and an over hours per day rule found for ${odd.join(", ")}. Only one or the other is allowed.`}
        </Bar>
      )}
      <EditList<Rule>
        label="Rules"
        rows={rows}
        rowKey={({ TimeCardRuleNum }) => TimeCardRuleNum}
        nameOf={({ EmployeeNum }) => nameOf(EmployeeNum)}
        nameAt={1}
        onOpen={edit}
        columns={[
          {
            id: "pick",
            head: "Select",
            width: "4.5rem",
            kind: "show",
            show: ({ TimeCardRuleNum, EmployeeNum }) => (
              <CheckField
                label={`Select the rule of ${nameOf(EmployeeNum)}`}
                labelHidden
                checked={chosen.has(TimeCardRuleNum)}
                onChange={(is) => {
                  const next = new Set(chosen);
                  if (is) next.add(TimeCardRuleNum);
                  else next.delete(TimeCardRuleNum);
                  setChosen(next);
                }}
              />
            ),
          },
          text("who", "Employee", ({ EmployeeNum }) => nameOf(EmployeeNum)),
          text("hours", "OT after x Hours", ({ OverHoursPerDay }) => hoursText(minutesIn(OverHoursPerDay))),
          text("before", "Rate 2 before", ({ BeforeTimeOfDay }) => clock(BeforeTimeOfDay), true),
          text("after", "Rate 2 after", ({ AfterTimeOfDay }) => clock(AfterTimeOfDay), true),
          text("clock", "Min Clock In Time", ({ MinClockInTime }) => clock(MinClockInTime), true),
          text("exempt", "OT Exempt", ({ IsOvertimeExempt }) => (IsOvertimeExempt ? "Yes" : ""), true),
          text("rate3", "Rate 3", ({ HasWeekendRate3 }) => (HasWeekendRate3 ? "Weekends" : ""), true),
        ]}
        menu={(row) => [
          { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
          { text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(row) },
        ]}
      />
      {rows.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
    </Card>
  );
}

function RulePanel({
  row,
  employees,
  isNarrowed,
  nameOf,
  readOnly,
  onClose,
}: {
  row: Rule | undefined;
  employees: Given["Employees"];
  /** To those of the clinic one works in. */
  isNarrowed: boolean;
  nameOf: (key: number | null) => string;
  readOnly: boolean;
  onClose: () => void;
}) {
  const again = useListsAgain();
  const { save, isSaving } = useTable<"TimeCardRuleNum", Rule>(rules);
  const many = useSave("createTimeCardRules");
  const ofClinic = "Those of the clinic that you work in.";
  const choices = employees
    .map(({ EmployeeNum, IsHidden }) => ({
      value: EmployeeNum,
      text: `${nameOf(EmployeeNum)}${IsHidden ? " (hidden)" : ""}`,
    }))
    .toSorted((one, other) => one.text.localeCompare(other.text, "en-US"));
  const store = async (draft: RuleDraft): Promise<string | null> => {
    const { employees: EmployeeNums, hours, before, after, clockIn, IsOvertimeExempt, HasWeekendRate3 } = draft;
    const Rule = {
      OverHoursPerDay: hmsOf(hoursIn(hours).value),
      BeforeTimeOfDay: hmsOf(before),
      AfterTimeOfDay: hmsOf(after),
      MinClockInTime: hmsOf(clockIn),
      IsOvertimeExempt,
      HasWeekendRate3,
    };
    if (row) {
      const EmployeeNum = EmployeeNums[0] ?? null;
      // One who is hidden or gone stays when nobody else was chosen.
      return save(row, { ...Rule, ...(EmployeeNum !== (row.EmployeeNum || null) && { EmployeeNum }) });
    }
    const sent = await many.save({ Body: { EmployeeNums: [...EmployeeNums], Rule } });
    again("TimeCardRules");
    return sent.ok ? null : faultText(sent.error);
  };
  return (
    <RecordPanel<RuleDraft>
      title={row ? "Edit Time Card Rule" : "Add Time Card Rule"}
      first={{
        employees: row?.EmployeeNum ? [row.EmployeeNum] : [],
        hours: hoursText(minutesIn(row?.OverHoursPerDay)),
        before: minutesIn(row?.BeforeTimeOfDay),
        after: minutesIn(row?.AfterTimeOfDay),
        clockIn: minutesIn(row?.MinClockInTime),
        IsOvertimeExempt: row?.IsOvertimeExempt ?? false,
        HasWeekendRate3: row?.HasWeekendRate3 ?? false,
      }}
      readOnly={readOnly}
      isSaving={isSaving || many.isSaving}
      faultOf={ruleFault}
      onSave={store}
      onClose={onClose}
      fields={() => [
        {
          kind: "own",
          label: "Employee",
          show: ({ employees: chosen }, set) =>
            row ? (
              <PickField
                label="Employee"
                value={chosen[0] ?? null}
                canBeNone
                none="All Employees"
                readOnly={readOnly}
                {...(isNarrowed && { hint: ofClinic })}
                choices={
                  row.EmployeeNum && !choices.some(({ value }) => value === row.EmployeeNum)
                    ? [...choices, { value: row.EmployeeNum, text: nameOf(row.EmployeeNum) }]
                    : choices
                }
                onChange={(next) => set({ employees: next ? [next] : [] })}
              />
            ) : (
              <PickManyField
                label="Employees"
                hint={`Each gets a rule of their own.${isNarrowed ? ` ${ofClinic}` : ""}`}
                things="employees"
                none="All Employees"
                values={new Set(chosen)}
                choices={choices}
                onChange={(next) => set({ employees: [...next] })}
              />
            ),
        },
        {
          kind: "own",
          label: "Hours",
          show: ({ hours, before, after, clockIn }, set) => (
            <div className={styles.stack}>
              <Fields>
                <TextField
                  label="Overtime if over Hours Per Day"
                  hint="8:00 or 8.5. Not together with Rate 2"
                  letters={7}
                  value={hours}
                  readOnly={readOnly}
                  onChange={(next) => set({ hours: next, ...(next && { before: null, after: null }) })}
                />
                <TimeField
                  label="Earliest Clock in Time"
                  value={clockIn}
                  readOnly={readOnly}
                  onChange={ifRead((next) => set({ clockIn: next }))}
                />
                <TimeField
                  label="Rate 2 before"
                  value={before}
                  readOnly={readOnly}
                  onChange={ifRead((next) => set({ before: next, ...(next !== null && { hours: "" }) }))}
                />
                <TimeField
                  label="Rate 2 after"
                  value={after}
                  readOnly={readOnly}
                  onChange={ifRead((next) => set({ after: next, ...(next !== null && { hours: "" }) }))}
                />
              </Fields>
              {!readOnly && (
                <div className={styles.line}>
                  <Button onPress={() => set({ before: 6 * 60, hours: "" })}>Before 6 AM</Button>
                  <Button onPress={() => set({ after: 17 * 60, hours: "" })}>After 5 PM</Button>
                </div>
              )}
            </div>
          ),
        },
        { kind: "switch", name: "IsOvertimeExempt", label: "Is Overtime Exempt" },
        { kind: "switch", name: "HasWeekendRate3", label: "Use Rate 3 for Weekend Hours" },
      ]}
    />
  );
}
