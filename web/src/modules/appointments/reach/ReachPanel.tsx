// SPDX-License-Identifier: AGPL-3.0-or-later
// Before anything goes out: whom it reaches, whom not and why, and the text itself. One more click sends, one after the other, and each says
// at once what became of it. A fault that is everybody's halts the others, and whoever may have got one gets no other without a question.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { wordsFor } from "../../../app/form";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import type { Outcome } from "./outcomes";
import styles from "./ReachPanel.module.css";

export interface Receiver {
  key: string;
  name: string;
  /** Number or address, and when the visit is. */
  about: string;
}
export interface Text {
  id: string;
  /** What it is, where there are several: "To a family". */
  label: string;
  /** `null`: it has none of its own. */
  subject: string | null;
  body: string;
}
export interface Draft {
  /** Who gets which, the page knows. */
  texts: readonly Text[];
  from: number;
  /** The person wants it although patients are left alone at this hour. */
  isLateOk: boolean;
}

export interface Check {
  left: readonly { key: string; name: string; why: string }[];
  /** These can be texted only if somebody says so. */
  isQuiet: boolean;
}

const no: ReadonlySet<string> = new Set();

export function ReachPanel({
  noun,
  receivers,
  left,
  draft: first,
  fromChoices,
  becomes,
  check,
  unsure,
  preview,
  send,
  mark,
  onEnd,
  onClose,
}: {
  noun: "Text" | "Email";
  receivers: readonly Receiver[];
  /** Who gets none, as far as the list knows. */
  left: readonly { key: string; name: string; why: string }[];
  draft: Draft;
  /** For an email: from which address. */
  fromChoices?: readonly { value: number; text: string }[];
  /** The status they get: "Texted". */
  becomes: string;
  /** Asks the API beforehand. */
  check: () => Promise<Check>;
  /** Those who may have got one already, and nobody knows. It is asked when this opens and before each run. */
  unsure: () => Promise<ReadonlySet<string>>;
  /** What this one gets. */
  preview: (key: string, draft: Draft) => string;
  /** `isSure`: it shall go although another one may have arrived. */
  send: (key: string, draft: Draft, isSure: boolean) => Promise<Outcome>;
  /** Saves once more what belongs to one that went. */
  mark: (key: string) => Promise<Outcome>;
  /** After each run: how many went in it. */
  onEnd: (sent: number) => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const [draft, setDraft] = useState(first);
  const [checked, setChecked] = useState<Check | null>(null);
  const [trouble, setTrouble] = useState("");
  /** Why the others wait. */
  const [halt, setHalt] = useState("");
  const [off, setOff] = useState<ReadonlySet<string>>(no);
  const [doubtful, setDoubtful] = useState<ReadonlySet<string>>(no);
  /** Somebody has said that these get one all the same. */
  const sure = useRef(new Set<string>());
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map());
  const [now, setNow] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const isStopped = useRef(false);
  const asking = useRef({ check, unsure });
  useEffect(() => {
    let isHere = true;
    Promise.all([asking.current.check(), asking.current.unsure()]).then(
      ([answer, others]) => {
        if (!isHere) return;
        setChecked(answer);
        setDoubtful(others);
        setOff(others);
      },
      (error) =>
        isHere && setTrouble(`It can't be read who may be written to, so nothing can be sent now. ${wordsFor(error)}`),
    );
    return () => {
      isHere = false;
      isStopped.current = true;
    };
  }, []);

  const everyLeft = useMemo(() => [...left, ...(checked?.left ?? [])], [left, checked]);
  const gone = new Set(checked?.left.map(({ key }) => key));
  const open = receivers.filter(({ key }) => !gone.has(key));
  const waiting = open.filter(({ key }) => !off.has(key) && !outcomes.has(key));
  const those = (is: Outcome["is"]) => open.filter(({ key }) => outcomes.get(key)?.is === is);
  const unmarked = those("unmarked");
  const doubts = those("doubt");
  const sentCount = those("sent").length + unmarked.length;
  const isDone = outcomes.size > 0 && now === null && waiting.length === 0;
  /** What one wrote can be changed until the first one has gone, or may have. */
  const isFixed = now !== null || sentCount + doubts.length > 0;
  useUnsaved(now !== null || unmarked.length > 0 || doubts.length > 0);
  const why = trouble
    ? trouble
    : !checked
      ? "It is being looked up who may be written to."
      : waiting.length === 0
        ? "Nobody is marked."
        : draft.texts.some(({ body }) => !body.trim())
          ? "There is no text."
          : checked.isQuiet && !draft.isLateOk
            ? "Patients are left alone at this hour. Mark below that it goes out all the same."
            : null;

  const keep = (key: string, outcome: Outcome) =>
    setOutcomes((before) => {
      const next = new Map(before);
      if (outcome.is === "waiting") next.delete(key);
      else next.set(key, outcome);
      return next;
    });

  /** `isSame`: the one whose answer got lost, so it isn't left out for being in doubt. */
  const run = async (keys: readonly string[], isSame = false) => {
    isStopped.current = false;
    setHalt("");
    setNow(keys[0] ?? null);
    let sent = 0;
    try {
      // Another computer may have written to them since this opened.
      const others = await unsure();
      const asked = keys.filter((key) => others.has(key) && !sure.current.has(key) && !isSame);
      setDoubtful((before) => new Set([...before, ...others]));
      if (asked.length > 0) setOff((before) => new Set([...before, ...asked]));
      for (const key of keys) {
        if (isStopped.current) break;
        if (asked.includes(key)) continue;
        setNow(key);
        const outcome = await send(key, draft, sure.current.has(key));
        keep(key, outcome);
        if (outcome.is === "sent" || outcome.is === "unmarked") sent += 1;
        if (outcome.is === "waiting" && outcome.isQuiet) setChecked((before) => before && { ...before, isQuiet: true });
        if (outcome.stops) {
          setHalt(outcome.stops);
          break;
        }
      }
    } catch (error) {
      setHalt(`It can't be read who may have got one already. ${wordsFor(error)}`);
    }
    setNow(null);
    onEnd(sent);
  };
  const again = async (key: string) => {
    const outcome = outcomes.get(key);
    const name = open.find((one) => one.key === key)?.name ?? "";
    if (outcome?.is === "unmarked") {
      setNow(key);
      keep(key, await mark(key));
      setNow(null);
      return;
    }
    if (outcome?.is !== "doubt") {
      await run([key]);
      return;
    }
    // The same once more, whose answer got lost, has the same key. If it is another one by now, `send` says so, and then it is asked.
    if (!outcome.isOpen) {
      if (!(await mayGo(name))) return;
      sure.current.add(key);
    }
    await run([key], outcome.isOpen);
  };
  const mayGo = (name: string) =>
    ask({
      title: `Send one more to ${name}?`,
      text: "Nobody knows whether the one before arrived. Look at their messages first: both may arrive.",
      yes: "Send one more",
      no: "Don't send",
      isCareful: true,
    });
  const tick = async (key: string, name: string, is: boolean) => {
    if (is && doubtful.has(key) && !sure.current.has(key)) {
      if (!(await mayGo(name))) return;
      sure.current.add(key);
    }
    setOff((before) => {
      const next = new Set(before);
      if (is) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const close = async () => {
    const names = (all: readonly Receiver[]) => all.map(({ name }) => name).join(", ");
    const open = [
      doubts.length > 0 &&
        `Nobody knows whether these got theirs: ${names(doubts)}. Look at their messages before you write again.`,
      unmarked.length > 0 && `These got theirs, but the list doesn't know it yet: ${names(unmarked)}.`,
      now !== null && "It is still being sent. After the one that is on its way no other goes out.",
    ].filter(Boolean);
    const isSure =
      open.length === 0 ||
      (await ask({ title: "Close all the same?", text: open.join(" "), yes: "Close", no: "Stay", isCareful: true }));
    if (isSure) onClose();
  };

  const stateOf = (key: string) => {
    const outcome = outcomes.get(key);
    if (now === key) return <Status>Sending</Status>;
    const retry = (words: string) => (
      <Button kind="link" {...(now !== null && { why: "The others are being sent." })} onPress={() => void again(key)}>
        {words}
      </Button>
    );
    switch (outcome?.is) {
      case "sent":
        return <Status kind="good">{outcome.note ?? "Sent"}</Status>;
      case "unmarked":
        return (
          <>
            <Status kind="attention">{`Sent, but not saved: ${outcome.what}`}</Status>
            {retry(`Save ${outcome.what} again`)}
          </>
        );
      case "refused":
        return (
          <>
            <Status kind="danger">{outcome.why}</Status>
            {!outcome.isFinal && retry("Try again")}
          </>
        );
      case "doubt":
        return (
          <>
            <Status kind="attention">{`Not known whether it went. ${outcome.why}`}</Status>
            {outcome.isOpen && <span className={styles.about}>Sent again, the same one goes only if it didn't.</span>}
            {retry("Send again")}
          </>
        );
      default:
        return doubtful.has(key) ? (
          <Status kind="attention">One of today to them: nobody knows whether it arrived</Status>
        ) : null;
    }
  };
  const change = (id: string, next: Partial<Text>) =>
    setDraft({ ...draft, texts: draft.texts.map((text) => (text.id === id ? { ...text, ...next } : text)) });
  const hasParts = draft.texts.filter(({ subject }) => subject !== null).length > 1;
  const words = `${noun} to ${open.length} ${open.length === 1 ? "patient" : "patients"}`;
  return (
    <Panel
      title={words}
      onClose={() => void close()}
      message={
        trouble ? (
          <Bar kind="danger">{trouble}</Bar>
        ) : halt ? (
          <Bar
            kind="danger"
            actions={
              waiting.length > 0 && (
                <Button onPress={() => void run(waiting.map(({ key }) => key))} {...(why && { why })}>
                  Go on
                </Button>
              )
            }
          >
            {`${halt}${waiting.length > 0 ? ` ${waiting.length} still ${waiting.length === 1 ? "waits" : "wait"}.` : ""}`}
          </Bar>
        ) : undefined
      }
      buttons={
        <>
          {now !== null ? (
            <Button
              onPress={() => {
                isStopped.current = true;
              }}
            >
              Stop
            </Button>
          ) : isDone || halt ? (
            <Button kind={isDone ? "primary" : "plain"} onPress={() => void close()}>
              Close
            </Button>
          ) : (
            <>
              <Button kind="primary" onPress={() => void run(waiting.map(({ key }) => key))} {...(why && { why })}>
                {`Send to ${waiting.length}`}
              </Button>
              <Button onPress={() => void close()}>{outcomes.size > 0 ? "Close" : "Cancel"}</Button>
            </>
          )}
          <span className={styles.becomes} role="status">
            {outcomes.size > 0
              ? [
                  `${sentCount} sent`,
                  those("refused").length > 0 && `${those("refused").length} not sent`,
                  doubts.length > 0 && `${doubts.length} not known`,
                ]
                  .filter(Boolean)
                  .join(", ")
              : `Status becomes ${becomes}`}
          </span>
        </>
      }
    >
      {fromChoices && (
        <ChoiceField
          label="From"
          value={draft.from}
          choices={fromChoices}
          readOnly={isFixed}
          onChange={(from) => setDraft({ ...draft, from })}
        />
      )}
      {draft.texts.map(({ id, label, subject, body }) => {
        const fields = (
          <>
            {subject !== null && (
              <TextField
                label="Subject"
                value={subject}
                readOnly={isFixed}
                onChange={(next) => change(id, { subject: next })}
              />
            )}
            <NoteField
              kind={noun === "Text" ? "TxtMsg" : "Email"}
              label={hasParts ? noun : label}
              rows={noun === "Text" || subject === null ? 4 : 7}
              value={body}
              readOnly={isFixed}
              onChange={(next) => change(id, { body: next })}
            />
          </>
        );
        return hasParts ? (
          <Section key={id} title={label}>
            {fields}
          </Section>
        ) : (
          <Fragment key={id}>{fields}</Fragment>
        );
      })}
      {checked?.isQuiet && (
        <CheckField
          label="Send now, although patients are left alone at this hour"
          checked={draft.isLateOk}
          readOnly={now !== null}
          onChange={(isLateOk) => setDraft({ ...draft, isLateOk })}
        />
      )}
      {!checked && !trouble && <Loading>Looking up who may be written to</Loading>}
      <ul className={styles.list} aria-label="Who gets it">
        {open.map(({ key, name, about }) => (
          <li key={key}>
            <CheckField
              label={name}
              checked={!off.has(key)}
              readOnly={outcomes.has(key) || now !== null}
              onChange={(is) => void tick(key, name, is)}
            />
            <span className={styles.about}>{about}</span>
            {stateOf(key)}
            <Button
              kind="link"
              onPress={() => setShown(shown === key ? null : key)}
              aria={{ "aria-expanded": shown === key }}
            >
              {shown === key ? "Hide the text" : "Read it"}
            </Button>
            {shown === key && <p className={styles.preview}>{preview(key, draft)}</p>}
          </li>
        ))}
      </ul>
      {everyLeft.length > 0 && (
        <Section title={`Left out: ${everyLeft.length}`}>
          <ul className={styles.list}>
            {everyLeft.map(({ key, name, why: reason }) => (
              <li key={key}>
                <span>{name}</span>
                <span className={styles.about}>{reason}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Panel>
  );
}
