// SPDX-License-Identifier: AGPL-3.0-or-later
// A total payment that stands on a claim already: its amounts and its day changed, or the payment deleted.
import { useQueryClient } from "@tanstack/react-query";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { Fields, NoteField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { worksIn } from "../adjustment/rules";
import type { Lists } from "../lists";
import { date } from "../words";
import styles from "./Claim.module.css";
import type { ClaimProc, Data } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { screensOf } from "./saves";
import { type TotalFields, totalBody, totalFaults, totalFields, totalHolds } from "./total";

const title = "Total Payment";

export const TotalPayment = ({ ClaimProcNum, ...given }: Opened & { ClaimProcNum: number }) => (
  <OfClaim title={title} {...given}>
    {(read) => <Row {...read} ClaimProcNum={ClaimProcNum} onClose={given.onClose} />}
  </OfClaim>
);

/** The row by itself, as its version goes with the save. */
function Row({ ClaimProcNum, ...given }: { data: Data; lists: Lists; ClaimProcNum: number; onClose: () => void }) {
  const answer = useApi("getClaimProc", { Path: { ClaimProcNum } });
  const readAgain = async () => {
    const { data, isError } = await answer.refetch();
    if (data && !isError) return { fields: totalFields(data.data), etag: data.etag ?? undefined };
    return undefined;
  };
  if (answer.data)
    return <Form {...given} of={answer.data.data} etag={answer.data.etag ?? undefined} readAgain={readAgain} />;
  return (
    <Panel title={title} onClose={given.onClose}>
      {answer.error ? <Bar kind="danger">{wordsOf(answer.error)}</Bar> : <Loading />}
    </Panel>
  );
}

function Form({
  data,
  lists,
  of,
  etag,
  readAgain,
  onClose,
}: {
  data: Data;
  lists: Lists;
  of: ClaimProc;
  etag: string | undefined;
  readAgain: Parameters<typeof useForm<TotalFields>>[0]["readAgain"];
  onClose: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save } = useSave("saveClaimProc");
  const { save: remove } = useSave("deleteClaimProc");
  const clinicRows = useLists("Prefs", "ProviderClinicLinks", "UserClinics", "Userods").lists;
  const holds = totalHolds(of, useRights());
  const ClaimProcNum = of.ClaimProcNum ?? 0;
  const Path = { ClaimProcNum };
  const screens = () => screensOf(memory, "getClaimEdit", "getAccountModule");

  const form = useForm<TotalFields>({
    stored: { fields: totalFields(of), etag },
    isNew: false,
    check: (mine) => totalFaults(mine, of),
    send: async (_, changes, version) =>
      (
        await asking((Answers) =>
          save(
            { Path, Body: { ...totalBody(changes), Answers } },
            { ...(version && { etag: version }), screens: screens() },
          ),
        )
      ).saved,
    readAgain,
  });
  const { mine, faults, take } = form;
  const store = async () => {
    const isSaved = await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  const drop = async () => {
    const text = `The payment of ${date(of.DateCP)} comes off the claim. The procedures stay as they are.`;
    if (!(await ask({ title: "Delete this total payment?", text, yes: "Delete", isDanger: true }))) return;
    const isGone = await form.sendWith(
      (_, version) =>
        remove(
          { Path, Query: { Context: "ClaimProcWindow" } },
          {
            ...(version && { etag: version }),
            deletes: [{ name: "getClaimProc", inputs: { Path } }],
            screens: screens(),
          },
        ),
      { isAnyway: true },
    );
    if (!isGone) return;
    tell({ kind: "done", text: "The total payment was deleted." });
    onClose();
  };

  const providers = lists
    .all("Providers")
    .filter(
      (one) =>
        one.ProvNum === mine.ProvNum ||
        (!one.IsHidden && (!clinicRows || worksIn(of.ClinicNum ?? null, one.ProvNum, clinicRows))),
    )
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({
      value: one.ProvNum,
      short: one.Abbr,
      text: [one.LName, one.FName].filter(Boolean).join(", ") || one.Abbr,
    }));
  const plans = new Set((data.PaymentEntry?.PayPlans ?? []).flatMap(({ PayPlanNum }) => PayPlanNum ?? []));
  if (of.PayPlanNum) plans.add(of.PayPlanNum);
  const money = (name: "insPay" | "deduct" | "writeOff", label: string, readOnly = false) => (
    <MoneyField
      label={label}
      value={mine[name]}
      fault={faults[name]}
      readOnly={readOnly}
      onChange={(value, fault) => take(name)(value ?? 0, fault)}
    />
  );
  return (
    <Panel
      title={title}
      about={lists.carrier(data.InsPlans.find((one) => one.PlanNum === of.PlanNum)?.CarrierNum)}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={store}
      message={
        form.trouble && (
          <Bar kind="danger" onClose={() => form.say("")}>
            {form.trouble}
          </Bar>
        )
      }
      buttons={
        <Button kind="danger" onPress={() => void drop()} {...holds.delete}>
          Delete
        </Button>
      }
    >
      <div className={styles.panel}>
        {holds.isOnCheck && (
          <Bar kind="info">
            This payment is on an insurance check, so its amount and its day stay those of the check.
          </Bar>
        )}
        <Fields>
          {money("insPay", "Insurance Paid", holds.isOnCheck)}
          <DateField
            label="Payment Date"
            value={mine.DateCP}
            fault={faults.DateCP}
            readOnly={holds.isOnCheck}
            onChange={take("DateCP")}
          />
          {money("deduct", "Deductible")}
          {money("writeOff", "Write-off", holds.writeOff)}
          <PickField
            label="Provider"
            none="None"
            value={mine.ProvNum}
            choices={providers}
            readOnly={holds.provider}
            onChange={take("ProvNum")}
          />
          <PickField
            label="Payment Tracking"
            none="None"
            canBeNone
            value={mine.ClaimPaymentTracking}
            choices={lists
              .defs("ClaimPaymentTracking")
              .filter((one) => !one.IsHidden || one.DefNum === mine.ClaimPaymentTracking)
              .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={take("ClaimPaymentTracking")}
          />
          {plans.size > 0 && (
            <PickField
              label="Insurance Payment Plan"
              none="None"
              canBeNone
              value={mine.PayPlanNum}
              choices={[...plans].map((number) => ({ value: number, text: `Payment plan ${number}` }))}
              onChange={take("PayPlanNum")}
            />
          )}
        </Fields>
        <NoteField label="Remarks from EOB" rows={2} value={mine.Remarks} onChange={take("Remarks")} />
        <p className={styles.quiet}>{`Entered ${date(of.DateEntry)}`}</p>
      </div>
    </Panel>
  );
}
