// SPDX-License-Identifier: AGPL-3.0-or-later
// The codes for which this plan pays a cheaper one: a line for each, changed where it stands.
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import type { Substitution } from "./draft";
import styles from "./Plan.module.css";
import { changeSubst, conditions, isNeverAll, type SubstRow, substRows } from "./substitutions";
import type { PlanForm } from "./usePlan";

export function SubstCodesCard({ form, readOnly }: { form: PlanForm; readOnly: boolean }) {
  const { draft, change, lists } = form;
  const ask = useAsk();
  const codes = lists.ProcedureCodes;
  const links = draft.SubstitutionLinks;
  const rows = substRows(links, codes);
  const set = (SubstitutionLinks: readonly Substitution[]) => change((now) => ({ ...now, SubstitutionLinks }));
  const isOff = draft.Plan.CodeSubstNone;
  const deleteIt = async ({ code, at }: SubstRow) => {
    const isLast = links.filter((one) => one.CodeNum === code.CodeNum).length < 2;
    const text =
      isLast && code.SubstitutionCode
        ? "Deleting the insurance specific substitution code will default to the global substitution code for this procedure."
        : "It is gone for good once the plan is saved.";
    const title = `Delete the substitution code for ${code.ProcCode}?`;
    if (await ask({ title, text, yes: "Delete", isDanger: true })) set(links.filter((_, index) => index !== at));
  };
  return (
    <Card title="Subst Codes" icon="undo">
      <div className={styles.stack}>
        {isOff && <p className={styles.quiet}>This plan doesn't substitute codes, so none of these are used.</p>}
        {!isOff && !readOnly && isNeverAll(rows) && (
          <Bar
            kind="info"
            actions={
              <Button onPress={() => change((now) => ({ ...now, Plan: { ...now.Plan, CodeSubstNone: true } }))}>
                Don't Substitute Codes
              </Button>
            }
          >
            You have chosen to exclude all substitution codes. One option of the plan does the same.
          </Bar>
        )}
        {rows.length === 0 ? (
          <p className={styles.quiet}>No substitution codes.</p>
        ) : (
          <table className={styles.boxes}>
            <thead>
              <tr>
                <th scope="col">ProcCode</th>
                <th scope="col">SubstOnlyIf</th>
                <th scope="col">SubstCode</th>
                <th scope="col">InsOnly</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const { code, at, link } = row;
                const same = rows.filter((one) => one.code === code);
                const name = `${code.ProcCode}${same.length > 1 ? ` ${same.indexOf(row) + 1}` : ""}`;
                const other = codes.find((one) => one.ProcCode === link.SubstitutionCode);
                return (
                  // The same line while the practice's own becomes the plan's, so that the field stays.
                  <tr key={`${code.CodeNum} ${same.indexOf(row)}`} data-line={index}>
                    <th scope="row">
                      {code.ProcCode} <span className={styles.quiet}>{code.AbbrDesc}</span>
                    </th>
                    <td className={styles.broad}>
                      <ChoiceField
                        label={`${name}, only if`}
                        labelHidden
                        readOnly={readOnly}
                        value={link.SubstOnlyIf}
                        choices={conditions}
                        onChange={(SubstOnlyIf) => set(changeSubst(links, row, { SubstOnlyIf }))}
                      />
                    </td>
                    <td className={styles.broad}>
                      <TextField
                        label={`${name}, code instead`}
                        labelHidden
                        readOnly={readOnly}
                        maxLength={255}
                        value={link.SubstitutionCode}
                        hint={other?.AbbrDesc || (link.SubstitutionCode ? "No such code" : undefined)}
                        onChange={(SubstitutionCode) => set(changeSubst(links, row, { SubstitutionCode }))}
                      />
                    </td>
                    <td>
                      {at !== null &&
                        (readOnly ? (
                          "X"
                        ) : (
                          <Button kind="subtle" icon="delete" iconOnly onPress={() => void deleteIt(row)}>
                            {`Delete the substitution code for ${name}`}
                          </Button>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!readOnly && (
          <PickField
            label="Add a code"
            none="Choose a procedure code"
            value={null}
            choices={codes.map((one) => ({ value: one.CodeNum, text: one.Descript, short: one.ProcCode }))}
            onChange={(CodeNum) =>
              CodeNum !== null && set([...links, { CodeNum, SubstitutionCode: "", SubstOnlyIf: "Always" }])
            }
          />
        )}
      </div>
    </Card>
  );
}
