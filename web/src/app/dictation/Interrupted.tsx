// SPDX-License-Identifier: AGPL-3.0-or-later
// One's own recording that broke off: by a reload, a broken line, a lock or the end of a session. One line over the page, for who spoke it and for
// nobody else, says what it is and how long it is there, and lets one go on, finish it with what is there, or throw it away. Never in the cover of
// the sign-in, and never while a patient holds the page. Where the server keeps none there is nothing to find, and this shows nothing.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, currentSession } from "../../api/client";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { useInPractice } from "../clock";
import { useTell } from "../notice";
import { nameOf, usePatients } from "../patient";
import { troubleOf } from "../problems";
import { useRights } from "../rights";
import { useSession } from "../session";
import styles from "./Dictation.module.css";
import { isList, isVisit, listPlace, whereOf } from "./jobs";
import { type Aim, type Held, keptFor, type Recording, recording as usual } from "./recording";
import { useRecording } from "./Sign";
import { type SpeechRecording, unfinished } from "./sending";
import { useDictationCan, useDictationSettings } from "./settings";
import { lengthText } from "./sound";

/** One that can go on, as the line shows it. */
export interface Broken {
  RecordingNum: number;
  Kind: SpeechRecording["Kind"];
  PatNum: number;
  seconds: number;
  /** When it broke off. Null: nobody says. */
  at: number | null;
  begun: number | null;
  expires: number;
}

/** What the server has and what this page still holds, the latest first. `under`: recorded just now, here or in another tab. */
export function brokenOf(
  found: readonly SpeechRecording[],
  held: readonly Held[],
  under: ReadonlySet<number>,
  now: number,
): readonly Broken[] {
  const own = new Map(held.map((one) => [one.RecordingNum, one]));
  /** It is kept for a fixed time after its last piece, so that says when that came. */
  const brokeOff = (one: SpeechRecording): number | null => {
    const at = Date.parse(one.DateTimeExpires) - keptFor;
    return at >= Date.parse(one.DateTimeBegun) && at <= now ? at : null;
  };
  const all: Broken[] = found.map((one) => {
    const here = own.get(one.RecordingNum);
    own.delete(one.RecordingNum);
    return {
      ...{ RecordingNum: one.RecordingNum, Kind: one.Kind, PatNum: one.PatNum },
      seconds: here?.seconds ?? one.Seconds,
      at: here?.at ?? brokeOff(one),
      begun: Date.parse(one.DateTimeBegun) || null,
      expires: Math.min(Date.parse(one.DateTimeExpires), here?.expires ?? Number.POSITIVE_INFINITY),
    };
  });
  // On another computer pieces come every ten seconds as long as somebody speaks.
  const isUnderWay = ({ RecordingNum, at }: Broken) =>
    under.has(RecordingNum) ||
    (!held.some((one) => one.RecordingNum === RecordingNum) && at !== null && now - at < 20_000);
  // The line is still broken, so the server can't say what it has.
  for (const { RecordingNum, aim, seconds, at, expires } of own.values())
    all.push({
      ...{ RecordingNum, seconds, at, expires, begun: null },
      Kind: aim.ending.Kind,
      PatNum: aim.ending.PatNum,
    });
  return all
    .filter((one) => one.expires > now && !isUnderWay(one))
    .toSorted((one, other) => (other.at ?? other.begun ?? 0) - (one.at ?? one.begun ?? 0));
}

const minutes = (time: number): string => {
  const count = Math.floor(time / 60_000);
  return count < 1 ? "less than a minute" : count === 1 ? "1 minute" : `${count} minutes`;
};
export function brokenWords({ Kind, seconds, at, begun, expires }: Broken, patient: string, now: number): string {
  const what = Kind === "Ambient" ? "The recording of a visit with" : "A dictation for";
  const when =
    at !== null
      ? `was interrupted ${minutes(now - at)} ago`
      : begun !== null
        ? `that began ${minutes(now - begun)} ago was interrupted`
        : "was interrupted";
  return `${what} ${patient} ${when}, ${lengthText(seconds)} long. ${minutes(expires - now).replace(/^l/, "L")} left.`;
}

/** What the tabs of one browser say to each other: "who records any of these?", and the answer. Only numbers. */
type Said = { asks: readonly number[] } | { records: number };
const channelName = "openpms-recording";

export function Interrupted({ recording = usual }: { recording?: Recording }) {
  const { record } = useDictationCan();
  const { missing, isKnown } = useRights();
  const { session } = useSession();
  const may = record && isKnown && !missing("SpeechDictate").needs && !session.InHand;
  // With each sign-in it is looked at anew.
  return may ? <Line key={session.SessionId} recording={recording} /> : null;
}

function Line({ recording }: { recording: Recording }) {
  const state = useRecording(recording);
  const [found, setFound] = useState<readonly SpeechRecording[]>([]);
  const [under, setUnder] = useState<ReadonlySet<number>>(new Set());
  const [now, setNow] = useState(Date.now);
  const [isBusy, setBusy] = useState(false);
  const tabs = useRef<BroadcastChannel | null>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  useEffect(() => {
    const own = new BroadcastChannel(channelName);
    tabs.current = own;
    own.onmessage = ({ data }: MessageEvent<Said>) => {
      if ("records" in data) setUnder((before) => new Set([...before, data.records]));
      else if (recording.isGoing && recording.number !== null && data.asks.includes(recording.number))
        own.postMessage({ records: recording.number } satisfies Said);
    };
    return () => {
      own.close();
      tabs.current = null;
    };
  }, [recording]);

  const look = useCallback(async () => {
    // Under the cover nobody asks. Whoever signs in again does.
    if (!currentSession()) return;
    try {
      const items = await unfinished();
      recording.keeps(true);
      if (!isHere.current) return;
      setUnder(new Set());
      if (items.length > 0) tabs.current?.postMessage({ asks: items.map((one) => one.RecordingNum) } satisfies Said);
      // Another tab that records one of them has answered by then.
      if (items.length > 0) await new Promise((done) => setTimeout(done, 300));
      if (!isHere.current) return;
      setNow(Date.now());
      setFound(items);
    } catch (error) {
      // An earlier server has no such read, and throws away what breaks off. Any other trouble says nothing about it.
      if (error instanceof ApiError && [404, 405, 501].includes(error.status)) recording.keeps(false);
    }
  }, [recording]);
  const isKept = state.phase === "kept";
  const tell = useTell();
  const why = isKept ? state.says : null;
  useEffect(() => {
    if (why) tell({ kind: "warning", text: why });
  }, [why, tell]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each time that one breaks off it is looked at again
  useEffect(() => void look(), [look, isKept]);

  const all = brokenOf(found, recording.held(), under, now).filter((one) => one.RecordingNum !== recording.number);
  const isSome = all.length > 0;
  useEffect(() => {
    if (!isSome) return;
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, [isSome]);

  const [one] = all;
  const [row] = usePatients(one ? [one.PatNum] : []).rows ?? [];
  // While something is recorded, or what became of it is said, that stands over the page.
  const isQuiet = state.phase === "off" || isKept || (state.phase === "over" && state.says === null);
  if (!one || !isQuiet) return null;
  return (
    <section className={`${styles.sign} ${styles.broken}`} aria-label="Interrupted recording">
      <One
        key={one.RecordingNum}
        one={one}
        found={found.find((other) => other.RecordingNum === one.RecordingNum)}
        words={brokenWords(one, row ? nameOf(row) : `#${one.PatNum}`, now)}
        others={all.length - 1}
        patient={row ? nameOf(row) : `#${one.PatNum}`}
        recording={recording}
        isBusy={isBusy}
        onBusy={setBusy}
        onDone={() => setFound((before) => before.filter((other) => other.RecordingNum !== one.RecordingNum))}
      />
    </section>
  );
}

function One({
  one,
  found,
  words,
  others,
  patient,
  recording,
  isBusy,
  onBusy,
  onDone,
}: {
  one: Broken;
  /** As the server has it. Nothing while it can't be reached. */
  found: SpeechRecording | undefined;
  words: string;
  others: number;
  patient: string;
  recording: Recording;
  isBusy: boolean;
  onBusy: (is: boolean) => void;
  /** It is under way again, a job, or gone. */
  onDone: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const inPractice = useInPractice();
  const { settings } = useDictationSettings();
  const { RecordingNum, Kind } = one;
  const visit = isVisit({ Kind });

  /** As the page knew it; after a reload from what the server has of it, which doesn't know where the words were to go. */
  const aimOf = (found: SpeechRecording | undefined): Aim => {
    const held = recording.held().find((other) => other.RecordingNum === RecordingNum)?.aim;
    const after = `It was sent. ${visit ? "Its note" : "Its text"} waits for you in Dictations, under "..." of the notes.`;
    if (held) return { ...held, after };
    const { day, minutes: time } = inPractice(found?.DateTimeBegun ?? Date.now());
    const two = (number: number) => String(number).padStart(2, "0");
    const DateTimeRecorded = Number(`${day.replaceAll("-", "")}${two(Math.floor(time / 60))}${two(time % 60)}`);
    const AptNum = found?.AptNum ?? null;
    const Place = visit
      ? { Window: "VisitRecording", Field: "Note", Keys: { AptNum: AptNum ?? 0, DateTimeRecorded } }
      : isList(Kind)
        ? listPlace(Kind)
        : { Window: "Interrupted", Field: "Note" };
    return {
      ending: { Kind, PatNum: one.PatNum, Place, ...(AptNum && { AptNum }) },
      where: whereOf({ Kind, Place }),
      ...{ patient, after },
      ...(visit && {
        visit: {
          ...{ agreeSeconds: settings?.visits.agreeSeconds ?? 120, maxSeconds: found?.MaxSeconds ?? 3600 },
          resumeLine: settings?.visits.resumeLine ?? "We're recording again.",
        },
      }),
    };
  };
  const during = async (act: () => Promise<void>) => {
    onBusy(true);
    try {
      await act();
      onDone();
    } catch (error) {
      if (error instanceof ApiError && (error.code === "not_this_recording" || error.status === 404)) {
        recording.forget(RecordingNum);
        onDone();
        tell({
          kind: "info",
          text: "It isn't there any more: its time is over, or it was finished or thrown away in another page.",
        });
      } else tell({ kind: "danger", text: `${troubleOf(error).title}. The recording is still there.` });
    } finally {
      onBusy(false);
    }
  };
  const goOn = async () => {
    // What was said before was said with everybody's yes. What comes now needs it again, whatever the server would let through.
    const isSure =
      !visit ||
      (await ask({
        title: "Does everyone agree once more?",
        text: `Ask everyone in the room again, also whoever has come in meanwhile, before anything is recorded. Then say: "${settings?.visits.resumeLine ?? "We're recording again."}"`,
        yes: "Yes, Everyone Agreed",
        no: "Not Now",
        isCareful: true,
      }));
    if (isSure) await during(() => recording.goOn(RecordingNum, aimOf(found)));
  };
  const finish = () =>
    during(async () => {
      const now = (await unfinished()).find((other) => other.RecordingNum === RecordingNum);
      if (!now) throw new ApiError({ type: "", title: "", status: 404, code: "not_found" }, null);
      await recording.finishKept(now, aimOf(now));
    });
  const throwAway = async () => {
    const isSure = await ask({
      title: visit ? "Throw this recording of a visit away?" : "Throw this dictation away?",
      text: "It is deleted at once. This cannot be undone.",
      yes: "Throw Away",
      isDanger: true,
    });
    if (!isSure) return;
    await during(() => recording.throwAway(RecordingNum));
  };
  return (
    <>
      <p role="status" title="Only you can go on with it. Then it is deleted.">
        {words}
        {others > 0 && ` And ${others} more.`}
      </p>
      <Button kind="primary" busy={isBusy} onPress={() => void goOn()}>
        Go On
      </Button>
      <Button busy={isBusy} onPress={() => void finish()}>
        Finish with What Is There
      </Button>
      <Button kind="danger" busy={isBusy} onPress={() => void throwAway()}>
        Throw Away
      </Button>
    </>
  );
}
