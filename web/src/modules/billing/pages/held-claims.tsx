// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims held: every claim that was sent and isn't at its payer yet, with its next step (docs/pages/held-claims.md).
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useInPractice } from "../../../app/clock";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { narrow, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { type MarkKind, Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntries, type MenuEntry } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { daysWaiting, expiryText, faxBlocked, holdAlert, toPrint, type View, views, waitingText } from "../claims/held";
import { countViews, type HeldRow, inView, rowTexts } from "../claims/held-rows";
import { Respond } from "../claims/Respond";
import { type Held, useHeld } from "../claims/useHeld";
import { type Labels, useHeldSaves } from "../claims/useHeldSaves";
import { knowZone, momentOf, momentText } from "../moments";
import { Needs, Trouble, useGo, useGoToAccount } from "../parts";

export default function ClaimsHeld() {
  knowZone(useInPractice());
  const { missing, isKnown } = useRights();
  const { needs } = missing("ClaimSend");
  // Nothing is asked for that the server would refuse.
  if (!isKnown) return <Loading>Loading the claims</Loading>;
  return needs ? <Needs title="Claims held" permission={String(needs)} /> : <AllHeld />;
}

function AllHeld() {
  const { held, error, refetch } = useHeld();
  if (error) return <Trouble error={error} onRetry={() => void refetch()} />;
  if (!held) return <Loading>Loading the claims</Loading>;
  return <List held={held} refetch={refetch} />;
}

/** In the address, as the other pages link to them. */
const words: Record<View, string> = {
  All: "all",
  Held: "held",
  "To mail": "mail",
  Failed: "failed",
  "Waiting for Seat": "seat",
};
const labels: Record<Labels, string> = { Packet: "with each packet", Sheet: "on a sheet", None: "none" };
const rowKey = ({ key }: HeldRow) => key;

/** What stands under State, with the color that repeats it. */
function stateOf(row: HeldRow): { text: string; kind: MarkKind } {
  if (row.view === "Waiting for Seat") {
    const alert = holdAlert(row.hold);
    return alert ? { text: "Alert", kind: "attention" } : { text: "Prepared", kind: "plain" };
  }
  if (row.view === "To mail") return { text: row.mailing.State === "Printed" ? "Printed" : "To print", kind: "plain" };
  return row.view === "Failed" ? { text: "Failed", kind: "danger" } : { text: "Held", kind: "attention" };
}

function seatText({ hold }: Extract<HeldRow, { view: "Waiting for Seat" }>, today: string): string {
  const { SeatBooked } = hold.Hold;
  const days = daysWaiting(hold, today);
  const seat = SeatBooked ? `Seat booked ${shortDate(SeatBooked.AptDateTime.slice(0, 10))}` : "No seat booked";
  const booked = holdAlert(hold) || seat;
  return `${booked} · ${days} ${days === 1 ? "day" : "days"}`;
}

function List({ held, refetch }: { held: Held; refetch: () => Promise<void> }) {
  const today = useToday();
  const [{ view: wanted }, setAddress] = useAddress();
  const view = views.find((one) => words[one] === wanted) ?? "All";
  const [label, setLabel] = useState<Labels>("Packet");
  const rows = useMemo(() => inView(held.rows, view), [held.rows, view]);
  const counts = countViews(held.rows);
  const saves = useHeldSaves(refetch);
  const { open } = useSidePanel();
  const { missing } = useRights();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const isNarrow = useMedia(narrow);

  const waiting = toPrint(held.mailings, new Set());
  /** The next step stands first; the other ways follow. */
  const stepsOf = (row: HeldRow): MenuEntry[] => {
    if (row.view === "Waiting for Seat")
      return [
        { text: "Keep Waiting", onSelect: () => saves.keepWaiting(row.hold.ClaimNum) },
        { text: "Send on Prep Date", onSelect: () => saves.sendOnPrepDate(row.hold.ClaimNum) },
      ];
    if (row.view === "To mail") {
      const { mailing } = row;
      const print = { text: "Print", icon: "print" as const, onSelect: () => saves.print([mailing], label) };
      const mark = { text: "Mark Mailed", icon: "mail" as const, onSelect: () => saves.markMailed([mailing]) };
      return [
        ...(mailing.State === "Printed" ? [mark, print] : [print, mark]),
        { text: "View", onSelect: () => saves.view(mailing) },
        { text: "Cancel Mailing", isDanger: true, onSelect: () => saves.cancelMailing(mailing) },
      ];
    }
    const { delivery } = row;
    const why = faxBlocked(held.payerOf(delivery.PayerNum));
    const fax = why ? { why } : {};
    if (row.view === "Failed")
      return [
        { text: "Retry", onSelect: () => saves.retry(delivery, row.patient, "Same") },
        { text: "Retry by Mail", onSelect: () => saves.retry(delivery, row.patient, "Mail") },
        { text: "Retry by Fax", onSelect: () => saves.retry(delivery, row.patient, "Fax"), ...fax },
      ];
    return [
      { text: "Send", onSelect: () => saves.send(delivery) },
      { text: "Send by Mail", onSelect: () => saves.send(delivery, "Mail") },
      { text: "Send by Fax", onSelect: () => saves.send(delivery, "Fax"), ...fax },
    ];
  };
  const menu = (some: readonly HeldRow[]): MenuEntries => {
    const [row] = some;
    if (!row || some.length > 1) return [];
    return [
      ...stepsOf(row),
      "line",
      {
        text: "Open the claim",
        icon: "open",
        keys: "Enter",
        onSelect: () => go(`/claims/${row.claimNum}`),
        ...(row.claimNum ? missing("ClaimView") : { why: "The claim is gone." }),
      },
      { text: "Go to Account", icon: "account", onSelect: () => goToAccount(row.patNum), ...missing("AccountModule") },
    ];
  };
  // The columns stay the same while nothing of them changes, so that the list isn't drawn anew with each letter typed elsewhere.
  const latest = useRef(stepsOf);
  latest.current = stepsOf;
  const { isBusy } = saves;
  const columns = useMemo(
    () => columnsOf(today, isNarrow, (row) => <NextStep entry={latest.current(row)[0]} isBusy={isBusy} />),
    [today, isNarrow, isBusy],
  );
  return (
    <div className={styles.page}>
      <PageHead
        title="Claims held"
        actions={
          <>
            <MenuButton
              entries={(Object.keys(labels) as Labels[]).map((one) => ({
                text: `Labels ${labels[one]}`,
                isChecked: one === label,
                onSelect: () => setLabel(one),
              }))}
            >
              {`Labels: ${labels[label]}`}
            </MenuButton>
            <Button
              icon="print"
              busy={saves.isBusy}
              why={waiting.length === 0 ? "No mailing is waiting to be printed." : undefined}
              onPress={() => saves.print(waiting, label)}
            >
              {`Print all ${waiting.length}`}
            </Button>
          </>
        }
      >
        <Segments
          label="View"
          value={view}
          segments={views.map((one) => ({ value: one, text: `${one} ${counts[one]}` }))}
          onChange={(next) => setAddress({ view: next === "All" ? undefined : words[next] }, { replace: true })}
        />
      </PageHead>
      {held.interventions.map((one) => {
        const payer = held.payerOf(one.PayerNum)?.Name ?? "A payer";
        return (
          <Bar
            key={one.InterventionNum}
            kind="warning"
            actions={
              <Button onPress={() => void open(<Respond of={one} payer={payer} onDone={() => void refetch()} />)}>
                Respond
              </Button>
            }
          >
            <strong>{`${payer}: its site needs a person.`}</strong> {waitingText(one)} {expiryText(one, Date.now())}
          </Bar>
        );
      })}
      {saves.printed && (
        <Bar
          kind="info"
          actions={
            <>
              <Button kind="primary" onPress={() => saves.answerPrinted(true, today)}>
                Yes, mark them mailed
              </Button>
              <Button onPress={() => saves.answerPrinted(false, today)}>No</Button>
            </>
          }
        >
          Did every packet print? {saves.printed.length} {saves.printed.length === 1 ? "packet" : "packets"}
        </Bar>
      )}
      {saves.wrong && (
        <Bar kind="danger" onClose={() => saves.setWrong(null)}>
          <span className={styles.words}>{saves.wrong}</span>
        </Bar>
      )}
      <div className={styles.list}>
        <Grid
          label="Claims held"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selection="many"
          startsCompact
          onOpen={(row) => row.claimNum && go(`/claims/${row.claimNum}`)}
          menu={menu}
          actions={(some) => {
            const mailings = some.flatMap((row) => (row.view === "To mail" ? [row.mailing] : []));
            const why = mailings.length < some.length ? "Only claims to mail go together." : undefined;
            return (
              <>
                <Button icon="print" why={why} onPress={() => saves.print(mailings, label)}>
                  Print
                </Button>
                <Button icon="mail" why={why} onPress={() => saves.markMailed(mailings)}>
                  Mark Mailed
                </Button>
              </>
            );
          }}
          empty={view === "All" ? "No claims are held." : "Nothing here."}
        />
      </div>
    </div>
  );
}

/** Its own click: it neither marks the row nor opens it. By key the same is in the menu of the row. */
const NextStep = ({ entry, isBusy }: { entry: MenuEntry | undefined; isBusy: boolean }) =>
  entry && (
    <span data-details="" className={styles.step}>
      <Button kind="subtle" tabIndex={-1} busy={isBusy} onPress={entry.onSelect}>
        {entry.text}
      </Button>
    </span>
  );

const columnsOf = (today: string, isNarrow: boolean, step: (row: HeldRow) => ReactNode): readonly Column<HeldRow>[] => [
  {
    id: "patient",
    head: "Patient",
    width: 120,
    grow: 1,
    isFixed: true,
    text: ({ patient }) => patient,
    look: () => ({ isBold: true }),
  },
  {
    id: "date",
    head: "Date",
    width: 138,
    ...(isNarrow && { isExtra: true }),
    text: (row) =>
      row.view === "Waiting for Seat" ? shortDate(row.hold.Hold.PrepDate) : momentText(momentOf(row.since)),
    sortBy: ({ since }) => since,
  },
  { id: "carrier", head: "Carrier", width: 130, grow: 1, text: ({ carrier }) => carrier },
  {
    id: "how",
    head: "How, Packet",
    width: 150,
    isWrapped: true,
    ...(isNarrow && { isExtra: true }),
    text: (row) =>
      row.view === "To mail"
        ? rowTexts(row).why
        : rowTexts(row).how || (row.view === "Waiting for Seat" ? rowTexts(row).why : ""),
  },
  {
    id: "state",
    head: "State",
    width: 90,
    text: (row) => stateOf(row).text,
    show: (row) => <Status kind={stateOf(row).kind}>{stateOf(row).text}</Status>,
  },
  ...(isNarrow ? [nextStep(step), reason(today)] : [reason(today), nextStep(step)]),
];

/** On a small screen it stands before the reason, so that it is in view. */
const nextStep = (step: (row: HeldRow) => ReactNode): Column<HeldRow> => ({
  id: "step",
  head: "Next",
  width: 120,
  text: () => "",
  show: step,
});
const reason = (today: string): Column<HeldRow> => ({
  id: "reason",
  head: "Reason",
  width: 200,
  grow: 3,
  isWrapped: true,
  text: (row) =>
    row.view === "Waiting for Seat" ? seatText(row, today) : row.view === "To mail" ? "" : rowTexts(row).why,
});
