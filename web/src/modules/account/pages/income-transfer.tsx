// SPDX-License-Identifier: AGPL-3.0-or-later
// Income Transfer: money that is with the wrong provider goes to the one who did the work (docs/pages/income-transfer.md). What would be moved
// shows first.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { ApiError } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { paymentClinicOf } from "../../../app/paymentClinic";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Icon } from "../../../ui/Icon";
import { MenuButton } from "../../../ui/Menu";
import { showMoney } from "../../../ui/money";
import { Failed, Loading, Locked } from "../../../ui/States";
import styles from "../claims/Claim.module.css";
import { wordsOf } from "../claims/FinalizePayment";
import { type Lists, useAccountLists } from "../lists";
import { List } from "../Part";
import {
  type Charges,
  type Group,
  groupsOf,
  type Logic,
  movesOf,
  previewBody,
  transferBody,
  transferOff,
} from "../transfer/income";
import { useTransferSaves } from "../transfer/saves";
import { cents, currency, date, nameLF } from "../words";

export default function IncomeTransfer({ number: PatNum = 0 }: PageProps) {
  const today = useToday();
  const { missing, isKnown } = useRights();
  const blocked = missing("AccountModule");
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const [asOf, setAsOf] = useState<Day>(today);
  const lists = useAccountLists();
  const inputs = { Path: { PatNum }, Query: { Scope: "Family" as const, Transfer: true, AsOf: asOf } };
  const answer = useApi("getAccountCharges", inputs, { isOn: isKnown && !isBlocked && PatNum > 0, keepsLast: true });
  const charges = answer.data?.data;
  const head = (children: ReactNode, actions?: ReactNode) => (
    <div className={styles.page}>
      <PageHead title="Income Transfer" actions={actions}>
        <Link to={`/patients/${PatNum}/account`} className={styles.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
      </PageHead>
      {children}
    </div>
  );
  if (isBlocked) return head(<Locked {...blocked} />);
  const error = charges ? lists.error : (answer.error ?? lists.error);
  if (error) {
    const { title, text, request } = troubleOf(error);
    const again = () => {
      lists.refetch();
      void answer.refetch();
    };
    return head(
      <Failed title={title} request={request} onRetry={again}>
        <p>{text}</p>
      </Failed>,
    );
  }
  if (!charges || !lists.lists) return head(<Loading />);
  return (
    <Shown
      {...{ PatNum, charges, asOf, setAsOf, head }}
      lists={lists.lists}
      isOld={answer.isPlaceholderData}
      reread={async () => (await answer.refetch()).data?.data}
    />
  );
}

type Row = {
  key: string;
  isGroup: boolean;
  of: Group;
  text: string;
  charges: number;
  credits: number;
  balance: number;
};
const rowKey = ({ key }: Row) => key;

function Shown({
  PatNum,
  charges,
  asOf,
  setAsOf,
  lists,
  isOld,
  reread,
  head,
}: {
  PatNum: number;
  charges: Charges;
  asOf: Day;
  setAsOf: (day: Day) => void;
  lists: Lists;
  /** Of another day, while the one that was asked for is on its way. */
  isOld: boolean;
  reread: () => Promise<Charges | undefined>;
  head: (children: ReactNode, actions?: ReactNode) => ReactNode;
}) {
  const ask = useAsk();
  const tell = useTell();
  const router = useRouter();
  const { missing } = useRights();
  const saves = useTransferSaves();
  const [showsLines, setShowsLines] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "danger" | "warning"; lines: readonly string[] } | null>(null);
  const groups = useMemo(() => groupsOf(charges, lists), [charges, lists]);
  const rows = useMemo(
    (): Row[] =>
      groups.flatMap((of) => [
        { key: of.key, isGroup: true, of, text: "", charges: of.charges, credits: of.credits, balance: of.balance },
        ...(showsLines
          ? of.lines.map(({ key, text, amount, balance }) => ({
              key,
              isGroup: false,
              of,
              text,
              charges: Math.max(0, amount),
              credits: Math.min(0, amount),
              balance,
            }))
          : []),
      ]),
    [groups, showsLines],
  );
  const create = missing("PaymentCreate", { day: asOf });
  const isOff = Boolean(create.needs || create.why);
  // The payments by total count as of today, whatever day is chosen.
  const today = missing("PaymentCreate", { day: useToday() });
  const isTodayOff = Boolean(today.needs || today.why);
  const here = useClinicHere();
  /** The one that the payment gets. `undefined` as long as nobody knows where one works: then nothing is moved. */
  const clinicFor = ({ Patients }: Charges) =>
    paymentClinicOf({ Prefs: lists.all("Prefs") }, here, Patients.find((one) => one.PatNum === PatNum) ?? {});
  const isUnknown = clinicFor(charges) === undefined;
  const byTotal = charges.ClaimPaysAsTotal.reduce((sum, { Amount }) => sum + cents(Amount), 0);
  const waits = charges.ClaimPaysAsTotal.length > 0;

  const failed = (error: unknown) => {
    if (isInDoubt(error))
      return setMessage({
        kind: "warning",
        lines: [
          "No answer came, so the transfer may be made already. Look at Existing Transfers and at the balances before you transfer again.",
        ],
      });
    const reasons = error instanceof ApiError ? (error.problem as { Reasons?: string[]; Errors?: string[] }) : {};
    setMessage({ kind: "danger", lines: [wordsOf(error), ...(reasons.Reasons ?? reasons.Errors ?? [])] });
  };
  const transfer = async (Logic: Logic) => {
    if (isBusy) return;
    setMessage(null);
    setBusy(true);
    try {
      let now = charges;
      let notFixed = "";
      // What insurance paid by total goes onto the procedures first, or it would be moved by nobody.
      if (waits && !isTodayOff) {
        const isSure = await ask({
          title: "First the payments by total?",
          text: `${currency(byTotal)} that insurance paid by total goes onto the procedures of its claims. Then you see what would be transferred.`,
          yes: "Go on",
        });
        if (!isSure) return;
        const fixed = await saves.fixClaims(PatNum);
        if (!fixed.ok && isInDoubt(fixed.error)) return failed(fixed.error);
        // What is refused here doesn't keep the rest from being moved.
        if (!fixed.ok) notFixed = `The payments by total stay as they are: ${wordsOf(fixed.error)}`;
        now = (await reread()) ?? now;
      }
      for (;;) {
        const preview = await saves.preview(previewBody(PatNum, asOf, Logic));
        if (!preview.ok) return failed(preview.error);
        const { Basis } = preview.data;
        const Warnings = [...(notFixed ? [notFixed] : []), ...preview.data.Warnings];
        const moves = movesOf(preview.data, now, lists);
        const clinic = clinicFor(now);
        if (clinic === undefined) return;
        if (moves.to.length + moves.from.length === 0) {
          const lines = ["There is nothing to transfer.", ...Warnings];
          return Warnings.length > 0
            ? setMessage({ kind: "warning", lines })
            : tell({ kind: "info", text: lines[0] ?? "" });
        }
        const isSure = await ask({
          title: `Transfer ${currency(moves.sum)}?`,
          text: <Moves {...moves} day={asOf} clinic={clinicWords(lists, clinic)} warnings={Warnings} />,
          yes: "Transfer",
        });
        if (!isSure) return;
        const made = await saves.transfer(transferBody(PatNum, asOf, Logic, Basis, clinic));
        if (made.ok) {
          tell({ kind: "done", text: `${currency(moves.sum)} transferred.` });
          if (made.data.Warnings.length > 0) setMessage({ kind: "warning", lines: made.data.Warnings });
          return;
        }
        // Somebody has changed the account since: what would be moved now shows anew.
        if (!(made.error instanceof ApiError && made.error.code === "account_changed")) return failed(made.error);
        now = (await reread()) ?? now;
      }
    } finally {
      setBusy(false);
    }
  };

  const amount = (id: "charges" | "credits" | "balance", title: string): Column<Row> => ({
    id,
    head: title,
    width: 84,
    align: "right",
    text: (row) => showMoney(row[id]),
    look: ({ isGroup }) => ({ isBold: isGroup }),
  });
  const columns: readonly Column<Row>[] = [
    {
      id: "provider",
      head: "Prov",
      width: 90,
      text: (row) => (row.isGroup ? row.of.provider : ""),
      look: () => ({ isBold: true }),
    },
    {
      id: "patient",
      head: "Patient",
      width: 120,
      grow: 1,
      text: (row) => (row.isGroup ? row.of.patient : ""),
      look: () => ({ isBold: true }),
    },
    ...(lists.hasClinics
      ? [{ id: "clinic", head: "Clinic", width: 80, text: (row: Row) => (row.isGroup ? row.of.clinic : "") }]
      : []),
    ...(showsLines ? [{ id: "type", head: "Type", width: 160, grow: 2, text: ({ text }: Row) => text }] : []),
    amount("charges", "Charges"),
    amount("credits", "Credits"),
    amount("balance", "Balance"),
  ];
  const fifo = transferOff(charges, lists, "Fifo");
  const rigorous = transferOff(charges, lists, "Rigorous");
  const offOf = (why: string | undefined) => {
    if (isOff) return create;
    if (isUnknown) return { why: "The clinic that you work in isn't known yet. It is chosen in the header." };
    return why && !waits ? { why } : {};
  };
  return head(
    <>
      <Bar kind="info">
        Transfer moves payments to the provider who did the work. What the family owes stays the same.
      </Bar>
      {waits && (
        <Bar kind="info">
          {`Insurance paid ${currency(byTotal)} by total, which isn't on the procedures yet. Transfer puts it there first.`}
        </Bar>
      )}
      {charges.Problems.length > 0 && (
        <Bar kind="warning">
          <span className={styles.lines}>{charges.Problems.map(({ Detail }) => Detail).join("\n")}</span>
        </Bar>
      )}
      {message && (
        <Bar kind={message.kind} onClose={() => setMessage(null)}>
          <span className={styles.lines}>{message.lines.join("\n")}</span>
        </Bar>
      )}
      <div className={styles.wide}>
        <Card
          title="Provider/Family Balances"
          isFlush
          actions={<CheckField label="Show Breakdown" checked={showsLines} onChange={setShowsLines} />}
        >
          <div aria-busy={isOld}>
            <List>
              <Grid
                label="Provider/Family Balances"
                rows={rows}
                columns={columns}
                rowKey={rowKey}
                keepsOrder
                empty="Every provider has what they are owed."
              />
            </List>
          </div>
        </Card>
        <Transfers charges={charges} lists={lists} onOpen={(PayNum) => router.history.push(`/payments/${PayNum}`)} />
      </div>
    </>,
    <>
      <DateField label="As of" labelHidden value={asOf} onChange={() => {}} onDone={(day) => day && setAsOf(day)} />
      <Button kind="primary" busy={isBusy} onPress={() => void transfer("Rigorous")} {...offOf(rigorous)}>
        Transfer
      </Button>
      <MenuButton
        icon="more"
        iconOnly
        entries={[{ text: "Transfer FIFO", onSelect: () => void transfer("Fifo"), ...offOf(fifo) }]}
      >
        More actions
      </MenuButton>
    </>,
  );
}

function Moves({
  from,
  to,
  day,
  clinic,
  warnings,
}: Pick<ReturnType<typeof movesOf>, "from" | "to"> & { day: Day; clinic: string; warnings: readonly string[] }) {
  const list = (title: string, moves: typeof from) => (
    <>
      <strong>{title}</strong>
      <ul>
        {moves.slice(0, most).map(({ key, where, amount }) => (
          <li key={key}>{`${showMoney(Math.abs(amount))}  ${where}`}</li>
        ))}
        {moves.length > most && <li>{`and ${moves.length - most} more`}</li>}
      </ul>
    </>
  );
  return (
    <>
      {list("From", from)}
      {list("To", to)}
      <p>{`On one payment of 0.00, dated ${date(day)}${clinic}.`}</p>
      {warnings.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </>
  );
}
const most = 12;
/** What the question says of it, where the practice has clinics. */
function clinicWords(lists: Lists, ClinicNum: number): string {
  if (!lists.hasClinics) return "";
  return ClinicNum === 0 ? ", without a clinic" : `, for the clinic ${lists.clinic(ClinicNum)?.Abbr ?? ClinicNum}`;
}

interface Made {
  PayNum: number;
  day: string;
  who: string;
  clinic: string;
}

/** Payments of nothing and without a type: each is a transfer, and opens as the payment that it is. */
function Transfers({ charges, lists, onOpen }: { charges: Charges; lists: Lists; onOpen: (PayNum: number) => void }) {
  const family = charges.Patients.filter(({ IsInFamily }) => IsInFamily).map(({ PatNum }) => PatNum);
  const Query = { PatNums: family.length > 0 ? family : [charges.PatNum], PayType: 0, Limit: 1000 };
  const answer = useApi("listPayments", { Query });
  const rows = useMemo(
    (): Made[] =>
      (answer.data?.data.Items ?? [])
        .map(({ PayNum = 0, PayDate, PatNum, ClinicNum }) => ({
          PayNum,
          day: PayDate ?? "",
          who: nameLF(charges.Patients.find((one) => one.PatNum === PatNum)),
          clinic: lists.clinic(ClinicNum)?.Abbr ?? "",
        }))
        .toSorted((one, other) => other.day.localeCompare(one.day) || other.PayNum - one.PayNum),
    [answer.data, charges.Patients, lists],
  );
  const columns: readonly Column<Made>[] = [
    { id: "date", head: "Date", width: 88, text: ({ day }) => date(day), sortBy: ({ day }) => day },
    ...(lists.hasClinics ? [{ id: "clinic", head: "Clinic", width: 80, text: ({ clinic }: Made) => clinic }] : []),
    { id: "who", head: "Paid By", width: 120, grow: 1, text: ({ who }) => who },
  ];
  return (
    <Card title="Existing Transfers" isFlush>
      {answer.error && !answer.data ? (
        <Failed title="The transfers could not be read." onRetry={() => void answer.refetch()} />
      ) : (
        <List>
          <Grid
            label="Existing Transfers"
            rows={rows}
            columns={columns}
            rowKey={({ PayNum }) => PayNum}
            onOpen={({ PayNum }) => onOpen(PayNum)}
            empty="None yet."
          />
        </List>
      )}
    </Card>
  );
}
