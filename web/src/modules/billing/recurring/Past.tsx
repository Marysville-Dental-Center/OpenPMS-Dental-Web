// SPDX-License-Identifier: AGPL-3.0-or-later
// The recurring charges of some days: what was charged, what failed and why.
import { useMemo, useState } from "react";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { useAsk } from "../../../ui/Dialog";
import { addMonths, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { type MarkKind, Status } from "../../../ui/Mark";
import type { MenuEntries } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { momentOf, momentText } from "../moments";
import { Days, Foot, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { useAll } from "../useAll";
import * as rules from "./due";
import { useSettle } from "./useSettle";

const pastKey = ({ RecurringChargeNum }: rules.Past) => RecurringChargeNum;
const nameOf = ({ PatientName }: rules.Past): string =>
  PatientName
    ? `${PatientName.LName}, ${PatientName.FName}${PatientName.MiddleI ? ` ${PatientName.MiddleI}` : ""}`
    : "UNKNOWN";
const kindOf = ({ ChargeStatus, InDoubt }: rules.Past): MarkKind =>
  InDoubt || ChargeStatus === "NotYetCharged" ? "attention" : ChargeStatus === "ChargeSuccessful" ? "good" : "danger";

export function Past({ words }: { words: Words }) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const settle = useSettle();
  const { missing } = useRights();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [days, setDays] = useState({ from: addMonths(today, -1), to: today });
  const [statuses, setStatuses] = useState<ReadonlySet<rules.Status>>(new Set());
  const [who, setWho] = useState<"all" | "automated" | "manual">("all");
  const [clinics, setClinics] = useState<ReadonlySet<number>>(new Set());
  const [wrong, setWrong] = useState<string | null>(null);
  const query = useMemo(
    () => ({
      DateFrom: days.from,
      DateTo: days.to,
      Limit: 1000,
      ...(statuses.size > 0 && { Statuses: [...statuses] }),
      ...(who !== "all" && { IsAutomated: who === "automated" }),
      ...(clinics.size > 0 && { ClinicNums: [...clinics] }),
    }),
    [days, statuses, who, clinics],
  );
  const { items, error, refetch } = useAll("listRecurringChargeHistory", query);
  const removePending = useSave("deletePendingRecurringCharge").save;

  const columns = useMemo((): readonly Column<rules.Past>[] => {
    const less = isNarrow && { isExtra: true };
    const money = (
      id: string,
      head: string,
      amount: (row: rules.Past) => number,
      more: object = {},
    ): Column<rules.Past> => ({
      id,
      head,
      width: 78,
      align: "right",
      text: (row) => showMoney(toCents(amount(row))),
      sortBy: amount,
      ...more,
    });
    return [
      { id: "number", head: "PatNum", width: 60, isExtra: true, text: ({ PatNum }) => String(PatNum) },
      { id: "name", head: "Name", width: 120, grow: 2, text: nameOf, look: () => ({ isBold: true }) },
      ...(words.clinics.length > 0
        ? [{ id: "clinic", head: "Clinic", width: 80, text: (row: rules.Past) => words.clinic(row.ClinicNum) }]
        : []),
      {
        id: "time",
        head: "Date Charge",
        width: 130,
        text: (row) => momentText(momentOf(row.DateTimeCharge)),
        sortBy: (row) => row.DateTimeCharge,
      },
      {
        id: "status",
        head: "Charge Status",
        width: 110,
        text: rules.statusText,
        show: (row) => <Status kind={kindOf(row)}>{rules.statusText(row)}</Status>,
      },
      { id: "user", head: "User", width: 84, ...less, text: (row) => words.user(row.UserNum) || "Automated" },
      money("family", "Family Bal", ({ FamBal }) => FamBal, { ...less }),
      money("plan", "PayPlan Due", ({ PayPlanDue }) => PayPlanDue, { isExtra: true }),
      money("due", "Total Due", ({ TotalDue }) => TotalDue, { isExtra: true }),
      money("repeat", "Repeat Amt", ({ RepeatAmt }) => RepeatAmt, { ...(isUpright && { isExtra: true }) }),
      money("charge", "Charge Amt", ({ ChargeAmt }) => ChargeAmt),
    ];
  }, [words, isNarrow, isUpright]);

  const deletePending = async ({ RecurringChargeNum }: rules.Past) => {
    setWrong(null);
    const isSure = await ask({
      title: "Delete this pending recurring charge?",
      text: "Another user or service may be processing this card right now.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await removePending({ Path: { RecurringChargeNum } });
    void refetch();
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    tell({ kind: "done", text: "The pending charge is deleted." });
  };
  const settleIt = async (row: rules.Past) => {
    setWrong(null);
    const settled = await settle(row.RecurringChargeNum, nameOf(row), "card", "it is due again at the next run.");
    if (settled.outcome) tell({ kind: "done", text: "The charge is settled." });
    else if (settled.wrong) setWrong(settled.wrong);
    void refetch();
  };
  const menu = ([row]: readonly rules.Past[]): MenuEntries => {
    if (!row) return [];
    const mayCreate = missing("PaymentCreate", { day: today });
    return [
      {
        text: "Go to Account",
        icon: "account",
        keys: "Enter",
        onSelect: () => goToAccount(row.PatNum),
        ...missing("AccountModule"),
      },
      {
        text: "Open Payment",
        icon: "open",
        onSelect: () => go(`/payments/${row.PayNum}`),
        ...(!row.PayNum
          ? { why: "There is no payment." }
          : !row.PaymentExists
            ? { why: "This payment no longer exists." }
            : {}),
      },
      ...(row.InDoubt ? [{ text: "Settle", onSelect: () => void settleIt(row), ...mayCreate }] : []),
      "line",
      {
        text: "Delete Pending Charge",
        icon: "delete",
        isDanger: true,
        onSelect: () => void deletePending(row),
        ...(row.ChargeStatus === "NotYetCharged" && !row.InDoubt ? mayCreate : { why: "Only while it is pending." }),
      },
    ];
  };
  const count = (status: rules.Status) => (items ?? []).filter(({ ChargeStatus }) => ChargeStatus === status).length;
  return (
    <>
      <div className={styles.filters}>
        <Days from={days.from} to={days.to} onDays={(from, to) => setDays({ from, to })} />
        {words.clinics.length > 0 && (
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All clinics"
            choices={[
              { value: 0, text: "Unassigned" },
              ...words.clinics.map(({ num, name }) => ({ value: num, text: name })),
            ]}
            values={clinics}
            onChange={setClinics}
          />
        )}
        <PickManyField
          label="Charge Status"
          things="kinds"
          none="All"
          choices={rules.statuses}
          values={statuses}
          onChange={setStatuses}
        />
        <ChoiceField
          label="Sent by"
          value={who}
          choices={[
            { value: "all", text: "Automated and Manual" },
            { value: "automated", text: "Automated Only" },
            { value: "manual", text: "Manual Only" },
          ]}
          onChange={setWho}
        />
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {error && !items ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !items ? (
        <Loading>Loading the history</Loading>
      ) : (
        <>
          <div className={styles.list}>
            <Grid
              label="Recurring charges of these days"
              rows={items}
              columns={columns}
              rowKey={pastKey}
              startsCompact
              onOpen={({ PatNum }) => goToAccount(PatNum)}
              note={({ ErrorMsg }) => ErrorMsg || undefined}
              noteFrom="name"
              menu={menu}
              empty="No recurring charges in these days."
            />
          </div>
          <Foot>
            <span>
              <strong>{items.length}</strong> {items.length === 1 ? "charge" : "charges"}
            </span>
            <span>{`${count("ChargeSuccessful")} successful`}</span>
            <Status kind="danger">{`${count("ChargeFailed")} failed`}</Status>
            <Status kind="danger">{`${count("ChargeDeclined")} declined`}</Status>
          </Foot>
        </>
      )}
    </>
  );
}
