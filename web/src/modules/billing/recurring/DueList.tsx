// SPDX-License-Identifier: AGPL-3.0-or-later
// The saved cards that are due. They are marked already; one looks them over, then charges.
import { type ReactNode, useMemo, useRef, useState } from "react";
import { usePrintList } from "../../../app/PrintList";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton } from "../../../ui/Menu";
import { dollars, showMoney, toCents } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { ifRead, useWrongFields } from "../../../ui/wrong";
import styles from "../Billing.module.css";
import { RunCard } from "../charges/RunCard";
import { type ChargeRun, startsRun } from "../charges/useChargeRun";
import type { Words } from "../lists";
import { Foot, Trouble, useGoToAccount } from "../parts";
import type { useAll } from "../useAll";
import * as rules from "./due";
import { useSettle } from "./useSettle";

const nobody: ReadonlySet<Key> = new Set();
const dueKey = ({ CreditCardNum }: rules.Due) => CreditCardNum;

export function DueList({
  words,
  list: { items, error, refetch, reread },
  charge,
  firstForce,
  processors,
  head,
  onClose,
}: {
  words: Words;
  list: ReturnType<typeof useAll<"listDueRecurringCharges">>;
  charge: ChargeRun;
  /** Null: no processor here knows it. */
  firstForce: boolean | null;
  /** A column for each, where there are several. */
  processors: readonly { num: number; name: string }[];
  head: (actions: ReactNode) => ReactNode;
  onClose: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const settle = useSettle();
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [filter, setFilter] = useState<rules.Filter>(() => ({
    clinics: new Set(),
    hasInactive: words.isOn("RecurringChargesShowInactive"),
    from: null,
  }));
  const [isForced, setForced] = useState(firstForce ?? false);
  /** All of the first list. A card that comes later is not marked by itself: nobody has looked at it. */
  const [chosen, setChosen] = useState<ReadonlySet<Key> | null>(null);
  const [told, setTold] = useState<readonly string[]>([]);
  const run = useSave("runRecurringCharges", startsRun).save;
  const isAsking = useRef(false);
  const fields = useWrongFields();

  const shown = useMemo(() => (items ?? []).filter((due) => rules.isShown(due, filter)), [items, filter]);
  const keysFor = (next: rules.Filter) =>
    new Set<Key>((items ?? []).filter((due) => rules.isShown(due, next)).map(dueKey));
  if (items && chosen === null) setChosen(keysFor(filter));
  const marked = chosen ?? nobody;
  const some = shown.filter((due) => marked.has(dueKey(due)));

  const columns = useMemo((): readonly Column<rules.Due>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const money = (
      id: string,
      title: string,
      amount: (due: rules.Due) => number | undefined,
      more: object = {},
    ): Column<rules.Due> => ({
      id,
      head: title,
      width: 76,
      align: "right",
      text: (due) => showMoney(toCents(amount(due) ?? 0)),
      sortBy: (due) => amount(due) ?? 0,
      ...more,
    });
    return [
      { id: "number", head: "PatNum", width: 60, isExtra: true, text: ({ PatNum }) => String(PatNum) },
      { id: "name", head: "Name", width: 120, grow: 2, text: rules.nameOf, look: () => ({ isBold: true }) },
      ...(words.hasClinics
        ? [{ id: "clinic", head: "Clinic", width: 80, text: (due: rules.Due) => words.clinic(due.ClinicNum) }]
        : []),
      {
        id: "date",
        head: "Date",
        width: 82,
        text: (due) => shortDate(due.ChargeDate),
        sortBy: (due) => due.ChargeDate,
      },
      money("family", "Family Bal", ({ FamBal }) => FamBal, { ...least }),
      money("plan", "PayPlan Due", ({ PayPlanDue }) => PayPlanDue, {
        ...less,
        text: ({ PayPlanDue }: rules.Due) => (PayPlanDue ? showMoney(toCents(PayPlanDue)) : ""),
      }),
      money("due", "Total Due", ({ TotalDue }) => TotalDue, { ...less }),
      money("repeat", "Repeat Amt", ({ RepeatAmt }) => RepeatAmt, { ...less }),
      money("charge", "Charge Amt", ({ ChargeAmt }) => ChargeAmt, { look: () => ({ isBold: true }) }),
      { id: "card", head: "Card", width: 90, ...least, text: rules.cardText },
      ...processors.map(({ num, name }) => ({
        id: `processor ${num}`,
        head: name,
        width: 90,
        align: "center" as const,
        ...less,
        text: ({ ProgramNum }: rules.Due) => (ProgramNum === num ? "X" : ""),
      })),
      {
        id: "active",
        head: "IsActive",
        width: 60,
        align: "center",
        ...(!filter.hasInactive && { isExtra: true }),
        text: (due) => (rules.isActive(due) ? "X" : ""),
      },
      ...(shown.some((due) => rules.noteOf(due))
        ? [{ id: "note", head: "Note", width: 120, grow: 1, isWrapped: true, text: rules.noteOf }]
        : []),
    ];
  }, [words, processors, shown, filter.hasInactive, isNarrow, isUpright]);

  const start = () => {
    if (isAsking.current) return Promise.resolve(null);
    // The list still goes by the date before: nobody would see by which one the cards are charged.
    if (fields.refuse()) {
      setTold(["Please enter a valid date in the 'Date Filter', or leave it blank."]);
      return Promise.resolve(null);
    }
    isAsking.current = true;
    setTold([]);
    return charge
      .begin(async () => {
        // Somebody else may have charged or settled one since this list was read.
        const keys = new Set(some.map(dueKey));
        const now = (await reread()).filter((due) => keys.has(dueKey(due)) && rules.isShown(due, filter));
        const sorted = rules.sortedForCharge(now);
        const lines: string[] = [];
        const say = (line: string | undefined) => {
          if (!line) return;
          lines.push(line);
          setTold([...lines]);
        };
        if (now.length === 0) {
          say("No card is left to charge.");
          return null;
        }
        const going = [...sorted.toCharge];
        let isSettled = false;
        for (const due of sorted.inDoubt) {
          const { outcome, ...rest } = await settle(
            due.InDoubtRecurringChargeNum ?? 0,
            rules.nameOf(due),
            rules.cardText(due),
            "it is charged now with the others.",
          );
          if ("wrong" in rest) say(rest.wrong);
          if (outcome) isSettled = true;
          if (outcome === "NotCharged") going.push(due);
        }
        const left = rules.leftOutText(sorted);
        say(left);
        const isSure =
          going.length > 0 &&
          (await ask({
            title: rules.chargeTitle(going),
            text: ["The cards are charged now, one after the other.", left].filter(Boolean).join(" "),
            yes: `Charge ${rules.cardsText(going.length)}`,
            isCareful: true,
          }));
        if (going.length === 0) say("No card is left to charge.");
        if (!isSure) {
          if (isSettled) void refetch();
          return null;
        }
        return run({
          Body: {
            CreditCardNums: going.map(dueKey).map(Number),
            ForceDuplicates: firstForce === null ? null : isForced,
          },
        });
      })
      .then((ended) => {
        void refetch();
        return ended;
      })
      .finally(() => {
        isAsking.current = false;
      });
  };

  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  const notice = rules.noticeOf(shown);
  const sum = dollars(rules.totalOf(some) / 100);
  return (
    <>
      {paper}
      {head(
        <>
          <Button
            kind="primary"
            busy={charge.isBusy}
            onPress={() => void start()}
            {...(some.length === 0
              ? { why: "Must select at least one recurring charge." }
              : missing("PaymentCreate", { day: today }))}
          >
            {some.length === 0 ? "Charge" : `Charge ${rules.cardsText(some.length)}, ${sum}`}
          </Button>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              {
                text: "Print List",
                icon: "print",
                onSelect: () =>
                  void print({
                    grid,
                    log: { Kind: "RecurringCharges" },
                    title: "Recurring Charges",
                    about: [`${rules.cardsText(shown.length)} due on ${shortDate(today)}`],
                    isAcross: true,
                  }),
              },
              {
                text: "Refresh",
                onSelect: () => void refetch(),
                ...(charge.isBusy && { why: "The list is read again when the run ends." }),
              },
            ]}
          >
            More in CC Recurring Charges
          </MenuButton>
        </>,
      )}
      <div className={styles.filters}>
        {words.hasClinics && (
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All clinics"
            choices={[...words.clinicChoices]}
            values={filter.clinics}
            onChange={(clinics) => {
              const next = { ...filter, clinics };
              setFilter(next);
              setChosen(keysFor(next));
            }}
          />
        )}
        <DateField
          label="Due on or after"
          value={filter.from}
          onChange={ifRead((from) => setFilter({ ...filter, from }))}
        />
        <Button onPress={() => setFilter({ ...filter, from: today })}>Today</Button>
        <CheckField
          label="Show Inactive Charges"
          checked={filter.hasInactive}
          onChange={(hasInactive) => setFilter({ ...filter, hasInactive })}
        />
        {firstForce !== null && <CheckField label="Force Duplicates" checked={isForced} onChange={setForced} />}
      </div>
      {charge.wrong && <Bar kind="danger">{charge.wrong}</Bar>}
      {told.length > 0 && (
        <Bar kind="warning" onClose={() => setTold([])}>
          <span className={styles.words}>{told.join("\n")}</span>
        </Bar>
      )}
      {notice && !charge.run && <Bar kind="warning">{notice}</Bar>}
      <RunCard charge={charge} onClose={onClose} />
      {error && !items ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !items ? (
        <Loading>Reading the recurring charges that are due</Loading>
      ) : (
        <>
          <div className={styles.list} aria-busy={charge.isBusy}>
            <Grid
              handle={grid}
              label="Recurring charges that are due"
              rows={shown}
              columns={columns}
              rowKey={dueKey}
              selection="many"
              hasChecks
              startsCompact
              selected={marked}
              onSelect={(next) => !charge.isBusy && setChosen(next)}
              onOpen={({ PatNum }) => goToAccount(PatNum)}
              rowLook={(due) => (rules.isInDoubt(due) ? { ground: "#fff4ce" } : undefined)}
              menu={([due]) =>
                due
                  ? [
                      {
                        text: "Go to Account",
                        icon: "account",
                        keys: "Enter",
                        onSelect: () => goToAccount(due.PatNum),
                        ...missing("AccountModule"),
                      },
                    ]
                  : []
              }
              empty="No card is due."
            />
          </div>
          <Foot>
            <span>
              <strong>{shown.length}</strong> {shown.length === 1 ? "card" : "cards"} due
            </span>
            <span>
              <strong>{some.length}</strong> selected, {sum} to charge
            </span>
          </Foot>
        </>
      )}
    </>
  );
}
