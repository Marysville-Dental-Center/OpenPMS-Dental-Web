// SPDX-License-Identifier: AGPL-3.0-or-later
// The statements that were made and wait, or were sent. One button sends them all, or those that are marked.
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { usePrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Foot, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { Defaults } from "./Defaults";
import * as list from "./list";
import { Batches, EditStatements, Sending } from "./Panels";
import * as runs from "./run";
import { useStatementPaper } from "./useStatementPaper";

const rowKey = ({ StatementNum }: list.Row) => StatementNum;
const nothing: readonly never[] = [];
const nobody: ReadonlySet<Key> = new Set();

export function BillingList({
  words,
  clinics,
}: {
  words: Words;
  /** Whose statements show at first; `null`: of all clinics. */
  clinics: readonly number[] | null;
}) {
  const today = useToday();
  const go = useGo();
  const ask = useAsk();
  const tell = useTell();
  const { open } = useSidePanel();
  const [filter, setFilter] = useState<list.Filter>(() => ({ ...list.firstFilter, clinics }));
  const change = (more: Partial<list.Filter>) => setFilter({ ...filter, ...more });
  const query = useMemo(() => list.queryOf(filter), [filter]);
  const answer = useApi("getBillingList", { Query: query }, { keepsLast: true });
  const newest = answer.data?.data;
  const [more, setMore] = useState<{ of: unknown; rows: readonly list.Row[] }>({ of: null, rows: nothing });
  const rows = useMemo(
    () => list.withMore(newest?.Items ?? nothing, more.of === newest ? more.rows : nothing),
    [newest, more],
  );
  const [marked, setMarked] = useState(nobody);
  const [wrong, setWrong] = useState<string | null>(null);
  const isInsSubtracted = !words.isOn("BalancesDontSubtractIns");
  const sums = list.sumsOf(rows, isInsSubtracted);
  const chosen = list.chosenOf(rows, new Set([...marked].map(Number)));
  const remove = useSave("deleteStatements").save;
  const { refetch } = answer;
  const reread = useCallback(() => {
    setMarked(nobody);
    void refetch();
  }, [refetch]);

  const readMore = async () => {
    try {
      const { data } = await askApi("getBillingList", { Query: list.queryOf(filter, rows.length) });
      setMore({ of: newest, rows: [...(more.of === newest ? more.rows : nothing), ...data.Items] });
    } catch (error) {
      setWrong(wordsFor(error));
    }
  };
  const send = useCallback(
    async (some: readonly list.Row[], isAsked: boolean) => {
      setWrong(null);
      const count = `${some.length} ${some.length === 1 ? "statement" : "statements"}`;
      const isSure =
        isAsked ||
        (await ask({
          title: `Send ${count}?`,
          text: "What goes by mail is shown afterwards, to be printed. Each leaves this list once it is sent.",
          yes: "Send",
        }));
      if (!isSure) return;
      const electronic = some.filter(({ Mode_ }) => Mode_ === "Electronic").map(rowKey);
      if (electronic.length > 0) {
        try {
          const all: list.Row[] = [];
          for (const StatementNums of list.partsOf(electronic, list.Limit)) {
            const Query = { StatementNums, Parts: ["Options" as const], Limit: list.Limit };
            all.push(...(await askApi("getBillingList", { Query })).data.Items);
          }
          if (list.beginsWithAccount(all)) {
            const goes = await ask({ title: "All of each account?", text: list.wholeHistoryQuestion, yes: "Continue" });
            if (!goes) return;
          }
        } catch (error) {
          return setWrong(wordsFor(error));
        }
      }
      await open(<Sending rows={some} onDone={reread} />);
    },
    [ask, open, reread],
  );
  useCreated({ words, rows: newest?.Items, send, onWrong: setWrong });

  const showPaper = useStatementPaper({ onSent: reread, onWrong: setWrong });

  const edit = (some: readonly list.Row[]) => {
    const { rows: fit, skipped } = some.length === 1 ? { rows: some, skipped: 0 } : list.manyOf(some);
    if (skipped > 0) tell({ kind: "warning", text: `${list.onlyAlone} ${skipped} skipped.` });
    if (fit.length > 0) void open(<EditStatements nums={fit.map(rowKey)} onSaved={reread} />);
  };
  const deleteAll = async () => {
    const nums = rows.map(rowKey);
    const inBatches = await askApi("listStatementMailings", { Query: { State: "Waiting", Limit: 1000 } }).then(
      ({ data }) => list.countInBatches(data.Items, nums),
      () => null,
    );
    const isSure = await ask({
      title: "Delete all unsent statements?",
      text: list.deleteText(nums.length, inBatches),
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await remove({ Body: { StatementNums: nums, From: "BillingList", UnsentOnly: true } });
    reread();
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    const { Deleted, NotDeleted } = saved.data;
    const left = NotDeleted.length > 0 ? ` ${NotDeleted.length} are still there.` : "";
    tell({ kind: "done", text: `Unsent statements deleted: ${Deleted.length}.${left}` });
  };

  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  const label = `Send ${chosen.length} ${chosen.length === 1 ? "statement" : "statements"}`;
  return (
    <div className={styles.page}>
      {paper}
      <PageHead
        title="Billing"
        actions={
          <>
            <Button onPress={() => go("/billing/statements?view=options")}>Create List</Button>
            {!filter.isSent && (
              <Button
                kind="primary"
                why={chosen.length === 0 ? "No statements wait." : undefined}
                onPress={() => void send(chosen, false)}
              >
                {label}
              </Button>
            )}
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Print Batches",
                  icon: "print",
                  onSelect: () => void open(<Batches words={words} onDone={reread} />),
                },
                {
                  text: "Print List",
                  icon: "print",
                  onSelect: () =>
                    void print({
                      grid,
                      log: { Kind: "BillingList" },
                      title: "Billing List",
                      about: [
                        filter.isSent ? "Sent" : "Unsent",
                        ...(newest && rows.length < newest.Count
                          ? [`The first ${rows.length} of ${newest.Count}`]
                          : []),
                      ],
                      isAcross: true,
                    }),
                },
                { text: "Defaults", onSelect: () => void open(<Defaults words={words} />, { name: "defaults" }) },
                { text: "Refresh", onSelect: reread },
                "line",
                {
                  text: "Delete all unsent",
                  icon: "delete",
                  isDanger: true,
                  onSelect: () => void deleteAll(),
                  ...(filter.isSent || rows.length === 0
                    ? { why: "No unsent statements are shown." }
                    : newest && rows.length < newest.Count
                      ? { why: "Show all of them first." }
                      : {}),
                },
              ]}
            >
              More for Billing
            </MenuButton>
          </>
        }
      >
        <Segments
          label="View"
          value={filter.isSent ? "sent" : "unsent"}
          segments={[
            { value: "unsent", text: !filter.isSent && newest ? `Unsent ${newest.Count}` : "Unsent" },
            { value: "sent", text: filter.isSent && newest ? `Sent ${newest.Count}` : "Sent" },
          ]}
          onChange={(view) => {
            setMarked(nobody);
            setFilter(list.withView(filter, view === "sent", today));
          }}
        />
      </PageHead>
      <div className={styles.filters}>
        <DateField label="From" value={filter.from} onChange={() => {}} onDone={(from) => change({ from })} />
        <DateField label="To" value={filter.to} onChange={() => {}} onDone={(to) => change({ to })} />
        <MenuButton
          entries={[
            {
              text: "BillingType",
              isChecked: filter.order === "BillingType",
              onSelect: () => change({ order: "BillingType" }),
            },
            { text: "PatientName", isChecked: filter.order === "Name", onSelect: () => change({ order: "Name" }) },
          ]}
        >
          {`Order by: ${filter.order === "Name" ? "PatientName" : "BillingType"}`}
        </MenuButton>
        {words.hasClinics && (
          <MenuButton
            entries={[
              { text: "All clinics", isChecked: !filter.clinics, onSelect: () => change({ clinics: null }) },
              ...words.clinicChoices.map(({ value, text }) => ({
                text,
                isChecked: filter.clinics?.includes(value) ?? false,
                onSelect: () => change({ clinics: [value] }),
              })),
            ]}
          >
            {filter.clinics ? filter.clinics.map((num) => words.clinic(num) || "Unassigned").join(", ") : "All clinics"}
          </MenuButton>
        )}
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {answer.error && !newest ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !newest ? (
        <Loading>Loading the statements</Loading>
      ) : (
        <>
          <Rows
            handle={grid}
            words={words}
            rows={rows}
            isOld={answer.isPlaceholderData}
            isInsSubtracted={isInsSubtracted}
            marked={marked}
            onMark={setMarked}
            onEdit={edit}
            onPaper={(row) => void showPaper(row.StatementNum)}
            onSend={filter.isSent ? null : (some) => void send(some, false)}
          />
          <Foot>
            <span>
              <strong>{newest.Count}</strong> {newest.Count === 1 ? "statement" : "statements"}
            </span>
            <span>{`${sums.electronic} electronic`}</span>
            <span>{`${sums.mail} by mail`}</span>
            <span>{`${sums.email} by email`}</span>
            <span>
              <strong>{showMoney(sums.due)}</strong> due
            </span>
            {rows.length < newest.Count && (
              <Button onPress={() => void readMore()}>{`Show more, ${newest.Count - rows.length} left`}</Button>
            )}
          </Foot>
        </>
      )}
    </div>
  );
}

/** After Create List: what was made, and the new email statements, as the practice has it set up. */
function useCreated({
  words,
  rows,
  send,
  onWrong,
}: {
  words: Words;
  rows: readonly list.Row[] | undefined;
  send: (rows: readonly list.Row[], isAsked: boolean) => Promise<void>;
  onWrong: (text: string) => void;
}) {
  const [{ run }, setAddress] = useAddress();
  const { lists } = useLists("ForkSettings");
  const ask = useAsk();
  const tell = useTell();
  const isTaken = useRef(false);
  const number = Number(run);
  useEffect(() => {
    if (!(number > 0) || !rows || !lists || isTaken.current) return;
    isTaken.current = true;
    const take = async () => {
      setAddress({ run: undefined }, { replace: true });
      try {
        const { data } = await askApi("getStatementRun", { Path: { RunNum: number } });
        const made = runs.createdLines(data, words.hasClinics ? words.clinic : null);
        const left = (data.LeftOut ?? []).length;
        if (made.length > 0) tell({ kind: "done", text: made.join(", ") });
        if (left > 0) onWrong(`${left} accounts have no statement, because their records have to be corrected first.`);
        const isSaved = lists.ForkSettings.some(
          ({ SettingKey, SettingValue }) => SettingKey === "StatementSendSetupSaved" && SettingValue?.trim() === "1",
        );
        const mode = runs.emailModeOf(words.pref("StatementAutoSendEmail"), isSaved);
        const nums = new Set(data.StatementNumsForEmail ?? []);
        const emails = rows.filter(({ StatementNum }) => nums.has(StatementNum));
        if (emails.length > 0 && mode !== "Never") {
          const text = "They go to the addresses that the patients have.";
          const isSure =
            mode === "Always" ||
            (await ask({ title: runs.emailQuestion(emails.length), text, yes: "Send", no: "Not now" }));
          if (isSure) await send(emails, true);
        }
        if (data.Created > 0 && runs.autoSendOf(words.pref("StatementAutoSendSMS")) !== "Never")
          onWrong(runs.noTexting);
      } catch (error) {
        onWrong(wordsFor(error));
      }
    };
    void take();
  }, [number, rows, lists, words, send, onWrong, ask, tell, setAddress]);
}

function Rows({
  handle,
  words,
  rows,
  isOld,
  isInsSubtracted,
  marked,
  onMark,
  onEdit,
  onPaper,
  onSend,
}: {
  words: Words;
  handle: RefObject<GridHandle | null>;
  rows: readonly list.Row[];
  isOld: boolean;
  isInsSubtracted: boolean;
  marked: ReadonlySet<Key>;
  onMark: (marked: ReadonlySet<Key>) => void;
  onEdit: (rows: readonly list.Row[]) => void;
  onPaper: (row: list.Row) => void;
  onSend: ((rows: readonly list.Row[]) => void) | null;
}) {
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  const columns = useMemo((): readonly Column<list.Row>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const money = (
      id: string,
      head: string,
      of: (row: list.Row) => number | null,
      extra: object | false = false,
    ): Column<list.Row> => ({
      id,
      head,
      width: 84,
      align: "right",
      ...extra,
      text: (row) => showMoney(of(row)),
      sortBy: of,
    });
    return [
      {
        id: "name",
        head: "Name",
        width: 150,
        grow: 1,
        isFixed: true,
        text: list.nameText,
        look: () => ({ isBold: true }),
      },
      {
        id: "type",
        head: "BillType",
        width: 130,
        grow: 1,
        ...least,
        text: ({ BillingType }) => words.def(BillingType),
      },
      { id: "mode", head: "Mode", width: 84, text: ({ Mode_ }) => list.modeText(Mode_) },
      {
        id: "last",
        head: "LastStatement",
        width: 96,
        ...less,
        text: ({ DateLastStatement }) => shortDate(DateLastStatement),
        sortBy: ({ DateLastStatement }) => DateLastStatement ?? "",
      },
      money("balance", "BalTot", ({ BalTotal }) => toCents(BalTotal), least),
      money("insurance", "-InsEst", ({ InsEst }) => toCents(InsEst), least),
      money("due", "=AmtDue", (row) => list.dueCents(row, isInsSubtracted)),
      money("plan", "PayPlanDue", ({ PayPlanDue }) => (PayPlanDue === 0 ? null : toCents(PayPlanDue)), less),
      ...(words.isOn("ShowFeatureSuperfamilies")
        ? [{ id: "super", head: "SF", width: 36, text: ({ SuperFamily }: list.Row) => (SuperFamily ? "X" : "") }]
        : []),
    ];
  }, [words, isNarrow, isUpright, isInsSubtracted]);
  const menu = (some: readonly list.Row[]): MenuEntries => {
    const [one] = some;
    return [
      { text: some.length > 1 ? "Edit Selected" : "Edit", icon: "edit", onSelect: () => onEdit(some) },
      ...(onSend ? [{ text: "Send", onSelect: () => onSend(some) }] : []),
      ...(one && some.length === 1
        ? [{ text: "Preview and Print", icon: "print" as const, onSelect: () => onPaper(one) }]
        : []),
      ...(one && some.length === 1
        ? [
            "line" as const,
            {
              text: "Go to Account",
              icon: "account" as const,
              onSelect: () => goToAccount(one.PatNum),
              ...missing("AccountModule"),
            },
          ]
        : []),
    ];
  };
  return (
    <div className={styles.list} aria-busy={isOld}>
      <Grid
        handle={handle}
        label="Statements"
        rows={rows}
        columns={columns}
        rowKey={rowKey}
        selection="many"
        hasChecks
        startsCompact
        selected={marked}
        onSelect={onMark}
        onOpen={(row) => onEdit([row])}
        menu={menu}
        actions={(some) => <Button onPress={() => onEdit(some)}>Edit Selected</Button>}
        empty={onSend ? "No statements wait. Create List makes them." : "No statements were sent in these days."}
      />
    </div>
  );
}
