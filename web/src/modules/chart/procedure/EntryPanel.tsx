// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Procedure for one that isn't entered yet. Nothing is stored here: what is changed goes back to the questions, and is entered with the rest.
import { useState } from "react";
import type { Common, Entry } from "../../../app/picking/server";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button, blockedText } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import type { Lists } from "../lists";
import type { Part } from "./closing";
import { changesOf, type Values } from "./editing";
import { amountsOf, statusOf } from "./estimates";
import { BillingPart, CodeField, FeePart, MedicalPart, type PartProps, PlacePart, WhoPart } from "./FieldParts";
import styles from "./Procedure.module.css";
import { useEstimates } from "./useAmounts";

export function EntryPanel({
  PatNum,
  lists,
  entry,
  common,
  onDone,
  onBack,
}: {
  PatNum: number;
  lists: Lists;
  entry: Entry;
  common: Common;
  /** Only what was changed. */
  onDone: (change: Values) => void;
  onBack: () => void;
}) {
  const today = useToday();
  const { missing } = useRights();
  const [edited, setEdited] = useState<Values>({});
  const [faults, setFaults] = useState<Readonly<Record<string, string>>>({});
  const code = entry.CodeNum ? lists.code(entry.CodeNum) : lists.codes.find((one) => one.ProcCode === entry.ProcCode);
  const { ProcStatus, Priority, Dx, Prognosis } = common;
  const before: Values = {
    Priority,
    Dx,
    Prognosis,
    ...entry,
    ...(code && { CodeNum: code.CodeNum }),
  };
  const values: Values = { ...before, ...edited };
  const changes = changesOf(before, edited);
  const { rows, isWaiting, fee, error } = useEstimates(PatNum, null, {
    changes: { ...values, ProcStatus, ProcDate: common.DateTP ?? today },
    noBill: null,
    stored: [],
  });
  const discountType = Number(lists.pref("TreatPlanDiscountAdjustmentType"));
  const closed = (part: Part): string | undefined => {
    if (part === "fee" && ProcStatus === "TP") return blockedText(missing("ProcTPEditFee"));
    if (part === "discount")
      return blockedText(missing("AdjustmentCreate", { day: today, ...(discountType && { key: discountType }) }));
    return undefined;
  };
  const props: PartProps = {
    values,
    code: lists.code(values.CodeNum),
    lists,
    closed,
    onEdit: (change) => setEdited((now) => ({ ...now, ...change })),
    onFault: (field, words) =>
      setFaults(({ [field]: _, ...others }) => (words ? { ...others, [field]: words } : others)),
  };
  const [fault] = Object.values(faults);
  return (
    <Panel
      title="Edit Procedure"
      about="Not entered yet. What you change here is entered with the rest."
      isUnsaved={Object.keys(changes).length > 0}
      onClose={onBack}
      buttons={
        <>
          <Button kind="primary" onPress={() => onDone(changes)} {...(fault && { why: fault })}>
            Done
          </Button>
          <Button onPress={onBack}>Cancel</Button>
        </>
      }
    >
      <div className={styles.whole}>
        <Section title="Procedure">
          <Fields>
            <CodeField {...props} onCode={(CodeNum) => props.onEdit({ CodeNum })} />
            <PlacePart {...props} />
            <FeePart
              {...props}
              isNew
              usual={fee}
              isFeeHidden={blockedText(missing("ProcEditShowFee")) !== undefined}
              onFee={(ProcFee) => setEdited(({ ProcFee: _, ...now }) => (ProcFee === null ? now : { ...now, ProcFee }))}
            />
            <WhoPart {...props} isNew />
          </Fields>
        </Section>
        <Section title="Insurance">
          {error ? (
            <p className={styles.quiet}>{`The estimates can't be read. ${troubleOf(error).title}.`}</p>
          ) : (
            rows.length === 0 && (
              <p className={styles.quiet}>
                {isWaiting ? "The estimates are being worked out." : "No insurance for this procedure."}
              </p>
            )
          )}
          <ul className={styles.lines}>
            {rows.map((one, place) => (
              <li key={`${one.PlanNum} ${one.InsSubNum}`}>
                <div className={styles.head}>
                  <strong>{rows.length > 1 ? `Insurance ${place + 1}` : "Insurance"}</strong>
                  <span className={styles.quiet}>{statusOf(one)}</span>
                </div>
                <dl className={styles.amounts}>
                  {amountsOf(one).map(([name, amount]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{amount}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Billing">
          <Fields>
            <BillingPart {...props} sites={[]} />
          </Fields>
        </Section>
        {lists.isOn("ShowFeatureMedicalInsurance") && (
          <details className={styles.fold}>
            <summary>Medical</summary>
            <MedicalPart bodySite={null} {...props} />
          </details>
        )}
      </div>
    </Panel>
  );
}
