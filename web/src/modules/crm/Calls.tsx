// SPDX-License-Identifier: AGPL-3.0-or-later
// Every call and every voicemail, newest first, whoever they are from.
import type { ReactNode } from "react";
import { currentSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { addDays } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton } from "../../ui/Menu";
import { Loading } from "../../ui/States";
import styles from "./Crm.module.css";
import { usePlayer } from "./Player";
import { Trouble, useOpenContact } from "./parts";
import { ofCalls, useAround } from "./use";
import { type Around, directionText, durationText, momentText, oneLine, outcomeText, phoneText } from "./words";

type Call = Schemas["CommCall"];
type Voicemail = Schemas["CommVoicemail"];

const Limit = 100;
const isDay = (text: string | undefined): text is string => /^\d{4}-\d\d-\d\d$/.test(text ?? "");

/** The days and the page, from the address. */
function useDays() {
  const [address, setAddress] = useAddress();
  const timeAt = useTimeAt();
  const [from, to] = [address.from, address.to].map((day) => (isDay(day) ? day : undefined));
  const offset = Math.max(0, Number(address.page) || 0) * Limit;
  return {
    from,
    to,
    offset,
    Query: {
      ...(from && { From: timeAt(from, 0) }),
      // Up to the end of the day.
      ...(to && { To: timeAt(addDays(to, 1), 0) }),
      Offset: offset,
      Limit,
    },
    change: (next: Record<string, string | undefined>) => setAddress({ page: undefined, ...next }, { replace: true }),
    goTo: (page: number) => setAddress({ page: page > 0 ? String(page) : undefined }),
  };
}

function Days({
  days,
  children,
  onRefresh,
}: {
  days: ReturnType<typeof useDays>;
  children?: ReactNode;
  onRefresh: () => void;
}) {
  return (
    <div className={styles.filters}>
      {(["from", "to"] as const).map((name) => (
        <span key={`${name} ${days[name]}`} className={styles.day}>
          <DateField
            label={name === "from" ? "From" : "To"}
            value={days[name] ?? null}
            onChange={() => {}}
            onDone={(day) => (day ?? undefined) !== days[name] && days.change({ [name]: day ?? undefined })}
          />
        </span>
      ))}
      {children}
      <span className={styles.end}>
        <Button onPress={onRefresh}>Refresh</Button>
      </span>
    </div>
  );
}

function Pages({ days, count, hasMore }: { days: ReturnType<typeof useDays>; count: number; hasMore: boolean }) {
  const at = days.offset / Limit;
  if (at === 0 && !hasMore) return null;
  return (
    <div className={styles.pages}>
      <Button why={at === 0 ? "This is the first page." : undefined} onPress={() => days.goTo(at - 1)}>
        Previous
      </Button>
      <span className={styles.quiet}>{`${days.offset + 1}-${days.offset + count}`}</span>
      <Button why={hasMore ? undefined : "This is the last page."} onPress={() => days.goTo(at + 1)}>
        Next
      </Button>
    </div>
  );
}

/** The contact's name; else the name that the phone company gives. */
const callerText = ({ ContactName, CallerName }: Pick<Call, "ContactName" | "CallerName">): string =>
  oneLine(ContactName, 200) || oneLine(CallerName, 100);

const callColumns = (around: Around): readonly Column<Call>[] => [
  { id: "started", head: "Started", width: 150, text: ({ DateTimeStart }) => momentText(DateTimeStart, around) },
  { id: "way", head: "In/Out", width: 60, text: ({ Direction }) => directionText(Direction) },
  { id: "number", head: "Number", width: 120, text: ({ Phone }) => phoneText(Phone) },
  { id: "caller", head: "Caller", width: 140, grow: 2, text: callerText },
  { id: "outcome", head: "Outcome", width: 140, grow: 1, text: outcomeText },
  { id: "duration", head: "Duration", width: 76, align: "right", text: ({ Duration }) => durationText(Duration) },
  {
    id: "by",
    head: "Answered by",
    width: 110,
    text: ({ AnsweredByUserNum }) => (AnsweredByUserNum ? around.user(AnsweredByUserNum) : ""),
  },
  { id: "recording", head: "Recording", width: 84, text: ({ HasRecording }) => (HasRecording ? "Yes" : "") },
];

const ways = [
  { value: undefined, text: "In and out" },
  { value: "Inbound", text: "In" },
  { value: "Outbound", text: "Out" },
] as const;

/** Whoever has no contact can't be opened. */
const openEntry = (ContactNum: number | null | undefined, open: (ContactNum: number) => void) => ({
  text: "Open contact",
  keys: "Enter",
  ...(!ContactNum && { why: "There is no contact for it." }),
  onSelect: () => ContactNum && open(ContactNum),
});

export function Calls() {
  const days = useDays();
  const [{ way }] = useAddress();
  const direction = ways.find(({ value }) => value === way);
  const answer = useApi(
    "listCommCalls",
    { Query: { ...days.Query, ...(direction?.value && { Direction: direction.value }) } },
    { old: ofCalls, keepsLast: true },
  );
  const data = answer.data?.data;
  const around = useAround(data?.ServerDateTime);
  const open = useOpenContact();
  const play = usePlayer();
  const { missing } = useRights();
  return (
    <>
      <Days days={days} onRefresh={() => void answer.refetch()}>
        <MenuButton
          entries={ways.map(({ value, text }) => ({
            text,
            isChecked: value === direction?.value,
            onSelect: () => days.change({ way: value }),
          }))}
        >
          {direction?.text ?? ways[0].text}
        </MenuButton>
      </Days>
      {answer.error && !data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !data ? (
        <Loading>Loading the calls</Loading>
      ) : (
        <div className={styles.list} aria-busy={answer.isPlaceholderData}>
          <Grid
            label="Calls"
            rows={data.Items}
            columns={callColumns(around)}
            rowKey={({ CallNum }) => CallNum}
            onOpen={({ ContactNum }) => ContactNum && open(ContactNum)}
            menu={([one]) =>
              one
                ? [
                    openEntry(one.ContactNum, open),
                    {
                      text: "Play",
                      ...(!one.HasRecording && { why: "This call has no recording." }),
                      ...missing("CallRecordingListen"),
                      onSelect: () => play({ call: one.CallNum }, `Call ${momentText(one.DateTimeStart, around)}`),
                    },
                  ]
                : []
            }
            empty="No calls in these days."
          />
        </div>
      )}
      {data && <Pages days={days} count={data.Items.length} hasMore={Boolean(data.Next)} />}
    </>
  );
}

const voicemailColumns = (around: Around, me: number | undefined): readonly Column<Voicemail>[] => [
  {
    id: "left",
    head: "Left",
    width: 130,
    isWrapped: true,
    text: ({ DateTimeLeft }) => momentText(DateTimeLeft, around),
  },
  { id: "number", head: "Number", width: 120, isWrapped: true, text: ({ Phone }) => phoneText(Phone) },
  {
    id: "caller",
    head: "Caller",
    width: 130,
    grow: 1,
    isWrapped: true,
    text: ({ ContactName }) => oneLine(ContactName, 200),
  },
  { id: "mailbox", head: "Mailbox", width: 96, isWrapped: true, text: ({ Mailbox }) => Mailbox ?? "" },
  { id: "duration", head: "Duration", width: 76, align: "right", text: ({ Duration }) => durationText(Duration) },
  {
    id: "heard",
    head: "Heard",
    width: 60,
    text: ({ HeardByUserNums }) => (me !== undefined && HeardByUserNums?.includes(me) ? "Yes" : ""),
  },
  {
    id: "transcript",
    head: "Transcript",
    width: 200,
    grow: 3,
    isWrapped: true,
    text: ({ IsAvailable, Transcript }) =>
      IsAvailable === false ? "No longer on the phone system" : oneLine(Transcript, 1000),
  },
];

export function Voicemails() {
  const days = useDays();
  const answer = useApi("listCommVoicemails", { Query: days.Query }, { old: ofCalls, keepsLast: true });
  const data = answer.data?.data;
  const around = useAround(data?.ServerDateTime);
  const open = useOpenContact();
  const play = usePlayer();
  return (
    <>
      <Days days={days} onRefresh={() => void answer.refetch()} />
      {answer.error && !data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !data ? (
        <Loading>Loading the voicemails</Loading>
      ) : (
        <div className={styles.list} aria-busy={answer.isPlaceholderData}>
          <Grid
            label="Voicemail"
            rows={data.Items}
            columns={voicemailColumns(around, currentSession()?.User.UserNum)}
            rowKey={({ VoicemailNum }) => VoicemailNum}
            onOpen={({ ContactNum }) => ContactNum && open(ContactNum)}
            menu={([one]) =>
              one
                ? [
                    openEntry(one.ContactNum, open),
                    {
                      text: "Play",
                      ...(one.IsAvailable === false && { why: "The phone system no longer has this recording." }),
                      onSelect: () =>
                        play({ voicemail: one.VoicemailNum }, `Voicemail ${momentText(one.DateTimeLeft, around)}`),
                    },
                  ]
                : []
            }
            empty="No voicemails in these days."
          />
        </div>
      )}
      {data && <Pages days={days} count={data.Items.length} hasMore={Boolean(data.Next)} />}
    </>
  );
}
