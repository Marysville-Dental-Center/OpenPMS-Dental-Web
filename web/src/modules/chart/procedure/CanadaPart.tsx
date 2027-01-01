// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Canada: what kind of work it is for the claim, and the lab fees that go with it.
import type { Schemas } from "../../../api/types";
import { CheckField, Fields } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { toCents, toDollars } from "../../../ui/money";
import type { PartProps } from "./FieldParts";

const typeCodes = [
  ["A", "Not initial placement. Repair of a prior service."],
  ["B", "Temporary placement or service."],
  ["C", "Correction of TMJ"],
  ["E", "Implant, or in conjunction with implants"],
  ["L", "Appliance lost"],
  ["S", "Appliance stolen"],
  ["X", "None of the above are applicable"],
] as const;
const none = "X";

/** X stands alone: it goes with the first of the others, and comes back with the last. */
export function withTypeCode(codes: string, letter: string, isOn: boolean): string {
  if (letter === none) return none;
  const chosen = new Set(codes.replaceAll(none, ""));
  if (isOn) chosen.add(letter);
  else chosen.delete(letter);
  return typeCodes.flatMap(([one]) => (chosen.has(one) ? [one] : [])).join("") || none;
}

/** In dollars: the first and the second. */
export type LabFees = readonly [number, number];
export const labFeesOf = (procedures: readonly { ProcFee: number }[]): LabFees => [
  procedures[0]?.ProcFee ?? 0,
  procedures[1]?.ProcFee ?? 0,
];

export function CanadaPart({
  values,
  code,
  closed,
  onEdit,
  onFault,
  stored,
  fees,
  onFees,
}: PartProps & {
  /** The lab fees that there are. */
  stored: readonly Pick<Schemas["ProcedureEditData"]["LabProcedures"][number], "ProcFee" | "ProcStatus">[];
  fees: LabFees;
  onFees: (fees: LabFees) => void;
}) {
  const codes = values.CanadianTypeCodes || none;
  const readOnly = closed("billing") !== undefined;
  return (
    <Fields>
      {typeCodes.map(([letter, text]) => (
        <CheckField
          key={letter}
          label={text}
          checked={codes.includes(letter)}
          readOnly={readOnly}
          onChange={(is) => onEdit({ CanadianTypeCodes: withTypeCode(codes, letter, is) })}
        />
      ))}
      {!code?.IsCanadianLab &&
        ([0, 1] as const).map((place) => {
          const label = `Lab Fee ${place + 1}`;
          return (
            <MoneyField
              key={label}
              label={label}
              value={toCents(fees[place])}
              min={0}
              // One that is completed is changed by itself.
              readOnly={closed("fee") !== undefined || stored[place]?.ProcStatus === "C"}
              onChange={(cents, fault) => {
                onFault(label, fault);
                if (fault) return;
                const fee = cents === null ? 0 : toDollars(cents);
                onFees(place === 0 ? [fee, fees[1]] : [fees[0], fee]);
              }}
            />
          );
        })}
    </Fields>
  );
}
