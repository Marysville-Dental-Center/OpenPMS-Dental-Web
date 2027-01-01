// SPDX-License-Identifier: AGPL-3.0-or-later
// Missed or canceled, and the charge for it. In the Windows app this is a window of its own, after the first one.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField, RadioField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { dollars, toCents } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import styles from "./act.module.css";
import { type Breaking, codeFor, type Kind, kindText, type Subject } from "./rules";

export type ActLists = Lists<"Prefs" | "ProcedureCodes" | "Providers">;

export const Why = ({
  kinds,
  breaking,
  onChange,
}: {
  kinds: readonly Kind[];
  breaking: Breaking;
  onChange: (next: Breaking) => void;
}) => (
  <RadioField
    label="Why"
    value={breaking.kind}
    choices={kinds.map((value) => ({ value, text: kindText[value] }))}
    // Each has a fee of its own.
    onChange={(kind) => {
      const { fee: _, ...others } = breaking;
      onChange({ ...others, kind, fault: null });
    }}
  />
);

/** Nothing as long as nobody has said why, or where the practice doesn't have the code. */
export function Charge({
  one,
  lists,
  breaking,
  onChange,
}: {
  one: Subject;
  lists: ActLists;
  breaking: Breaking;
  onChange: (next: Breaking) => void;
}) {
  const today = useToday();
  const [isMore, setMore] = useState(false);
  const { kind, isCharged, fee, date, ProvNum, note, accountNote } = breaking;
  const code = kind ? codeFor(kind, lists) : undefined;
  const provider = ProvNum ?? (code?.ProvNumDefault || one.ProvNum || null);
  const usual = useApi(
    "lookupFee",
    {
      Query: {
        CodeNum: code?.CodeNum ?? 0,
        PatNum: one.PatNum,
        ...(provider && { ProvNum: provider }),
        ...(one.ClinicNum && { ClinicNum: one.ClinicNum }),
      },
    },
    { isOn: code !== undefined && isCharged },
  ).data?.data.Amount;
  // What was prepaid for a missed visit isn't given back, where the practice has it so.
  const isKept = kind === "Missed" && isPrefOn(lists.Prefs, "TpPrePayIsNonRefundable");
  const window = useApi(
    "getAppointmentEdit",
    { Path: { AptNum: one.AptNum }, Query: { Parts: ["Prepaid"] } },
    { isOn: isKept && code !== undefined },
  );
  const prepaid = (isKept && window.data?.data.PrepaidAmount) || 0;
  if (!kind || !code) return null;
  const shown = fee !== undefined ? fee : usual === undefined || prepaid > 0 ? null : toCents(usual);
  return (
    <div className={styles.charge}>
      <div className={styles.line}>
        <CheckField
          label={`Charge for the ${kindText[kind].toLowerCase()} visit`}
          checked={isCharged}
          onChange={(next) => onChange({ ...breaking, isCharged: next })}
        />
        {isCharged && (
          <MoneyField
            label="Amount"
            labelHidden
            value={shown}
            min={0}
            onChange={(next, fault) => onChange({ ...breaking, fee: next, fault })}
          />
        )}
      </div>
      {isCharged && prepaid > 0 && (
        <p className={styles.quiet}>
          {`${dollars(prepaid)} was prepaid for this visit. It isn't given back: it pays the charge, which is as high unless you enter another amount.`}
        </p>
      )}
      {isCharged && (
        <Button kind="link" onPress={() => setMore(!isMore)} aria={{ "aria-expanded": isMore }}>
          {isMore ? "Less" : "Date, provider and notes of the charge"}
        </Button>
      )}
      {isCharged && isMore && (
        <Fields>
          <DateField
            label="Date"
            value={date === undefined ? today : date}
            onChange={(next, fault) => onChange({ ...breaking, date: next, fault })}
          />
          <PickField
            label="Provider"
            value={provider}
            choices={lists.Providers.map((each) => ({
              value: each.ProvNum,
              text: `${each.LName}${each.FName ? `, ${each.FName}` : ""}`,
              short: each.Abbr,
              color: fromArgb(each.ProvColor) ?? undefined,
              isHidden: each.IsHidden,
            }))}
            onChange={(next) => next !== null && onChange({ ...breaking, ProvNum: next })}
          />
          <NoteField
            kind="Procedure"
            label="Chart notes"
            hint="Left empty, it says which appointment was broken."
            isWide
            rows={2}
            value={note}
            onChange={(next) => onChange({ ...breaking, note: next })}
          />
          <NoteField
            kind="Adjustment"
            label="Account notes"
            isWide
            rows={2}
            value={accountNote}
            onChange={(next) => onChange({ ...breaking, accountNote: next.slice(0, 255) })}
          />
        </Fields>
      )}
    </div>
  );
}
