// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Enter Treatment: the line to type in, the six statuses, the surfaces, and the practice's buttons.
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import type { New } from "../../../app/picking/asking";
import { type Catalog, type Choice, catalogOf, type QuickButton } from "../../../app/picking/names";
import { type Practice, Questions } from "../../../app/picking/Questions";
import type { Common, Picked } from "../../../app/picking/server";
import { buttonsOf, pressed, storedOf, surfaceButtons, surfaceLabel } from "../../../app/picking/surfaces";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { ChoiceField, TextField } from "../../../ui/Field";
import { ifRead } from "../../../ui/wrong";
import { LongSegments } from "../LongSegments";
import type { Lists } from "../lists";
import { EntryPanel } from "../procedure/EntryPanel";
import { isToothId, numberingOf, type ToothId, teethOf } from "../teeth";
import styles from "./Enter.module.css";
import { ProcedureList } from "./ProcedureList";
import { afterEntering, type Chosen, commonOf, pickOf, statusesFor, statusName, understand } from "./picks";
import { usePreAuthReminder } from "./preAuthReminder";
import { notThere, useEntering } from "./useEntering";

const noPlans: readonly number[] = [];

/** For the questions that are shared with the Treatment Plan. */
const practiceOf = (lists: Lists): Practice => ({
  codes: lists.codes,
  numbering: numberingOf(lists.pref("UseInternationalToothNumbers")),
  isCanada: lists.pref("LanguageAndRegion").endsWith("CA"),
  requiresAutoCode: lists.isOn("ProcEditRequireAutoCodes"),
});

export interface EnterProps {
  PatNum: number;
  lists: Lists;
  quicks: readonly QuickButton[];
  /** The teeth that are selected in the tooth chart. */
  teeth: readonly ToothId[];
  onTeeth: (teeth: readonly ToothId[]) => void;
  /** Codes of what was entered as completed. */
  onCompleted: (codes: readonly string[], ProcNums: readonly number[]) => void;
  /** The teeth that the line names, for the tooth chart to mark. None: those selected count. */
  onTyped: (teeth: readonly ToothId[]) => void;
  chosen: Chosen;
  onChosen: (chosen: Chosen) => void;
  /** The treatment plans that are marked while they show: what is planned goes onto them. */
  plans?: readonly number[];
  /** Hidden clinical data: fewer statuses, no diagnosis and prognosis. */
  isPlain: boolean;
  /** Somebody wants the list of codes, from another place of the page: it opens once, and then says so. */
  listAsked?: number;
  onListOpened?: () => void;
}

/** All that stands in the tab, and what each of it does. */
function useEnter({
  PatNum,
  lists,
  quicks,
  teeth,
  onTeeth,
  chosen,
  onChosen,
  onCompleted,
  plans = noPlans,
}: EnterProps) {
  const today = useToday();
  const { open, close } = useSidePanel();
  const entering = useEntering(PatNum, lists);
  const catalog = useMemo(() => catalogOf(lists, quicks), [lists, quicks]);
  const [text, setText] = useState("");
  const [choice, setChoice] = useState<Choice | null>(null);
  const line = useMemo(
    () =>
      understand(text, {
        catalog,
        numbering: numberingOf(lists.pref("UseInternationalToothNumbers")),
        selected: teeth,
        chosen,
        chosenChoice: choice,
      }),
    [text, catalog, lists, teeth, chosen, choice],
  );

  /** What belonged to this entry is empty again, and the teeth are let go. */
  const clear = () => {
    setText("");
    setChoice(null);
    onTeeth([]);
    onChosen(afterEntering(chosen));
  };
  const remind = usePreAuthReminder(PatNum, lists);
  const entered = (
    codes: readonly string[],
    { planned = [], completed = [] }: { planned?: readonly New[]; completed?: readonly New[] } = {},
  ) => {
    void remind(planned);
    clear();
    if (codes.length > 0)
      onCompleted(
        codes,
        completed.flatMap(({ ProcNum }) => ProcNum ?? []),
      );
  };
  const enter = async (picks: readonly Picked[], common: Common, what: string) => {
    const answer = await entering.enter(picks, common, plans);
    if (answer.kind === "entered") entered(answer.codes, answer);
    if (answer.kind !== "asked") return;
    void open(
      <Questions
        practice={practiceOf(lists)}
        what={`${what}, ${statusName(common.ProcStatus)}`}
        start={answer.asking}
        send={(asking) => entering.enterAnswered(asking, plans)}
        editor={(entry, asking, ways) => (
          <EntryPanel PatNum={PatNum} lists={lists} entry={entry} common={asking.common} {...ways} />
        )}
        onEntered={entered}
        onClose={close}
      />,
      { name: `questions ${PatNum}` },
    );
  };
  const place = { teeth, area: null, surfaces: storedOf(chosen.surfaces, teeth[0]) };
  return {
    today,
    catalog,
    line,
    text,
    type: (next: string) => {
      setText(next);
      setChoice(null);
    },
    choose: setChoice,
    isSaving: entering.isSaving,
    /** The server can't do it yet: then the whole tab is closed, and says so before somebody types. */
    isClosed: !entering.isThere,
    whyNot: entering.whyNot(chosen.status, chosen.day, today),
    whyNotLine: entering.whyNot(line.status, chosen.day, today),
    enterLine: () => void enter(line.picks, commonOf(chosen, line.status), text.trim()),
    enterChoices: (all: readonly Choice[]) =>
      void enter(
        all.map((one) => pickOf(one, place)),
        commonOf(chosen),
        all.map(({ name }) => name).join(", "),
      ),
  };
}

export function Enter(props: EnterProps) {
  const { lists, teeth, onTyped, chosen, onChosen, isPlain } = props;
  const tab = useEnter(props);
  const { line, whyNot, whyNotLine, isClosed } = tab;
  const named = line.typed.places.flatMap((place) => place.teeth).join(",");
  useEffect(() => onTyped(teethOf(named).filter(isToothId)), [named, onTyped]);
  useEffect(() => () => onTyped([]), [onTyped]);
  const choices = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const isCanada = lists.pref("LanguageAndRegion").endsWith("CA");
  const isBlocked = blockedText(whyNotLine) !== undefined;
  const shown = line.surfaces && tab.text ? buttonsOf(line.surfaces) : chosen.surfaces;
  const first = line.teeth[0];

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && line.isReady && !isBlocked && !tab.isSaving) tab.enterLine();
    else if (event.key === "ArrowDown" && line.choices.length > 0) choices.current?.querySelector("button")?.focus();
    else return;
    event.preventDefault();
  };
  const choose = (choice: Choice) => {
    tab.choose(choice);
    field.current?.querySelector("input")?.focus();
  };
  const ofCategory = (category: string) =>
    lists
      .defsOf(category)
      .filter((one) => !one.IsHidden)
      .map((one) => ({ value: one.DefNum, text: one.ItemName }));
  /** Its name stands in the field while nothing is chosen, so that it needs no line of its own. */
  const choice = (label: string, category: string, member: "diagnosis" | "prognosis" | "priority") => (
    <ChoiceField
      label={label}
      labelHidden
      readOnly={isClosed}
      value={chosen[member] ?? 0}
      choices={[{ value: 0, text: label }, ...ofCategory(category)]}
      onChange={(number) => onChosen({ ...chosen, [member]: number || null })}
    />
  );
  const [isMore, setMore] = useState(false);
  const isSet = (chosen.diagnosis ?? chosen.prognosis ?? chosen.priority) !== null;
  const hasMore = isMore || isSet;

  return (
    <>
      <div ref={field} className={styles.line}>
        <TextField
          label="Teeth and treatment"
          labelHidden
          placeholder="Tooth, surfaces, what is done: 12 do fil"
          hint={isClosed ? undefined : line.words}
          readOnly={isClosed}
          value={tab.text}
          onChange={(text) => {
            tab.type(text);
          }}
          onKeyDown={onKeyDown}
        />
        {/* Below Enter there is room beside the words of the line. */}
        <div className={styles.beside}>
          <Button
            kind="primary"
            busy={tab.isSaving}
            onPress={tab.enterLine}
            {...(isBlocked ? whyNotLine : line.isReady ? {} : { why: line.words })}
          >
            Enter
          </Button>
          {!hasMore && !isClosed && (
            <Button kind="subtle" iconAfter="down" onPress={() => setMore(true)}>
              {isPlain ? "Priority" : "Dx, priority"}
            </Button>
          )}
        </div>
      </div>
      {isClosed && (
        <p className={styles.closed} role="status">
          {notThere}
        </p>
      )}
      {line.choices.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: these belong together, and are no form of their own
        <div role="group" aria-label="What fits" ref={choices} className={styles.fits}>
          {line.choices.map((one) => (
            <Button key={`${one.kind} ${one.num}`} kind="subtle" onPress={() => choose(one)}>
              {one.kind === "code" ? `${one.name}, ${one.code.ProcCode}` : one.name}
            </Button>
          ))}
        </div>
      )}
      <LongSegments
        label="Entry Status"
        value={chosen.status}
        isClosed={isClosed}
        segments={statusesFor(isPlain).map(([value, text]) => ({ value, text }))}
        onChange={(status) => onChosen({ ...chosen, status })}
      />
      <div className={styles.choices}>
        {/* biome-ignore lint/a11y/useSemanticElements: as above */}
        <div role="group" aria-label="Surfaces" className={`${styles.row} ${styles.surfaces}`}>
          {surfaceButtons.map((button) => (
            <Button
              key={button}
              pressed={shown.has(button)}
              onPress={() => onChosen({ ...chosen, surfaces: pressed(chosen.surfaces, button) })}
              {...(isClosed ? { why: notThere } : teeth.length === 0 && { why: "Select a tooth first." })}
            >
              {surfaceLabel(button, first, isCanada)}
            </Button>
          ))}
        </div>
        <DateField
          label="Date"
          labelHidden
          value={chosen.day ?? tab.today}
          readOnly={isClosed}
          onChange={ifRead((day) => onChosen({ ...chosen, day: day === tab.today ? null : day }))}
        />
      </div>
      {hasMore && (
        <div className={styles.fields}>
          {!isPlain && choice("Diagnosis", "Diagnosis", "diagnosis")}
          {!isPlain && choice("Prognosis", "Prognosis", "prognosis")}
          {choice("Priority", "TxPriorities", "priority")}
          <Button
            kind="subtle"
            icon="up"
            iconOnly
            onPress={() => setMore(false)}
            {...(isSet && { why: "One of them is chosen: it counts for all that is entered now." })}
          >
            Close diagnosis, prognosis and priority
          </Button>
        </div>
      )}
      <Buttons catalog={tab.catalog} blocked={whyNot} isSaving={tab.isSaving} onPick={(one) => tab.enterChoices([one])}>
        <ProcedureListButton
          lists={lists}
          catalog={tab.catalog}
          onPick={tab.enterChoices}
          blocked={whyNot}
          asked={props.listAsked}
          onOpened={props.onListOpened}
        />
      </Buttons>
    </>
  );
}

const quickCategory = 0;

/** The categories at the left, and the buttons of one of them. */
function Buttons({
  catalog,
  blocked,
  isSaving,
  onPick,
  children,
}: {
  catalog: Catalog;
  blocked: Blocked;
  isSaving: boolean;
  onPick: (choice: Choice) => void;
  children: React.ReactNode;
}) {
  const [category, setCategory] = useState(quickCategory);
  const chosen = catalog.categories.find((one) => one.num === category);
  const quickChoice = (button: QuickButton): Choice | undefined =>
    catalog.choices.find((one) => one.kind === "quick" && one.num === button.ProcButtonQuickNum);
  const button = (one: Choice) => (
    <Button key={`${one.kind} ${one.num}`} busy={isSaving} onPress={() => onPick(one)} {...blocked}>
      {one.name}
    </Button>
  );
  return (
    <section aria-label="Procedure Buttons" className={styles.buttons}>
      <ul className={styles.categories}>
        {[{ num: quickCategory, name: "Quick Buttons" }, ...catalog.categories].map(({ num, name }) => (
          <li key={num}>
            <Button kind="subtle" pressed={num === (chosen?.num ?? quickCategory)} onPress={() => setCategory(num)}>
              {/* Where it is too long for its place, it goes on after a slash and not within a word. */}
              {name.replaceAll("/", "/\u200b")}
            </Button>
          </li>
        ))}
      </ul>
      <div className={styles.grid}>
        {chosen
          ? chosen.buttons.map(button)
          : catalog.quick.flat().map((one) => {
              const choice = quickChoice(one);
              return choice ? (
                button(choice)
              ) : (
                <span key={one.ProcButtonQuickNum} className={styles.label}>
                  {one.Description}
                </span>
              );
            })}
        {children}
      </div>
    </section>
  );
}

function ProcedureListButton({
  lists,
  catalog,
  onPick,
  blocked,
  asked = 0,
  onOpened,
}: {
  lists: Lists;
  catalog: Catalog;
  onPick: (choices: readonly Choice[]) => void;
  blocked: Blocked;
  asked?: number | undefined;
  onOpened?: (() => void) | undefined;
}) {
  const { open, close } = useSidePanel();
  const tell = useTell();
  const show = () =>
    void open(
      <ProcedureList
        lists={lists}
        codes={catalog.choices.flatMap((one) => (one.kind === "code" ? [one] : []))}
        onPick={(picked) => {
          close();
          onPick(picked);
        }}
        onClose={close}
      />,
      { name: "procedure list" },
    );
  const why = blockedText(blocked);
  const now = useRef({ show, why, onOpened });
  now.current = { show, why, onOpened };
  useEffect(() => {
    if (asked === 0) return;
    const { show, why, onOpened } = now.current;
    onOpened?.();
    if (why) tell({ kind: "warning", text: why });
    else show();
  }, [asked, tell]);
  return (
    <Button onPress={show} {...blocked}>
      Procedure List
    </Button>
  );
}
