// SPDX-License-Identifier: AGPL-3.0-or-later
// A field whose list opens below it: providers with their colors, users, definitions, carriers. Long lists have a search. One of a few plain
// words is a ChoiceField, the browser's own.
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Field, type FieldProps } from "./Field";
import fieldStyles from "./Field.module.css";
import { Icon } from "./Icon";
import { Face } from "./Mark";
import styles from "./PickField.module.css";
import { usePopover } from "./popover";
import popover from "./popover.module.css";

export interface Choice<T extends string | number> {
  value: T;
  text: string;
  /** What staff call it, before the text: a provider's abbreviation. */
  short?: string | undefined;
  /** Quiet, at the right: "Hygienist". */
  about?: string | undefined;
  /** The practice's color (#rrggbb), as a dot. */
  color?: string | undefined;
  /** A person's letters. */
  letters?: string | undefined;
  /** Shows only after "Show hidden", or when it is the chosen one. */
  isHidden?: boolean | undefined;
}

export interface Shared<T extends string | number> extends FieldProps {
  choices: readonly Choice<T>[];
  /** What stands there while nothing is chosen. */
  none?: string;
  /** The way to the hidden ones: "Show all" for providers, "Show hidden" for definitions. */
  showHidden?: string;
  readOnly?: boolean;
}

export interface PickFieldProps<T extends string | number> extends Shared<T> {
  value: T | null;
  /** `null` only with `canBeNone`. */
  onChange: (value: T | null) => void;
  /** "None" in the last line. */
  canBeNone?: boolean;
  /** "Select me" in the last line. */
  me?: T | null | undefined;
}

export interface PickManyFieldProps<T extends string | number> extends Shared<T> {
  values: ReadonlySet<T>;
  onChange: (values: ReadonlySet<T>) => void;
  /** What they are, for "3 carriers". */
  things: string;
}

/** With more than so many there is a search from the beginning. In a shorter list it comes with the first letter that somebody types. */
const many = 8;

/** One of a list. */
export function PickField<T extends string | number>(props: PickFieldProps<T>) {
  const { value, onChange, choices, none = "", canBeNone, me, readOnly = false } = props;
  const now = choices.find((choice) => choice.value === value);
  const hasMe = me !== undefined && me !== null;
  return (
    <Box
      {...props}
      readOnly={readOnly}
      isOn={(choice) => choice.value === value}
      shown={
        now ? (
          <>
            <Sign choice={now} />
            {now.text}
          </>
        ) : (
          <span className={styles.none}>{none || " "}</span>
        )
      }
      onPick={(choice, close) => {
        close();
        onChange(choice.value);
      }}
      foot={
        hasMe || canBeNone
          ? (close) => (
              <>
                {hasMe && (
                  <Way
                    onPress={() => {
                      close();
                      onChange(me);
                    }}
                  >
                    Select me
                  </Way>
                )}
                {canBeNone && (
                  <Way
                    onPress={() => {
                      close();
                      onChange(null);
                    }}
                  >
                    None
                  </Way>
                )}
              </>
            )
          : undefined
      }
    />
  );
}

/** Several of a list. It stays open until one clicks elsewhere or presses Escape. */
export function PickManyField<T extends string | number>(props: PickManyFieldProps<T>) {
  const { values, onChange, choices, things, none = "", readOnly = false } = props;
  const [first, ...others] = choices.filter((choice) => values.has(choice.value));
  return (
    <Box
      {...props}
      readOnly={readOnly}
      isMany
      isOn={(choice) => values.has(choice.value)}
      shown={
        !first ? (
          <span className={styles.none}>{none || " "}</span>
        ) : others.length > 0 ? (
          `${others.length + 1} ${things}`
        ) : (
          first.text
        )
      }
      onPick={({ value }) => {
        const next = new Set(values);
        if (!next.delete(value)) next.add(value);
        onChange(next);
      }}
      foot={(_, found) => (
        <>
          <Way onPress={() => onChange(new Set([...values, ...found.map(({ value }) => value)]))}>
            {`All ${found.length}`}
          </Way>
          <Way onPress={() => onChange(new Set())}>None</Way>
        </>
      )}
    />
  );
}

export const Way = ({ onPress, children }: { onPress: () => void; children: string }) => (
  <button type="button" className={styles.way} onClick={onPress}>
    {children}
  </button>
);

function Sign({ choice: { letters, color } }: { choice: Choice<string | number> }) {
  if (letters !== undefined) return <Face letters={letters} size="small" />;
  return color === undefined ? null : <i className={styles.dot} style={{ backgroundColor: color }} />;
}

/** The search of a list that isn't here as a whole: somebody else finds what fits, and `choices` are what was found. */
export interface Search {
  /** What is typed, letter by letter, and an empty text when the list closes. */
  onType: (typed: string) => void;
  /** What was found belongs to what is typed. Before that Enter takes nobody: it could be the wrong one. */
  isCurrent: boolean;
  /** "3 found", "Searching". A line below the list. */
  says: string;
  /** Before the choices: "Recent". */
  head?: string | undefined;
}

export interface BoxProps<T extends string | number> extends Shared<T> {
  search?: Search | undefined;
  shown: ReactNode;
  isMany?: boolean;
  isOn: (choice: Choice<T>) => boolean;
  onPick: (choice: Choice<T>, close: () => void) => void;
  /** The last line of the list, with what was found. */
  foot?: ((close: () => void, found: readonly Choice<T>[]) => ReactNode) | undefined;
}

const isLetter = (event: KeyboardEvent) =>
  event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.altKey && !event.metaKey;

/** The field with its list below it, for the kinds of fields here and in FindField. */
export function Box<T extends string | number>(props: BoxProps<T>) {
  const { shown, readOnly } = props;
  /** The letter that opened it, or an empty text. */
  const [opened, setOpened] = useState<string | null>(null);
  const at = useRef<HTMLButtonElement>(null);
  const id = useId();
  const isOpen = opened !== null;
  const onKeyDown = (event: KeyboardEvent) => {
    if (readOnly || isOpen || !(isLetter(event) || event.key === "ArrowDown" || event.key === "ArrowUp")) return;
    event.preventDefault();
    setOpened(isLetter(event) ? event.key : "");
  };
  return (
    <Field {...props}>
      {(ties) => (
        <>
          <button
            {...ties}
            ref={at}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={isOpen ? id : undefined}
            aria-readonly={readOnly || undefined}
            className={`${fieldStyles.input} ${styles.field} ${readOnly ? styles.fixed : ""}`}
            onClick={() => !readOnly && setOpened(isOpen ? null : "")}
            onKeyDown={onKeyDown}
          >
            <span className={styles.shown}>{shown}</span>
            {!readOnly && <Icon name="down" />}
          </button>
          {isOpen && (
            <List
              {...props}
              id={id}
              at={at}
              first={opened}
              onLeave={() => setOpened(null)}
              onClose={() => {
                setOpened(null);
                at.current?.focus();
              }}
            />
          )}
        </>
      )}
    </Field>
  );
}

const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean);

/** Of those that were found, the one whose name begins with what was typed goes before one that has it in a later word. */
const nearest = (found: readonly Choice<string | number>[], typed: string): number =>
  Math.max(
    0,
    found.findIndex(({ text, short }) =>
      [short, text].some((one) => one?.toLowerCase().startsWith(typed.trim().toLowerCase())),
    ),
  );

function List<T extends string | number>({
  label,
  choices,
  isMany,
  isOn,
  onPick,
  foot,
  showHidden,
  search,
  id,
  at,
  first,
  onClose,
  onLeave,
}: BoxProps<T> & {
  id: string;
  at: RefObject<HTMLElement | null>;
  first: string;
  /** Closes it and goes back to the field. */
  onClose: () => void;
  /** Somebody went elsewhere. */
  onLeave: () => void;
}) {
  const box = usePopover(at, onLeave);
  const begin = useRef<HTMLElement>(null);
  const [isAll, setAll] = useState(false);
  const there = choices.filter((choice) => isAll || !choice.isHidden || isOn(choice));
  const hasHidden = there.length < choices.length;
  const [typed, setTyped] = useState(first);
  // All letters of a name count together, in a short list too: one by one "lat" would go from Latex on to what begins with A.
  const [isTyping, setTyping] = useState(first !== "");
  // All of them: the search doesn't come and go with the hidden ones.
  const hasSearch = search !== undefined || choices.length > many || isTyping;
  const foundBy = (text: string) => {
    const words = wordsOf(text);
    return there.filter((choice) => {
      if (search) return true;
      // Signs alone are no words: they have to stand in the name.
      if (words.length === 0) return `${choice.short ?? ""} ${choice.text}`.includes(text.trim());
      const own = wordsOf(`${choice.short ?? ""} ${choice.text}`);
      return words.every((word) => own.some((one) => one.startsWith(word)));
    });
  };
  const asked = wordsOf(typed);
  const found = foundBy(typed);
  const markFor = (text: string) => (search || text.trim() === "" ? 0 : nearest(foundBy(text), text));
  const [active, setActive] = useState(() => (first ? markFor(first) : Math.max(0, found.findIndex(isOn))));
  const now = Math.min(active, found.length - 1);

  // Also when the search comes with the first letter.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another one has the focus then
  useEffect(() => begin.current?.focus(), [hasSearch]);
  const onType = useRef(search?.onType);
  onType.current = search?.onType;
  useEffect(() => {
    onType.current?.(first);
    return () => onType.current?.("");
  }, [first]);
  /** Enter was pressed before the answer was there. */
  const isWaiting = useRef(false);
  const only = search?.isCurrent && found.length === 1 ? found[0] : undefined;
  useEffect(() => {
    if (!isWaiting.current || !search?.isCurrent) return;
    isWaiting.current = false;
    // Only when it can't be anybody else. Otherwise the list is there now, and the next Enter takes what is marked.
    if (only) onPick(only, onClose);
  }, [search?.isCurrent, only, onPick, onClose]);
  useEffect(() => {
    // Nothing is given back: newer browsers answer with a promise, which React would take for the way to clean up.
    document.getElementById(`${id}-${now}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, now]);

  const onKeyDown = (event: KeyboardEvent) => {
    const to: Record<string, number> = {
      ArrowDown: now + 1,
      ArrowUp: now - 1,
      PageDown: now + many,
      PageUp: now - many,
      ...(!hasSearch && { Home: 0, End: found.length - 1 }),
    };
    const next = to[event.key];
    const isButton = (event.target as Element).tagName === "BUTTON";
    if (next !== undefined) setActive(Math.max(0, Math.min(next, found.length - 1)));
    else if (event.key === "Escape") onClose();
    else if (isButton) return;
    else if (event.key === "Enter" || (event.key === " " && !hasSearch)) {
      const choice = found[now];
      if (search && !search.isCurrent) isWaiting.current = true;
      else if (choice) onPick(choice, onClose);
    } else if (!hasSearch && isLetter(event)) {
      setTyping(true);
      setTyped(event.key);
      setActive(markFor(event.key));
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const point = found[now] ? `${id}-${now}` : undefined;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to what is in it
    <div
      ref={box}
      popover="manual"
      className={`${popover.box} ${styles.box}`}
      style={{ minWidth: at.current?.offsetWidth }}
      onKeyDown={onKeyDown}
      onBlur={({ relatedTarget }) => {
        if (relatedTarget && !box.current?.contains(relatedTarget) && relatedTarget !== at.current) onLeave();
      }}
    >
      {hasSearch && (
        <div className={styles.search}>
          <Icon name="search" />
          <input
            ref={begin as RefObject<HTMLInputElement>}
            type="text"
            role="combobox"
            aria-label={`Search ${label}`}
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={point}
            aria-autocomplete="list"
            placeholder="Search"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setActive(markFor(event.target.value));
              isWaiting.current = false;
              search?.onType(event.target.value);
            }}
          />
        </div>
      )}
      {search?.head && found.length > 0 && <p className={styles.listHead}>{search.head}</p>}
      <div
        ref={hasSearch ? undefined : (begin as RefObject<HTMLDivElement>)}
        id={id}
        role="listbox"
        tabIndex={hasSearch ? -1 : 0}
        aria-label={label}
        aria-activedescendant={hasSearch ? undefined : point}
        aria-multiselectable={isMany || undefined}
        className={styles.list}
      >
        {found.map((choice, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the list or the search has the focus
          <div
            key={choice.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={isOn(choice)}
            className={`${styles.choice} ${index === now ? styles.active : ""}`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              setActive(index);
              onPick(choice, onClose);
            }}
          >
            {isMany && <span className={styles.tick}>{isOn(choice) && <Icon name="check" />}</span>}
            <Sign choice={choice} />
            {choice.short && <b>{choice.short}</b>}
            <span>{choice.text}</span>
            {choice.about && <span className={styles.about}>{choice.about}</span>}
            {!isMany && !choice.about && isOn(choice) && (
              <span className={styles.about}>
                <Icon name="check" />
              </span>
            )}
          </div>
        ))}
      </div>
      <p role="status" className={found.length === 0 || search ? styles.nothing : "only-read"}>
        {search ? search.says : found.length === 0 ? "Nothing found." : asked.length > 0 ? `${found.length} found` : ""}
      </p>
      {(foot || (hasHidden && showHidden)) && (
        <div className={styles.foot}>
          {foot?.(onClose, found)}
          {hasHidden && showHidden && <Way onPress={() => setAll(true)}>{showHidden}</Way>}
          {!search && asked.length > 0 && <span className={styles.about}>{`${found.length} of ${there.length}`}</span>}
        </div>
      )}
    </div>
  );
}
