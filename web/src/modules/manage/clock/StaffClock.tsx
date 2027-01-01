// SPDX-License-Identifier: AGPL-3.0-or-later
// The time clock of all employees: who is where, and the clock of the marked one (ControlManage: groupBox1).
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { isPrefOn } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import type { MenuEntries } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { Clock } from "./Clock";
import styles from "./StaffClock.module.css";
import { statusText } from "./standing";
import { type Employee, employeeName, fits, placesOf, shownEmployees, supervisorsOf, useClockPractice } from "./who";

const keyOf = (one: Employee) => one.EmployeeNum;
const kindOf = (status: string) => (status === "Working" ? "good" : status === "Break" ? "attention" : "plain");

export function StaffClock() {
  const router = useRouter();
  const { practice, error, retry } = useClockPractice();
  const { missing } = useRights();
  const trouble = error ? troubleOf(error) : null;
  return (
    <Card
      title="Time Clock"
      icon="clock"
      actions={
        <Button {...missing("TimecardsEditAll")} onPress={() => router.history.push("/time-cards")}>
          Manage Time Cards
        </Button>
      }
    >
      {practice && <Staff {...practice} />}
      {!practice && !trouble && <Loading />}
      {trouble && (
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      )}
    </Card>
  );
}

function Staff({ lists, me }: NonNullable<ReturnType<typeof useClockPractice>["practice"]>) {
  const router = useRouter();
  const [address, setAddress] = useAddress();
  const own = me.User?.EmployeeNum ?? null;
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<number | null>(own);
  const { Employees, Prefs, Clinics } = lists;
  const hasBreaks = isPrefOn(Prefs, "ClockEventAllowBreak");
  const places = placesOf(me.Clinics, Clinics);
  const clinic = address.clinic !== undefined && places.length > 0 ? Number(address.clinic) : null;
  // Who belongs to a clinic, or to none, the API knows.
  const there = useApi("listClockStates", { Query: { ClinicNum: clinic ?? 0 } }, { isOn: clinic !== null });
  const all = useMemo(() => {
    const numbers = clinic === null ? null : new Set(there.data?.data.Items.map((one) => one.EmployeeNum));
    return shownEmployees(Employees).filter((one) => !numbers || numbers.has(one.EmployeeNum));
  }, [Employees, clinic, there.data]);
  const supervisors = supervisorsOf(all, Employees);
  const reports = Number(address.reports) || null;
  // Somebody who is no longer offered counts as All.
  const supervisor = supervisors.some((one) => one.EmployeeNum === reports) ? reports : null;
  const rows = useMemo(() => all.filter((one) => fits(one, typed, supervisor)), [all, typed, supervisor]);
  const current = rows.find((one) => one.EmployeeNum === chosen);

  const columns = useMemo<readonly Column<Employee>[]>(() => {
    const status = (one: Employee) => statusText(one.ClockStatus, hasBreaks);
    return [
      { id: "employee", head: "Employee", width: 150, grow: 3, text: employeeName },
      {
        id: "status",
        head: "Status",
        width: 120,
        grow: 2,
        text: status,
        show: (one) => one.ClockStatus && <Status kind={kindOf(one.ClockStatus)}>{status(one)}</Status>,
      },
    ];
  }, [hasBreaks]);
  const open = (one: Employee, more = "") => router.history.push(`/time-cards/${one.EmployeeNum}${more}`);
  const menu = ([one]: readonly Employee[]): MenuEntries =>
    one
      ? [
          { text: "View Time Card", icon: "clock", onSelect: () => open(one) },
          ...(hasBreaks ? [{ text: "View Breaks", onSelect: () => open(one, "?view=breaks") }] : []),
          { text: "View Schedule", onSelect: () => router.history.push("/appointments/schedules") },
        ]
      : [];
  const select = (selected: ReadonlySet<Key>) => setChosen((Number([...selected][0]) || null) as number | null);

  return (
    <div className={styles.parts}>
      <div className={styles.staff}>
        <div className={styles.filters}>
          <TextField label="Filter by Name" type="search" value={typed} onChange={setTyped} />
          {supervisors.length > 0 && (
            <PickField
              label="Reports To"
              none="All"
              canBeNone
              value={supervisor}
              choices={supervisors.map((one) => ({ value: one.EmployeeNum, text: employeeName(one) }))}
              onChange={(value) => setAddress({ reports: value ? String(value) : undefined }, { replace: true })}
            />
          )}
          {places.length > 0 && (
            <PickField
              label="Clinic"
              none="All"
              canBeNone
              value={clinic}
              choices={places}
              onChange={(value) =>
                setAddress({ clinic: value === null ? undefined : String(value) }, { replace: true })
              }
            />
          )}
        </div>
        <div className={styles.grid}>
          <Grid
            label="Employees"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            startsCompact
            selected={new Set(current ? [current.EmployeeNum] : [])}
            onSelect={select}
            onOpen={(one) => open(one)}
            menu={menu}
            empty="No employee fits."
          />
        </div>
      </div>
      <div className={styles.clock}>
        {current ? (
          <Clock
            key={current.EmployeeNum}
            EmployeeNum={current.EmployeeNum}
            name={employeeName(current)}
            Prefs={Prefs}
            isOwn={current.EmployeeNum === own}
            clinics={places}
            clinic={clinic ?? me.Clinics.DefaultClinicNum ?? undefined}
          />
        ) : (
          <p>Select an employee to clock in or out.</p>
        )}
      </div>
    </div>
  );
}
