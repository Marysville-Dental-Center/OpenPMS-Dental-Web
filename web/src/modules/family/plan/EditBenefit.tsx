// SPDX-License-Identifier: AGPL-3.0-or-later
// One benefit with everything that it can say.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { prefOf } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { rangeShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { toCents, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { benefitLine } from "./benefit-line";
import { benefitFault, canHaveTeeth, finished, isLimitOfItsOwn, readTeeth, yearlyOfNew } from "./benefits";
import type { Benefit } from "./draft";
import { NumberField } from "./NumberField";
import styles from "./Plan.module.css";
import type { PlanLists } from "./usePlan";

const plain = <T extends string>(...values: readonly T[]) =>
  values.map((value) => ({ value, text: value === "None" ? "" : value }));
const types = plain<Schemas["InsBenefitType"]>(
  "ActiveCoverage",
  "CoInsurance",
  "Deductible",
  "CoPayment",
  "Exclusions",
  "Limitations",
  "WaitingPeriod",
);
const periods = plain<Schemas["BenefitTimePeriod"]>(
  "None",
  "ServiceYear",
  "CalendarYear",
  "Lifetime",
  "Years",
  "NumberInLast12Months",
);
const qualifiers = plain<Schemas["BenefitQuantity"]>(
  "None",
  "NumberOfServices",
  "AgeLimit",
  "Visits",
  "Years",
  "Months",
);
const levels = plain<Schemas["BenefitCoverageLevel"]>("None", "Individual", "Family");
export const areas: readonly { value: Schemas["TreatmentArea"]; text: string }[] = [
  { value: "None", text: "Default" },
  ...(["Surf", "Tooth", "Mouth", "Quad", "Sextant", "Arch", "ToothRange"] as const).map((value) => ({
    value,
    text: value,
  })),
];
const decisions: readonly { value: Schemas["BenefitYearlyMaximum"]; text: string }[] = [
  { value: "Undecided", text: "Not decided" },
  { value: "Counts", text: "Counts toward the yearly maximum" },
  { value: "Separate", text: "Separate from the yearly maximum" },
];
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];
export const numberingOf = ({ Prefs }: Pick<PlanLists, "Prefs">): Numbering =>
  numberings[Number(prefOf(Prefs, "UseInternationalToothNumbers"))] ?? "universal";

export const centsOf = (dollars: number | null | undefined) =>
  dollars === null || dollars === undefined ? null : toCents(dollars);

export function EditBenefit({
  benefit,
  benefits,
  lists,
  patient,
  onDone,
  onCancel,
  onDelete,
}: {
  benefit: Benefit;
  /** All of the plan and the patient. */
  benefits: readonly Benefit[];
  lists: PlanLists;
  /** Whom an override is for; nothing where the plan was not opened from a patient. */
  patient: string | undefined;
  onDone: (benefit: Benefit) => void;
  onCancel: () => void;
  /** Not for a new one. */
  onDelete?: (() => void) | undefined;
}) {
  const numbering = numberingOf(lists);
  const [now, setNow] = useState(benefit);
  const [teeth, setTeeth] = useState(() => rangeShown(benefit.ToothRange ?? "", numbering));
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [fault, setFault] = useState<string | null>(null);
  const [decided, setDecided] = useState<Benefit["YearlyMaximum"]>();
  // Until somebody chooses: what it had, and for one that was no such limit before, what a new one begins with.
  const wasLimit = onDelete !== undefined && isLimitOfItsOwn(benefit, lists);
  const yearly = decided ?? (wasLimit ? (benefit.YearlyMaximum ?? "Undecided") : yearlyOfNew(now, benefits, lists));
  const isUnsaved =
    decided !== undefined ||
    wrong.size > 0 ||
    JSON.stringify(now) !== JSON.stringify(benefit) ||
    teeth !== rangeShown(benefit.ToothRange ?? "", numbering);
  useUnsaved(isUnsaved);
  const ask = useAsk();
  const set = (part: Partial<Benefit>) => {
    setFault(null);
    setNow((before) => ({ ...before, ...part }));
  };
  const note = (name: string, text: string | null) =>
    setWrong((all) => new Set([...[...all].filter((one) => one !== name), ...(text === null ? [] : [name])]));
  const hasTeeth = canHaveTeeth(now);
  const take = () => {
    const range = hasTeeth ? readTeeth(teeth, numbering) : { stored: "", fault: null };
    const next = finished({ ...now, ToothRange: range.stored, YearlyMaximum: yearly }, lists);
    const stop =
      (wrong.size > 0 ? "Please fix data entry errors first." : range.fault) ??
      benefitFault(next, patient !== undefined);
    if (stop) setFault(stop);
    else onDone(next);
  };
  /** Of what is typed here alone: the plan's own form stays as it is. */
  const cancel = async () => {
    const question = {
      title: "Leave without saving?",
      text: "What you changed here isn't in the plan yet.",
      yes: "Leave without saving",
      no: "Stay",
    };
    if (!isUnsaved || (await ask(question))) onCancel();
  };
  // What can't be read isn't said. The mark is there only where it will be kept.
  const said = finished(
    {
      ...now,
      ...(wrong.has("Percent") && { Percent: null }),
      ...(wrong.has("Amount") && { MonetaryAmt: null }),
      ...(wrong.has("Quantity") && { Quantity: 0 }),
      YearlyMaximum: yearly,
    },
    lists,
  );
  // Of the three only one can be chosen: the other two go.
  const subject = { CovCatNum: null, CodeNum: null, CodeGroupNum: null };
  return (
    <Panel
      title={onDelete ? "Edit benefit" : "New benefit"}
      about="It is stored when the plan is saved."
      onClose={onCancel}
      isUnsaved={isUnsaved}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <>
          <Button kind="primary" onPress={take}>
            OK
          </Button>
          <Button onPress={() => void cancel()}>Cancel</Button>
          {onDelete && (
            <Button kind="danger" onPress={onDelete}>
              Delete
            </Button>
          )}
        </>
      }
    >
      <Fields>
        <PickField
          label="Category"
          canBeNone
          none="None"
          value={now.CovCatNum || null}
          choices={lists.CovCats.toSorted((one, other) => one.CovOrder - other.CovOrder).map((one) => ({
            value: one.CovCatNum,
            text: one.Description,
            isHidden: one.IsHidden,
          }))}
          onChange={(CovCatNum) => set({ ...subject, CovCatNum })}
        />
        <PickField
          label="or Proc Code"
          canBeNone
          none="None"
          value={now.CodeNum || null}
          choices={lists.ProcedureCodes.map((one) => ({
            value: one.CodeNum,
            text: one.Descript,
            short: one.ProcCode,
          }))}
          onChange={(CodeNum) => set({ ...subject, CodeNum })}
        />
        <PickField
          label="or Code Group"
          canBeNone
          none="None"
          value={now.CodeGroupNum || null}
          choices={lists.CodeGroups.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map((one) => ({
            value: one.CodeGroupNum,
            text: one.GroupName,
            isHidden: one.IsHidden,
          }))}
          onChange={(CodeGroupNum) => set({ ...subject, CodeGroupNum })}
        />
        <ChoiceField
          label="Type"
          value={now.BenefitType}
          choices={types}
          onChange={(BenefitType) => set({ BenefitType })}
        />
        <NumberField
          label="Percent"
          max={100}
          value={now.Percent ?? null}
          onChange={(Percent, text) => {
            note("Percent", text);
            if (text === null) set({ Percent });
          }}
        />
        <MoneyField
          label="Amount"
          min={0}
          value={centsOf(now.MonetaryAmt)}
          onChange={(value, text) => {
            note("Amount", text);
            if (text === null) set({ MonetaryAmt: value === null ? null : toDollars(value) });
          }}
        />
        <ChoiceField
          label="Time Period"
          value={now.TimePeriod ?? "None"}
          choices={periods}
          onChange={(TimePeriod) => set({ TimePeriod })}
        />
        <ChoiceField
          label="Coverage Level"
          value={now.CoverageLevel}
          choices={levels}
          onChange={(CoverageLevel) => set({ CoverageLevel })}
        />
        <NumberField
          label="Quantity"
          max={255}
          value={now.Quantity || null}
          onChange={(Quantity, text) => {
            note("Quantity", text);
            if (text === null) set({ Quantity: Quantity ?? 0 });
          }}
        />
        <ChoiceField
          label="Qualifier"
          value={now.QuantityQualifier ?? "None"}
          choices={qualifiers}
          onChange={(QuantityQualifier) => set({ QuantityQualifier })}
        />
        <ChoiceField
          label="Treatment Area"
          value={now.TreatArea ?? "None"}
          choices={areas}
          onChange={(TreatArea) => set({ TreatArea })}
        />
        {hasTeeth && (
          <TextField
            label="Teeth"
            hint="Such as 2,15 or 23-26. Empty is every tooth."
            value={teeth}
            onChange={(value) => {
              setFault(null);
              setTeeth(value);
            }}
          />
        )}
      </Fields>
      {isLimitOfItsOwn(now, lists) && (
        <ChoiceField
          label="Yearly maximum"
          value={yearly}
          choices={decisions}
          onChange={(value) => {
            setFault(null);
            setDecided(value);
          }}
        />
      )}
      {patient !== undefined && (
        <div>
          <CheckField
            label={`Patient Override, for ${patient} alone`}
            checked={now.IsPatientOwn ?? false}
            onChange={(IsPatientOwn) => set({ IsPatientOwn })}
          />
          <p className={styles.quiet}>Rare. Usually if percentages are different for family members</p>
        </div>
      )}
      <p>{benefitLine(said, teeth, lists)}</p>
    </Panel>
  );
}
