// SPDX-License-Identifier: AGPL-3.0-or-later
// Employers (FormEmployers.cs, FrmEmployerEdit.xaml.cs): names of patients and of insurance plans. Several are combined into one.
import { useState } from "react";
import { type ListRows, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useChoose } from "../../../ui/Dialog";
import { MarkedBar } from "../../../ui/MarkedBar";
import { faultText, useListsAgain } from "../asking";
import { type Table, useTable } from "../table";
import styles from "./Lists.module.css";
import { Rows } from "./Rows";
import { inOrder } from "./rules";

type Employer = ListRows["Employers"];
const table: Table<"EmployerNum"> = {
  lists: ["Employers"],
  key: "EmployerNum",
  get: "getEmployer",
  create: "createEmployer",
  update: "updateEmployer",
  remove: "deleteEmployer",
};
const faultOf = ({ EmpName }: { EmpName: string }) => (EmpName.trim() ? null : "Please enter an employer name.");

export function Employers() {
  const { lists, error, refetch } = useLists("Employers");
  const { save, remove, isSaving } = useTable<"EmployerNum", Employer>(table);
  const combine = useSave("combineEmployers");
  const again = useListsAgain();
  const choose = useChoose();
  const tell = useTell();
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const rows = lists && inOrder(lists.Employers, ({ EmpName }) => [EmpName]);
  const some = (rows ?? []).filter(({ EmployerNum }) => marked.has(EmployerNum));
  const mark = (key: number) => {
    const next = new Set(marked);
    if (!next.delete(key)) next.add(key);
    setMarked(next);
  };
  const join = async () => {
    const chosen = await choose({
      title: "Combine all these employers into a single employer?",
      text: "This will affect all patients using these employers, and it can't be undone. Which name stays?",
      choices: some.map(({ EmployerNum, EmpName }) => ({ value: String(EmployerNum), label: EmpName })),
    });
    const first = some.find(({ EmployerNum }) => String(EmployerNum) === chosen);
    if (!first) return;
    const others = some.filter((one) => one !== first);
    const saved = await combine.save({ Body: { EmployerNums: [first, ...others].map((one) => one.EmployerNum) } });
    tell(
      saved.ok
        ? { kind: "done", text: `They are one employer now: ${first.EmpName}.` }
        : { kind: "danger", text: faultText(saved.error) },
    );
    again("Employers");
    if (saved.ok) setMarked(new Set());
  };
  return (
    <>
      <Rows
        title="Employers"
        one="employer"
        rows={rows}
        error={error}
        onRetry={refetch}
        rowKey={(row) => row.EmployerNum}
        nameOf={(row) => row.EmpName}
        wordsOf={(row) => [row.EmpName]}
        nameAt={1}
        isInPlace
        columns={[
          {
            id: "mark",
            head: "Select",
            width: "4rem",
            kind: "show",
            show: (row) => (
              <input
                type="checkbox"
                className={styles.tick}
                aria-label={`Select ${row.EmpName}`}
                checked={marked.has(row.EmployerNum)}
                onChange={() => mark(row.EmployerNum)}
              />
            ),
          },
          {
            id: "name",
            head: "Name",
            kind: "text",
            text: (row) => row.EmpName,
            onSave: async (row, EmpName) => faultOf({ EmpName }) ?? (await save(row, { EmpName })),
          },
        ]}
        form={{
          first: () => ({ EmpName: "" }),
          fields: () => () => [{ kind: "text", name: "EmpName", label: "Employer", required: true }],
          faultOf,
          save,
          isSaving,
        }}
        remove={remove}
        removeText="Not while a patient or an insurance plan has it: combine it with another one instead."
      />
      {some.length > 0 && (
        <MarkedBar count={some.length} onClear={() => setMarked(new Set())}>
          <Button
            kind="primary"
            busy={combine.isSaving}
            {...(some.length < 2 && { why: "Select two or more." })}
            onPress={() => void join()}
          >
            Combine
          </Button>
        </MarkedBar>
      )}
    </>
  );
}
