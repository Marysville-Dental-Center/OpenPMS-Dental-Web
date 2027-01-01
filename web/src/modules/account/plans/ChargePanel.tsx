// SPDX-License-Identifier: AGPL-3.0-or-later
// Payment Plan Charge: one that is stored, from the account or from its plan, and the next one of a plan, made before its day.
import { useEffect, useRef } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { shortDate, timeText } from "../../../ui/dates";
import { Fields, NoteField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import {
  type Charge,
  type ChargeFields,
  chargeBody,
  chargeFaults,
  chargeFields,
  chargeHolds,
  isOnComingDay,
  nextBody,
} from "./charge";
import { usePlanSaves } from "./saves";

type Window = Schemas["PayPlanEditWindow"];
const title = "Payment Plan Charge";

interface Given {
  PayPlanNum: number;
  lists: Lists;
  /** Delete Charge, which asks. True when it is gone. Nothing for one that isn't stored yet. */
  onDelete?: (charge: Charge) => Promise<boolean>;
  onClose: () => void;
}

export function StoredCharge({ PayPlanChargeNum, ...given }: Given & { PayPlanChargeNum: number }) {
  const { PayPlanNum, onClose } = given;
  const plan = useApi("getPayPlanEdit", { Path: { PayPlanNum } }, { keepsLast: true });
  const charge = useApi("getPayPlanCharge", { Path: { PayPlanChargeNum } }, { old: { types: ["payplancharge.*"] } });
  const error = charge.error ?? plan.error;
  if (charge.data && plan.data)
    return (
      <Form
        {...given}
        window={plan.data.data}
        charge={charge.data.data}
        etag={charge.data.etag ?? undefined}
        readAgain={async () => {
          const now = await charge.refetch();
          if (now.error instanceof ApiError && now.error.status === 404) return null;
          return now.data && { fields: chargeFields(now.data.data), etag: now.data.etag ?? undefined };
        }}
      />
    );
  const isGone = error instanceof ApiError && error.status === 404;
  return (
    <Panel title={title} isNarrow onClose={onClose}>
      {error ? (
        <Failed
          title={isGone ? "This payment plan charge no longer exists." : "The charge cannot be shown now."}
          {...(!isGone && {
            onRetry: () => {
              void charge.refetch();
              void plan.refetch();
            },
          })}
        >
          <p>{isGone ? "Someone has deleted it meanwhile." : wordsOf(error)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

/** Add Charge. `window`: the plan as it was when somebody pressed it. */
export const NextCharge = ({
  window,
  charge,
  ...given
}: Omit<Given, "onDelete"> & { window: Window; charge: Charge }) => (
  <Form {...given} window={window} charge={charge} etag={undefined} readAgain={async () => undefined} />
);

function Form({
  PayPlanNum,
  lists,
  window,
  charge,
  etag,
  readAgain,
  onDelete,
  onClose,
}: Given & {
  window: Window;
  charge: Charge;
  etag: string | undefined;
  readAgain: Parameters<typeof useForm<ChargeFields>>[0]["readAgain"];
}) {
  const tell = useTell();
  const inPractice = useInPractice();
  const saves = usePlanSaves();
  const { save: note } = useSave("logAuditLines");
  const { missing } = useRights();
  const mayChangeDate = missing("PayPlanChargeDateEdit");
  const number = charge.PayPlanChargeNum || undefined;
  const isNew = number === undefined;
  const holds = chargeHolds(window, charge, mayChangeDate);
  const PayPlan = window.PayPlan;

  // Who may change the day of a plan with interest is noted when they open one.
  const isNoted = (PayPlan?.APR ?? 0) !== 0 && !mayChangeDate.needs && !mayChangeDate.why;
  const wasNoted = useRef(false);
  useEffect(() => {
    if (!number || !isNoted || wasNoted.current) return;
    wasNoted.current = true;
    void note({ Body: { Lines: [{ Kind: "PayPlanChargeOpened", PayPlanChargeNum: number }] } });
  }, [number, isNoted, note]);

  const addNext = (mine: ChargeFields) => saves.addCharge(PayPlanNum, nextBody(mine), window.WholeETag);
  const form = useForm<ChargeFields>({
    stored: { fields: chargeFields(charge), etag },
    isNew,
    check: (mine) => chargeFaults(mine, charge),
    send: (mine, changes, version) =>
      number === undefined ? addNext(mine) : saves.charge(number, chargeBody(changes), version ?? ""),
    readAgain,
    words: wordsOf,
  });
  const { mine, faults, take, set } = form;
  const save = async () => {
    // The next one is made as it stands, too.
    const isSaved = isNew && !form.isUnsaved ? await form.sendWith(() => addNext(mine)) : await form.save();
    if (!isSaved) return false;
    if (isNew) tell({ kind: "done", text: "The charge was added." });
    onClose();
    return true;
  };
  const moment = (at: string | null | undefined) => {
    if (!at) return "";
    const { day, minutes } = inPractice(at);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
  const isOff = holds.whole !== undefined;
  const providers = lists
    .all("Providers")
    .filter((one) => !one.IsHidden || one.ProvNum === mine.ProvNum)
    .map((one) => ({ value: one.ProvNum, text: one.Abbr }));
  const clinics = lists
    .all("Clinics")
    .filter((one) => !one.IsHidden || one.ClinicNum === mine.ClinicNum)
    .map((one) => ({ value: one.ClinicNum, text: one.Abbr }));
  return (
    <Panel
      title={isNew ? "Add Charge" : title}
      isNarrow
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      {...(!isOff && { onSave: save })}
      message={
        form.trouble ? (
          <Bar kind="danger" onClose={() => form.say("")}>
            {form.trouble}
          </Bar>
        ) : (
          isOff && <Bar kind="info">{holds.whole}</Bar>
        )
      }
      buttons={
        onDelete &&
        !isNew && (
          <Button
            kind="danger"
            {...(isOff && { why: holds.whole })}
            onPress={() => void onDelete(charge).then((isGone) => isGone && onClose())}
          >
            Delete
          </Button>
        )
      }
    >
      <Fields>
        <DateField
          label="Date"
          value={mine.ChargeDate}
          fault={faults.ChargeDate}
          readOnly={isOff || holds.date}
          hint={
            isOnComingDay(mine.ChargeDate, charge, window)
              ? "This charge date is the same as a future charge date. This will prevent the future charge from being issued."
              : undefined
          }
          onChange={take("ChargeDate")}
        />
        <MoneyField
          label="Principal"
          value={mine.Principal}
          fault={faults.Principal}
          readOnly={isOff || holds.principal}
          {...(holds.isBelowZero && { max: 0 })}
          onChange={take("Principal")}
        />
        {!holds.isBelowZero && (
          <MoneyField
            label="Interest"
            value={mine.Interest}
            fault={faults.Interest}
            readOnly={isOff || holds.interest}
            onChange={take("Interest")}
          />
        )}
        <PickField
          label="Provider"
          value={mine.ProvNum}
          choices={providers}
          readOnly={isOff || holds.provider}
          onChange={(ProvNum) => set({ ProvNum })}
        />
        {lists.hasClinics && (
          <PickField
            label="Clinic"
            value={mine.ClinicNum}
            choices={clinics}
            readOnly={isOff || holds.provider}
            onChange={(ClinicNum) => set({ ClinicNum })}
          />
        )}
      </Fields>
      <NoteField
        kind="Adjustment"
        label="Note"
        value={mine.Note}
        fault={faults.Note}
        readOnly={isOff}
        onChange={take("Note")}
      />
      {!isNew && (
        <Facts
          facts={[
            { name: "Date Entry", value: moment(charge.SecDateTEntry) },
            { name: "Date Edited", value: moment(charge.SecDateTEdit) },
          ]}
        />
      )}
    </Panel>
  );
}
