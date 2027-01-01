// SPDX-License-Identifier: AGPL-3.0-or-later
// Two records of the same thing become one. Every kind has the same page: both side by side, what doesn't match, what goes where, a question that
// names both, and one request. It can't be taken back, so a lost answer is never followed by a second try: the page shows what the server has.
import { type ReactNode, useCallback, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { type Permission, useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, type Fact, Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { Loading } from "../../../ui/States";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import styles from "./Merge.module.css";

export interface Chosen {
  from: number | null;
  into: number | null;
  setFrom: (number: number | null) => void;
  setInto: (number: number | null) => void;
}

const numberIn = (text: string | undefined): number | null =>
  text && /^[1-9]\d{0,14}$/.test(text) ? Number(text) : null;

/** Which two. They stand in the address, by number, so that a list can send somebody here with one of them. */
export function useChosen(): Chosen {
  const [address, setAddress] = useAddress();
  const set = (name: string) => (number: number | null) =>
    setAddress({ [name]: number === null ? undefined : String(number) }, { replace: true });
  return {
    from: numberIn(address.from),
    into: numberIn(address.into),
    setFrom: set("from"),
    setInto: set("into"),
  };
}

export interface Shown {
  /** In the question: "EXAM2 (#12)". With its number, as both may have the same name. */
  name: string;
  facts: readonly Fact[];
}

export interface Side {
  /** The field in which one is chosen. It may not change while `isFixed`. */
  field: (isFixed: boolean) => ReactNode;
  /** Who it is, as soon as that is read. */
  record: Shown | undefined;
  error?: unknown;
  onRetry?: () => void;
}

export interface Done {
  text: string;
  /** What is left to be done by hand. */
  warning?: string | undefined;
  /** The way to the one that stayed. */
  link?: ReactNode;
}
export type Result = { ok: true; done: Done } | { ok: false; error: unknown };

/** What the server has now. `null`: it can't be told. */
export interface Found {
  isMerged: boolean | null;
  text: string;
}

export interface MergeProps {
  /** "Merge Providers" */
  title: string;
  /** "provider", "providers" */
  words: readonly [one: string, many: string];
  /** The API asks for none for some. */
  right?: Permission;
  from: Side;
  into: Side;
  /** What becomes of the one that goes: "It goes into the other and is then deleted." */
  goes: string;
  /** What moves with it. */
  moves: string;
  /** The names of the fields that don't match. */
  differ: readonly string[];
  /** How much hangs on the one that goes. Nothing as long as it isn't known. */
  uses: string | undefined;
  /** What else one should know before. */
  notes?: readonly string[];
  /** Why these two can't be merged. */
  stop?: string | undefined;
  /** What the page still reads, or couldn't read. */
  isReading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  merge: () => Promise<Result>;
  look: () => Promise<Found>;
  /** What has to be chosen beside the two. */
  children?: ReactNode;
}

type Phase =
  | { is: "idle" }
  | { is: "merging" }
  | { is: "changed" }
  | { is: "done"; done: Done }
  | { is: "refused"; error: unknown }
  | {
      is: "doubt";
      names: string;
      request: string | undefined;
      look: () => Promise<Found>;
      found: Found | null;
      isLooking: boolean;
      trouble: unknown;
    };

/** What stands on the page about the two, as a text. Of a part that is drawn only what it says. */
const textOf = (shown: unknown): string =>
  JSON.stringify(shown, (name, value: unknown) => (name.startsWith("_") ? undefined : value));

/** An error in the middle may have left a part done; only what says that nothing was begun is a plain refusal. */
const isUnsure = (error: unknown): boolean =>
  isInDoubt(error) ||
  (error instanceof ApiError &&
    error.status >= 500 &&
    !["api_unreachable", "store_unavailable", "audit_unavailable"].includes(error.code));

export function Merge(props: MergeProps) {
  const { title, words, right, from, into, goes, moves, differ, uses, notes = [], stop, children } = props;
  const [one, many] = words;
  const { missing } = useRights();
  const blocked = right ? missing(right) : {};
  const ask = useAsk();
  const { setFrom } = useChosen();
  const [phase, setPhase] = useState<Phase>({ is: "idle" });
  const isFixed = phase.is === "merging" || phase.is === "doubt";

  const lookNow = useCallback(async (doubt: Extract<Phase, { is: "doubt" }>) => {
    setPhase({ ...doubt, isLooking: true, trouble: null });
    try {
      const found = await doubt.look();
      setPhase({ ...doubt, isLooking: false, trouble: null, found });
    } catch (error) {
      setPhase({ ...doubt, isLooking: false, trouble: error });
    }
  }, []);

  /** From the question to the answer: a second press does nothing. */
  const isBusy = useRef(false);
  const shown = textOf([from.record, into.record, differ, uses, notes]);
  const newest = useRef(shown);
  newest.current = shown;
  const press = async () => {
    if (isBusy.current || !from.record || !into.record) return;
    isBusy.current = true;
    try {
      const isSure = await ask({
        title: `Merge ${from.record.name} into ${into.record.name}?`,
        text: (
          <span className={styles.question}>
            {differ.length > 0 && <span>{`These fields do not match: ${differ.join(", ")}.`}</span>}
            {uses && <span>{uses}</span>}
            {notes.map((note) => (
              <span key={note}>{note}</span>
            ))}
            <strong>The results are permanent and cannot be undone.</strong>
          </span>
        ),
        yes: "Merge",
        isDanger: true,
      });
      if (!isSure) return;
      // The question was about these two as they stood there.
      if (newest.current !== shown) return setPhase({ is: "changed" });
      setPhase({ is: "merging" });
      const result = await props.merge();
      if (result.ok) {
        setPhase({ is: "done", done: result.done });
        setFrom(null);
      } else if (isCancelled(result.error)) setPhase({ is: "idle" });
      else if (isUnsure(result.error)) {
        await lookNow({
          is: "doubt",
          names: `${from.record.name} into ${into.record.name}`,
          request: troubleOf(result.error).request,
          look: props.look,
          found: null,
          isLooking: true,
          trouble: null,
        });
      } else setPhase({ is: "refused", error: result.error });
    } finally {
      isBusy.current = false;
    }
  };
  const begin = () => {
    setPhase({ is: "idle" });
    setFrom(null);
  };

  const why = !from.record
    ? `Choose the ${one} to merge from.`
    : !into.record
      ? `Choose the ${one} to merge into.`
      : ((stop && "These two can't be merged. The reason stands below.") ??
        (phase.is === "doubt"
          ? "Look first at what the server has."
          : props.error
            ? "Not everything about the two could be read."
            : props.isReading
              ? "Wait until everything about the two is read."
              : undefined));
  const isPair = Boolean(from.record && into.record);
  return (
    <ToolsFrame
      title={title}
      blocked={blocked}
      actions={
        <Button kind="primary" why={why} busy={phase.is === "merging"} onPress={() => void press()}>
          Merge
        </Button>
      }
    >
      <Outcome phase={phase} many={many} onLook={lookNow} onAnew={begin} onClose={() => setPhase({ is: "idle" })} />
      <div className={styles.sides}>
        <OneSide title={`${capital(one)} to merge from`} about={goes} side={from} isFixed={isFixed} />
        <span className={styles.arrow}>
          <Icon name="right" />
        </span>
        <OneSide title={`${capital(one)} to merge into`} about="This one stays." side={into} isFixed={isFixed} />
      </div>
      {stop && <Bar kind="danger">{stop}</Bar>}
      {isPair && !stop && (
        <>
          {differ.length > 0 && (
            <Bar kind="warning">{`These fields do not match: ${differ.join(", ")}. The one that stays keeps its own.`}</Bar>
          )}
          {notes.map((note) => (
            <Bar key={note} kind="warning">
              {note}
            </Bar>
          ))}
          <Card title="What goes where">
            <div className={styles.stack}>
              <p>{moves}</p>
              {props.error ? (
                <Trouble error={props.error} {...(props.onRetry && { onRetry: props.onRetry })} />
              ) : uses ? (
                <p>{uses}</p>
              ) : (
                props.isReading && <Loading>Reading how much it is used</Loading>
              )}
            </div>
          </Card>
          {children}
        </>
      )}
    </ToolsFrame>
  );
}

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

function OneSide({
  title,
  about,
  side: { field, record, error, onRetry },
  isFixed,
}: {
  title: string;
  about: string;
  side: Side;
  isFixed: boolean;
}) {
  return (
    <Card title={title}>
      <div className={styles.stack}>
        <p className={styles.quiet}>{about}</p>
        {field(isFixed)}
        {record ? (
          <Facts facts={record.facts} />
        ) : error ? (
          <Trouble error={error} {...(onRetry && { onRetry })} />
        ) : null}
      </div>
    </Card>
  );
}

function Outcome({
  phase,
  many,
  onLook,
  onAnew,
  onClose,
}: {
  phase: Phase;
  many: string;
  onLook: (doubt: Extract<Phase, { is: "doubt" }>) => Promise<void>;
  onAnew: () => void;
  onClose: () => void;
}) {
  if (phase.is === "idle") return null;
  if (phase.is === "merging")
    return (
      <Bar kind="info">{`Merging the ${many}. It can take some minutes. Leave this page open until it is done.`}</Bar>
    );
  if (phase.is === "changed")
    return (
      <Bar kind="warning" onClose={onClose}>
        Nothing was merged. Someone else has changed one of the two while the question stood. Look at both once more.
      </Bar>
    );
  if (phase.is === "done")
    return (
      <Bar kind={phase.done.warning ? "warning" : "done"} actions={phase.done.link} onClose={onClose}>
        {[phase.done.text, phase.done.warning].filter(Boolean).join(" ")}
      </Bar>
    );
  if (phase.is === "refused") {
    const { title, text, request } = troubleOf(phase.error);
    return (
      <Bar kind="danger" onClose={onClose}>
        {["Nothing was merged.", `${title}.`.replace(/\.\.$/, "."), text, request && `Request ${request}.`]
          .filter(Boolean)
          .join(" ")}
      </Bar>
    );
  }
  const { names, request, found, isLooking, trouble } = phase;
  return (
    <Bar
      kind="warning"
      actions={
        <>
          <Button busy={isLooking} onPress={() => void onLook(phase)}>
            Look again
          </Button>
          <Button onPress={onAnew}>Choose others</Button>
        </>
      }
    >
      <span className={styles.question}>
        <strong>{`It isn't known whether ${names} was merged: the answer was lost. Nothing is sent again.`}</strong>
        <span>
          {isLooking
            ? "Looking at what the server has."
            : trouble
              ? `What the server has can't be read now. ${troubleOf(trouble).title}.`
              : found?.text}
        </span>
        {!isLooking && found && !found.isMerged && (
          <span>{`It may still be at work, or have stopped on the way. Look again in some minutes, and tell whoever looks after Open PMS${request ? `, with the number of the request, ${request}` : ""}.`}</span>
        )}
      </span>
    </Bar>
  );
}
