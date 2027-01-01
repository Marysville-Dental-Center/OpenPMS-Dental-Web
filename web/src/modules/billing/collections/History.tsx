// SPDX-License-Identifier: AGPL-3.0-or-later
// What went to the collection agency and what came of it, and beside it the one message, field by field.
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { PatientField } from "../../../app/PatientField";
import { usePatient } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { addDays, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { showMoney, toCents } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { Table } from "../eras/EraClaimDetails";
import type { Words } from "../lists";
import { momentOf, momentText } from "../moments";
import { Days, Foot, Trouble, useGoToAccount, wordsFor } from "../parts";
import { allTransTypes, serviceText, transText } from "./accounts";
import { meaningOf } from "./sending";

type Row = Schemas["SystemTransworldHistoryRow"];
type Status = "Active" | "Suspended" | "Inactive";
const statuses: readonly Status[] = ["Active", "Suspended", "Inactive"];
const rowKey = ({ TsiTransLogNum }: Row) => TsiTransLogNum;
const nameOf = ({ PatientName, PatNum }: Row) =>
  PatientName
    ? `${PatientName.LName}, ${PatientName.FName}${PatientName.MiddleI ? ` ${PatientName.MiddleI}` : ""}`
    : `#${PatNum}`;
/** So many at first, and so many more each time. */
const step = 500;

export function History({
  words,
  hasNumbers,
  clientIds,
}: {
  words: Words;
  hasNumbers: boolean;
  /** The agency's numbers that are in use now. */
  clientIds: readonly string[];
}) {
  const today = useToday();
  const { PatNum } = usePatient();
  const { missing } = useRights();
  const goToAccount = useGoToAccount();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [days, setDays] = useState({ from: addDays(today, -1), to: today });
  const [family, setFamily] = useState(PatNum);
  const [types, setTypes] = useState<ReadonlySet<string>>(new Set());
  const [states, setStates] = useState<ReadonlySet<Status>>(new Set());
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [clinics, setClinics] = useState<ReadonlySet<number>>(new Set());
  const [Limit, setLimit] = useState(step);
  const [chosen, setChosen] = useState<number | null>(null);
  const Query = useMemo(
    () => ({
      DateFrom: days.from,
      DateTo: days.to,
      Limit,
      ...(family !== null && { FamilyOf: family }),
      ...(types.size > 0 && { TransTypes: [...types] }),
      ...(states.size > 0 && { AccountStatuses: [...states] }),
      ...(ids.size > 0 && { ClientIds: [...ids] }),
      ...(clinics.size > 0 && { ClinicNums: [...clinics] }),
    }),
    [days, family, types, states, ids, clinics, Limit],
  );
  const answer = useApi("listTransworldHistory", { Query }, { keepsLast: true });
  const { Items: rows = [], TotalCount = 0, ClientIds: everUsed = [] } = answer.data?.data ?? {};
  const row = rows.find((one) => one.TsiTransLogNum === chosen);
  const columns = useMemo((): readonly Column<Row>[] => {
    const less = isNarrow && { isExtra: true };
    return [
      {
        id: "guarantor",
        head: "Guarantor",
        width: 120,
        grow: 2,
        isFixed: true,
        text: (one) => (hasNumbers ? `${one.PatNum} - ` : "") + nameOf(one),
        look: () => ({ isBold: true }),
      },
      ...(words.clinics.length > 0
        ? [{ id: "clinic", head: "Clinic", width: 80, text: (one: Row) => words.clinic(one.ClinicNum) }]
        : []),
      { id: "user", head: "User", width: 76, ...less, text: (one) => words.user(one.UserNum) },
      { id: "type", head: "Trans Type", width: 110, grow: 1, text: (one) => transText(one.TransType) },
      {
        id: "time",
        head: "Trans Date Time",
        width: 130,
        text: (one) => momentText(momentOf(one.TransDateTime)),
        sortBy: (one) => one.TransDateTime,
      },
      { id: "service", head: "Service Type", width: 110, isExtra: true, text: (one) => serviceText(one.ServiceType) },
      { id: "code", head: "Service Code", width: 84, isExtra: true, text: (one) => codeText(one.ServiceCode) },
      { id: "client", head: "Client ID", width: 84, isExtra: true, text: (one) => one.ClientId },
      {
        id: "amount",
        head: "Trans Amt",
        width: 76,
        align: "right",
        ...(isUpright && { isExtra: true }),
        text: (one) => showMoney(toCents(one.TransAmt)),
        sortBy: (one) => one.TransAmt,
      },
      {
        id: "balance",
        head: "Account Bal",
        width: 80,
        align: "right",
        text: (one) => showMoney(toCents(one.AccountBalance)),
        sortBy: (one) => one.AccountBalance,
      },
      { id: "key", head: "Key Type", width: 90, isExtra: true, text: (one) => one.FKeyType },
    ];
  }, [words, hasNumbers, isNarrow, isUpright]);
  const inUse = new Set(clientIds);
  return (
    <>
      <div className={styles.filters}>
        <Days from={days.from} to={days.to} onDays={(from, to) => setDays({ from, to })} />
        <PatientField label="Family of" value={family} canBeNone none="All" onChange={setFamily} />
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
          label="Trans Types"
          things="types"
          none="All"
          choices={allTransTypes.map((value) => ({ value, text: transText(value) }))}
          values={types}
          onChange={setTypes}
        />
        <PickManyField
          label="Account Statuses"
          things="statuses"
          none="All"
          choices={statuses.map((value) => ({ value, text: value }))}
          values={states}
          onChange={setStates}
        />
        <PickManyField
          label="Client IDs"
          things="numbers"
          none="All"
          choices={[...new Set([...clientIds, ...everUsed])].map((value) => ({
            value,
            text: inUse.has(value) ? value : `${value} (no longer used)`,
          }))}
          values={ids}
          onChange={setIds}
        />
      </div>
      {answer.error && !answer.data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !answer.data ? (
        <Loading>Loading the history</Loading>
      ) : (
        <>
          <div className={row ? styles.sides : undefined}>
            <div className={styles.inCard} aria-busy={answer.isPlaceholderData}>
              <Grid
                label="Messages to and from the agency"
                rows={rows}
                columns={columns}
                rowKey={rowKey}
                startsCompact
                selected={new Set(chosen === null ? [] : [chosen])}
                onSelect={([key]) => setChosen(key === undefined ? null : Number(key))}
                rowLook={(one) =>
                  // The ones that went together in the message that is chosen.
                  row?.TransType === "Agg" && one.AggTransLogNum === row.TsiTransLogNum ? { isBold: true } : undefined
                }
                menu={([one]) =>
                  one
                    ? [
                        {
                          text: "Go to Account",
                          icon: "account",
                          onSelect: () => goToAccount(one.PatNum),
                          ...missing("AccountModule"),
                        },
                      ]
                    : []
                }
                empty="Nothing in these days."
              />
            </div>
            {row && <Message key={row.TsiTransLogNum} row={row} />}
          </div>
          <Foot>
            <span>
              <strong>{TotalCount}</strong> {TotalCount === 1 ? "message" : "messages"}
            </span>
            {rows.length < TotalCount && (
              <Button busy={answer.isFetching} onPress={() => setLimit(Limit + step)}>
                Show more
              </Button>
            )}
          </Foot>
        </>
      )}
    </>
  );
}

const codeText = (code: string): string => (code === "BadCheck" ? "Bad Check" : code);

function Message({ row }: { row: Row }) {
  const answer = useApi("getTransworldMessage", { Path: { TsiTransLogNum: row.TsiTransLogNum } });
  const fields = answer.data?.data.Fields;
  return (
    <Card title="Message">
      <div className={styles.stack}>
        <Facts
          facts={[
            { name: "Client ID", value: row.ClientId },
            { name: "Service Type", value: serviceText(row.ServiceType) },
            { name: "Service Code", value: codeText(row.ServiceCode) },
            { name: "Key Type", value: row.FKeyType },
          ]}
        />
        {answer.error && !fields ? (
          <p role="alert">{wordsFor(answer.error)}</p>
        ) : !fields ? (
          <Loading>Loading the message</Loading>
        ) : fields.length === 0 ? (
          <p className={styles.quiet}>It was kept here only, and not sent to the agency.</p>
        ) : (
          <Table
            label="Fields of this message"
            heads={[{ text: "Field" }, { text: "Value" }]}
            rows={fields.map(({ Name, Value, IsHidden }, at) => {
              const meaning = IsHidden ? "" : meaningOf(Name, Value, transText);
              return {
                key: `${at} ${Name}`,
                cells: [Name, IsHidden ? "Hidden" : [Value, meaning && `(${meaning})`].filter(Boolean).join(" ")],
              };
            })}
          />
        )}
      </div>
    </Card>
  );
}
