// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Procs (FormTreatPlanAddProcs of the Windows app): codes and quick buttons become rows, each with its teeth and surfaces, and all of them go
// onto the active plan at once.
import { useEffect, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { ChoiceField, TextField } from "../../ui/Field";
import { FindField } from "../../ui/FindField";
import { Panel } from "../../ui/Panel";
import styles from "./AddProcs.module.css";
import { type AddRow, areaName, findCodes, picksOf, readRow, takesPlace, takesTeeth } from "./adding";
import { noPriority } from "./groups";
import type { Code, Lists } from "./lists";
import { Trouble } from "./Read";
import type { NotDone } from "./sending";
import { useAdding } from "./useAdding";

const title = "Add Procs";
const nameOf = (code: Code) => code.LaymanTerm || code.Descript;
const counted = (count: number, what: string) => `${count} ${what}${count === 1 ? "" : "s"}`;

export function AddProcsPanel({
  PatNum,
  plan,
  lists,
  onClose,
}: {
  PatNum: number;
  /** The active one. Without any the API makes it. */
  plan: { TreatPlanNum: number; Heading: string } | null;
  lists: Lists;
  onClose: () => void;
}) {
  const quicks = useApi("listProcButtonQuicks", {});
  const { add, isAdding } = useAdding(PatNum, lists);
  const [rows, setRows] = useState<readonly AddRow[]>([]);
  const [Priority, setPriority] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  /** What the API said of a row. It goes as soon as the row is changed. */
  const [refused, setRefused] = useState<ReadonlyMap<number, string>>(new Map());
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const next = useRef(1);
  const table = useRef<HTMLTableElement>(null);
  useUnsaved(rows.length > 0);
  // One types the tooth at once. Where the code takes none, one goes on choosing.
  const last = rows.at(-1)?.key;
  useEffect(() => {
    if (last !== undefined) table.current?.querySelector<HTMLInputElement>("tbody tr:last-child input")?.focus();
  }, [last]);

  const addRow = (code: Code, quick: number | null = null, place = "") => {
    const key = next.current++;
    setRows((all) => [...all, { key, code, quick, teeth: "", place }]);
  };
  const change = (key: number, more: Partial<Pick<AddRow, "teeth" | "place">>) => {
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...more } : row)));
    setRefused((all) => new Map([...all].filter(([one]) => one !== key)));
  };
  const read = rows.map((row) => [row, readRow(row, lists.numbering)] as const);
  const open = read.filter(([, { picks }]) => picks.length === 0).length;
  const procedures = read.reduce((sum, [, { count }]) => sum + count, 0);
  const says =
    rows.length === 0
      ? "Choose a code or a quick button."
      : [
          `${counted(rows.length, "row")}, ${counted(procedures, "procedure")}.`,
          open > 0 && `${open === 1 ? "One row still needs" : `${open} rows still need`} something.`,
        ]
          .filter(Boolean)
          .join(" ");

  const save = async () => {
    const { picks, of } = picksOf(read);
    if (open > 0 || picks.length === 0) return;
    const done = await add(picks, of, { Priority, TreatPlanNum: plan?.TreatPlanNum ?? null });
    if (done === null) return;
    if (done.is === "added") return onClose();
    setRefused(done.rows);
    setTrouble(done.trouble);
  };

  const found = findCodes(lists.codes, typed);
  const buttons = (quicks.data?.data.Items ?? []).toSorted(
    (one, other) => (one.YPos ?? 0) - (other.YPos ?? 0) || (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0),
  );
  const unread = quicks.error && !quicks.data ? troubleOf(quicks.error) : null;
  return (
    <Panel
      title={title}
      isWide
      about={
        plan ? (
          <>
            To the plan <strong>{plan.Heading}</strong>
          </>
        ) : (
          "The patient has no active plan yet. It is made with these procedures."
        )
      }
      isUnsaved={rows.length > 0}
      onClose={onClose}
      message={trouble ? <Trouble of={trouble} /> : undefined}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isAdding}
            why={rows.length === 0 || open > 0 ? says : undefined}
            onPress={() => void save()}
          >
            Add to Plan
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <span className={styles.says} role="status">
            {says}
          </span>
        </>
      }
    >
      <div className={styles.whole}>
        <div className={styles.top}>
          <FindField<number>
            label="Code"
            value={null}
            text=""
            none="Code or name"
            found={found.map((code) => ({ value: code.CodeNum, text: code.ProcCode, about: nameOf(code) }))}
            search={{
              onType: setTyped,
              isCurrent: true,
              says: typed ? `${found.length} found` : "Type a code, or words of its name.",
            }}
            onChange={(number) => {
              const code = number === null ? undefined : lists.code(number);
              if (code) addRow(code);
            }}
          />
          <ChoiceField
            label="Priority"
            value={Priority ?? 0}
            choices={[
              { value: 0, text: noPriority },
              ...[...lists.priorities.values()]
                .filter((one) => !one.isHidden)
                .map((one) => ({ value: one.DefNum, text: one.name })),
            ]}
            onChange={(number) => setPriority(number || null)}
          />
        </div>
        <div className={styles.parts}>
          <section aria-label="Quick Buttons" className={styles.quick}>
            <strong>Quick Buttons</strong>
            {unread && <p>{`${unread.title}. ${unread.text}`}</p>}
            {buttons.map((one) => {
              const code = one.IsLabel ? undefined : lists.codes.find(({ ProcCode }) => ProcCode === one.CodeValue);
              if (!code) return one.IsLabel ? <p key={one.ProcButtonQuickNum}>{one.Description}</p> : null;
              return (
                <Button
                  key={one.ProcButtonQuickNum}
                  kind="subtle"
                  onPress={() => addRow(code, one.ProcButtonQuickNum ?? null, takesPlace(code) ? (one.Surf ?? "") : "")}
                >
                  <span className={styles.named}>
                    <span>{one.Description}</span>
                    <small>{code.ProcCode}</small>
                  </span>
                </Button>
              );
            })}
          </section>
          <div className={styles.rows}>
            {rows.length === 0 ? (
              <p className={styles.says}>What you choose stands here, with its teeth and surfaces.</p>
            ) : (
              <table ref={table}>
                <thead>
                  <tr>
                    {["Code", "Description", "Area", "Tooth", "Surf/Area", "Notice"].map((head) => (
                      <th key={head} scope="col">
                        {head}
                      </th>
                    ))}
                    <th scope="col">
                      <span className="only-read">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {read.map(([row, { count, missing, faults }], at) => {
                    const { key, code } = row;
                    const bad = refused.get(key) ?? faults.teeth ?? faults.place;
                    const of = `${code.ProcCode}, row ${at + 1}`;
                    return (
                      <tr key={key}>
                        <td>{code.ProcCode}</td>
                        <td>{nameOf(code)}</td>
                        <td>{areaName(code)}</td>
                        <td>
                          {takesTeeth(code) && (
                            <TextField
                              label={`Tooth of ${of}`}
                              labelHidden
                              letters={6}
                              value={row.teeth}
                              onChange={(teeth) => change(key, { teeth })}
                            />
                          )}
                        </td>
                        <td>
                          {takesPlace(code) && (
                            <TextField
                              label={`${areaName(code)} of ${of}`}
                              labelHidden
                              letters={6}
                              value={row.place}
                              onChange={(place) => change(key, { place })}
                            />
                          )}
                        </td>
                        <td className={bad ? styles.bad : missing ? styles.missing : styles.says}>
                          {bad ?? missing ?? (count === 1 ? "Ready" : counted(count, "procedure"))}
                        </td>
                        <td>
                          <Button
                            kind="subtle"
                            icon="close"
                            iconOnly
                            onPress={() => setRows((all) => all.filter((one) => one.key !== key))}
                          >
                            {`Remove ${of}`}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p className={styles.says}>
              Tooth: one tooth, a list (3,5) or a range (3-5). Surf/Area: surfaces (MOD), or a quadrant (UR, UL, LR,
              LL).
            </p>
          </div>
        </div>
      </div>
    </Panel>
  );
}
