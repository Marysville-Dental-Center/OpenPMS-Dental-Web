// SPDX-License-Identifier: AGPL-3.0-or-later
// The cards of a claim's page: how far it is, its procedures, its history, its payments, and what goes along with it.
import { type ReactNode, useMemo } from "react";
import { useLists } from "../../../app/lists";

import { Card } from "../../../ui/Card";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import { List, Part } from "../Part";
import styles from "./Claim.module.css";
import {
  claimFacts,
  type Fact,
  generalFacts,
  miscFacts,
  noPaymentText,
  separateFacts,
  trackedRows,
} from "./claim-facts";
import { type ClaimRow, type Data, storedTotals, type Totals } from "./claim-rows";
import { steps } from "./claim-state";
import type { About } from "./EditClaim";
import { paymentRows } from "./finalize";

type Given = { data: Data; lists: Lists };

const FactList = ({ facts }: { facts: readonly Fact[] }) => (
  <dl className={styles.facts}>
    {facts.map(({ name, value }) => (
      <div key={name} className={value.length > 60 ? styles.long : undefined}>
        <dt>{name}</dt>
        <dd>{value || "\u2013"}</dd>
      </div>
    ))}
  </dl>
);

export function ClaimHead({ data, lists, edit }: Given & { edit: ReactNode }) {
  return (
    <section className={styles.card} aria-label="Claim">
      <div className={styles.top}>
        <ol className={styles.steps}>
          {steps(data).map((one, at) => (
            <li key={one.name} className={styles[one.state]} aria-current={one.state === "now" ? "step" : undefined}>
              <i aria-hidden="true">{at + 1}</i>
              {[one.name, one.day].filter(Boolean).join(" ")}
            </li>
          ))}
        </ol>
        {edit}
      </div>
      <FactList facts={claimFacts(data, lists)} />
    </section>
  );
}

const amounts = [
  ["Fee", "fee", 58],
  ["Billed to Ins", "billed", 74],
  ["Deduct", "deduct", 54],
  ["Allowed", "allowed", 56],
  ["Ins Est", "insEst", 54],
  ["Ins Pay", "insPay", 54],
  ["Write-off", "writeOff", 60],
  ["Pat Resp", "patient", 60],
] as const satisfies readonly (readonly [string, keyof Totals, number])[];

/** In the order of Open PMS. What the practice doesn't show is there to be chosen at the head of a column. */
function columnsOf(totals: Totals, lists: Lists): readonly Column<ClaimRow>[] {
  const words = (id: string, width: number, text: (row: ClaimRow) => string, more: Partial<Column<ClaimRow>> = {}) => ({
    id,
    head: id,
    width,
    text,
    ...more,
  });
  return [
    words("#", 30, (row) => row.number),
    words("Date", 80, (row) => row.date, { sortBy: (row) => row.of.ProcDate ?? "", total: "Totals" }),
    words("Prov", 54, (row) => row.provider),
    words("Code", 56, (row) => row.code),
    words("Tth", 34, (row) => row.tooth),
    words("Description", 110, (row) => row.description, { grow: 1 }),
    ...amounts.map(
      ([id, name, width]): Column<ClaimRow> => ({
        id,
        head: id,
        width,
        align: "right",
        text: (row) => (row[name] === null ? "" : showMoney(row[name])),
        sortBy: (row) => row[name],
        total: showMoney(totals[name]),
        isExtra: name === "patient" && !lists.isOn("ClaimEditShowPatResponsibility"),
      }),
    ),
    words("Status", 54, (row) => row.status),
    words("Pmt", 36, (row) => (row.isPaid ? "X" : ""), { align: "center" }),
    words("Pay Tracking", 100, (row) => row.tracking, { isExtra: !lists.isOn("ClaimEditShowPayTracking") }),
    words("Remarks", 70, (row) => row.remarks),
  ];
}

const keyOf = (row: ClaimRow): Key => row.key;

export function Procedures({
  data,
  lists,
  rows,
  selected,
  onSelect,
  onOpen,
  actions,
}: Given & {
  rows: readonly ClaimRow[];
  selected: ReadonlySet<Key>;
  onSelect: (selected: ReadonlySet<Key>) => void;
  onOpen: (row: ClaimRow) => void;
  actions: ReactNode;
}) {
  const columns = useMemo(() => columnsOf(storedTotals(data, rows), lists), [data, rows, lists]);
  return (
    <Part title="Procedures" actions={actions} none={rows.length === 0 && "No procedures on this claim."}>
      <List>
        <Grid
          label="Procedures"
          rows={rows}
          columns={columns}
          rowKey={keyOf}
          selection="many"
          selected={selected}
          onSelect={onSelect}
          onOpen={onOpen}
          startsCompact
        />
      </List>
    </Part>
  );
}

type Tracked = ReturnType<typeof trackedRows>[number];
const historyColumns: readonly Column<Tracked>[] = [
  { id: "Date", head: "Date", width: 140, text: (row) => row.when, sortBy: (row) => row.at },
  { id: "Description", head: "Description", width: 120, grow: 1, text: (row) => row.description },
  { id: "Error", head: "Error", width: 90, text: (row) => row.error, isExtra: true },
  { id: "Log Note", head: "Log Note", width: 120, grow: 1, text: (row) => row.note, isWrapped: true },
  { id: "User", head: "User", width: 70, text: (row) => row.user },
];
const trackedKey = (row: Tracked) => row.key;

export function StatusHistory({
  data,
  lists,
  actions,
  onOpen,
}: Given & { actions: ReactNode; onOpen: (row: Tracked) => void }) {
  const users = useLists("Userods").lists?.Userods;
  const rows = useMemo(
    () => trackedRows(data, lists, (number) => users?.find((one) => one.UserNum === number)?.UserName ?? ""),
    [data, lists, users],
  );
  return (
    <Part title="Status History" actions={actions} none={rows.length === 0 && "Nothing was noted yet."}>
      <List>
        <Grid
          label="Status History"
          rows={rows}
          columns={historyColumns}
          rowKey={trackedKey}
          keepsOrder
          onOpen={onOpen}
        />
      </List>
    </Part>
  );
}

type Paid = ReturnType<typeof paymentRows>[number];
const paidColumns: readonly Column<Paid>[] = [
  { id: "Date", head: "Date", width: 88, text: (row) => row.date, sortBy: (row) => row.of.CheckDate },
  { id: "Type", head: "Type", width: 80, text: (row) => row.type },
  {
    id: "Amount",
    head: "Amount",
    width: 80,
    align: "right",
    text: (row) => showMoney(row.amount),
    sortBy: (row) => row.amount,
  },
  { id: "Check Num", head: "Check Num", width: 90, text: (row) => row.checkNum },
  { id: "Bank/Branch", head: "Bank/Branch", width: 90, text: (row) => row.bank, isExtra: true },
  { id: "Partial", head: "Partial", width: 60, align: "center", text: (row) => (row.isPartial ? "X" : "") },
  { id: "Note", head: "Note", width: 100, grow: 1, text: (row) => row.note },
];
const paidKey = (row: Paid) => row.key;

/** `children`: below the payments. */
export function Payments({
  data,
  lists,
  actions,
  onOpen,
  children,
}: Given & {
  actions: ReactNode /** The insurance payment itself. */;
  onOpen: (ClaimPaymentNum: number) => void;
  children: ReactNode;
}) {
  const rows = useMemo(() => paymentRows(data, lists), [data, lists]);
  return (
    <Part title="Insurance Payments" actions={actions}>
      {rows.length > 0 ? (
        <List>
          <Grid
            label="Insurance Payments"
            rows={rows}
            columns={paidColumns}
            rowKey={paidKey}
            onOpen={(row) => onOpen(row.key)}
          />
        </List>
      ) : (
        <div className={styles.padded}>
          <strong>No payment yet</strong>
          <p className={styles.quiet}>{noPaymentText(data)}</p>
        </div>
      )}
      <div className={styles.padded}>{children}</div>
    </Part>
  );
}

export function MoreOfClaim({
  data,
  lists,
  edit,
  attach,
}: {
  data: Data;
  lists: Lists;
  edit: (about: About) => ReactNode;
  attach: ReactNode;
}) {
  const files = data.Attachments;
  const apart = separateFacts(data);
  const ReferralNum = data.Claim.ReferringProv;
  const who = useLists("Referrals").lists?.Referrals.find((one) => ReferralNum && one.ReferralNum === ReferralNum);
  return (
    <>
      <Card title="General" actions={edit("General")}>
        <FactList facts={generalFacts(data, lists, [who?.LName, who?.FName].filter(Boolean).join(", "))} />
      </Card>
      <div className={styles.two}>
        <Card
          title="Attachments"
          actions={
            <>
              {edit("Attachments")}
              {attach}
            </>
          }
        >
          {files.length === 0 && !data.Claim.Narrative && apart.length === 0 ? (
            <p className={styles.quiet}>Nothing is attached.</p>
          ) : (
            <FactList
              facts={[
                ...files.map((one) => ({ name: one.ImgType ?? "Image", value: one.DisplayedFileName ?? "" })),
                ...(data.Claim.Narrative ? [{ name: "Narrative", value: data.Claim.Narrative }] : []),
                ...apart,
              ]}
            />
          )}
        </Card>
        <Card title="Misc" actions={edit("Misc")}>
          <FactList facts={miscFacts(data)} />
        </Card>
      </div>
    </>
  );
}
