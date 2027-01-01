// SPDX-License-Identifier: AGPL-3.0-or-later
// Before anything goes out: whom it reaches, whom not and why, and the text itself. One more click sends, one after the other, and each says
// at once what became of it.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { wordsFor } from "../../../app/form";
import { useUnsaved } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "./ReachPanel.module.css";

/** What becomes of one message. */
export type Outcome =
  | { is: "sent"; note?: string }
  | { is: "refused"; why: string }
  /** Nobody knows whether it went: it is never sent again by itself. */
  | { is: "doubt"; why: string };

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

export function ReachPanel({
  noun,
  receivers,
  left,
  draft: first,
  fromChoices,
  becomes,
  check,
  preview,
  send,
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
  /** What this one gets. */
  preview: (key: string, draft: Draft) => string;
  send: (key: string, draft: Draft) => Promise<Outcome>;
  /** After the last one: how many went. */
  onEnd: (sent: number) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(first);
  const [checked, setChecked] = useState<Check | null>(null);
  const [trouble, setTrouble] = useState("");
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map());
  const [now, setNow] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const isStopped = useRef(false);
  useUnsaved(now !== null);
  const ask = useRef(check);
  useEffect(() => {
    let isHere = true;
    ask.current().then(
      (answer) => isHere && setChecked(answer),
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
  const count = (is: Outcome["is"]) => [...outcomes.values()].filter((one) => one.is === is).length;
  const isDone = outcomes.size > 0 && now === null;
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

  const start = async () => {
    isStopped.current = false;
    const results = new Map(outcomes);
    for (const { key } of waiting) {
      if (isStopped.current) break;
      setNow(key);
      results.set(key, await send(key, draft));
      setOutcomes(new Map(results));
    }
    setNow(null);
    onEnd([...results.values()].filter((one) => one.is === "sent").length - count("sent"));
  };
  const outcomeOf = (key: string) => {
    const outcome = outcomes.get(key);
    if (now === key) return <Status>Sending</Status>;
    if (!outcome) return null;
    if (outcome.is === "sent")
      return <Status kind={outcome.note ? "attention" : "good"}>{outcome.note ?? "Sent"}</Status>;
    return (
      <Status kind={outcome.is === "doubt" ? "attention" : "danger"}>
        {outcome.is === "doubt" ? `Not known whether it went. ${outcome.why}` : outcome.why}
      </Status>
    );
  };
  const change = (id: string, next: Partial<Text>) =>
    setDraft({ ...draft, texts: draft.texts.map((text) => (text.id === id ? { ...text, ...next } : text)) });
  const hasParts = draft.texts.filter(({ subject }) => subject !== null).length > 1;
  const words = `${noun} to ${open.length} ${open.length === 1 ? "patient" : "patients"}`;
  return (
    <Panel
      title={words}
      onClose={onClose}
      message={trouble ? <Bar kind="danger">{trouble}</Bar> : undefined}
      buttons={
        <>
          {now === null ? (
            waiting.length > 0 || !isDone ? (
              <>
                <Button kind="primary" onPress={() => void start()} {...(why && { why })}>
                  {`Send to ${waiting.length}`}
                </Button>
                <Button onPress={onClose}>{isDone ? "Close" : "Cancel"}</Button>
              </>
            ) : (
              <Button kind="primary" onPress={onClose}>
                Close
              </Button>
            )
          ) : (
            <Button
              onPress={() => {
                isStopped.current = true;
              }}
            >
              Stop
            </Button>
          )}
          <span className={styles.becomes} role="status">
            {outcomes.size > 0
              ? [
                  `${count("sent")} sent`,
                  count("refused") > 0 && `${count("refused")} not sent`,
                  count("doubt") > 0 && `${count("doubt")} not known`,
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
                readOnly={outcomes.size > 0}
                onChange={(next) => change(id, { subject: next })}
              />
            )}
            <NoteField
              label={hasParts ? noun : label}
              rows={noun === "Text" || subject === null ? 4 : 7}
              value={body}
              readOnly={outcomes.size > 0}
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
              onChange={(is) => {
                const next = new Set(off);
                if (is) next.delete(key);
                else next.add(key);
                setOff(next);
              }}
            />
            <span className={styles.about}>{about}</span>
            {outcomeOf(key)}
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
