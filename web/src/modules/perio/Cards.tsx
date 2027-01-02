// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands beside the perio chart: the exams and their notes at the left, the order of entering, the sums and the red numbers at the right.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { mayBeDone } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { CheckField, ChoiceField, NoteField } from "../../ui/Field";
import { Segments } from "../../ui/Segments";
import { Nothing } from "../../ui/States";
import { type Direction, forwardOrReverse, type Sequence } from "./advance";
import styles from "./Cards.module.css";
import { type Chart, chartOf, type Flag, numberText } from "./chart";
import { useClosing } from "./closing";
import { directionChosen, type Entering, numbersBefore, type Options, withOptions } from "./entering";
import { type Exam, examsBefore, numberOf, type Previous, shortNote, whichExam } from "./exams";
import type { Act } from "./keys";
import type { Colors } from "./PerioGrid";
import type { GingMarginTerm, Kind } from "./places";
import { indexOf, isDownward, type Limits, limitKinds, redTeeth, sitesOf } from "./red";
import type { DescribeDone, Perio } from "./usePerio";
import { markNames, markOrder } from "./view";

export function Exams({
  exams,
  shown,
  provider,
  previous,
  onShow,
  onOpen,
  onPrevious,
}: {
  exams: readonly Exam[];
  shown: Exam | null;
  provider: (ProvNum: number | null | undefined) => string;
  previous: Previous;
  onShow: (exam: Exam) => void;
  /** A double click: its date, provider and note. */
  onOpen: (exam: Exam) => void;
  onPrevious: (previous: Previous) => void;
}) {
  return (
    <Card title="Exams">
      {exams.length === 0 ? (
        <Nothing>No perio exam yet. Add begins one.</Nothing>
      ) : (
        <ul className={styles.exams}>
          {exams.map((exam) => (
            <li key={numberOf(exam)}>
              <button
                type="button"
                className={styles.exam}
                aria-current={shown !== null && numberOf(exam) === numberOf(shown)}
                title={exam.Note ? shortNote(exam.Note) : undefined}
                onClick={() => onShow(exam)}
                onDoubleClick={() => onOpen(exam)}
              >
                <strong>{shortDate(exam.ExamDate) || "No date"}</strong>
                <span className={styles.quiet}>{provider(exam.ProvNum)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.checks}>
        <CheckField
          label="Show previous exams"
          checked={previous.exams}
          onChange={(exams) => onPrevious({ ...previous, exams })}
        />
        <CheckField
          label="Previous probing values"
          checked={previous.exams && previous.probing}
          readOnly={!previous.exams}
          onChange={(probing) => onPrevious({ ...previous, probing })}
        />
      </div>
    </Card>
  );
}

/** What to say when date, provider or note couldn't be saved. */
export function describeTrouble(done: DescribeDone): string {
  if (done.ok) return "";
  if (done.error instanceof ApiError && done.error.status === 404) return "This exam was deleted meanwhile.";
  const { title, text } = troubleOf(done.error);
  if (done.clash.includes("Note"))
    return `Someone else changed this note too. Theirs is stored: “${done.theirs?.Note ?? ""}”. Yours isn't.`;
  if (done.clash.length > 0)
    return "Someone else changed the same thing just now. Yours still stands here; saving again puts it in place of theirs.";
  const isAltered = title.startsWith("Someone else");
  return isAltered
    ? "Someone else changed this exam just now. What you typed is kept; save it again."
    : `${title}. ${text}`;
}

/** Saved when one leaves it, as in the old window. */
export function ExamNotes({
  PatNum,
  exam,
  canEdit,
  describe,
}: {
  PatNum: number;
  exam: Exam;
  canEdit: boolean;
  describe: Perio["describe"];
}) {
  const stored = exam.Note ?? "";
  /** What it was when somebody began to type; `null`: nobody has. */
  const [draft, setDraft] = useState<{ before: Exam; text: string } | null>(null);
  const [trouble, setTrouble] = useState("");
  const text = draft?.text ?? stored;
  useUnsaved(trouble !== "");
  const now = useRef({ draft, describe, exam });
  now.current = { draft, describe, exam };
  const tell = useTell();
  const isGone = useRef(false);
  /** Somebody else's note would be lost by this one: then it goes only when a person says so, and not by leaving the field. */
  const held = useRef<DescribeDone | null>(null);
  /** What is on its way or has arrived: it isn't sent a second time when the page closes meanwhile. */
  const going = useRef<typeof draft>(null);
  /** Nobody sees the card any more, so the note is said with its words: it would be lost without one. */
  const tellLost = (typed: NonNullable<typeof draft>, done: DescribeDone) => {
    if (done.ok) return;
    const what = `The note of the perio exam of ${whichExam(typed.before, PatNum)}`;
    const why = mayBeDone(done.error)
      ? `${what} may have been saved, or not. Look at the exam before you enter it again.`
      : `${what} was not saved. ${describeTrouble(done)}`;
    tell({ kind: "danger", text: `${why} You typed: ${typed.text}` });
  };
  const leave = async () => {
    const { draft: typed } = now.current;
    // The click on Save also leaves the field: that is one save.
    if (!typed || typed === going.current) return;
    going.current = typed;
    // The number may be another one by now: an exam that somebody else changed became a new one.
    const done = await describe(numberOf(now.current.exam), typed.before, { ...typed.before, Note: typed.text });
    if (!done.ok && going.current === typed) going.current = null;
    if (isGone.current) {
      tellLost(typed, done);
      return;
    }
    setTrouble(describeTrouble(done));
    held.current = !done.ok && done.clash.length > 0 ? done : null;
    // What was typed since goes on from one's own, which is no colleague's.
    if (done.ok)
      setDraft((later) =>
        later === typed || !later ? null : { ...later, before: { ...later.before, Note: typed.text } },
      );
    else if (done.theirs) {
      const theirs = done.theirs;
      setDraft((later) => later && { ...later, before: { ...later.before, ...theirs } });
    }
  };
  useClosing(
    () => draft !== null && draft.text !== (draft.before.Note ?? "") && trouble === "",
    () => void leave(),
  );
  // The page closes, or another exam comes, while the cursor is still in the note.
  const last = useRef(tellLost);
  last.current = tellLost;
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      const { draft: typed, describe: save, exam: own } = now.current;
      if (typed && held.current) last.current(typed, held.current);
      else if (typed && typed !== going.current && typed.text !== (typed.before.Note ?? ""))
        void save(numberOf(own), typed.before, { ...typed.before, Note: typed.text }).then((done) =>
          last.current(typed, done),
        );
    };
  }, []);
  return (
    <Card title="Exam Notes">
      {trouble && (
        <Bar
          kind="danger"
          actions={<Button onPress={() => void leave()}>{held.current ? "Save mine" : "Save"}</Button>}
        >
          {trouble}
        </Bar>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only hears that the field was left */}
      <div onBlur={() => void (held.current === null && leave())}>
        <NoteField
          kind="Procedure"
          label="Exam Notes"
          labelHidden
          rows={3}
          value={text}
          readOnly={!canEdit}
          onChange={(next) => setDraft((typed) => ({ before: typed?.before ?? exam, text: next }))}
        />
      </div>
    </Card>
  );
}

export function PlaqueHistory({ exams, shown }: { exams: readonly Exam[]; shown: Exam }) {
  const before = examsBefore(exams, shown)
    .slice(-6)
    .toReversed()
    .map((exam) => ({ exam, share: indexOf(chartOf(exam.Measures), exam.SkippedTeeth, "plaque") }));
  if (before.length === 0) return null;
  return (
    <Card title="Plaque Index History">
      <dl className={styles.history}>
        {before.map(({ exam, share }) => (
          <div key={numberOf(exam)}>
            <dt>{shortDate(exam.ExamDate)}</dt>
            <span className={styles.track} aria-hidden="true">
              <i style={{ "--share": share ?? 0 } as CSSProperties} />
            </span>
            <dd>{share === null ? "" : `${share}%`}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

const sequences: readonly { value: Sequence; text: string }[] = [
  { value: "MaxFirst", text: "Maxillary First" },
  { value: "FacialsFirst", text: "Facials First" },
];
const directions: readonly { value: Direction; text: string }[] = [
  { value: "Left", text: "Left" },
  { value: "Right", text: "Right" },
];

export function AdvanceSequence({
  entering,
  term,
  onSequence,
  change,
}: {
  entering: Entering;
  term: GingMarginTerm;
  onSequence: (sequence: Sequence) => void;
  change: (next: (now: Entering) => Entering) => void;
}) {
  const { options, direction, cells } = entering;
  const [cell] = cells;
  const set = (more: Partial<Options>) => change((now) => withOptions(now, more));
  return (
    <Card title="Advance Sequence">
      <ChoiceField
        label="Advance Sequence"
        labelHidden
        value={options.sequence}
        choices={sequences}
        onChange={onSequence}
      />
      <div className={styles.direction}>
        <Segments
          label="Current Direction"
          value={direction}
          segments={directions}
          onChange={(next) => change((now) => directionChosen(now, next))}
        />
        <output className={styles.quiet}>{cell && forwardOrReverse(options.sequence, cell, direction)}</output>
      </div>
      <div className={styles.checks}>
        <CheckField label="Triplets" checked={options.triplets} onChange={(triplets) => set({ triplets })} />
        <CheckField
          label={`${term} +`}
          checked={options.gingMargPlus}
          onChange={(gingMargPlus) => set({ gingMargPlus })}
        />
      </div>
    </Card>
  );
}

/** How much of each mark there is. Each line is the button of its mark, too. */
export function Index({ entering, colors, act }: { entering: Entering; colors: Colors; act: (one: Act) => void }) {
  const { chart, skipped, canEdit } = entering;
  const share = (flag: Flag) => {
    const now = indexOf(chart, skipped, flag);
    return now === null ? "" : `${now}%`;
  };
  return (
    <Card title="Index" actions={<span className={styles.quiet}>of {sitesOf(skipped)} sites</span>}>
      <div className={styles.index}>
        {markOrder.map((flag) => (
          <button
            key={flag}
            type="button"
            className={styles.mark}
            aria-disabled={!canEdit || undefined}
            aria-keyshortcuts={markNames[flag].keys}
            title="Marks the number typed last. With teeth selected, all sites of those teeth"
            onClick={() => act({ do: "flag", flag })}
          >
            <span className={styles.edge}>
              <i
                className={`${styles.dot} ${styles[flag]}`}
                style={colors[flag] ? { backgroundColor: colors[flag] } : undefined}
              />
            </span>
            {markNames[flag].name}
            <kbd>{markNames[flag].keys}</kbd>
            <strong>{share(flag)}</strong>
          </button>
        ))}
      </div>
    </Card>
  );
}

export const kindName = (kind: Kind, term: GingMarginTerm): string =>
  ({
    Probing: "Probing",
    MGJ: "MGJ",
    GingMargin: term,
    CAL: "CAL",
    Furcation: "Furc",
    Mobility: "Mobility",
    AttGing: "Att Ging",
  })[kind];

export function NumbersInRed({ chart, limits, term }: { chart: Chart; limits: Limits; term: GingMarginTerm }) {
  return (
    <Card title="Numbers in red" actions={<span className={styles.quiet}>Teeth</span>}>
      <table className={styles.limits}>
        <thead className="only-read">
          <tr>
            <th scope="col">Row</th>
            <th scope="col">Red if</th>
            <th scope="col">Teeth</th>
          </tr>
        </thead>
        <tbody>
          {limitKinds.map((kind) => {
            const limit = limits[kind];
            return (
              <tr key={kind}>
                <td>{kindName(kind, term)}</td>
                <td>{limit === null ? "never" : `${isDownward(kind) ? "≤" : "≥"} ${limit}`}</td>
                <td>{limit === null ? "" : redTeeth(chart, kind, limits).length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/** For a tablet: what the keys do. It stays in sight where the chart is longer than the screen, and says in large letters where one is. */
export function NumberPad({
  entering,
  colors,
  where,
  act,
}: {
  entering: Entering;
  colors: Colors;
  /** `null`: the voice's card beside it says the place and the last numbers already, and the line isn't there. */
  where: string | null;
  act: (one: Act) => void;
}) {
  const [cell] = entering.cells;
  const why = entering.canEdit ? undefined : "This exam can only be looked at.";
  const digit = (number: number) => (
    <Button key={number} why={why} onPress={() => act({ do: "number", key: { digit: number } })}>
      {String(number)}
    </Button>
  );
  return (
    <fieldset className={styles.pad}>
      <legend className="only-read">Numbers and marks</legend>
      {where !== null && (
        <div className={styles.where}>
          <strong>{where}</strong>
          <b>
            {cell &&
              numbersBefore(entering)
                .map((number) => numberText(cell.kind, number))
                .join(" ")}
          </b>
          <Button
            kind="subtle"
            why={why ?? (entering.before.length === 0 ? "Nothing was changed since this exam opened." : undefined)}
            onPress={() => act({ do: "undo" })}
          >
            Undo
          </Button>
        </div>
      )}
      <div className={styles.digits}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit)}
        <Button why={why} pressed={entering.isTenDown} onPress={() => act({ do: "ten" })}>
          10
        </Button>
        {digit(0)}
        <Button why={why} icon="left" iconOnly onPress={() => act({ do: "back" })}>
          Back, and take out the number there
        </Button>
      </div>
      <div className={styles.flags}>
        {markOrder.map((flag) => (
          <button
            key={flag}
            type="button"
            className={styles.flag}
            aria-disabled={!entering.canEdit || undefined}
            title={why}
            onClick={() => act({ do: "flag", flag })}
          >
            <i
              className={`${styles.dot} ${styles[flag]}`}
              style={colors[flag] ? { backgroundColor: colors[flag] } : undefined}
            />
            {markNames[flag].name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
