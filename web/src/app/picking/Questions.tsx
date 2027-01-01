// SPDX-License-Identifier: AGPL-3.0-or-later
// All that the API wants to know before it enters anything, in one panel: a card for each procedure. Nothing is entered as long as one is open.
import { type ReactNode, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { ChoiceField } from "../../ui/Field";
import { Status } from "../../ui/Mark";
import { Panel, Section } from "../../ui/Panel";
import { type Numbering, teethInDrawingOrder } from "../../ui/tooth-chart/teeth";
import { areaShown, rangeShown, toothShown } from "../teeth";
import {
  type Asking,
  answered,
  type Card,
  countOpen,
  type Entered,
  edited,
  filled,
  isAsked,
  isDone,
  leftOut,
} from "./asking";
import type { Code } from "./names";
import styles from "./Picking.module.css";
import { RangeField, SurfacesField } from "./PlaceFields";
import type { Entry, Lacking } from "./server";

/** How the practice names things, and what it wants. */
export interface Practice {
  codes: readonly Code[];
  numbering: Numbering;
  isCanada: boolean;
  /** The preference ProcEditRequireAutoCodes: the recommended code has to be taken. */
  requiresAutoCode: boolean;
}

/** What opens in place of the questions to change all of one entry. `onDone` takes only what was changed. */
export type EntryEditor = (
  entry: Entry,
  asking: Asking,
  ways: { onDone: (change: Partial<Entry>) => void; onBack: () => void },
) => ReactNode;

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

const questions: Readonly<Record<Lacking["Kind"], string>> = {
  Tooth: "Which tooth?",
  Surfaces: "Which surfaces?",
  Quadrant: "Which quadrant?",
  Arch: "Which arch?",
  Sextant: "Which sextant?",
  ToothRange: "Which teeth?",
};
const arches: Readonly<Record<string, string>> = { U: "Upper", L: "Lower" };

/** "Sample filling 12 MO, EX001" */
export function entryWords(entry: Entry, { codes, numbering, isCanada }: Practice): string {
  const code = codes.find((one) => (entry.CodeNum ? one.CodeNum === entry.CodeNum : one.ProcCode === entry.ProcCode));
  const ToothNum = entry.ToothNum ?? "";
  const where = entry.ToothRange ? rangeShown(entry.ToothRange, numbering) : toothShown(ToothNum, numbering);
  const surfaces = areaShown(
    { Surf: entry.Surf ?? "", ToothNum, IsLingualClassV: Boolean(entry.IsLingualClassV) },
    code?.TreatArea,
    { numbering, isCanada },
  );
  const name = [code?.LaymanTerm || code?.Descript, where, surfaces].filter(Boolean).join(" ");
  return [name, code?.ProcCode].filter(Boolean).join(", ");
}

export function Questions({
  practice,
  what,
  start,
  send,
  editor,
  onEntered,
  onClose,
}: {
  practice: Practice;
  /** What was typed or picked, and as what it is to be entered. */
  what: string;
  start: Asking;
  send: (asking: Asking) => Promise<Entered>;
  /** Without it an entry can only be answered or left out. */
  editor?: EntryEditor;
  onEntered: (codes: readonly string[], entered: Extract<Entered, { kind: "entered" }>) => void;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(start);
  const [isSaving, setSaving] = useState(false);
  /** The entry that is open in Edit Procedure, by its place. */
  const [editing, setEditing] = useState<number | null>(null);
  const open = countOpen(asking);
  const count = counted(asking.entries.length, "Procedure");
  const teeth = asking.entries.flatMap((entry, at) =>
    !isDone(asking, at) && entry.ToothNum ? [toothShown(entry.ToothNum, practice.numbering)] : [],
  );
  const where = teeth.length > 0 ? `: ${teeth.length > 1 ? "teeth" : "tooth"} ${teeth.join(", ")}` : "";
  const missing = `${counted(open, "answer")} ${open === 1 ? "is" : "are"} missing${where}.`;
  const enter = async () => {
    setSaving(true);
    const entered = await send(asking);
    setSaving(false);
    if (entered.kind === "asked") setAsking(entered.asking);
    if (entered.kind !== "entered") return;
    onClose();
    onEntered(entered.codes, entered);
  };
  const leave = (at: number) => {
    const next = leftOut(asking, at);
    if (next) setAsking(next);
    else onClose();
  };
  const own = editing === null ? undefined : asking.entries[editing];
  if (own && editing !== null && editor)
    return editor(own, asking, {
      onBack: () => setEditing(null),
      onDone: (change) => {
        setAsking(edited(asking, editing, change));
        setEditing(null);
      },
    });
  return (
    <Panel
      title={open > 0 ? `${counted(open, "question")} before entering` : "Before entering"}
      about={`${what}. Nothing is entered before all of it is answered.`}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void enter()} {...(open > 0 && { why: missing })}>
            {`Enter ${count}`}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          {open > 0 && <span className={styles.missing}>{missing}</span>}
        </>
      }
    >
      {asking.entries.map((entry, at) => (
        <EntryCard
          // biome-ignore lint/suspicious/noArrayIndexKey: an entry has nothing else to be known by
          key={at}
          practice={practice}
          entry={entry}
          card={asking.cards[at] as Card}
          isDone={isDone(asking, at)}
          onFill={(member, value, isLingualClassV) => setAsking(filled(asking, at, member, value, isLingualClassV))}
          onAnswer={(answer) => setAsking(answered(asking, at, answer))}
          onLeaveOut={() => leave(at)}
          {...(editor && { onEdit: () => setEditing(at) })}
        />
      ))}
    </Panel>
  );
}

function EntryCard({
  practice,
  entry,
  card,
  isDone,
  onFill,
  onAnswer,
  onLeaveOut,
  onEdit,
}: {
  practice: Practice;
  entry: Entry;
  card: Card;
  isDone: boolean;
  onFill: (member: Lacking["Member"], value: string, isLingualClassV?: boolean) => void;
  onAnswer: (answer: "Yes" | "No") => void;
  onLeaveOut: () => void;
  onEdit?: () => void;
}) {
  const state = isDone ? (isAsked(card) ? "Answered" : "Ready") : "Open";
  const suggested = practice.codes.find((one) => one.CodeNum === card.code?.CodeNum);
  const isRequired = practice.requiresAutoCode;
  return (
    <Section
      title={entryWords(entry, practice)}
      actions={
        <>
          <Status kind={isDone ? "good" : "attention"}>{state}</Status>
          {onEdit && (
            <Button kind="subtle" onPress={onEdit}>
              Edit Procedure
            </Button>
          )}
          <Button kind="subtle" onPress={onLeaveOut}>
            Leave Out
          </Button>
        </>
      }
    >
      {card.refusal && <Bar kind="danger">{`${card.refusal} Leave it out to enter the others.`}</Bar>}
      {card.lacks.map((one) => (
        <Lack key={one.Member} lacking={one} entry={entry} practice={practice} onFill={onFill} />
      ))}
      {card.code && (
        <fieldset className={styles.question}>
          <legend>Change Code?</legend>
          <p>{card.code.text}</p>
          <div className={styles.row}>
            <Button pressed={card.code.answer === "Yes"} onPress={() => onAnswer("Yes")}>
              {suggested ? `Yes, ${suggested.ProcCode} ${suggested.LaymanTerm || suggested.Descript}` : "Yes"}
            </Button>
            <Button
              pressed={card.code.answer === "No"}
              onPress={() => onAnswer("No")}
              {...(isRequired && {
                why: "The practice wants the recommended code. Take it, or change tooth or surfaces with Edit Procedure.",
              })}
            >
              No
            </Button>
          </div>
        </fieldset>
      )}
    </Section>
  );
}

/** One thing that lacks, and the ways to give it. */
function Lack({
  lacking: { Member, Kind, Choices },
  entry,
  practice: { numbering, isCanada },
  onFill,
}: {
  lacking: Lacking;
  entry: Entry;
  practice: Practice;
  onFill: (member: Lacking["Member"], value: string, isLingualClassV?: boolean) => void;
}) {
  const value = entry[Member] ?? "";
  const title = questions[Kind];
  if (Kind === "Surfaces") {
    return (
      <SurfacesField
        title={title}
        value={{ letters: value, isLingualClassV: Boolean(entry.IsLingualClassV) }}
        tooth={entry.ToothNum ?? ""}
        isCanada={isCanada}
        choices={Choices}
        onChange={({ letters, isLingualClassV }) => onFill(Member, letters, isLingualClassV)}
      />
    );
  }
  if (Kind === "ToothRange")
    return <RangeField title={title} value={value} numbering={numbering} onChange={(teeth) => onFill(Member, teeth)} />;
  const textOf = (one: string) =>
    Kind === "Tooth"
      ? toothShown(one, numbering)
      : Kind === "Sextant"
        ? areaShown({ Surf: one, ToothNum: "", IsLingualClassV: false }, "Sextant", { numbering, isCanada })
        : (arches[one] ?? one);
  return (
    <ChoiceField
      label={title}
      value={value || null}
      none="Choose"
      choices={(Choices ?? teethInDrawingOrder).map((one) => ({ value: one, text: textOf(one) }))}
      onChange={(one) => onFill(Member, one)}
    />
  );
}
