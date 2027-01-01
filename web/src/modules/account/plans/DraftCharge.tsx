// SPDX-License-Identifier: AGPL-3.0-or-later
// A charge of a fixed schedule while the plan is edited: it is saved with the plan, not by itself.
import { useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { DateField } from "../../../ui/DateField";
import { Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { showMoney } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { chargeFaults } from "./charge";
import { type Draft, isAdjustment } from "./fixed";

export function DraftCharge({
  draft,
  isNew,
  hasRate,
  mayChangeDay,
  onDone,
  onClose,
}: {
  draft: Draft;
  isNew: boolean;
  /** With interest the principal is the schedule's. */
  hasRate: boolean;
  mayChangeDay: boolean;
  onDone: (draft: Draft) => void;
  onClose: () => void;
}) {
  const [day, setDay] = useState<string | null>(draft.day || null);
  const [principal, setPrincipal] = useState<number | null>(draft.principal);
  const [Note, setNote] = useState(draft.Note);
  const [wrong, setWrong] = useState<{ day?: string | null; principal?: string | null }>({});
  const [wasTried, setTried] = useState(false);
  const isChanged = day !== draft.day || principal !== draft.principal || Note !== draft.Note;
  useUnsaved(isChanged);
  const faults = chargeFaults(
    { ChargeDate: day, Principal: principal, Interest: draft.interest, Note, ProvNum: null, ClinicNum: null },
    {},
  );
  const done = async () => {
    setTried(true);
    if (!day || wrong.day || wrong.principal || faults.Note) return false;
    onDone({ ...draft, day, principal: principal ?? 0, Note });
    onClose();
    return true;
  };
  return (
    <Panel
      title={isNew ? "Add Charge" : "Payment Plan Charge"}
      about="It is stored when the plan is saved."
      isNarrow
      onClose={onClose}
      isUnsaved={isChanged}
      onSave={done}
    >
      <Fields>
        <DateField
          label="Date"
          value={day}
          fault={wasTried ? (wrong.day ?? faults.ChargeDate) : null}
          readOnly={hasRate && !mayChangeDay}
          onChange={(next, fault) => {
            setDay(next);
            setWrong((now) => ({ ...now, day: fault }));
          }}
        />
        <MoneyField
          label="Principal"
          value={principal}
          readOnly={hasRate}
          {...(draft.principal < 0 && { max: 0 })}
          onChange={(next, fault) => {
            setPrincipal(next);
            setWrong((now) => ({ ...now, principal: fault }));
          }}
        />
        {!isAdjustment(draft) && (
          <TextField label="Interest" align="right" value={showMoney(draft.interest)} readOnly onChange={() => {}} />
        )}
      </Fields>
      <NoteField kind="Adjustment" label="Note" value={Note} fault={wasTried ? faults.Note : null} onChange={setNote} />
    </Panel>
  );
}
