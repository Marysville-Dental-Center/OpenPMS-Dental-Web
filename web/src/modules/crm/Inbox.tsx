// SPDX-License-Identifier: AGPL-3.0-or-later
// The follow-up inbox: on a call now, who needs attention, and what was closed of late. docs/pages/crm.md.
import { useRef, useState } from "react";
import { ApiError, currentSession } from "../../api/client";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Loading } from "../../ui/States";
import { ActionBar, LostField, NoteBar } from "./ActionBar";
import styles from "./Crm.module.css";
import { Trouble, two, useAddNumber, useOpenContact, wordsFor } from "./parts";
import { ofCalls, ofInbox, useAround, useCrmUsers, useSettings } from "./use";
import { actionsFor, type Closed, closedOf, liveOf, type Urgency, type Waiting, waitingOf, waitOf } from "./waiting";
import { isReason, type LostReason, reasons, reasonText, type Status, shortMoment, statuses } from "./words";

const limit = 100;
const closedDays = [1, 4, 7, 30];
const waitingMarks: Record<Exclude<Urgency, "none">, "attention" | "danger"> = { amber: "attention", red: "danger" };

export function Inbox() {
  const [{ view, sort, why, assigned, days, page }, setAddress] = useAddress();
  const isClosed = view === "closed";
  const offset = Math.max(0, Number(page) || 0) * limit;
  const reason = isReason(why) ? why : undefined;
  const whose = assigned !== undefined && /^\d+$/.test(assigned) ? Number(assigned) : undefined;
  const since = closedDays.find((one) => String(one) === days) ?? 4;
  const answer = useApi(
    "listCommInbox",
    {
      Query: {
        Offset: offset,
        Limit: limit,
        ...(isClosed
          ? { State: "Closed", ClosedDays: since }
          : {
              Sort: sort === "waiting" ? "Waiting" : "Newest",
              ...(reason && { Reason: reason }),
              ...(whose !== undefined && { AssignedUserNum: whose }),
            }),
      },
    },
    { old: ofInbox, keepsLast: true },
  );
  const data = answer.data?.data;
  const around = useAround(data?.ServerDateTime);
  const { users, nameOf } = useCrmUsers();
  const me = currentSession()?.User.UserNum;
  const change = (next: Parameters<typeof setAddress>[0]) =>
    setAddress({ page: undefined, ...next }, { replace: true });
  const isOld = answer.isPlaceholderData;
  return (
    <>
      <div className={styles.filters}>
        <Segments
          label="Which items"
          value={isClosed ? "closed" : "open"}
          segments={[
            { value: "open", text: "Needs attention" },
            { value: "closed", text: "Recently closed" },
          ]}
          onChange={(next) => change({ view: next === "closed" ? "closed" : undefined })}
        />
        {isClosed ? (
          <MenuButton
            entries={closedDays.map((one) => ({
              text: daysText(one),
              isChecked: one === since,
              onSelect: () => change({ days: one === 4 ? undefined : String(one) }),
            }))}
          >
            {daysText(since)}
          </MenuButton>
        ) : (
          <>
            <MenuButton
              entries={[
                { text: "Newest first", isChecked: sort !== "waiting", onSelect: () => change({ sort: undefined }) },
                { text: "Waiting longest", isChecked: sort === "waiting", onSelect: () => change({ sort: "waiting" }) },
              ]}
            >
              {sort === "waiting" ? "Waiting longest" : "Newest first"}
            </MenuButton>
            <MenuButton
              entries={[
                { text: "Any", isChecked: !reason, onSelect: () => change({ why: undefined }) },
                ...reasons.map((one) => ({
                  text: reasonText(one),
                  isChecked: one === reason,
                  onSelect: () => change({ why: one }),
                })),
              ]}
            >
              {`Why: ${reason ? reasonText(reason) : "Any"}`}
            </MenuButton>
            <MenuButton
              entries={[
                { text: "Anyone", isChecked: whose === undefined, onSelect: () => change({ assigned: undefined }) },
                ...(me === undefined
                  ? []
                  : [{ text: "Me", isChecked: whose === me, onSelect: () => change({ assigned: String(me) }) }]),
                { text: "Nobody", isChecked: whose === 0, onSelect: () => change({ assigned: "0" }) },
                ...users
                  .filter(({ number }) => number !== me)
                  .map(({ number, name }) => ({
                    text: name,
                    isChecked: whose === number,
                    onSelect: () => change({ assigned: String(number) }),
                  })),
              ]}
            >
              {`Assigned to: ${whose === undefined ? "Anyone" : whose === 0 ? "Nobody" : whose === me ? "Me" : nameOf(whose)}`}
            </MenuButton>
          </>
        )}
        <span className={styles.end}>
          {data && (
            <span className={styles.quiet}>
              {`Updated ${timeText(around.inPractice(data.ServerDateTime).minutes)}`}
            </span>
          )}
          <Button onPress={() => void answer.refetch()}>Refresh</Button>
        </span>
      </div>
      {!isClosed && <LiveCalls />}
      {answer.error && !data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !data ? (
        <Loading>Loading the inbox</Loading>
      ) : isClosed ? (
        <ClosedList rows={closedOf(data.Items, around)} isOld={isOld} days={since} />
      ) : (
        <WaitingList
          rows={data.Items.map((row) => waitingOf(row, around))}
          seenAt={data.ServerDateTime}
          now={around.now}
          since={(row) => shortMoment(row.row.DateTimeWaitingSince, around)}
          isOld={isOld}
          reread={async () => void (await answer.refetch())}
        />
      )}
      {data && (offset > 0 || data.Next) && (
        <div className={styles.pages}>
          <Button
            why={offset === 0 ? "This is the first page." : undefined}
            onPress={() => setAddress({ page: offset === limit ? undefined : String(offset / limit - 1) })}
          >
            Previous
          </Button>
          <span className={styles.quiet}>{`${offset + 1}-${offset + data.Items.length}`}</span>
          <Button
            why={data.Next ? undefined : "This is the last page."}
            onPress={() => setAddress({ page: String(offset / limit + 1) })}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}

const daysText = (days: number): string => (days === 1 ? "In the last day" : `In the last ${days} days`);

// ---- On a call now --------------------------------------------------------------------------------------------------------------------

function LiveCalls() {
  const answer = useApi("listCommLiveCalls", {}, { old: ofCalls });
  const data = answer.data?.data;
  const around = useAround(data?.ServerDateTime, 1000);
  const openContact = useOpenContact();
  const { addAndOpen, isSaving } = useAddNumber();
  const calls = liveOf(data, around.now, around);
  if (calls === "stale") return <p className={styles.quiet}>Calls in progress can't be seen right now.</p>;
  if (calls.length === 0) return null;
  return (
    <section className={styles.live} aria-label="On a call now">
      {calls.map(({ key, who, callerId, state, time, contact, phone }) => (
        <div key={key} className={styles.call}>
          <strong>On a call now</strong>
          <span>{who}</span>
          {callerId && <span className={styles.quiet}>{`Caller ID: ${callerId}`}</span>}
          <span className={styles.quiet}>{state}</span>
          <span className={styles.quiet}>{time}</span>
          {contact !== undefined ? (
            <Button onPress={() => openContact(contact)}>Open</Button>
          ) : (
            <Button
              busy={isSaving}
              why={phone ? undefined : "This caller hid their number."}
              onPress={() => phone && void addAndOpen({ Phone: phone })}
            >
              Add and open
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}

// ---- Needs attention ------------------------------------------------------------------------------------------------------------------

interface Shown extends Waiting {
  since: string;
  wait: ReturnType<typeof waitOf>;
}

const waitingColumns: readonly Column<Shown>[] = [
  {
    id: "contact",
    head: "Contact",
    width: 150,
    grow: 2,
    isWrapped: true,
    text: ({ name, number }) => [name, number].filter(Boolean).join(" "),
    show: ({ name, number }) => two(name, number),
    look: () => ({ isBold: true }),
  },
  { id: "callerId", head: "Caller ID", width: 96, grow: 1, isWrapped: true, text: (one) => one.callerId },
  {
    id: "status",
    head: "Status",
    width: 104,
    grow: 1,
    isWrapped: true,
    text: ({ status }) => [status.text, status.about].filter(Boolean).join(", "),
    show: ({ status }) => two(status.text, status.about),
  },
  { id: "reached", head: "Reached", width: 112, grow: 1, isWrapped: true, text: ({ reached }) => reached },
  { id: "booked", head: "Booked", width: 96, grow: 1, isWrapped: true, text: ({ booked }) => booked },
  { id: "why", head: "Why", width: 118, grow: 1, isWrapped: true, text: ({ why }) => why },
  { id: "latest", head: "Latest", width: 140, grow: 3, isWrapped: true, text: ({ latest }) => latest },
  {
    id: "waiting",
    head: "Waiting",
    width: 120,
    isWrapped: true,
    text: ({ wait, since }) => `${wait.text} (since ${since})`,
    show: ({ wait, since }) => (
      <span className={styles.two}>
        <span>{wait.urgency === "none" ? wait.text : <Mark kind={waitingMarks[wait.urgency]}>{wait.text}</Mark>}</span>
        <span>{`Since ${since}`}</span>
      </span>
    ),
    sortBy: ({ row }) => Date.parse(row.DateTimeWaitingSince),
  },
];

interface Doing {
  is: "handle" | "noFit";
  /** The row as it stood there when somebody began to write, and when the server gave it. What came later isn't closed with it. */
  row: Waiting;
  seenAt: string;
  /** It was refused, as something came meanwhile: the next time it is for the row as it is then. */
  isOld?: boolean;
}

function WaitingList({
  rows,
  seenAt,
  now,
  since,
  isOld,
  reread,
}: {
  rows: readonly Waiting[];
  /** When the server gave these rows. */
  seenAt: string;
  now: number;
  since: (row: Waiting) => string;
  isOld: boolean;
  reread: () => Promise<void>;
}) {
  const settings = useSettings();
  const limits = { amber: settings?.InboxAmberMinutes, red: settings?.InboxRedMinutes };
  const [selected, setSelected] = useState<number | null>(null);
  const at = useRef(0);
  const [begun, setDoing] = useState<Doing | null>(null);
  const [fault, setFault] = useState<string>();
  const [lost, setLost] = useState<LostReason | null>(null);
  const openContact = useOpenContact();
  const classify = useSave("classifyCommContact");
  const handle = useSave("handleCommInboxContact");
  const noFit = useSave("markCommContactNotAFit");
  const tell = useTell();

  const chosen = rows.find(({ key }) => key === selected);
  if (chosen) at.current = rows.indexOf(chosen);
  const renewed = begun?.isOld && seenAt !== begun.seenAt ? rows.find(({ key }) => key === begun.row.key) : undefined;
  const doing = begun && renewed ? { ...begun, row: renewed, seenAt } : begun;
  // What is being written keeps its row, also when the list is read again meanwhile.
  const row = doing?.row ?? chosen;

  const stop = () => {
    setDoing(null);
    setFault(undefined);
    setLost(null);
  };
  const begin = (is: Doing["is"], of: Waiting) => {
    stop();
    setSelected(of.key);
    setDoing({ is, row: of, seenAt });
  };
  /** The row goes. The one that takes its place is chosen next, so that one can go on. */
  const done = ({ key, name }: Waiting, what: string) => {
    stop();
    tell({ kind: "done", text: `${name}: ${what}` });
    const left = rows.filter((one) => one.key !== key);
    setSelected(left[Math.min(at.current, left.length - 1)]?.key ?? null);
    void reread();
  };
  const sortAs = async (of: Waiting, stage: Status) => {
    const saved = await classify.save({ Path: { ContactNum: of.key }, Body: { Stage: stage } });
    if (saved.ok) done(of, nameOfStatus(stage));
    else tell({ kind: "danger", text: wordsFor(saved.error) });
  };
  const saveHandled = async (Note: string) => {
    if (!doing) return;
    const saved = await handle.save({
      Path: { ContactNum: doing.row.key },
      Body: { InboxItemNums: [...doing.row.open], Note, SeenAt: doing.seenAt },
    });
    if (saved.ok) done(doing.row, "done");
    else if (saved.error instanceof ApiError && saved.error.code === "changed_since_read") {
      setFault("Something new arrived. Look at the row again, then press Done once more.");
      setDoing({ ...doing, isOld: true });
      await reread();
    } else setFault(wordsFor(saved.error));
  };
  const saveNoFit = async (Note: string) => {
    if (!doing) return;
    if (!lost) {
      setFault("Pick why they are not going ahead.");
      return;
    }
    const saved = await noFit.save({
      Path: { ContactNum: doing.row.key },
      Body: { LostReason: lost, ...(Note && { Note }) },
    });
    if (saved.ok) done(doing.row, nameOfStatus("Lost"));
    else setFault(wordsFor(saved.error));
  };
  const statusEntries = (of: Waiting): MenuEntries => {
    const { statuses: can, now: is } = actionsFor(of.row);
    return can.map((stage) => ({
      text: nameOfStatus(stage),
      isChecked: stage === is,
      onSelect: () => void sortAs(of, stage),
    }));
  };
  /** Whoever wrote a text waits for one: then the contact opens where one writes it. */
  const open = (of: Waiting) =>
    openContact(
      of.key,
      of.row.Items.some(({ IsOpen, Reason }) => IsOpen && Reason === "InboundText"),
    );
  const menu = ([of]: readonly Shown[]): MenuEntries => {
    if (!of) return [];
    const { handle: how, canBeNoFit } = actionsFor(of.row);
    return [
      { text: "Open", onSelect: () => open(of) },
      ...(how ? [{ text: how, onSelect: () => begin("handle", of) }] : []),
      "line",
      ...statusEntries(of),
      ...(canBeNoFit ? [{ text: "Not a fit", onSelect: () => begin("noFit", of) }] : []),
    ];
  };

  if (rows.length === 0 && !doing)
    return (
      <Empty title="All caught up">
        <p>
          Missed calls, voicemails and texts show up here until someone follows up, and calls staff answered until
          someone writes a note.
        </p>
      </Empty>
    );
  const can = row && actionsFor(row.row);
  return (
    <>
      <div className={styles.list} aria-busy={isOld}>
        <Grid
          label="Needs attention"
          rows={rows.map(
            (one): Shown => ({ ...one, since: since(one), wait: waitOf(one.row.DateTimeWaitingSince, now, limits) }),
          )}
          columns={waitingColumns}
          rowKey={keyOf}
          selected={new Set(selected === null ? [] : [selected])}
          onSelect={(keys) => setSelected(([...keys][0] as number | undefined) ?? null)}
          onOpen={open}
          menu={menu}
        />
      </div>
      {row && can && (
        <ActionBar
          name={row.name}
          onClose={() => {
            stop();
            setSelected(null);
          }}
        >
          {doing?.is === "handle" ? (
            <NoteBar
              key="handle"
              label={can.handle === "Add note" ? "What the call was about" : "What was done, e.g. left VM"}
              needed={can.handle === "Add note" ? "Write what the call was about." : "Write what was done."}
              button="Done"
              isSaving={handle.isSaving}
              fault={fault}
              onSave={(note) => void saveHandled(note)}
              onCancel={stop}
            />
          ) : doing?.is === "noFit" ? (
            <NoteBar
              key="noFit"
              label="Note (optional)"
              button="Save"
              isSaving={noFit.isSaving}
              fault={fault}
              before={<LostField value={lost} onChange={setLost} />}
              onSave={(note) => void saveNoFit(note)}
              onCancel={stop}
            />
          ) : (
            <>
              <Button kind="primary" onPress={() => open(row)}>
                Open
              </Button>
              {can.handle && <Button onPress={() => begin("handle", row)}>{can.handle}</Button>}
              <MenuButton busy={classify.isSaving} entries={statusEntries(row)}>
                {nameOfStatus(can.now)}
              </MenuButton>
              {can.canBeNoFit && <Button onPress={() => begin("noFit", row)}>Not a fit</Button>}
            </>
          )}
        </ActionBar>
      )}
    </>
  );
}

const nameOfStatus = (stage: Status): string => statuses.find((one) => one.stage === stage)?.text ?? stage;
const keyOf = ({ key }: { key: number }) => key;

// ---- Recently closed ------------------------------------------------------------------------------------------------------------------

const closedColumns: readonly Column<Closed>[] = [
  {
    id: "contact",
    head: "Contact",
    width: 150,
    grow: 2,
    isWrapped: true,
    text: ({ name, number }) => [name, number].filter(Boolean).join(" "),
    show: ({ name, number }) => two(name, number),
    look: () => ({ isBold: true }),
  },
  { id: "callerId", head: "Caller ID", width: 96, grow: 1, isWrapped: true, text: (one) => one.callerId },
  { id: "was", head: "Was", width: 140, grow: 1, isWrapped: true, text: ({ was }) => was },
  {
    id: "closed",
    head: "Closed",
    width: 130,
    isWrapped: true,
    text: ({ closed }) => closed,
    sortBy: ({ at }) => Date.parse(at),
  },
  { id: "how", head: "How", width: 170, grow: 3, isWrapped: true, text: ({ how }) => how },
  { id: "by", head: "By", width: 100, isWrapped: true, text: ({ by }) => by },
  { id: "note", head: "Note", width: 140, grow: 2, isWrapped: true, text: ({ note }) => note },
];

function ClosedList({ rows, isOld, days }: { rows: readonly Closed[]; isOld: boolean; days: number }) {
  const [selected, setSelected] = useState<number | null>(null);
  const openContact = useOpenContact();
  const reopen = useSave("reopenCommInboxItem");
  const tell = useTell();
  const chosen = rows.find(({ key }) => key === selected);
  const open = ({ item }: Closed) => openContact(item.ContactNum);
  const again = async ({ key, name }: Closed) => {
    const saved = await reopen.save({ Path: { InboxItemNum: key } });
    if (saved.ok) tell({ kind: "done", text: `${name}: back in Needs attention` });
    else tell({ kind: "danger", text: wordsFor(saved.error) });
    setSelected(null);
  };
  if (rows.length === 0) return <Empty title={`Nothing closed ${daysText(days).toLowerCase()}`} />;
  return (
    <>
      <div className={styles.list} aria-busy={isOld}>
        <Grid
          label="Recently closed"
          rows={rows}
          columns={closedColumns}
          rowKey={keyOf}
          selected={new Set(selected === null ? [] : [selected])}
          onSelect={(keys) => setSelected(([...keys][0] as number | undefined) ?? null)}
          onOpen={open}
          menu={([one]) =>
            one
              ? [
                  { text: "Open", onSelect: () => open(one) },
                  { text: "Reopen", onSelect: () => void again(one) },
                ]
              : []
          }
        />
      </div>
      {chosen && (
        <ActionBar name={chosen.name} onClose={() => setSelected(null)}>
          <Button kind="primary" onPress={() => open(chosen)}>
            Open
          </Button>
          <Button busy={reopen.isSaving} onPress={() => void again(chosen)}>
            Reopen
          </Button>
        </ActionBar>
      )}
    </>
  );
}
