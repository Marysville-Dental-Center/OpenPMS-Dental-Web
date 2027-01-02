// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Claim Procedure beside the claim, or beside the procedure: what was worked out stands next to what one types over it, and while one
// types the API works it out anew.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { type Lists as AppLists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { worksIn } from "../adjustment/rules";
import { type Lists, useAccountLists } from "../lists";
import { cents, date } from "../words";
import { AllowedAmount } from "./AllowedAmount";
import styles from "./Claim.module.css";
import { planName } from "./claim-facts";
import {
  type Amount,
  capitationWriteOff,
  type From,
  hasEstimate,
  isCapitation,
  isPaidStatus,
  limited,
  type OfPayment,
  type Override,
  partsOf,
  patientPortion,
  paymentRowPreview,
  paymentStatuses,
  previewOf,
  type RowChanges,
  type RowFields,
  rowBody,
  rowFaults,
  rowFields,
  rowHolds,
  statusFault,
  statusNames,
  type Window,
  workedBody,
} from "./claim-procedure";
import type { ClaimProc } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { screensOf } from "./saves";

export const title = "Edit Claim Procedure";
type More = AppLists<"Prefs" | "FeeScheds" | "ProviderClinicLinks" | "UserClinics" | "Userods">;

export function ClaimProcedure({
  ClaimProcNum,
  from,
  onClose,
}: {
  ClaimProcNum: number;
  from: From;
  onClose: () => void;
}) {
  const own = useAccountLists();
  const more = useLists("Prefs", "FeeScheds", "ProviderClinicLinks", "UserClinics", "Userods");
  const { isKnown } = useRights();
  const answer = useApi("getClaimProcEditData", { Path: { ClaimProcNum } }, { keepsLast: true });
  const error = answer.error ?? own.error ?? more.error;
  if (answer.data && own.lists && more.lists && isKnown)
    return (
      <Form
        window={answer.data.data}
        from={from}
        lists={own.lists}
        more={more.lists}
        readAgain={async () => {
          const now = await answer.refetch();
          if (now.error instanceof ApiError && now.error.status === 404) return null;
          const row = now.data?.data.ClaimProc;
          return row && !now.isError ? { fields: rowFields(row), etag: row.ETag } : undefined;
        }}
        onClose={onClose}
      />
    );
  const isGone = answer.error instanceof ApiError && answer.error.status === 404;
  return (
    <Panel title={title} onClose={onClose}>
      {error ? (
        <Failed
          title={isGone ? "This claim procedure has been deleted." : "The claim procedure cannot be shown now."}
          {...(!isGone && {
            onRetry: () => {
              own.refetch();
              more.refetch();
              void answer.refetch();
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

/** So long after the last key, in milliseconds. */
const pause = 400;

/** What a form of a payment's row gives back. */
export interface PaymentRow extends OfPayment {
  /** What was changed, in the API's members, and what it was. */
  onBack: (changes: RowChanges, before: RowChanges) => void;
  /** The payment goes without the row. */
  onDelete: () => void;
}

/** The row with the estimate for what is typed, or as it is stored as long as nothing is. */
function useEstimate(
  window: Window,
  mine: RowFields,
  changes: Partial<RowFields>,
  from: From,
  ofPayment: OfPayment | undefined,
) {
  const Body = ofPayment ? paymentRowPreview(window, mine) : previewOf(window, changes, from);
  const text = JSON.stringify(Body);
  const [rested, setRested] = useState({ text, Body });
  useEffect(() => {
    if (rested.text === text) return;
    const timer = setTimeout(() => setRested({ text, Body }), pause);
    return () => clearTimeout(timer);
  });
  const isWanted = (ofPayment !== undefined || Object.keys(changes).length > 0) && hasEstimate(window, mine);
  // For the row as it is stored there is nothing to ask. In a payment it stands already with the payer's amounts.
  const isTyped = ofPayment !== undefined || rested.text !== JSON.stringify(previewOf(window, {}, from));
  const { data, error, isFetching } = useApi(
    "previewClaimEstimates",
    { Body: rested.Body },
    { isOn: isWanted && isTyped, keepsLast: true },
  );
  const row = isWanted ? data?.data.Items[0]?.ClaimProcs[0] : undefined;
  return {
    row: row ?? (window.ClaimProc as ClaimProc),
    isWaiting: isWanted && (isFetching || rested.text !== text),
    error: isWanted ? error : null,
  };
}

export function Form({
  window,
  from,
  ofPayment,
  lists,
  more,
  readAgain,
  onClose,
}: {
  window: Window;
  from: From;
  /** Then nothing is stored here. */
  ofPayment?: PaymentRow | undefined;
  lists: Lists;
  more: More;
  readAgain: Parameters<typeof useForm<RowFields>>[0]["readAgain"];
  onClose: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const memory = useQueryClient();
  const rights = useRights();
  const asking = useSaveAsking();
  const { save } = useSave("saveClaimProc");
  const { save: remove } = useSave("deleteClaimProc");
  const { save: saveProcedure } = useSave("saveProcedure");
  const { ClaimProc: row, Claim, Procedure, Fees } = window;
  const Path = { ClaimProcNum: window.ClaimProcNum };
  const screens = () => screensOf(memory, "getClaimEdit", "getAccountModule");
  const holds = rowHolds(window, from, rights, ofPayment);
  const isHeld = Boolean(holds.save.needs || holds.save.why);
  const mayBeLater = lists.isOn("FutureTransDatesAllowed") || lists.isOn("AllowFutureInsPayments");

  /** The procedure itself was not billed either: billing it here again takes that back. */
  const billAgain = async () => {
    const ofProcedure = { Path: { ProcNum: Procedure?.ProcNum ?? 0 } };
    try {
      const { etag } = await askApi("getProcedure", ofProcedure);
      const saved = await saveProcedure(
        { ...ofProcedure, Body: { NoBillIns: false, IsNoBillInsOwnOnly: true } },
        { ...(etag && { etag }) },
      );
      if (saved.ok) return;
      throw saved.error;
    } catch (error) {
      tell({ kind: "warning", text: `The procedure still says "Do Not Bill to Ins". ${wordsOf(error)}` });
    }
  };
  /** What is saved with it is worked out from just this, and not from what one typed a moment ago. */
  const estimateFor = async (mine: RowFields, changes: Partial<RowFields>) => {
    if (!hasEstimate(window, mine)) return undefined;
    const Body = ofPayment ? paymentRowPreview(window, mine) : previewOf(window, changes, from);
    const { data } = await askApi("previewClaimEstimates", { Body });
    return data.Items[0]?.ClaimProcs[0];
  };
  const form = useForm<RowFields>({
    stored: { fields: rowFields(row), etag: row.ETag },
    isNew: false,
    check: (mine, before) => {
      const faults = rowFaults(mine, before, window, { today, mayBeLater });
      if (!ofPayment || faults.DateCP || !mine.DateCP || !isPaidStatus(mine.Status)) return faults;
      // The payment is refused as a whole later, so it is said here.
      const may = rights.missing("InsPayEdit", { day: mine.DateCP });
      return may.needs || may.why ? { ...faults, DateCP: blockedText(may) ?? null } : faults;
    },
    send: async (mine, changes, etag) => {
      let estimate: ClaimProc | undefined;
      try {
        estimate = await estimateFor(mine, changes);
      } catch (error) {
        return { ok: false, error } as const;
      }
      const isPreAuth = Claim?.ClaimType === "PreAuth" && mine.Status !== "Preauth";
      const Body = {
        ...workedBody(row, estimate),
        ...rowBody(changes),
        ...(isPreAuth && { Status: "Preauth" as const }),
      };
      const { saved } = await asking((Answers) =>
        save(
          { Path, ...(from === "procedure" && { Query: { Context: "ProcEdit" } }), Body: { ...Body, Answers } },
          { ...(etag && { etag }), screens: screens() },
        ),
      );
      if (saved.ok) {
        if (isPreAuth)
          tell({ kind: "info", text: "Status of procedure was changed back to preauth to match status of claim." });
        if (row.NoBillIns && changes.NoBillIns === false && Procedure?.NoBillIns) await billAgain();
        for (const name of ["getClaimProc", "getProcedureEditData"])
          void memory.invalidateQueries({ queryKey: [name] });
      }
      return saved;
    },
    readAgain,
    words: wordsOf,
  });
  const { mine, before, faults, take, set } = form;
  const changes = Object.fromEntries(
    Object.entries(mine).filter(([name, value]) => value !== before[name as keyof RowFields]),
  ) as Partial<RowFields>;
  const estimate = useEstimate(window, mine, changes, from, ofPayment);
  const parts = partsOf(window, mine);

  /** Also as it was before: where the payer's amount can't be read, a 0 that somebody typed is an amount. */
  const typedIn = useRef(new Set<Amount>());
  /** Also when nothing was typed: the payer may allow more than the fee. */
  const giveBack = async ({ onBack }: PaymentRow, typed: Partial<RowFields>) => {
    try {
      const again = Object.fromEntries([...typedIn.current].map((name) => [name, mine[name]]));
      const back = { ...again, ...typed, ...limited(mine, await estimateFor(mine, typed)) };
      const names = Object.keys(back) as (keyof RowFields)[];
      onBack(rowBody(back), rowBody(Object.fromEntries(names.map((name) => [name, before[name]]))));
      return { ok: true, data: row, etag: null } as const;
    } catch (error) {
      return { ok: false, error } as const;
    }
  };
  const store = async () => {
    const isSaved = await (ofPayment ? form.sendWith((typed) => giveBack(ofPayment, typed)) : form.save());
    if (isSaved) onClose();
    return isSaved;
  };
  const drop = async () => {
    const isLast = row.IsTransfer
      ? "This Claim Procedure is part of an income transfer. Deleting this claim procedure will delete all of the income transfers for this claim. Continue?"
      : lists.isCanada && row.ProcNum && !Procedure?.ProcNumLab
        ? "Deleting this insurance payment will also delete the insurance payment for any attached labs. Continue?"
        : "Delete this estimate?";
    if (!(await ask({ title: "Delete this claim procedure?", text: isLast, yes: "Delete", isDanger: true }))) return;
    if (ofPayment) {
      ofPayment.onDelete();
      return onClose();
    }
    const isGone = await form.sendWith(
      (_, etag) =>
        remove(
          { Path, Query: { Context: "ClaimProcWindow", ...(from === "procedure" && { Opener: "ProcEdit" as const }) } },
          {
            ...(etag && { etag }),
            deletes: [{ name: "getClaimProcEditData", inputs: { Path } }],
            screens: screens(),
          },
        ),
      { isAnyway: true },
    );
    if (!isGone) return;
    void memory.invalidateQueries({ queryKey: ["getProcedureEditData"] });
    tell({ kind: "done", text: "The claim procedure was deleted." });
    onClose();
  };

  // ---- On the screen --------------------------------------------------------------------------------------------------------------------

  const scheduleOf = (number: number | null | undefined) =>
    number ? (more.FeeScheds.find((one) => one.FeeSchedNum === number)?.Description ?? "") : "";
  const code = lists.code(Procedure?.CodeNum);
  const description = Procedure
    ? [
        code?.ProcCode,
        Procedure.ToothNum && `#${toothShown(Procedure.ToothNum, lists.numbering)}`,
        code?.LaymanTerm || code?.Descript,
      ]
        .filter(Boolean)
        .join(" ")
    : "Total Payment";
  const providers = lists
    .all("Providers")
    .filter(
      (one) => one.ProvNum === mine.ProvNum || (!one.IsHidden && worksIn(row.ClinicNum ?? null, one.ProvNum, more)),
    )
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({ value: one.ProvNum, text: one.Abbr }));
  const plans = new Set(window.PayPlans.flatMap(({ PayPlanNum }) => PayPlanNum ?? []));
  if (row.PayPlanNum) plans.add(row.PayPlanNum);

  const pickStatus = (next: RowFields["Status"]) => {
    const why =
      ofPayment && !paymentStatuses.has(next)
        ? "A payment makes it received, supplemental, a preauthorization or a capitation claim."
        : statusFault(next, window);
    if (why) return tell({ kind: "info", text: why });
    // Of capitation the day of the payment is that of the work, so that aging is right.
    set({ Status: next, ...(next === "CapComplete" && { DateCP: Procedure?.ProcDate ?? null }) });
  };
  const worked = (amount: number | undefined) =>
    amount === undefined || amount === -1 ? "" : showMoney(cents(amount));
  const over = (label: string, name: Override, amount: string, readOnly = false) => (
    <tr key={name}>
      <th scope="row">{label}</th>
      <td className={styles.number}>{amount}</td>
      <td className={styles.field}>
        <MoneyField
          label={`${label}, override`}
          labelHidden
          value={mine[name]}
          readOnly={isHeld || readOnly}
          fault={faults[name]}
          onChange={(value, fault) => {
            take(name)(value, fault);
            if (name === "CopayOverride" && fault === null && isCapitation(mine.Status))
              set({ WriteOff: capitationWriteOff(window, value) });
          }}
        />
      </td>
    </tr>
  );
  const amount = (label: string, name: Amount, readOnly: boolean) => (
    <MoneyField
      label={label}
      value={mine[name]}
      fault={faults[name]}
      readOnly={isHeld || readOnly}
      onChange={(value, fault) => {
        typedIn.current.add(name);
        take(name)(value ?? 0, fault);
      }}
    />
  );
  const of = estimate.row;
  const isCopayRead = Boolean(Procedure?.ProcNumLab) || holds.copayAndPercent !== undefined;
  const portion = patientPortion(window, mine, of);
  const logs = [
    ...window.InsBlueBookLogs,
    ...(window.NextInsBlueBookLog ? [{ ...window.NextInsBlueBookLog, InsBlueBookLogNum: 0 }] : []),
  ];
  return (
    <Panel
      title={title}
      about={[description, planName(window, row.PlanNum, lists)].filter(Boolean).join(" · ")}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      {...(!isHeld && { onSave: store, ...(ofPayment && { saveText: "Take into the payment" }) })}
      message={
        form.trouble ? (
          <Bar kind="danger" onClose={() => form.say("")}>
            {form.trouble}
          </Bar>
        ) : (
          isHeld && <Bar kind="info">{`To read only. ${blockedText(holds.save)}`}</Bar>
        )
      }
      buttons={
        <Button kind="danger" {...holds.delete} onPress={() => void drop()}>
          Delete
        </Button>
      }
    >
      <div className={styles.panel}>
        <Facts
          facts={[
            {
              name: "Part of",
              value: row.ClaimNum
                ? "This is part of a claim."
                : "This is an estimate only. It has not been attached to a claim.",
            },
            ...(row.ProcDate ? [{ name: "Procedure Date", value: date(row.ProcDate) }] : []),
            ...(lists.hasClinics ? [{ name: "Clinic", value: lists.clinic(row.ClinicNum)?.Abbr ?? "" }] : []),
            ...(isPaidStatus(mine.Status) && row.DateEntry
              ? [{ name: "Pay Entry Date", value: date(row.DateEntry) }]
              : []),
          ]}
        />
        {from === "procedure" && Boolean(row.ClaimNum) && (
          <Bar kind="info">What the claim has of it can only be changed from within the claim.</Bar>
        )}
        {holds.isOnCheck && (
          <Bar kind="info">This is attached to an insurance check, so certain changes are not allowed.</Bar>
        )}
        {ofPayment && <Bar kind="info">Nothing of this is stored before the payment itself is saved.</Bar>}
        {!parts.isHistory && (
          <CheckField
            label="Do Not Bill to This Insurance"
            checked={mine.NoBillIns}
            readOnly={isHeld || holds.noBill}
            onChange={take("NoBillIns")}
          />
        )}
        <Fields>
          <ChoiceField
            label="Status"
            value={mine.Status}
            choices={statusNames}
            readOnly={isHeld || holds.status !== undefined}
            hint={isHeld ? undefined : holds.status}
            onChange={pickStatus}
          />
          <PickField
            label="Provider"
            none="None"
            value={mine.ProvNum}
            choices={providers}
            readOnly={isHeld || holds.provider}
            onChange={(ProvNum) => ProvNum && set({ ProvNum })}
          />
          {!parts.isHistory && (
            <>
              <DateField
                label="Payment Date"
                value={mine.DateCP}
                fault={faults.DateCP}
                readOnly={isHeld || holds.paymentDay}
                onChange={take("DateCP")}
              />
              <PickField
                label="Pay Tracking"
                none="None"
                canBeNone
                value={mine.ClaimPaymentTracking}
                choices={lists
                  .defs("ClaimPaymentTracking")
                  .filter((one) => !one.IsHidden || one.DefNum === mine.ClaimPaymentTracking)
                  .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
                readOnly={isHeld}
                onChange={take("ClaimPaymentTracking")}
              />
            </>
          )}
          {plans.size > 0 && (
            <PickField
              label="Attached to Insurance Payment Plan"
              none="None"
              canBeNone
              value={mine.PayPlanNum}
              choices={[...plans].map((number) => ({ value: number, text: `Payment plan ${number}` }))}
              readOnly={isHeld || holds.payPlan !== undefined}
              hint={isHeld ? undefined : holds.payPlan}
              onChange={take("PayPlanNum")}
            />
          )}
        </Fields>
        {parts.claim && !row.IsTransfer && (
          <Section title="On the claim">
            <Fields>
              {Procedure && (
                <>
                  <TextField
                    label="Code Sent to Ins"
                    value={mine.CodeSent}
                    readOnly={isHeld || holds.billed}
                    onChange={take("CodeSent")}
                  />
                  {amount("Fee Billed to Insurance", "FeeBilled", holds.billed)}
                </>
              )}
              {amount("Deductible", "DedApplied", holds.ofClaim)}
              {amount("Estimated Insurance Payment", "InsPayEst", holds.ofClaim)}
              {amount("Insurance Paid", "InsPayAmt", holds.insPay)}
              {amount("Write-off", "WriteOff", holds.writeOff)}
            </Fields>
            {ofPayment?.writeOffWhy && <p className={styles.quiet}>{ofPayment.writeOffWhy}</p>}
            {row.ClaimAdjReasonCodes && (
              <p className={styles.quiet}>{`Claim Adj Reason Code: ${row.ClaimAdjReasonCodes}`}</p>
            )}
          </Section>
        )}
        {parts.estimate && (
          <Section title="Estimate">
            <table className={styles.estimate} aria-label="Estimate" aria-busy={estimate.isWaiting}>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="only-read">What</span>
                  </th>
                  <th scope="col" className={styles.number}>
                    Worked out
                  </th>
                  <th scope="col" className={styles.number}>
                    Override
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{Fees?.FeeSched ? `Fee, ${scheduleOf(Fees.FeeSched)}` : "Fee"}</th>
                  <td className={styles.number}>{showMoney(feeShown(window))}</td>
                  <td />
                </tr>
                {!parts.isCapitation &&
                  over("Allowed Amt", "AllowedOverride", worked(Fees?.CarrierAllowed ?? undefined))}
                {over("Patient Copay", "CopayOverride", worked(of.CopayAmt), isCopayRead)}
                {!parts.isCapitation && (
                  <>
                    {over("Deductible", "DedEstOverride", worked(of.DedEst), Boolean(Procedure?.ProcNumLab))}
                    <tr>
                      <th scope="row">Percentage %</th>
                      <td className={styles.number}>{(of.Percentage ?? -1) < 0 ? "" : of.Percentage}</td>
                      <td className={styles.field}>
                        <TextField
                          label="Percentage %, override"
                          labelHidden
                          align="right"
                          inputMode="numeric"
                          value={mine.PercentOverride}
                          fault={faults.PercentOverride}
                          readOnly={isHeld || isCopayRead}
                          onChange={take("PercentOverride")}
                        />
                      </td>
                    </tr>
                    {over(
                      "Paid By Other Ins",
                      "PaidOtherInsOverride",
                      worked(of.PaidOtherIns),
                      Boolean(Procedure?.ProcNumLab),
                    )}
                    <tr>
                      <th scope="row">BaseEst (no max or deduct)</th>
                      <td className={styles.number}>{worked(of.BaseEst)}</td>
                      <td />
                    </tr>
                    {over("Insurance Estimate", "InsEstTotalOverride", worked(of.InsEstTotal))}
                  </>
                )}
                {mine.Status !== "CapComplete" &&
                  over("Write-off Estimate", "WriteOffEstOverride", worked(of.WriteOffEst), holds.writeOffEst)}
                <tr>
                  <th scope="row">Estimated Patient Portion</th>
                  <td className={styles.number}>{showMoney(portion)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
            {holds.copayAndPercent && <p className={styles.quiet}>{holds.copayAndPercent}</p>}
            {mine.Status === "CapComplete" && amount("Write-off", "WriteOff", holds.writeOff)}
            {estimate.error !== null && estimate.error !== undefined && (
              <Bar kind="warning">{`The estimate for what you have changed can't be read. ${wordsOf(estimate.error)}`}</Bar>
            )}
            {of.EstimateNote && <p className={styles.quiet}>{of.EstimateNote}</p>}
            <Facts
              facts={[
                { name: "Substitution Code", value: lists.code(Fees?.SubstCodeNum)?.ProcCode ?? "" },
                { name: "PPO Fee Schedule", value: scheduleOf(Fees?.PpoFeeSched) },
                { name: "Allowed Fee Schedule", value: scheduleOf(Fees?.AllowedFeeSched) },
              ].filter((one) => one.value)}
            />
            <AllowedAmount window={window} schedules={more.FeeScheds} lists={lists} />
          </Section>
        )}
        {!parts.isHistory && (
          <NoteField
            label="Remarks from EOB"
            rows={2}
            value={mine.Remarks}
            readOnly={isHeld}
            onChange={take("Remarks")}
          />
        )}
        {logs.length > 0 && (
          <Section title="Blue Book Log">
            <ul className={styles.logs}>
              {logs.map((one) => (
                <li key={one.InsBlueBookLogNum}>
                  <span>{one.InsBlueBookLogNum ? date(one.DateTEntry?.slice(0, 10)) : "With Save"}</span>
                  <span>{one.Description}</span>
                  <span className={styles.number}>{worked(one.AllowedFee)}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </Panel>
  );
}

const feeShown = ({ Procedure }: Window): Cents =>
  cents(Procedure?.ProcFee) * Math.max(1, (Procedure?.BaseUnits ?? 0) + (Procedure?.UnitQty ?? 0));
