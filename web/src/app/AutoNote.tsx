// SPDX-License-Identifier: AGPL-3.0-or-later
// Compose Auto Note, for every field of a note: one picks an auto note, answers its prompts one after the other, and sees the note grow.
// What comes out is put into the field by whoever opened it. Nothing is saved here.
import { type FormEvent, type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "../ui/Button";
import { useAsk } from "../ui/Dialog";
import { NoteField } from "../ui/Field";
import { MenuButton, type MenuEntries } from "../ui/Menu";
import { Panel } from "../ui/Panel";
import { PickField } from "../ui/PickField";
import { Empty, Failed, Loading } from "../ui/States";
import styles from "./AutoNote.module.css";
import {
  type Answer,
  type Answers,
  type Blank,
  type Book,
  blanksOf,
  bookOf,
  chosenIn,
  joined,
  listed,
  noteIn,
  type Piece,
  type Prompt,
  read,
  type Shown,
  show,
  textOf,
} from "./autoNotes";
import { type Lists, prefOf, useLists } from "./lists";
import { troubleOf } from "./problems";

export interface AutoNoteProps {
  /** Edit Auto Note: the whole note, whose prompts are still to be answered. Without it one picks an auto note first. */
  text?: string | undefined;
  /** A line for each completed procedure of the note, for the prompt Completed Procedures. Null where the note is none of a procedure. */
  procedures?: readonly string[] | null;
  /** The finished words. With `text` they take its place; else they go in where the cursor was (`insertAt`). */
  onInsert: (words: string) => void;
  onClose: () => void;
}

const needed = ["AutoNotes", "AutoNoteControls", "Defs", "Prefs"] as const;
export type Given = Lists<(typeof needed)[number]>;

export function AutoNotePanel(props: AutoNoteProps) {
  const { lists, error, refetch } = useLists(...needed);
  if (lists) return <Composer {...props} lists={lists} />;
  return (
    <Panel title="Compose Auto Note" onClose={props.onClose}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={refetch}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading>Reading the auto notes</Loading>
      )}
    </Panel>
  );
}

/** What is chosen or typed for the prompt that is asked now, and not taken yet. */
type Draft = { words: string } | { chosen: ReadonlySet<string> };

const draftOf = (prompt: Prompt, answer: Answer | undefined): Draft => {
  const words = typeof answer === "object" ? answer.words : undefined;
  if (prompt.kind === "Text") return { words: words ?? prompt.usual };
  const chosen = chosenIn(prompt, words ?? "");
  // Its words were changed by hand: they stand there again.
  return words && joined(prompt, chosen) !== words ? { words } : { chosen };
};

/** What Next takes. A text may be empty, and then the prompt goes; without a choice from a list it stays open. */
function answerOf(prompt: Prompt, draft: Draft): Answer {
  if ("words" in draft) return draft.words ? { words: draft.words } : "removed";
  const words = joined(prompt, draft.chosen);
  return words ? { words } : "open";
}

function useComposing({ text, procedures = null }: AutoNoteProps, lists: Given) {
  const book: Book = useMemo(() => bookOf(lists.AutoNotes, lists.AutoNoteControls), [lists]);
  const [pieces, setPieces] = useState<readonly Piece[]>(() => (text ? read(text, "0", book, procedures) : []));
  const [answers, setAnswers] = useState<Answers>(new Map());
  const [count, setCount] = useState(1);
  const look = (all: readonly Piece[], given: Answers) => show(all, given, book, procedures);
  const shown = look(pieces, answers);
  const blanks = blanksOf(shown);
  /** Null: all have been asked. */
  const [at, setAt] = useState<string | null>(blanks[0]?.id ?? null);
  const now = blanks.find(({ id }) => id === at) ?? null;
  const [draft, setDraft] = useState<Draft | null>(now && draftOf(now.prompt, undefined));

  const go = (blank: Blank | undefined, given: Answers = answers) => {
    setAt(blank?.id ?? null);
    setDraft(blank ? draftOf(blank.prompt, given.get(blank.id)) : null);
  };
  /** The note with this answer, and the prompt that comes after it: its own, when it has brought another note in. */
  const after = (answer: Answer) => {
    const given = now ? new Map(answers).set(now.id, answer) : answers;
    const then = look(pieces, given);
    const all = blanksOf(then);
    const next = now ? all[all.findIndex(({ id }) => id === now.id) + 1] : undefined;
    return { given, next, text: textOf(then) };
  };
  return {
    book,
    shown,
    blanks,
    now,
    draft,
    setDraft,
    go,
    after,
    take: (answer: Answer) => {
      const { given, next } = after(answer);
      setAnswers(given);
      go(next, given);
    },
    place: now ? blanks.indexOf(now) : blanks.length,
    /** Another auto note goes behind what is there. */
    add: (name: string) => {
      const words = book.textOf(name) ?? "";
      const before = textOf(shown);
      const more = read(words, String(count), book, procedures);
      const all = [...pieces, ...(before && !before.endsWith("\n") ? ["\n"] : []), ...more];
      setCount(count + 1);
      setPieces(all);
      // The first prompt of the new one, unless one is being asked already.
      if (!now) go(more.find((piece) => typeof piece !== "string"));
    },
  };
}

/** The same with the lists at hand, for /dev/parts. */
export function Composer({ lists, ...props }: AutoNoteProps & { lists: Given }) {
  const { text, onInsert, onClose } = props;
  const ask = useAsk();
  const composing = useComposing(props, lists);
  const { shown, blanks, now, draft, place, after, take, go } = composing;
  const choices = useMemo(() => listed(lists.AutoNotes, lists.Defs), [lists]);
  const [picked, setPicked] = useState<number | null>(null);
  const answer = now && draft ? answerOf(now.prompt, draft) : null;
  const then = answer === null ? null : after(answer);
  /** Nothing is left to ask after this one: Insert takes the place of Next. */
  const isLast = then === null || then.next === undefined;
  const isEmpty = textOf(shown).trim() === "";
  const answered = shown.filter(({ isAnswered }) => isAnswered).length;

  const finish = (words: string) => {
    onClose();
    onInsert(words);
  };
  const next = () => {
    if (then && !isLast && answer !== null) take(answer);
    else if (!isEmpty) finish(then?.text ?? textOf(shown));
  };
  const exit = async () => {
    const isSure =
      answered === 0 ||
      (await ask({
        title: "Abort autonote entry?",
        text: "What you answered here isn't in the note yet.",
        yes: "Leave without the auto note",
        no: "Stay",
      }));
    if (isSure) onClose();
  };
  const isPromptKept = ["1", "true"].includes(
    prefOf(lists.Prefs, "ProcNoteSigsBlockedAutoNoteIncomplete").toLowerCase(),
  );
  const entries: MenuEntries = [
    {
      text: "Remove Prompt",
      onSelect: () => take("removed"),
      ...(now === null
        ? { why: "No prompt is asked now." }
        : isPromptKept && { why: "The practice wants each prompt answered before a note is signed." }),
    },
    {
      text: "Preview",
      onSelect: () => answer !== null && typeof answer === "object" && composing.setDraft({ words: answer.words }),
      ...((now === null || now.prompt.kind === "Text" || typeof answer !== "object") && {
        why: "Choose an answer first. Then its words can be changed.",
      }),
    },
  ];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    next();
  };
  const id = useId();
  const others = now ? blanks.slice(place + 1) : [];

  return (
    <Panel
      title="Compose Auto Note"
      onClose={onClose}
      isUnsaved={answered > 0}
      buttons={
        <>
          <Button kind="primary" onPress={next} {...(isEmpty && { why: "Select an auto note first." })}>
            {isLast ? (text === undefined ? "Insert" : "Save") : "Next"}
          </Button>
          <Button onPress={() => go(blanks[place - 1])} {...(place === 0 && { why: "This is the first prompt." })}>
            Back
          </Button>
          <Button onPress={() => take("open")} {...(now === null && { why: "No prompt is asked now." })}>
            Skip For Now
          </Button>
          <span className={styles.space} />
          <MenuButton icon="more" iconOnly entries={entries}>
            More for this prompt
          </MenuButton>
          <Button onPress={() => void exit()}>Exit</Button>
        </>
      }
    >
      {text === undefined &&
        (choices.length === 0 ? (
          <Empty title="No auto notes">
            <p>They are made in Lists.</p>
          </Empty>
        ) : (
          <PickField
            label="Select Auto Note"
            value={picked}
            none="Choose"
            choices={choices}
            onChange={(number) => {
              const note = lists.AutoNotes.find((one) => one.AutoNoteNum === number);
              if (!note) return;
              setPicked(number);
              composing.add(note.AutoNoteName);
            }}
          />
        ))}
      {!isEmpty && (
        <section aria-labelledby={id}>
          <div className={styles.head}>
            <strong id={id}>Note Text</strong>
            {blanks.length > 0 && (
              <span className={styles.quiet} role="status">{`${answered} of ${blanks.length} answered`}</span>
            )}
          </div>
          <NoteText shown={shown} now={now} onGo={go} />
        </section>
      )}
      {now && draft && (
        <form className={styles.now} onSubmit={submit}>
          <Question
            key={now.id}
            number={place + 1}
            prompt={now.prompt}
            draft={draft}
            book={composing.book}
            onDraft={composing.setDraft}
            onNext={next}
          />
        </form>
      )}
      {others.length > 0 && (
        <ol className={styles.others} aria-label="Still to come">
          {others.map((blank, index) => (
            <li key={blank.id}>
              <span className={styles.number}>{place + 2 + index}</span>
              {`${blank.prompt.name}, ${kindWords[blank.prompt.kind]}`}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

const kindWords = { Text: "to type", OneResponse: "one answer", MultiResponse: "one or several" } as const;

/** The note as it is now. A click on a prompt, or on its answer, goes there. */
function NoteText({ shown, now, onGo }: { shown: readonly Shown[]; now: Blank | null; onGo: (blank: Blank) => void }) {
  return (
    <p className={styles.text}>
      {shown.map(({ text, blank, isAnswered }, index) =>
        blank ? (
          <button
            key={blank.id}
            type="button"
            className={`${styles.blank} ${isAnswered ? styles.answered : styles.open}`}
            aria-current={blank.id === now?.id ? "step" : undefined}
            onClick={() => onGo(blank)}
          >
            {isAnswered && text.trim() ? text.trim() : blank.prompt.name}
            {isAnswered && !text.trim() && <span className="only-read"> removed</span>}
          </button>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the text between two prompts has nothing else to be known by
          <span key={index}>{text}</span>
        ),
      )}
    </p>
  );
}

/** One prompt with its answers. Enter goes on, as a double click on one answer does. */
function Question({
  number,
  prompt,
  draft,
  book,
  onDraft,
  onNext,
}: {
  number: number;
  prompt: Prompt;
  draft: Draft;
  book: Book;
  onDraft: (draft: Draft) => void;
  onNext: () => void;
}) {
  const box = useRef<HTMLFieldSetElement>(null);
  const name = useId();
  // The next answer can be typed or chosen at once.
  useEffect(() => box.current?.querySelector<HTMLElement>("textarea, input:checked, input")?.focus(), []);
  const onKeyDown = (event: KeyboardEvent) => {
    // Shift and Enter for a new line in a text.
    if (event.key !== "Enter" || event.shiftKey || (event.target as Element).closest("button")) return;
    event.preventDefault();
    onNext();
  };
  const isMany = prompt.kind === "MultiResponse";
  const choose = (option: string, is: boolean, chosen: ReadonlySet<string>) =>
    onDraft({
      chosen: isMany
        ? new Set(is ? [...chosen, option] : [...chosen].filter((one) => one !== option))
        : new Set([option]),
    });
  return (
    <fieldset ref={box} className={styles.question} onKeyDown={onKeyDown}>
      <legend>
        <span className={styles.number}>{number}</span>
        {prompt.label || prompt.name}
        <span className={styles.quiet}>{kindWords[prompt.kind]}</span>
      </legend>
      {"words" in draft ? (
        <NoteField
          kind="AutoNotePrompt"
          label={prompt.label || prompt.name}
          labelHidden
          rows={2}
          hint="Enter goes on, Shift+Enter makes a new line."
          value={draft.words}
          onChange={(words) => onDraft({ words })}
        />
      ) : (
        <>
          {isMany && (
            <div className={styles.all}>
              <Button kind="subtle" onPress={() => onDraft({ chosen: new Set(prompt.options) })}>
                Select All
              </Button>
              <Button kind="subtle" onPress={() => onDraft({ chosen: new Set() })}>
                Select None
              </Button>
            </div>
          )}
          <div className={styles.options}>
            {prompt.options.map((option, index) => {
              const brings = isMany ? "" : noteIn(option, book);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a list can have the same words twice
                <label key={index} className={styles.option} onDoubleClick={isMany ? undefined : onNext}>
                  <input
                    type={isMany ? "checkbox" : "radio"}
                    name={name}
                    checked={draft.chosen.has(option)}
                    onChange={(event) => choose(option, event.target.checked, draft.chosen)}
                  />
                  <span>
                    {brings ? option.replace(`{${brings}}`, "").replace(/:\s*$/, "") || brings : option}
                    {brings && <span className={styles.quiet}>{` then ${brings}`}</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </>
      )}
    </fieldset>
  );
}
