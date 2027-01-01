// SPDX-License-Identifier: AGPL-3.0-or-later
// Employees (FormEmployeeSelect.cs, FormEmployeeEdit.cs): who works here, for the time clock, the schedules and the users.

import { useState } from "react";
import { useCallEntry } from "../../../app/call";
import { useApi } from "../../../app/data";
import { asCsv, keep } from "../../../app/exports";
import { defsOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Locked } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { ListPage } from "../ListPage";
import { changed, type Table, useTable } from "../table";
import styles from "./Lists.module.css";
import { Rows } from "./Rows";
import { deletedText, type Employee, type EmployeeSieve, everyone, inOrder, showsEmployee, titleOf } from "./rules";

const table: Table<"EmployeeNum"> = {
  lists: ["Employees"],
  key: "EmployeeNum",
  get: "getEmployee",
  create: "createEmployee",
  update: "updateEmployee",
  remove: "deleteEmployee",
};
const nameOf = (one: Employee) => `${one.FName} ${one.LName}`.trim();

export function Employees() {
  const { missing, isKnown } = useRights();
  const allowed = missing("Setup");
  // The window asks before it opens.
  if (isKnown && (allowed.needs || allowed.why))
    return (
      <ListPage title="Employees" where="Lists" isReady error={null} onRetry={() => undefined}>
        <Locked {...allowed} />
      </ListPage>
    );
  return <List />;
}

function List() {
  const { lists, error, refetch } = useLists("Defs");
  const answer = useApi("listEmployees", { Query: { Limit: 1000 } }, { old: { types: ["employee.*"] } });
  const { missing } = useRights();
  const { save, remove, isSaving } = useTable<"EmployeeNum", Employee>(table);
  const unused = useSave("deleteUnusedEmployees");
  const listsAgain = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const [sieve, setSieve] = useState(everyone);
  const titles = defsOf(lists?.Defs ?? [], "EmployeeTitles", { withHidden: true });
  const all = (answer.data?.data.Items ?? []) as readonly Employee[];
  const shown = inOrder(
    all.filter((one) => showsEmployee(one, sieve)),
    (one) => [one.IsHidden ? "1" : "0", one.FName, one.LName],
  );
  const chief = (one: Employee) => all.find(({ EmployeeNum }) => EmployeeNum === one.ReportsTo);
  const again = (fault: string | null) => {
    void answer.refetch();
    return fault;
  };
  const deleteAll = async () => {
    const text = `Of the ${shown.length} employees in this list, those without clock events, time adjustments and a user are deleted. Nothing else keeps them: their schedules are deleted too, and appointments with them as the assistant have none afterwards. It can't be undone. Continue?`;
    if (!(await ask({ title: "Delete all unused employees?", text, yes: "Delete all", isDanger: true }))) return;
    const saved = await unused.save({ Body: { EmployeeNums: shown.map(({ EmployeeNum }) => EmployeeNum) } });
    tell(
      saved.ok
        ? { kind: "done", text: deletedText(saved.data, all) }
        : { kind: "danger", text: faultText(saved.error) },
    );
    listsAgain("Employees");
    again(null);
  };
  const call = useCallEntry();
  const write = () => {
    const column = (head: string, text: (one: Employee) => string) => ({ id: head, head, width: 100, text });
    const columns = [
      column("FName", (one) => one.FName),
      column("LName", (one) => one.LName),
      column("MI", (one) => one.MiddleI),
      column("Title", (one) => titleOf(one.Title, titles)),
      column("Hid", (one) => (one.IsHidden ? "X" : "")),
      column("Reports To", (one) => chief(one)?.FName ?? ""),
      column("Wireless", (one) => one.WirelessPhone),
      column("Email Work", (one) => one.EmailWork),
      column("Email Personal", (one) => one.EmailPersonal),
      column("Furlo", (one) => (one.IsFurloughed ? "X" : "")),
    ];
    keep("Employees.csv", asCsv([{ title: "Employees", columns, lines: shown }]), "text/csv");
  };
  return (
    <Rows
      title="Employees"
      one="employee"
      rows={lists && answer.data ? shown : undefined}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={missing("Setup")}
      actions={
        <>
          <Button onPress={write}>Export List</Button>
          <MenuButton
            label="More for employees"
            entries={[
              {
                text: "Delete all unused employees",
                isDanger: true,
                ...missing("Setup"),
                onSelect: () => void deleteAll(),
              },
            ]}
          >
            More
          </MenuButton>
        </>
      }
      rowKey={(one) => one.EmployeeNum}
      nameOf={nameOf}
      menuOf={(one) => [call(one.WirelessPhone, nameOf(one))]}
      wordsOf={(one) => [one.LName, one.FName, one.EmailWork, one.EmailPersonal, one.WirelessPhone]}
      isQuiet={(one) => one.IsHidden}
      nameAt={1}
      columns={[
        { id: "first", head: "FName", kind: "show", show: (one) => one.FName },
        // One without a last name has to be opened too.
        { id: "last", head: "LName", kind: "show", show: (one) => one.LName || "(none)" },
        { id: "middle", head: "MI", kind: "show", isExtra: "wide", show: (one) => one.MiddleI },
        { id: "title", head: "Title", kind: "show", show: (one) => titleOf(one.Title, titles) },
        {
          id: "chief",
          head: "Reports To",
          kind: "show",
          isExtra: true,
          show: (one) => {
            const other = chief(one);
            return other ? nameOf(other) : "";
          },
        },
        {
          id: "phone",
          head: "Wireless",
          kind: "show",
          show: (one) => <span className={styles.phone}>{one.WirelessPhone}</span>,
        },
        { id: "mail", head: "Email Work", kind: "show", isExtra: "wide", show: (one) => one.EmailWork },
        {
          id: "marks",
          head: "Marks",
          kind: "show",
          show: (one) => (
            <span className={styles.marks}>
              {one.IsFurloughed && <Mark kind="attention">Furloughed</Mark>}
              {one.IsWorkingHome && <Mark>Working From Home</Mark>}
              {one.IsHidden && <Mark>Hidden</Mark>}
            </span>
          ),
        },
      ]}
      sieve={(Object.keys(everyone) as (keyof EmployeeSieve)[]).map((name) => (
        <CheckField
          key={name}
          label={name}
          checked={sieve[name]}
          onChange={(isOn) => setSieve({ ...sieve, [name]: isOn })}
        />
      ))}
      form={{
        first: (one) => ({
          LName: one?.LName ?? "",
          FName: one?.FName ?? "",
          MiddleI: one?.MiddleI ?? "",
          Title: one?.Title ?? null,
          ReportsTo: one?.ReportsTo ?? null,
          PayrollID: one?.PayrollID ?? "",
          PhoneExt: one?.PhoneExt ? String(one.PhoneExt) : "",
          WirelessPhone: one?.WirelessPhone ?? "",
          EmailWork: one?.EmailWork ?? "",
          EmailPersonal: one?.EmailPersonal ?? "",
          IsHidden: one?.IsHidden ?? false,
          IsFurloughed: one?.IsFurloughed ?? false,
          IsWorkingHome: one?.IsWorkingHome ?? false,
        }),
        fields: (one) => () => [
          { kind: "text", name: "LName", label: "Last Name" },
          { kind: "text", name: "FName", label: "First Name" },
          { kind: "text", name: "MiddleI", label: "MI" },
          {
            kind: "record",
            name: "Title",
            label: "Title",
            choices: titles
              .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === one?.Title)
              .map(({ DefNum }) => ({ value: DefNum, text: titleOf(DefNum, titles) })),
          },
          {
            kind: "record",
            name: "ReportsTo",
            label: "Reports to",
            choices: all
              .filter(({ IsHidden, EmployeeNum }) => !IsHidden || EmployeeNum === one?.ReportsTo)
              .map((other) => ({ value: other.EmployeeNum, text: nameOf(other) })),
          },
          { kind: "text", name: "PayrollID", label: "Payroll ID" },
          { kind: "text", name: "PhoneExt", label: "Phone Ext.", isNumber: true, maxLength: 9 },
          { kind: "text", name: "WirelessPhone", label: "Wireless Phone" },
          { kind: "text", name: "EmailWork", label: "Email Work" },
          { kind: "text", name: "EmailPersonal", label: "Email Personal" },
          { kind: "switch", name: "IsHidden", label: "Hidden" },
          { kind: "switch", name: "IsFurloughed", label: "Furloughed" },
          { kind: "switch", name: "IsWorkingHome", label: "Working From Home" },
        ],
        faultOf: ({ LName, FName, PhoneExt }) => {
          if (!LName.trim() && !FName.trim()) return "Must include either first name or last name";
          return /^\d*$/.test(PhoneExt.trim()) ? null : "Phone Ext. is a number.";
        },
        save: async (one, { PhoneExt, LName, FName, ...rest }) => {
          const draft = { ...rest, LName: LName.trim(), FName: FName.trim(), PhoneExt: Number(PhoneExt) };
          return again(await save(one, one ? changed(draft, one) : draft));
        },
        isSaving,
      }}
      remove={async (one) => again(await remove(one))}
      removeText="The employee's schedule goes too. Not while there are clock events, time adjustments or a user."
    />
  );
}
