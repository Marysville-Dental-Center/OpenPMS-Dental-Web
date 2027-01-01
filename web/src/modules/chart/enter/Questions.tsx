// SPDX-License-Identifier: AGPL-3.0-or-later
// All that the API wants to know before it enters anything, in one panel: a card for each procedure. Nothing is entered as long as one is open.
import { useState } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { ChoiceField, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import type { Lists } from "../lists";
import { counted } from "../saves";
import {
  isToothId,
  type Numbering,
  numberingOf,
  showRange,
  showSextant,
  showSurfaces,
  showTooth,
  type ToothId,
  teethInDrawingOrder,
} from "../teeth";
import { type Asking, answered, type Card, countOpen, filled, isAsked, isDone, leftOut } from "./asking";
import styles from "./Enter.module.css";
import { statusName } from "./picks";
import type { Entry, Lacking } from "./server";
import { buttonsOf, pressed, storedOf, surfaceButtons, surfaceLabel } from "./surfaces";
import { readTyped } from "./typed";
import type { Entered } from "./useEntering";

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
export function entryWords(entry: Entry, lists: Lists): string {
  const code = entry.CodeNum ? lists.code(entry.CodeNum) : lists.codes.find((one) => one.ProcCode === entry.ProcCode);
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const tooth = entry.ToothNum ?? "";
  const where = entry.ToothRange ? showRange(entry.ToothRange, numbering) : showTooth(tooth, numbering);
  const surfaces =
    code?.TreatArea === "Surf" && entry.Surf
      ? showSurfaces(entry.Surf, tooth, Boolean(entry.IsLingualClassV))
      : (entry.Surf ?? "");
  const name = [code?.LaymanTerm || code?.Descript, where, surfaces].filter(Boolean).join(" ");
  return [name, code?.ProcCode].filter(Boolean).join(", ");
}

export function Questions({
  lists,
  what,
  start,
  send,
  onEntered,
  onClose,
}: {
  lists: Lists;
  /** What was typed or picked. */
  what: string;
  start: Asking;
  send: (asking: Asking) => Promise<Entered>;
  onEntered: (codes: readonly string[]) => void;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(start);
  const [isSaving, setSaving] = useState(false);
  const open = countOpen(asking);
  const count = counted(asking.entries.length, "Procedure");
  const teeth = asking.entries.flatMap((entry, at) =>
    !isDone(asking, at) && entry.ToothNum
      ? [showTooth(entry.ToothNum, numberingOf(lists.pref("UseInternationalToothNumbers")))]
      : [],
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
    onEntered(entered.codes);
  };
  const leave = (at: number) => {
    const next = leftOut(asking, at);
    if (next) setAsking(next);
    else onClose();
  };
  return (
    <Panel
      title={open > 0 ? `${counted(open, "question")} before entering` : "Before entering"}
      about={`${what}, ${statusName(asking.common.ProcStatus)}. Nothing is entered before all of it is answered.`}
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
          lists={lists}
          entry={entry}
          card={asking.cards[at] as Card}
          isDone={isDone(asking, at)}
          onFill={(member, value, isLingualClassV) => setAsking(filled(asking, at, member, value, isLingualClassV))}
          onAnswer={(answer) => setAsking(answered(asking, at, answer))}
          onLeaveOut={() => leave(at)}
        />
      ))}
    </Panel>
  );
}

function EntryCard({
  lists,
  entry,
  card,
  isDone,
  onFill,
  onAnswer,
  onLeaveOut,
}: {
  lists: Lists;
  entry: Entry;
  card: Card;
  isDone: boolean;
  onFill: (member: Lacking["Member"], value: string, isLingualClassV?: boolean) => void;
  onAnswer: (answer: "Yes" | "No") => void;
  onLeaveOut: () => void;
}) {
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const state = isDone ? (isAsked(card) ? "Answered" : "Ready") : "Open";
  const suggested = lists.code(card.code?.CodeNum);
  const isRequired = lists.isOn("ProcEditRequireAutoCodes");
  return (
    <Section
      title={entryWords(entry, lists)}
      actions={
        <>
          <Status kind={isDone ? "good" : "attention"}>{state}</Status>
          <Button kind="subtle" onPress={onLeaveOut}>
            Leave Out
          </Button>
        </>
      }
    >
      {card.refusal && <Bar kind="danger">{`${card.refusal} Leave it out to enter the others.`}</Bar>}
      {card.lacks.map((one) => (
        <Lack key={one.Member} lacking={one} entry={entry} lists={lists} numbering={numbering} onFill={onFill} />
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
              {...(isRequired && { why: "The practice wants the recommended code. Take it, or leave this one out." })}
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
  lists,
  numbering,
  onFill,
}: {
  lacking: Lacking;
  entry: Entry;
  lists: Lists;
  numbering: Numbering;
  onFill: (member: Lacking["Member"], value: string, isLingualClassV?: boolean) => void;
}) {
  const value = entry[Member] ?? "";
  const title = questions[Kind];
  if (Kind === "Surfaces") {
    const tooth = isToothId(entry.ToothNum ?? "") ? (entry.ToothNum as ToothId) : undefined;
    const now = buttonsOf({ letters: value, isLingualClassV: Boolean(entry.IsLingualClassV) });
    const isCanada = lists.pref("LanguageAndRegion").endsWith("CA");
    const isThere = (letter: string) => !Choices || Choices.includes(letter);
    return (
      <fieldset className={styles.question}>
        <legend>{title}</legend>
        <div className={styles.row}>
          {surfaceButtons
            .filter((button) => isThere(storedOf(new Set([button]), tooth)?.letters ?? ""))
            .map((button) => (
              <Button
                key={button}
                pressed={now.has(button)}
                onPress={() => {
                  const next = storedOf(pressed(now, button), tooth);
                  onFill(Member, next?.letters ?? "", next?.isLingualClassV ?? false);
                }}
              >
                {surfaceLabel(button, tooth, isCanada)}
              </Button>
            ))}
        </div>
        {!value && <p className={styles.missing}>This code needs at least one surface.</p>}
      </fieldset>
    );
  }
  if (Kind === "ToothRange")
    return <Range title={title} value={value} numbering={numbering} onChange={(teeth) => onFill(Member, teeth)} />;
  const textOf = (one: string) =>
    Kind === "Tooth"
      ? showTooth(one, numbering)
      : Kind === "Sextant"
        ? showSextant(one, numbering)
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

/** Teeth, typed as in the line: "3-5, 7". */
function Range({
  title,
  value,
  numbering,
  onChange,
}: {
  title: string;
  value: string;
  numbering: Numbering;
  onChange: (teeth: string) => void;
}) {
  const [text, setText] = useState(value ? showRange(value, numbering) : "");
  const read = (next: string) => {
    const { places, name, fault } = readTyped(next, numbering);
    const isWhole = !fault && !name && places.every(({ area, surfaces }) => !area && !surfaces);
    return isWhole ? [...new Set(places.flatMap(({ teeth }) => teeth))].join(",") : "";
  };
  return (
    <TextField
      label={title}
      hint="For example 3-5, 7"
      value={text}
      fault={text && !read(text) ? "These aren't teeth." : null}
      onChange={(next) => {
        setText(next);
        onChange(read(next));
      }}
    />
  );
}
