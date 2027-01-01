// SPDX-License-Identifier: AGPL-3.0-or-later
// Repeating charges: what a run of those that are due does, and a new amount for many at once.
import { useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { keep } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { nameOf } from "../../../app/patient";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import styles from "../Billing.module.css";
import { Table } from "../eras/EraClaimDetails";
import { wordsFor } from "../parts";
import { fixFirst, useWrongFields } from "../wrongFields";
import { firstMany, type ManyForm, manyBody, manyFault, manyFile, manyQuestion } from "./forms";

export function Repeating({
  mayBackdate,
  runsAging,
  onRunsAging,
}: {
  mayBackdate: boolean;
  runsAging: boolean;
  onRunsAging: (is: boolean) => void;
}) {
  return (
    <>
      <Card title="Run the charges that are due">
        <div className={styles.stack}>
          <p>
            This adds completed procedures to each account that has a repeating charge set up. The date of the procedure
            follows the settings in the repeating charge.
          </p>
          <p>
            {mayBackdate
              ? "It must be run at least every month. The procedure is backdated up to one month and 20 days."
              : "Backdating is turned off in Preferences, so no procedure is dated before today. Run it on each billing date: one that has passed is skipped, and the charge is added again on the next billing date."}
          </p>
          <p>
            If "Creates Claim" is checked in the repeating charge, the patient has insurance, and the procedure is not
            marked "Do not usually bill to Ins", a claim is created too. A secondary claim is created with a hold
            status.
          </p>
          <CheckField label="Run aging on accounts after posting charges" checked={runsAging} onChange={onRunsAging} />
          {!runsAging && <p>You should run aging when you are done.</p>}
        </div>
      </Card>
      <ManyAmounts />
    </>
  );
}

type Changed = Schemas["RepeatChargeAmountsChanged"]["Changed"];

function ManyAmounts() {
  const { lists } = useLists("ProcedureCodes");
  const ask = useAsk();
  const { save, isSaving } = useSave("updateRepeatChargeAmounts");
  const [form, setForm] = useState<ManyForm>(firstMany);
  const [wrong, setWrong] = useState<string | null>(null);
  const [changed, setChanged] = useState<{ form: ManyForm; rows: Changed } | null>(null);
  const isRunning = useRef(false);
  const fields = useWrongFields();
  const today = useToday();
  const set = (more: Partial<ManyForm>) => setForm({ ...form, ...more });

  const update = async () => {
    if (isRunning.current) return;
    setWrong(null);
    setChanged(null);
    if (fields.isAny()) return setWrong(fixFirst);
    const fault = manyFault(form, (code) => lists?.ProcedureCodes.some(({ ProcCode }) => ProcCode === code) ?? false);
    if (fault) return setWrong(fault);
    isRunning.current = true;
    try {
      const found = await save({ Body: manyBody(form, true) });
      if (!found.ok) return setWrong(wordsFor(found.error));
      if (found.data.Changed.length === 0) return setWrong("There are no repeat charges to update for given criteria.");
      const isSure = await ask({
        title: "Change the amounts?",
        text: (
          <>
            <p>{manyQuestion(form, found.data.Changed.length)}</p>
            <ul className={styles.lines}>
              {found.data.Changed.slice(0, 10).map((one) => (
                <li key={one.RepeatChargeNum}>{nameFor(one)}</li>
              ))}
              {found.data.Changed.length > 10 && <li>{`and ${found.data.Changed.length - 10} more`}</li>}
            </ul>
          </>
        ),
        yes: "Update",
        isDanger: true,
      });
      if (!isSure) return;
      const saved = await save({ Body: manyBody(form, false) });
      if (!saved.ok)
        return setWrong(
          isInDoubt(saved.error)
            ? "No answer came, so some amounts may be changed by now. Press Update again: what is done already is not done twice."
            : wordsFor(saved.error),
        );
      // With what was asked for: the fields can be changed afterwards.
      setChanged({ form, rows: saved.data.Changed });
    } finally {
      isRunning.current = false;
    }
  };
  const keepFile = () => {
    if (!changed) return;
    const rows = changed.rows.map((one) => ({ ...one, name: nameFor(one) }));
    keep(`RepeatCharges_${today}.txt`, manyFile(changed.form, rows), "text/plain");
  };
  return (
    <>
      <Card title="Update many amounts">
        <div className={styles.stack}>
          <p className={styles.quiet}>Changes the amount of one repeating procedure for many patients at once.</p>
          {wrong && (
            <Bar kind="danger" onClose={() => setWrong(null)}>
              {wrong}
            </Bar>
          )}
          <div className={styles.fields}>
            <TextField label="Procedure Code" value={form.code} onChange={(code) => set({ code })} />
            <ChoiceField
              label="Repeat Charge Status"
              value={form.which}
              choices={(["Enabled", "Disabled", "Both"] as const).map((value) => ({ value, text: value }))}
              onChange={(which) => set({ which })}
            />
            <MoneyField label="Current Charge Amount" value={form.old} onChange={(old) => set({ old })} />
            <MoneyField label="New Charge Amount" value={form.next} onChange={(next) => set({ next })} />
            <DateField
              label="Start Date"
              hint="On or after this date; blank for all"
              value={form.startFrom}
              onChange={(startFrom, why) => {
                fields.note("startFrom", why);
                set({ startFrom });
              }}
            />
            <PatientField
              label="Super Family Head"
              hint="Only this super family; blank for everybody"
              canBeNone
              value={form.head}
              onChange={(head) => set({ head })}
            />
          </div>
          <div className={styles.row}>
            <Button busy={isSaving} onPress={() => void update()}>
              Update
            </Button>
          </div>
        </div>
      </Card>
      {changed && (
        <Card
          title={`${changed.rows.length} repeat charges were updated`}
          isFlush
          actions={<Button onPress={keepFile}>Save as a file</Button>}
        >
          <Table
            label="Whose repeating charges were changed"
            heads={["Patient", "PatNum", "Status"].map((text) => ({ text }))}
            rows={changed.rows.map((one) => ({
              key: one.RepeatChargeNum,
              cells: [nameFor(one), String(one.PatNum), one.IsEnabled ? "Enabled" : "Disabled"],
            }))}
          />
        </Card>
      )}
    </>
  );
}
const nameFor = ({ PatNum, PatientName }: Changed[number]): string =>
  PatientName ? nameOf(PatientName) : `#${PatNum}`;
