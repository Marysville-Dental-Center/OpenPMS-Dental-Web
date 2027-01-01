// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of one row of a saved plan. To read only. A procedure of a current plan has a panel of its own, which belongs to another place.
import { Bar } from "../../ui/Bar";
import type { Day } from "../../ui/dates";
import { Fields, NoteField } from "../../ui/Field";
import { showMoney } from "../../ui/money";
import { Panel } from "../../ui/Panel";
import { Later } from "./Later";
import { Read, Shown } from "./PlanPanels";
import { useLists, usePlanRows, useScreen } from "./reading";
import { savedRow } from "./rows";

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
  const row = stored && lists && savedRow(stored, lists);
  const isDiscount = plan?.TPType === "Discount";
  const isGone = reading.screen !== undefined && !isReading && !stored;
  return (
    <Panel
      title="Treatment Plan Procedure"
      about={plan && `${plan.Heading}. To read here; it is changed in the Windows app.`}
      onClose={onClose}
      buttons={<Later>Delete</Later>}
      message={
        isGone ? (
          <Bar kind="warning">This row was deleted by someone else.</Bar>
        ) : plan?.IsSignedByPatient || plan?.IsSignedByPractice ? (
          <Bar kind="info">Not allowed to edit signed Treatment Plan Procedures.</Bar>
        ) : undefined
      }
    >
      <Read
        data={reading.screen && lists}
        error={reading.error ?? error}
        retry={reading.retry}
        gone="There is no such patient."
      >
        {(known) =>
          row && (
            <Fields>
              <Shown label="Priority">{known.priorities.get(row.Priority ?? 0)?.name ?? ""}</Shown>
              {!known.isMedical && <Shown label="Tooth Num">{row.tooth}</Shown>}
              {!known.isMedical && <Shown label="Surf">{row.area}</Shown>}
              <Shown label="Code">{row.code}</Shown>
              <NoteField label="Description" value={row.description} onChange={() => {}} rows={3} readOnly />
              <Shown label="Abbreviation">{row.abbreviation}</Shown>
              <Shown label="Fee">{showMoney(row.fee)}</Shown>
              {!isDiscount && (
                <Shown label="Allowed">
                  {row.allowed === null ? "Not billed to insurance" : showMoney(row.allowed)}
                </Shown>
              )}
              <Shown label={isDiscount ? "DPlan" : "Pri Ins"}>{showMoney(row.first)}</Shown>
              {!isDiscount && <Shown label="Sec Ins">{showMoney(row.second)}</Shown>}
              <Shown label="Discount">{showMoney(row.discount)}</Shown>
              <Shown label="Patient Portion">{showMoney(row.patient)}</Shown>
              <Shown label="Prognosis">{row.prognosis}</Shown>
              <Shown label="Dx">{row.diagnosis}</Shown>
            </Fields>
          )
        }
      </Read>
    </Panel>
  );
}
