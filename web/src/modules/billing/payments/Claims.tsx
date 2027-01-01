// SPDX-License-Identifier: AGPL-3.0-or-later
// The two lists of an insurance payment: the claims on it, and those it can still be for.
import { useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { upright, useMedia } from "../../../app/useMedia";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import type { MenuEntries } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Find, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { useOlder } from "../useOlder";
import * as rules from "./payment";

const claimKey = ({ ClaimNum }: rules.Outstanding) => ClaimNum;
const nothing: readonly never[] = [];

interface Listed {
  words: Words;
  marked: ReadonlySet<Key>;
  onMark: (marked: ReadonlySet<Key>) => void;
  /** Why nothing may be changed. */
  blocked: Blocked;
}

const columnsOf = <Row extends rules.Outstanding>(words: Words, hasSums: readonly Row[] | null, isUpright: boolean) =>
  [
    {
      id: "date",
      head: "Service Date",
      width: 84,
      text: ({ DateService }) => shortDate(DateService),
      sortBy: ({ DateService }) => DateService ?? "",
    },
    ...(words.clinics.length > 0
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 80,
            text: ({ ClinicNum }: Row) => words.clinic(ClinicNum) || "Unassigned",
          },
        ]
      : []),
    {
      id: "status",
      head: "Claim Status",
      width: 92,
      text: rules.statusText,
      show: (claim) => <Status kind={rules.needsPayment(claim) ? "accent" : "good"}>{rules.statusText(claim)}</Status>,
    },
    {
      id: "carrier",
      head: "Carrier",
      width: 130,
      grow: 1,
      ...(isUpright && { isExtra: true }),
      text: ({ CarrierName }) => CarrierName,
    },
    {
      id: "patient",
      head: "Patient",
      width: 130,
      grow: 1,
      text: ({ PatName }) => PatName,
      look: () => ({ isBold: true }),
      ...(hasSums && { total: `${hasSums.length} ${hasSums.length === 1 ? "claim" : "claims"}` }),
    },
    {
      id: "fee",
      head: "Fee",
      width: 76,
      align: "right",
      text: ({ FeeBilled }) => showMoney(toCents(FeeBilled)),
      sortBy: ({ FeeBilled }) => FeeBilled,
      ...(hasSums && { total: showMoney(rules.sumOf(hasSums, "FeeBilled")) }),
    },
    {
      id: "payment",
      head: "Payment",
      width: 76,
      align: "right",
      text: ({ InsPayAmt }) => showMoney(toCents(InsPayAmt)),
      sortBy: ({ InsPayAmt }) => InsPayAmt,
      ...(hasSums && { total: showMoney(rules.sumOf(hasSums, "InsPayAmt")) }),
    },
  ] satisfies Column<Row>[] as Column<Row>[];

/** What one can do with any claim of both lists. */
function useEntries(): (claim: rules.Outstanding, onOpen: () => void) => MenuEntries {
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  return (claim, onOpen) => [
    { text: "Edit Claim", icon: "open", keys: "Enter", onSelect: onOpen, ...missing("ClaimView") },
    { text: "Go to Account", icon: "account", onSelect: () => goToAccount(claim.PatNum), ...missing("AccountModule") },
  ];
}

export function AttachedClaims({
  claims,
  words,
  marked,
  onMark,
  blocked,
  isLocked,
  onMove,
  onDetach,
}: Listed & {
  claims: readonly rules.Attached[];
  isLocked: boolean;
  onMove: (by: -1 | 1) => void;
  onDetach: (claims: readonly rules.Attached[]) => void;
}) {
  const isUpright = useMedia(upright);
  const go = useGo();
  const entries = useEntries();
  const { missing } = useRights();
  const columns = useMemo(
    (): readonly Column<rules.Attached>[] => [
      { id: "row", head: "#", width: 30, text: ({ PaymentRow }) => `${PaymentRow}` },
      ...columnsOf(words, claims, isUpright),
    ],
    [words, claims, isUpright],
  );
  const open = ({ ClaimNum }: rules.Attached) => missing("ClaimView").needs || go(`/claims/${ClaimNum}`);
  const move = blocked.needs || blocked.why ? blocked : marked.size === 0 ? { why: "Mark a claim first." } : {};
  return (
    <Card
      title="Attached to this Payment"
      isFlush
      actions={
        <>
          <Button kind="subtle" icon="up" onPress={() => onMove(-1)} {...move}>
            Up
          </Button>
          <Button kind="subtle" icon="down" onPress={() => onMove(1)} {...move}>
            Down
          </Button>
        </>
      }
    >
      <div className={styles.inCard}>
        <Grid
          label="Attached to this Payment"
          rows={claims}
          columns={columns}
          rowKey={claimKey}
          selection="many"
          startsCompact
          keepsOrder
          selected={marked}
          onSelect={onMark}
          onOpen={open}
          menu={(some) => [
            ...(some.length === 1 && some[0] ? entries(some[0], () => some[0] && open(some[0])) : []),
            ...(isLocked ? [] : [{ text: "Detach", onSelect: () => onDetach(some), ...blocked }]),
          ]}
          actions={(some) =>
            !isLocked && (
              <Button onPress={() => onDetach(some)} {...blocked}>
                Detach
              </Button>
            )
          }
          empty="No claims are attached yet."
        />
      </div>
    </Card>
  );
}

export function OutstandingClaims({
  carrier: first,
  attached,
  takenOff,
  words,
  marked,
  onMark,
  blocked,
  onAttach,
  onEnter,
}: Listed & {
  /** The payment's: its claims come first. */
  carrier: string;
  attached: ReadonlySet<number>;
  takenOff: readonly rules.Outstanding[];
  onAttach: (ClaimNums: readonly number[]) => void;
  /** To enter the payment of a claim that isn't received. */
  onEnter: (claim: rules.Outstanding) => void;
}) {
  const [carrier, setCarrier] = useState(first);
  const [typed, setTyped] = useState(first);
  const [name, setName] = useState("");
  const [claimId, setClaimId] = useState("");
  const isUpright = useMedia(upright);
  const entries = useEntries();
  const { missing } = useRights();
  const query = useMemo(() => (carrier.trim() ? { CarrierName: carrier.trim() } : {}), [carrier]);
  const answer = useApi("listOutstandingClaims", { Query: query }, { keepsLast: true });
  const older = useOlder("listOutstandingClaims", query, answer.data?.data);
  const all = useMemo(() => older.parts.flatMap(({ Items }) => Items), [older.parts]);
  const rows = useMemo(() => {
    const there = rules.outstandingOf(all, nothing, takenOff).filter(({ ClaimNum }) => !attached.has(ClaimNum));
    return rules.shownOf(there, { name, claimId });
  }, [all, takenOff, attached, name, claimId]);
  const enter = useMemo(
    (): Column<rules.Outstanding> => ({
      id: "enter",
      head: "Next",
      width: 116,
      text: () => "",
      show: (claim) =>
        rules.needsPayment(claim) && (
          <span data-details="" className={styles.step}>
            <Button kind="subtle" tabIndex={-1} onPress={() => onEnter(claim)}>
              Enter payment
            </Button>
          </span>
        ),
    }),
    [onEnter],
  );
  const columns = useMemo(
    () => [...columnsOf<rules.Outstanding>(words, null, isUpright), enter],
    [words, isUpright, enter],
  );
  const chosen = rows.filter(({ ClaimNum }) => marked.has(ClaimNum));
  return (
    <Card
      title="All Outstanding Claims"
      isFlush
      actions={
        <>
          <Find
            label="Carrier"
            value={typed}
            onChange={setTyped}
            onDone={() => typed !== carrier && setCarrier(typed)}
          />
          <Find label="Name" value={name} onChange={setName} letters={10} />
          <Find label="Claim ID" value={claimId} onChange={setClaimId} letters={8} />
          <Button
            kind="primary"
            onPress={() => onAttach(chosen.map(claimKey))}
            {...(blocked.needs || blocked.why
              ? blocked
              : chosen.length === 0
                ? { why: "Mark a received claim first." }
                : {})}
          >
            {chosen.length > 0 ? `Attach ${chosen.length}, ${showMoney(rules.sumOf(chosen, "InsPayAmt"))}` : "Attach"}
          </Button>
        </>
      }
    >
      {answer.error && !answer.data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !answer.data ? (
        <Loading>Loading the claims</Loading>
      ) : (
        <div className={styles.inCard}>
          <Grid
            label="Outstanding claims"
            rows={rows}
            columns={columns}
            rowKey={claimKey}
            selection="many"
            hasChecks
            startsCompact
            selected={marked}
            onSelect={onMark}
            onOpen={(claim) => missing("ClaimView").needs || onEnter(claim)}
            menu={(some) => [
              ...(some.length === 1 && some[0] ? entries(some[0], () => some[0] && onEnter(some[0])) : []),
              { text: "Attach", onSelect: () => onAttach(some.map(claimKey)), ...blocked },
            ]}
            empty="No outstanding claims."
          />
        </div>
      )}
      {older.error !== null && <p role="alert">{wordsFor(older.error)}</p>}
      {older.hasOlder && (
        <div className={styles.row}>
          <Button busy={older.isReading} onPress={older.readOlder}>
            Show older
          </Button>
        </div>
      )}
    </Card>
  );
}
