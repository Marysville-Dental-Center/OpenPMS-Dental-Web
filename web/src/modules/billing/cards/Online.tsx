// SPDX-License-Identifier: AGPL-3.0-or-later
// Payments that patients made online: staff look at each, and mark it as processed in the payment itself.
import { useMemo, useState } from "react";
import { useRights } from "../../../app/rights";
import { upright, useMedia } from "../../../app/useMedia";
import { DateField } from "../../../ui/DateField";
import { addDays, type Day, shortDate, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { showMoney, toCents } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Foot, Trouble, useGo, useGoToAccount } from "../parts";
import { useAll } from "../useAll";
import { CardHead } from "./CardHead";
import { nameOfPatient, type OnlinePayment as Payment, type Source, sources, statusText } from "./responses";

const rowKey = ({ PayNum }: Payment) => PayNum;

export function Online({ words }: { words: Words }) {
  const today = useToday();
  const { missing } = useRights();
  const [from, setFrom] = useState<Day>(() => addDays(today, -30));
  const [to, setTo] = useState<Day | null>(today);
  const [status, setStatus] = useState<Payment["ProcessStatus"] | "All">("OnlinePending");
  const [chosen, setChosen] = useState<ReadonlySet<Source>>(new Set());
  const [clinics, setClinics] = useState<ReadonlySet<number>>(new Set());
  const off = missing("PaymentCreate", { day: today });
  const query = useMemo(
    () => ({
      DateFrom: from,
      ...(to && { DateTo: to }),
      ...(status !== "All" && { ProcessStatuses: [status] }),
      ...(chosen.size > 0 && { Sources: [...chosen] }),
      ...(clinics.size > 0 && { ClinicNums: [...clinics] }),
      Limit: 1000,
    }),
    [from, to, status, chosen, clinics],
  );
  const { items, error, refetch } = useAll("listOnlinePayments", query, { isOn: !off.why });
  const go = useGo();
  const goToAccount = useGoToAccount();
  const openPayment = ({ PayNum }: Payment) => go(`/payments/${PayNum}`);
  const isUpright = useMedia(upright);
  const columns: readonly Column<Payment>[] = [
    ...(words.clinics.length > 0
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 90,
            text: ({ ClinicNum }: Payment) => words.clinic(ClinicNum) || "Unassigned",
          },
        ]
      : []),
    {
      id: "patient",
      head: "Patient",
      width: 120,
      grow: 1,
      text: ({ PatientName }) => nameOfPatient(PatientName) || "UNKNOWN",
      look: () => ({ isBold: true }),
    },
    {
      id: "date",
      head: "Date",
      width: 84,
      text: ({ PayDate }) => shortDate(PayDate),
      sortBy: ({ PayDate }) => PayDate,
    },
    {
      id: "amount",
      head: "Amount",
      width: 80,
      align: "right",
      text: ({ PayAmt }) => showMoney(toCents(PayAmt)),
      sortBy: ({ PayAmt }) => PayAmt,
    },
    {
      id: "status",
      head: "Status",
      width: 130,
      ...(isUpright && { isExtra: true }),
      text: ({ ProcessStatus }) => statusText[ProcessStatus],
    },
    { id: "note", head: "Note", width: 160, grow: 2, isWrapped: true, text: ({ PayNote }) => PayNote },
  ];
  return (
    <div className={styles.page}>
      <CardHead view="online" entries={[{ text: "Refresh", onSelect: () => void refetch() }]} />
      <div className={styles.filters}>
        <DateField label="From" value={from} onChange={() => {}} onDone={(day) => day && setFrom(day)} />
        <DateField label="To" value={to} onChange={() => {}} onDone={setTo} />
        <ChoiceField
          label="Status"
          value={status}
          choices={[
            { value: "All" as const, text: "All" },
            ...(["OnlinePending", "OnlineProcessed", "OfficeProcessed"] as const).map((value) => ({
              value,
              text: statusText[value],
            })),
          ]}
          onChange={setStatus}
        />
        <PickManyField
          label="Payment Source"
          things="sources"
          none="All"
          choices={sources}
          values={chosen}
          onChange={setChosen}
        />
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
      </div>
      {off.why ? (
        <p className={styles.quiet}>{off.why}</p>
      ) : error && !items ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !items ? (
        <Loading>Loading the online payments</Loading>
      ) : (
        <>
          <div className={styles.list}>
            <Grid
              label="Online payments"
              rows={items}
              columns={columns}
              rowKey={rowKey}
              startsCompact
              onOpen={openPayment}
              menu={([one]) =>
                one
                  ? [
                      { text: "Open Payment", icon: "open", keys: "Enter", onSelect: () => openPayment(one) },
                      {
                        text: "Go to Account",
                        icon: "account",
                        onSelect: () => goToAccount(one.PatNum),
                        ...missing("AccountModule"),
                      },
                    ]
                  : []
              }
              empty="No online payments."
            />
          </div>
          <Foot>
            <span>
              <strong>{items.length}</strong> {items.length === 1 ? "payment" : "payments"}
            </span>
          </Foot>
        </>
      )}
    </div>
  );
}
