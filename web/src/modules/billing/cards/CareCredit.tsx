// SPDX-License-Identifier: AGPL-3.0-or-later
// What CareCredit answered: purchases and refunds, the QuickScreens of the batch, and its errors.

import { useMemo, useState } from "react";
import { useCareCredit } from "../../../app/careCredit";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { showMoney, toCents } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { clinicsAtFirst, type Words } from "../lists";
import { Days, Foot, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { CardHead } from "./CardHead";
import * as rules from "./responses";

const rowKey = ({ CareCreditWebResponseNum }: rules.Response) => CareCreditWebResponseNum;
const atOnce = 1000;

export function CareCredit({ words }: { words: Words }) {
  const today = useToday();
  const { missing } = useRights();
  const [part, setPart] = useState<rules.Part>("Approved");
  const [{ from, to }, setDays] = useState<{ from: Day; to: Day }>({ from: today, to: today });
  // Nothing else is chosen for it there, so it begins as the picker does (ComboBoxClinicPicker:865).
  const [clinics, setClinics] = useState(() => clinicsAtFirst(words, "Unassigned"));
  const [patient, setPatient] = useState<number | null>(null);
  const [states, setStates] = useState<ReadonlySet<string>>(new Set());
  const [hasAcknowledged, setAcknowledged] = useState(false);
  const [marked, setMarked] = useState<ReadonlySet<string | number>>(new Set());
  const [wrong, setWrong] = useState<string | null>(null);
  const tell = useTell();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const acknowledge = useSave("acknowledgeCareCreditErrors");
  const reprocess = useSave("reprocessCareCreditBatches");
  const careCredit = useCareCredit();
  /** Its page is open: a second one would give the money back twice. */
  const [isRefunding, setRefunding] = useState(false);
  const refund = async (one: rules.Response) => {
    setRefunding(true);
    const isOpen = await careCredit.refund(one, "TransactionList", () => {
      setRefunding(false);
      void refetch();
    });
    if (!isOpen) setRefunding(false);
  };
  const query = useMemo(
    () => ({
      View: part,
      DateFrom: from,
      DateTo: to,
      ...(clinics.size > 0 && { ClinicNums: [...clinics] }),
      ...(patient !== null && { PatNum: patient }),
      ...(part === "BatchScreens" && states.size > 0 && { Statuses: [...states] }),
      ...(part === "BatchErrors" && { IncludeAcknowledged: hasAcknowledged }),
      Limit: atOnce,
    }),
    [part, from, to, clinics, patient, states, hasAcknowledged],
  );
  const { data, error, refetch } = useApi("listCareCreditResponses", { Query: query });
  const rows = data?.data.Items;
  const chosen = (rows ?? []).filter((row) => marked.has(rowKey(row)));

  const doAcknowledge = async () => {
    setWrong(null);
    const saved = await acknowledge.save({ Body: { CareCreditWebResponseNums: rules.toAcknowledge(chosen) } });
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    tell({ kind: "done", text: rules.acknowledgedText(saved.data) });
    setMarked(new Set());
    void refetch();
  };
  const doReprocess = async () => {
    setWrong(null);
    const saved = await reprocess.save({ Body: { CareCreditWebResponseNums: rules.expired(chosen) } });
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    tell({ kind: "done", text: "Expired batches reprocessed." });
    setMarked(new Set());
    void refetch();
  };

  const isUpright = useMedia(upright);
  const least = isUpright && { isExtra: true };
  const day = (
    id: string,
    head: string,
    of: (row: rules.Response) => string | null | undefined,
  ): Column<rules.Response> => ({
    id,
    head,
    width: 96,
    text: (row) => shortDate(of(row)?.slice(0, 10)),
    sortBy: (row) => of(row) ?? null,
  });
  const columns: readonly Column<rules.Response>[] = [
    {
      id: "patient",
      head: "Patient",
      width: 130,
      grow: 1,
      text: ({ PatientName }) => rules.nameOfPatient(PatientName),
      look: () => ({ isBold: true }),
    },
    ...(part === "Approved"
      ? [
          {
            id: "amount",
            head: "Amount",
            width: 80,
            align: "right" as const,
            text: ({ Amount = 0 }: rules.Response) => showMoney(toCents(Amount)),
            sortBy: ({ Amount = 0 }: rules.Response) => Amount,
          },
          day("date", "Date", ({ DateTimeCompleted }) => DateTimeCompleted),
          { id: "type", head: "Tran Type", width: 100, text: ({ TransType }: rules.Response) => TransType },
        ]
      : part === "BatchScreens"
        ? [
            day("date", "Date", ({ DateTimeEntry }) => DateTimeEntry),
            day("processed", "Date Processed", ({ DateTimeOfStatus }) => DateTimeOfStatus),
          ]
        : [
            day("date", "Date", ({ DateTimeLastError }) => DateTimeLastError),
            ...(hasAcknowledged ? [day("acknowledged", "Date Ack", ({ DateTimeCompleted }) => DateTimeCompleted)] : []),
          ]),
    ...(words.hasClinics
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 90,
            ...least,
            text: ({ ClinicNum }: rules.Response) => words.clinic(ClinicNum) || "Unassigned",
          },
        ]
      : []),
    ...(part === "Approved"
      ? []
      : [
          {
            id: "status",
            head: "Status",
            width: 140,
            text: ({ ProcessingStatus }: rules.Response) => rules.stateText(ProcessingStatus),
          },
        ]),
    ...(part === "BatchErrors"
      ? [
          {
            id: "error",
            head: "Description",
            width: 170,
            grow: 2,
            isWrapped: true,
            text: ({ ErrorDescription }: rules.Response) => ErrorDescription ?? "",
          },
          {
            id: "closed",
            head: "Merchant Closed",
            width: 110,
            align: "center" as const,
            ...least,
            text: ({ IsMerchantClosed }: rules.Response) => (IsMerchantClosed ? "X" : ""),
          },
        ]
      : [{ id: "ref", head: "Ref ID", width: 110, ...least, text: ({ RefNumber = "" }: rules.Response) => RefNumber }]),
  ];
  const canMark = part !== "Approved";
  return (
    <div className={styles.page}>
      <CardHead view="carecredit" entries={[{ text: "Refresh", onSelect: () => void refetch() }]} />
      <div className={styles.filters}>
        <ChoiceField
          label="Show"
          value={part}
          choices={rules.parts}
          onChange={(next) => {
            setPart(next);
            setMarked(new Set());
          }}
        />
        <Days from={from} to={to} onDays={(first, last) => setDays({ from: first, to: last })} />
        {part === "BatchScreens" && (
          <PickManyField
            label="Status"
            things="states"
            none="All"
            choices={rules.batchStates}
            values={states}
            onChange={setStates}
          />
        )}
        {words.hasClinics && (
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All clinics"
            choices={[...words.clinicChoices]}
            values={clinics}
            onChange={setClinics}
          />
        )}
        <PatientField label="Patient" value={patient} canBeNone none="All" onChange={setPatient} />
        {part === "BatchErrors" && (
          <CheckField label="Include acknowledged" checked={hasAcknowledged} onChange={setAcknowledged} />
        )}
        {part === "BatchErrors" && (
          <Button
            busy={acknowledge.isSaving}
            onPress={() => void doAcknowledge()}
            {...(rules.toAcknowledge(chosen).length === 0 && { why: "No errors are marked that wait for it." })}
          >
            Acknowledge
          </Button>
        )}
        {part === "BatchScreens" && (
          <Button
            busy={reprocess.isSaving}
            onPress={() => void doReprocess()}
            {...(rules.expired(chosen).length === 0 && { why: "No expired batches are selected to reprocess." })}
          >
            Reprocess
          </Button>
        )}
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {error && !rows ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !rows ? (
        <Loading>Loading CareCredit</Loading>
      ) : (
        <>
          {(data?.data.TotalCount ?? 0) > rows.length && (
            <Bar kind="info">There are more than these. Choose fewer days to see the others.</Bar>
          )}
          <div className={styles.list}>
            <Grid
              label="CareCredit"
              rows={rows}
              columns={columns}
              rowKey={rowKey}
              startsCompact
              {...(canMark && { selection: "many", hasChecks: true, selected: marked, onSelect: setMarked })}
              onOpen={({ PatNum }) => goToAccount(PatNum)}
              menu={([one]) =>
                one
                  ? [
                      {
                        text: "Go to Account",
                        icon: "account",
                        keys: "Enter",
                        onSelect: () => goToAccount(one.PatNum),
                        ...missing("AccountModule"),
                      },
                      ...(part === "Approved"
                        ? [
                            {
                              text: "Open Payment",
                              icon: "open" as const,
                              onSelect: () => go(`/payments/${one.PayNum}`),
                              ...(!one.PayNum && { why: "There is no payment on the account." }),
                            },
                            ...(one.TransType === "Purchase"
                              ? [
                                  {
                                    text: "Process Refund",
                                    onSelect: () => void refund(one),
                                    ...(isRefunding
                                      ? { why: "CareCredit's page is open for a refund." }
                                      : missing("PaymentCreate", { day: today })),
                                  },
                                ]
                              : []),
                          ]
                        : []),
                    ]
                  : []
              }
              empty="Nothing in these days."
            />
          </div>
          <Foot>
            <span>
              <strong>{rows.length}</strong> shown
            </span>
            {chosen.length > 0 && <span>{`${chosen.length} marked`}</span>}
          </Foot>
        </>
      )}
    </div>
  );
}
