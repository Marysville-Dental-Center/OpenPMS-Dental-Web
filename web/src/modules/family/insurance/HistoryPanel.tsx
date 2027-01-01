// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance history: the last two dates of exams, cleanings, X-rays and so on, for what a plan pays only now and then.
import { Fragment, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useUnsaved } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { permissionName } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { shortDate } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Empty, Loading } from "../../../ui/States";
import type { OnScreen } from "../data";
import { Cancel, faultText, NotNow } from "./FamilyPanel";
import { changesOf, datesOf, isDoneHere, places, rowKey, type Typed } from "./history-dates";
import styles from "./Insurance.module.css";

type Edit = Schemas["ProcedureInsuranceHistoryEdit"];
type Shown = Schemas["ProcedureInsuranceHistoryRow"]["Dates"][number];

const title = "Insurance history";

interface Props {
  PatNum: number;
  InsSubNum: number;
  onScreen: OnScreen;
  onClose: () => void;
}

export function HistoryPanel(props: Props) {
  const { PatNum, InsSubNum, onClose } = props;
  const [said, setSaid] = useState<string | null>(null);
  const read = useApi("getProcedureInsuranceHistoryEdit", { Query: { PatNum, InsSubNum } });
  if (read.data)
    return (
      <Form
        key={JSON.stringify(read.data.data.Rows)}
        {...props}
        now={read.data.data}
        said={said}
        onSaid={(text) => {
          setSaid(text);
          void read.refetch();
        }}
      />
    );
  return (
    <Panel title={title} onClose={onClose}>
      {read.isError ? <NotNow error={read.error} onRetry={() => void read.refetch()} /> : <Loading />}
    </Panel>
  );
}

const hintOf = (date: Shown | undefined): string | undefined => {
  if (!date) return undefined;
  if (isDoneHere(date)) return `From a completed procedure on ${shortDate(date.ProcDate)}; edit it in the Chart.`;
  if (!date.MayChange && !date.MayRemove) return blockedText({ needs: permissionName("ProcExistingEdit") });
  return undefined;
};

function Form({
  PatNum,
  InsSubNum,
  onScreen,
  onClose,
  now,
  said,
  onSaid,
}: Props & { now: Edit; said: string | null; onSaid: (text: string) => void }) {
  const { Rows } = now;
  const [dates, setDates] = useState(() => datesOf(Rows));
  const [fault, setFault] = useState<{ text: string; key?: string } | null>(null);
  const { save, isSaving } = useSave("saveProcedureInsuranceHistory");
  const saveAsking = useSaveAsking();
  const change = (key: string, at: number, typed: Typed) => {
    setFault(null);
    setDates((all) => {
      const [first, second] = all[key] ?? [{ value: null }, { value: null }];
      return { ...all, [key]: at === 0 ? [typed, second] : [first, typed] };
    });
  };
  const checked = changesOf(Rows, dates);
  const isUnsaved = "fault" in checked || checked.items.length > 0;
  useUnsaved(isUnsaved);

  const store = async () => {
    if ("fault" in checked) {
      setFault({ text: checked.fault, key: checked.key });
      return false;
    }
    if (checked.items.length === 0) {
      onClose();
      return true;
    }
    const body = { PatNum, InsSubNum, Items: checked.items };
    const { saved } = await saveAsking((Answers) =>
      save({ Body: { ...body, Answers } }, { screens: [onScreen.screen] }),
    );
    if (!saved.ok) {
      if (!isCancelled(saved.error)) setFault({ text: faultText(saved.error) });
      return false;
    }
    const { Warnings } = saved.data;
    // What wasn't saved is there to be read.
    if (Warnings.length > 0) onSaid(Warnings.join("\n"));
    else onClose();
    return Warnings.length === 0;
  };

  const plan = [now.CarrierName, now.GroupName, now.GroupNum && `group ${now.GroupNum}`].filter(Boolean).join(" · ");
  return (
    <Panel
      title={title}
      about={plan}
      onClose={onClose}
      {...(Rows.length > 0 && { onSave: store })}
      isSaving={isSaving}
      isUnsaved={isUnsaved}
      message={
        fault ? (
          <Bar kind="danger">{fault.text}</Bar>
        ) : (
          said && (
            <Bar kind="warning">
              <span className={styles.said}>{said}</span>
            </Bar>
          )
        )
      }
      buttons={<Cancel onClose={onClose} />}
    >
      {Rows.length === 0 ? (
        <Empty title="No code group is marked Show In History.">
          <p>Set up the rows in Setup, Chart, Code Groups.</p>
        </Empty>
      ) : (
        Rows.map((row) => {
          const key = rowKey(row);
          return (
            <Fragment key={key}>
              <section className={styles.dates} aria-label={row.Description}>
                <h3>
                  <strong>{row.Description}</strong>
                  {!row.HasValidHistProcCode && (
                    <span className={styles.quiet}>
                      {" "}
                      The code group has no valid History Proc Code. Set it in Setup, Chart, Code Groups.
                    </span>
                  )}
                </h3>
                <Fields>
                  {places.map((place, at) => {
                    const before = row.Dates[at];
                    const hint = hintOf(before);
                    return (
                      <DateField
                        key={place}
                        label={place}
                        value={dates[key]?.[at]?.value ?? null}
                        readOnly={hint !== undefined}
                        hint={hint}
                        fault={fault?.key === key && at === 0 ? fault.text : null}
                        onChange={(value, wrong) => change(key, at, { value, isWrong: wrong !== null })}
                      />
                    );
                  })}
                </Fields>
              </section>
            </Fragment>
          );
        })
      )}
    </Panel>
  );
}
