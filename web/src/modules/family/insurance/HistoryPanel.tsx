// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance history: the last two dates of exams, cleanings, X-rays and so on, for what a plan pays only now and then.
import { useState } from "react";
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
import { useDraft } from "../useDraft";
import { Cancel, faultText, NotNow } from "./FamilyPanel";
import { changesOf, datesOf, isDoneHere, places, rowKey, type Typed } from "./history-dates";
import styles from "./Insurance.module.css";

type Edit = Schemas["ProcedureInsuranceHistoryEdit"];
type Shown = Schemas["ProcedureInsuranceHistoryRow"]["Dates"][number];

const title = "Insurance history";
const datesIn = ({ Rows }: Edit) => datesOf(Rows);

interface Props {
  PatNum: number;
  InsSubNum: number;
  onScreen: OnScreen;
  onClose: () => void;
}

export function HistoryPanel(props: Props) {
  const { PatNum, InsSubNum, onClose } = props;
  const read = useApi("getProcedureInsuranceHistoryEdit", { Query: { PatNum, InsSubNum } });
  if (read.data)
    return (
      <Form
        {...props}
        // It has no version of its own.
        read={{ data: read.data.data, etag: JSON.stringify(read.data.data.Rows) }}
        newest={async () => (await read.refetch()).data?.data}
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
  read,
  newest,
}: Props & { read: { data: Edit; etag: string }; newest: () => Promise<Edit | undefined> }) {
  const { now, draft: dates, setDraft: setDates, begin } = useDraft(read, datesIn);
  const { Rows } = now;
  const [said, setSaid] = useState<string | null>(null);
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
    if (Warnings.length === 0) {
      onClose();
      return true;
    }
    setSaid(Warnings.join("\n"));
    const newer = await newest();
    if (newer) begin({ data: newer, etag: JSON.stringify(newer.Rows) });
    return false;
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
              <section key={key} className={styles.dates} aria-label={row.Description}>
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
          );
        })
      )}
    </Panel>
  );
}
