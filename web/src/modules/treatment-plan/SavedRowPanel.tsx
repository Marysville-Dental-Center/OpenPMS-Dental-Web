// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of one row of a saved plan. A procedure of a current plan has a panel of its own, which belongs to another place.
import { useState } from "react";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import { ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { MoneyField } from "../../ui/MoneyField";
import { Panel } from "../../ui/Panel";
import type { Plan, SavedRow, Screen } from "./answers";
import { type RowDraft, rowBody, rowDraftOf, rowFaults } from "./editing";
import { noPriority } from "./groups";
import { clashWords, useOnLatest } from "./latest";
import type { Lists } from "./lists";
import { Read, Trouble } from "./Read";
import { useLists, usePlanRows, useScreen } from "./reading";
import { usePlanSaves, useRowSaves } from "./saves";
import { type NotDone, versionOf } from "./sending";

const title = "Edit Treatment Plan Procedure";

export function SavedRowPanel({
  PatNum,
  asOf,
  TreatPlanNum,
  ProcTPNum,
  onClose,
}: {
  PatNum: number;
  /** The day that the page shows, whose answer has the row. */
  asOf: Day | null;
  TreatPlanNum: number;
  ProcTPNum: number;
  onClose: () => void;
}) {
  const { lists, error } = useLists();
  const reading = useScreen(PatNum, asOf, { isBeside: true });
  const { plan, isReading } = usePlanRows(
    PatNum,
    asOf,
    reading.screen?.TreatPlans.find((one) => one.TreatPlanNum === TreatPlanNum),
  );
  const stored = plan?.SavedRows?.find((one) => one.ProcTPNum === ProcTPNum);
  // What one saw last stays when somebody deletes the row.
  const [last, setLast] = useState<{ stored: SavedRow; plan: Plan } | null>(null);
  if (stored && plan && last?.stored !== stored) setLast({ stored, plan });
  if (reading.screen && lists && last)
    return (
      <Row
        PatNum={PatNum}
        screen={reading.screen}
        {...last}
        lists={lists}
        isGone={!isReading && !stored}
        onClose={onClose}
      />
    );
  return (
    <Panel title={title} onClose={onClose}>
      {reading.screen && lists && !isReading ? (
        <Bar kind="warning">This row was deleted by someone else.</Bar>
      ) : (
        <Read data={undefined} error={reading.error ?? error} retry={reading.retry} gone="There is no such patient.">
          {() => null}
        </Read>
      )}
    </Panel>
  );
}

const amounts = [
  ["FeeAmt", "Fee"],
  ["FeeAllowed", "Allowed"],
  ["PriInsAmt", "Pri Ins"],
  ["SecInsAmt", "Sec Ins"],
  ["Discount", "Discount"],
  ["PatAmt", "Patient Portion"],
] as const;

function Row({
  PatNum,
  screen,
  stored,
  plan,
  lists,
  isGone,
  onClose,
}: {
  PatNum: number;
  screen: Screen;
  stored: SavedRow;
  plan: Plan;
  lists: Lists;
  isGone: boolean;
  onClose: () => void;
}) {
  const rights = useRights();
  const tell = useTell();
  const saves = usePlanSaves(PatNum);
  const rowSaves = useRowSaves(PatNum);
  const { draft, change, isClash } = useOnLatest<RowDraft>(
    rowDraftOf(stored),
    versionOf(screen, "proctps", stored.ProcTPNum ?? 0),
  );
  const [wrong, setWrong] = useState<Readonly<Record<string, string | null>>>({});
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const isChanged = rowBody(stored, draft) !== null;
  useUnsaved(isChanged);
  const isSigned = plan.IsSignedByPatient || plan.IsSignedByPractice;
  const edit: Blocked = isSigned
    ? { why: "Not allowed to edit signed Treatment Plan Procedures." }
    : isGone
      ? { why: "This row was deleted by someone else." }
      : rights.missing("TreatPlanEdit", { day: plan.DateTP ?? undefined });
  const reason = blockedText(edit);
  const isOff = reason !== undefined;
  const fee = rights.missing("ProcTPEditFee");
  const faults = rowFaults(draft);
  const isDiscount = plan.TPType === "Discount";
  const text = (name: "ToothNumTP" | "Surf" | "ProcCode" | "ProcAbbr" | "Prognosis" | "Dx", label: string) => (
    <TextField
      label={label}
      value={draft[name]}
      fault={faults[name]}
      readOnly={isOff}
      onChange={(value) => change({ [name]: value })}
    />
  );
  const save = async () => {
    if (Object.keys(faults).length > 0 || Object.values(wrong).some(Boolean)) return false;
    const done = await saves.saveRow(screen, stored, draft);
    if (done.is === "done" || done.is === "nothing") {
      if (done.is === "done") tell({ kind: "done", text: "The row is saved" });
      onClose();
      return true;
    }
    setTrouble(done);
    return false;
  };
  const priorities = [...lists.priorities.values()].filter(
    (one) => !one.isHidden || one.DefNum === (stored.Priority ?? null),
  );
  return (
    <Panel
      title={title}
      about={plan.Heading}
      isUnsaved={isChanged}
      isSaving={saves.isSaving}
      {...(!isOff && { onSave: save })}
      onClose={onClose}
      message={
        reason || trouble || isClash ? (
          <>
            {reason && <Bar kind={isGone ? "warning" : "info"}>{reason}</Bar>}
            {isClash && <Bar kind="warning">{clashWords}</Bar>}
            <Trouble of={trouble} />
          </>
        ) : undefined
      }
      buttons={
        <Button
          kind="danger"
          {...edit}
          onPress={async () => {
            if (await rowSaves.deleteRows(screen, [{ key: stored.ProcTPNum ?? 0 }])) onClose();
          }}
        >
          Delete
        </Button>
      }
    >
      <Fields>
        <ChoiceField
          label="Priority"
          value={draft.Priority ?? 0}
          choices={[
            { value: 0, text: noPriority },
            ...priorities.map((one) => ({ value: one.DefNum, text: one.name })),
          ]}
          readOnly={isOff}
          onChange={(number) => change({ Priority: number || null })}
        />
        {!lists.isMedical && text("ToothNumTP", "Tooth Num")}
        {!lists.isMedical && text("Surf", "Surf")}
        {text("ProcCode", "Code")}
        <NoteField
          label="Description"
          value={draft.Descript}
          fault={faults.Descript}
          rows={3}
          readOnly={isOff}
          onChange={(Descript) => change({ Descript })}
        />
        {text("ProcAbbr", "Abbreviation")}
        {amounts
          .filter(([name]) => !isDiscount || (name !== "FeeAllowed" && name !== "SecInsAmt"))
          .map(([name, label]) => (
            <MoneyField
              key={name}
              label={isDiscount && name === "PriInsAmt" ? "DPlan" : label}
              value={draft[name]}
              {...(name === "FeeAllowed" && { hint: "Empty: not billed to insurance." })}
              {...(name === "FeeAmt" && !isOff && { hint: blockedText(fee) })}
              readOnly={isOff || (name === "FeeAmt" && blockedText(fee) !== undefined)}
              onChange={(value, fault) => {
                setWrong({ ...wrong, [name]: fault });
                change({ [name]: value });
              }}
            />
          ))}
        {text("Prognosis", "Prognosis")}
        {text("Dx", "Dx")}
      </Fields>
    </Panel>
  );
}
