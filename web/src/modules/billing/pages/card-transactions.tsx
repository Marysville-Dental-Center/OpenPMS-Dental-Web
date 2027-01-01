// SPDX-License-Identifier: AGPL-3.0-or-later
// Card Transactions: what somebody has to settle, and every card that was run (docs/pages/card-transactions.md).
import { useEffect, useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { Inside } from "../../../app/Inside";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import type { MenuEntries, MenuEntry } from "../../../ui/Menu";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { CardHead } from "../cards/CardHead";
import { CareCredit } from "../cards/CareCredit";
import * as rules from "../cards/list";
import { Online } from "../cards/Online";
import { nameOfPatient } from "../cards/responses";
import { SettlePanel } from "../cards/SettlePanel";
import { XCharge } from "../cards/XCharge";
import { useWords, type Words } from "../lists";
import { Days, Needs, Trouble, useGo, useGoToAccount } from "../parts";

export default function CardTransactions() {
  const { missing } = useRights();
  const { needs } = missing("AccountModule");
  const [{ view }] = useAddress();
  const { words, error, refetch } = useWords();
  if (needs) return <Needs title="Card Transactions" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  if (view === "online") return <Online words={words} />;
  if (view === "carecredit") return <CareCredit words={words} />;
  if (view === "xcharge") return <XCharge />;
  return <Transactions words={words} />;
}

const noSaves = { Query: {} };

function Transactions({ words }: { words: Words }) {
  const today = useToday();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  const [{ view, save: saveShown }] = useAddress();
  const [filter, setFilter] = useState<Omit<rules.Filter, "isToSettle">>({
    status: "All",
    company: null,
    clinics: new Set(),
    patient: null,
    from: today,
    to: today,
  });
  const set = (more: Partial<rules.Filter>) => setFilter({ ...filter, ...more });

  const settleFilter = useMemo(() => ({ ...filter, isToSettle: true }), [filter]);
  const allFilter = useMemo(() => ({ ...filter, isToSettle: false }), [filter]);
  const settleAnswer = useApi("listCardTransactions", { Query: rules.queryOf(settleFilter) }, { keepsLast: true });
  const toSettle = settleAnswer.data?.data;
  const hasStopped = (toSettle?.UnfinishedSaveCount ?? 0) > 0;
  const savesAnswer = useApi("listLedgerSaves", noSaves, { isOn: hasStopped });
  const saves = hasStopped ? savesAnswer.data?.data : undefined;
  // Not before the saves are there too: otherwise it would say for a moment that there is nothing.
  const isWhole = !hasStopped || saves !== undefined || savesAnswer.error !== null;
  const settled = useMemo(
    () => toSettle && isWhole && rules.rowsOf(toSettle, { saves: saves?.Items ?? [], portal: [] }, settleFilter),
    [toSettle, isWhole, saves, settleFilter],
  );

  // What has to be settled comes first. When there is nothing, today's.
  const isAll = view === "all" || Boolean(view === undefined && settled && settled.toSettle === 0);
  const allAnswer = useApi(
    "listCardTransactions",
    { Query: rules.queryOf(allFilter) },
    { isOn: isAll, keepsLast: true },
  );
  const { patient, clinics, from, to } = filter;
  const portalAnswer = useApi(
    "listPortalPayments",
    {
      Query: {
        DateFrom: from,
        DateTo: to,
        Limit: 1000,
        ...(patient !== null && { PatNum: patient }),
        ...(clinics.size > 0 && { ClinicNums: [...clinics] }),
      },
    },
    { isOn: isAll, keepsLast: true },
  );
  const list = isAll ? allAnswer.data?.data : toSettle;
  const portal = portalAnswer.data?.data.Items;
  const shown = useMemo(() => {
    if (!isAll) return settled || undefined;
    return list && rules.rowsOf(list, { saves: [], portal: portal ?? [] }, allFilter);
  }, [isAll, settled, list, portal, allFilter]);
  const names = useMemo(
    () =>
      rules.namesFrom(
        [list, toSettle, saves].flatMap((one) => one ?? []),
        portal ?? [],
        words,
      ),
    [list, toSettle, saves, portal, words],
  );
  const rows = shown?.rows ?? [];
  const [chosen, setChosen] = useState<string | null>(() => (saveShown ? `save ${Number(saveShown)}` : null));
  // The first one to settle is open at once; in the long list one chooses.
  const row =
    rows.find((one) => rules.keyOf(one) === chosen) ??
    rows.find((one) => saveShown && one.is === "transaction" && one.of.LedgerSaveNum === Number(saveShown)) ??
    (isAll ? undefined : rows[0]);
  const isAwaited = Boolean(saveShown) && shown !== undefined && !rows.some((one) => rules.keyOf(one) === chosen);

  const refresh = () => {
    void settleAnswer.refetch();
    if (hasStopped) void savesAnswer.refetch();
    if (isAll) {
      void allAnswer.refetch();
      void portalAnswer.refetch();
    }
  };
  // The server lists a save that stopped after a minute at the latest.
  useEffect(() => {
    if (!isAwaited) return;
    const timer = setTimeout(() => {
      void settleAnswer.refetch();
      void savesAnswer.refetch();
    }, 60_000);
    return () => clearTimeout(timer);
  }, [isAwaited, settleAnswer.refetch, savesAnswer.refetch]);

  const [said, setSaid] = useState<readonly string[]>([]);
  /** A payment of the patient portal. What PayConnect's portal took can be undone only there. */
  const undo = (of: rules.Portal, Kind: "Void" | "Refund"): MenuEntry => ({
    text: Kind === "Void" ? "Void" : "Return",
    onSelect: () =>
      void open(
        <Inside
          id="portal-undo"
          {...{ Kind, of }}
          who={`${nameOfPatient(of.PatientName)}, portal payment`}
          onDone={refresh}
          onClose={close}
        />,
        { name: `portal ${of.Number} ${Kind}` },
      ),
    ...(of.Processor === "PayConnect"
      ? {
          why: "This payment was taken through the PayConnect 1.0 patient portal, which is no longer supported. Void or refund it in the PayConnect merchant portal, then record the reversal here as a separate payment.",
        }
      : Kind === "Refund" && !of.PaymentExists
        ? { why: "This payment no longer exists." }
        : missing("PaymentCreate", { day: today })),
  });
  const settleOff = (one: rules.Row): Blocked =>
    !rules.isToSettle(one)
      ? { why: "There is nothing to settle." }
      : // A save that stopped needs the permission that it had needed itself, which the server checks.
        one.is === "save"
        ? {}
        : missing("PaymentCreate", { day: today });
  const settle = (one: rules.Row) =>
    open(
      <SettlePanel
        row={one}
        names={names}
        onDone={(lines) => {
          setSaid(lines);
          if (lines.length === 0) tell({ kind: "done", text: "It is settled." });
          refresh();
        }}
      />,
      { name: `settle ${rules.keyOf(one)}` },
    );
  const paymentOff = (one: rules.Row): Blocked =>
    rules.payNumOf(one) ? {} : { why: "There is no payment on the account." };
  const openPayment = (one: rules.Row) => go(`/payments/${rules.payNumOf(one)}`);
  const accountOff = (one: rules.Row): Blocked =>
    rules.patNumOf(one) ? missing("AccountModule") : { why: "It is not known whose it is." };

  const menu = ([one]: readonly rules.Row[]): MenuEntries =>
    one
      ? [
          { text: "Settle", icon: "check", onSelect: () => settle(one), ...settleOff(one) },
          { text: "Open Payment", icon: "open", onSelect: () => openPayment(one), ...paymentOff(one) },
          {
            text: "Go to Account",
            icon: "account",
            keys: "Enter",
            onSelect: () => goToAccount(rules.patNumOf(one)),
            ...accountOff(one),
          },
          ...(one.is === "portal" && one.of.CanVoid
            ? (["line", undo(one.of, "Void"), undo(one.of, "Refund")] as const)
            : []),
        ]
      : [];
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo((): readonly Column<rules.Row>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    return [
      {
        id: "status",
        head: "Status",
        width: 160,
        grow: 1,
        text: rules.statusOf,
        show: (one) => <Status kind={rules.kindOf(one)}>{rules.statusOf(one)}</Status>,
      },
      {
        id: "patient",
        head: "Patient",
        width: 110,
        grow: 2,
        text: (one) => rules.patientCell(one, names),
        look: () => ({ isBold: true }),
      },
      {
        id: "amount",
        head: "Amount",
        width: 70,
        align: "right",
        text: rules.amountCell,
        sortBy: rules.amountOf,
      },
      { id: "when", head: "When", width: 130, text: rules.whenText, sortBy: rules.startedAt },
      { id: "type", head: "Type", width: 90, ...least, text: rules.typeOf },
      { id: "company", head: "Card Company", width: 104, ...less, text: rules.companyCell },
      { id: "card", head: "Card", width: 96, ...least, text: rules.cardCell },
      { id: "who", head: "Who", width: 88, ...less, text: (one) => rules.whoCell(one, names) },
      { id: "computer", head: "Computer", width: 90, isExtra: true, text: rules.computerCell },
      ...(words.hasClinics
        ? [{ id: "clinic", head: "Clinic", width: 80, text: (one: rules.Row) => rules.clinicCell(one, names) }]
        : []),
      { id: "payment", head: "Payment", width: 128, ...least, text: (one) => rules.paymentCell(one, names) },
    ];
  }, [names, words, isNarrow, isUpright]);

  const answer = isAll ? allAnswer : settleAnswer;
  const told = row && rules.toldOf(row, names);
  return (
    <div className={styles.page}>
      <CardHead
        view={isAll ? "all" : "settle"}
        {...(settled && { count: settled.toSettle })}
        entries={[{ text: "Refresh", onSelect: refresh }]}
      />
      <div className={styles.filters}>
        {isAll && (
          <>
            <Days from={from} to={to} onDays={(first, last) => set({ from: first, to: last })} />
            <ChoiceField
              label="Status"
              value={filter.status}
              choices={rules.statusChoices}
              onChange={(status) => set({ status })}
            />
          </>
        )}
        <ChoiceField
          label="Card Company"
          value={filter.company ?? "All"}
          choices={[{ value: "All" as const, text: "All" }, ...rules.companyChoices]}
          onChange={(company) => set({ company: company === "All" ? null : company })}
        />
        {words.hasClinics && (
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All clinics"
            choices={[...words.clinicChoices]}
            values={clinics}
            onChange={(next) => set({ clinics: next })}
          />
        )}
        <PatientField
          label="Patient"
          value={patient}
          canBeNone
          none="All"
          onChange={(next) => set({ patient: next })}
        />
      </div>
      {said.length > 0 && (
        <Bar kind="warning" onClose={() => setSaid([])}>
          <span className={styles.words}>{said.join("\n")}</span>
        </Bar>
      )}
      {isAwaited && !settleAnswer.isFetching && (
        <Bar kind="info">
          The save for which this page was opened is not in the list. It can take a minute until it is listed: the list
          is read again by itself. Otherwise somebody may have finished or settled it. Look at the patient's account.
        </Bar>
      )}
      {savesAnswer.error !== null && hasStopped && (
        <Bar kind="warning">Saves that stopped could not be read. Press Refresh.</Bar>
      )}
      {answer.error && !list ? (
        <Trouble error={answer.error} onRetry={refresh} />
      ) : !shown ? (
        <Loading>Loading the card transactions</Loading>
      ) : (
        <>
          {isAll && portalAnswer.error !== null && (
            <Bar kind="warning">The payments of the patient portal could not be read.</Bar>
          )}
          {list && list.Items.length >= rules.atOnce && (
            <Bar kind="info">There are more than these. Choose fewer days to see the others.</Bar>
          )}
          <div className={styles.list} aria-busy={answer.isPlaceholderData}>
            <Grid
              label={isAll ? "All card transactions" : "Card transactions to settle"}
              rows={rows}
              columns={columns}
              rowKey={rules.keyOf}
              startsCompact
              selected={new Set(row ? [rules.keyOf(row)] : [])}
              onSelect={([key]) => setChosen(key === undefined ? null : String(key))}
              onOpen={(one) => goToAccount(rules.patNumOf(one))}
              menu={menu}
              empty={isAll ? "No card transactions." : "Nothing has to be settled."}
            />
          </div>
          {row && told && (
            <Card
              title={told.first}
              actions={
                <>
                  <Button onPress={() => openPayment(row)} {...paymentOff(row)}>
                    Open Payment
                  </Button>
                  <Button onPress={() => goToAccount(rules.patNumOf(row))} {...accountOff(row)}>
                    Go to Account
                  </Button>
                  {rules.isToSettle(row) && (
                    <Button kind="primary" onPress={() => settle(row)} {...settleOff(row)}>
                      Settle
                    </Button>
                  )}
                </>
              }
            >
              <div className={`${styles.stack} ${styles.words}`}>{told.lines.join("\n")}</div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
