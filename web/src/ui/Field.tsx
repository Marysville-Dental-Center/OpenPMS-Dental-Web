// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  type CSSProperties,
  type HTMLAttributes,
  isValidElement,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  use,
  useId,
  useRef,
} from "react";
import styles from "./Field.module.css";
import { NoteHelp, type NoteKind } from "./noteHelp";

export interface FieldProps {
  label: string;
  /** What is wrong with the value, and what would be right. */
  fault?: string | null | undefined;
  /** What one should know before typing. */
  hint?: string | undefined;
  required?: boolean | undefined;
  /** For a field whose label would only repeat what stands beside it. It is still read out. */
  labelHidden?: boolean | undefined;
  /** In `Fields`, as wide as both columns. */
  isWide?: boolean | undefined;
}

/** What ties a control to its label, its hint and its fault, for those who hear the page. */
interface Ties {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
  "aria-required": true | undefined;
}

/** Label, control, hint and fault of any field. The fields below use it; a new kind of field uses it as well. */
export function Field({
  label,
  fault,
  hint,
  required,
  labelHidden,
  isWide,
  children,
}: FieldProps & { children: (ties: Ties) => ReactNode }) {
  const id = useId();
  const told = [fault && `${id}-fault`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return (
    <div className={`${styles.field} ${isWide ? styles.wide : ""}`}>
      <label htmlFor={id} className={labelHidden ? "only-read" : styles.label}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <div className={styles.control}>
        {children({
          id,
          "aria-describedby": told || undefined,
          "aria-invalid": fault ? true : undefined,
          "aria-required": required || undefined,
        })}
        {hint && (
          <p id={`${id}-hint`} className={styles.hint}>
            {hint}
          </p>
        )}
        {fault && (
          <p id={`${id}-fault`} className={styles.fault}>
            {fault}
          </p>
        )}
      </div>
    </div>
  );
}

/** Fields in two columns where there is room, each with its label above it. */
export function Fields({
  children,
  columns = 2,
}: {
  children: ReactNode;
  /** Four where there is much room: many short fields on a page. */
  columns?: 2 | 4;
}) {
  return <div className={`${styles.fields} ${columns === 4 ? styles.four : ""}`}>{children}</div>;
}

export interface TextFieldProps extends FieldProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** As many letters wide as this. Without it, as wide as there is room. */
  letters?: number;
  align?: "right";
  maxLength?: number;
  readOnly?: boolean;
  placeholder?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  type?: "text" | "password" | "search";
  ref?: Ref<HTMLInputElement>;
  /** Stands behind the text, inside the line: the button of a calendar (`iconOnly`), or a word as a button (`kind="link"`): "View". */
  after?: ReactNode;
}

const isWord = (after: ReactNode): boolean => isValidElement<{ iconOnly?: boolean }>(after) && !after.props.iconOnly;

export function TextField(props: TextFieldProps) {
  const {
    value,
    onChange,
    onBlur,
    onKeyDown,
    letters,
    align,
    maxLength,
    readOnly,
    inputMode,
    type = "text",
    ref,
    after,
  } = props;
  return (
    <Field {...props}>
      {(ties) => (
        <span className={styles.line}>
          <input
            {...ties}
            ref={ref}
            type={type}
            className={`${styles.input} ${align === "right" ? styles.right : ""}`}
            style={letters ? ({ "--letters": letters } as CSSProperties) : undefined}
            value={value}
            maxLength={maxLength}
            readOnly={readOnly}
            placeholder={props.placeholder}
            inputMode={inputMode}
            // The browser must not remember what is typed about patients, nor send it to a spelling service.
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
          {after && <span className={`${styles.after} ${isWord(after) ? styles.word : ""}`}>{after}</span>}
        </span>
      )}
    </Field>
  );
}

export interface NoteFieldProps extends FieldProps {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  readOnly?: boolean;
  /** What the note is about: which Quick Paste Notes come first. `null` where it is none: an address, a command, a list for a program. */
  kind?: NoteKind | null;
}

/** Text of several lines. */
export function NoteField(props: NoteFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const Help = use(NoteHelp);
  return (
    <Field isWide {...props}>
      {(ties) => (
        <div className={`${styles.area} ${props.labelHidden ? styles.within : ""}`}>
          <textarea
            {...ties}
            ref={field}
            className={`${styles.input} ${styles.note}`}
            rows={props.rows ?? 4}
            value={props.value}
            readOnly={props.readOnly}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => props.onChange(event.target.value)}
          />
          {Help && !props.readOnly && props.kind !== null && (
            <span className={styles.help}>
              <Help field={field} kind={props.kind} />
            </span>
          )}
        </div>
      )}
    </Field>
  );
}

export interface ChoiceFieldProps<T extends string | number> extends FieldProps {
  value: T | null;
  onChange: (value: T) => void;
  choices: readonly { value: T; text: string }[];
  /** What stands there while nothing is chosen. */
  none?: string;
  readOnly?: boolean;
  ref?: Ref<HTMLSelectElement>;
}

/** One of a list. The browser's own, which every keyboard, tablet and screen reader knows. */
export function ChoiceField<T extends string | number>(props: ChoiceFieldProps<T>) {
  const { value, onChange, choices, none = "", readOnly } = props;
  const at = choices.findIndex((choice) => choice.value === value);
  return (
    <Field {...props}>
      {(ties) => (
        <select
          {...ties}
          ref={props.ref}
          className={`${styles.input} ${styles.select}`}
          disabled={readOnly}
          value={at}
          onChange={(event) => {
            const choice = choices[Number(event.target.value)];
            if (choice) onChange(choice.value);
          }}
        >
          {at < 0 && <option value={-1}>{none}</option>}
          {choices.map((choice, index) => (
            <option key={choice.value} value={index}>
              {choice.text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function CheckField({
  label,
  labelHidden,
  checked,
  onChange,
  readOnly,
}: {
  label: string;
  /** Where what stands beside it says it already. It is still read out. */
  labelHidden?: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
  readOnly?: boolean;
}) {
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        checked={checked}
        disabled={readOnly}
        onChange={(event) => onChange(event.target.checked)}
      />
      {labelHidden ? <span className="only-read">{label}</span> : label}
    </label>
  );
}

/** One of a few that all stand there, each with its circle: what happens to an appointment that is broken. */
export function RadioField<T extends string | number>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T | null;
  /** `why` it can't be chosen now. */
  choices: readonly { value: T; text: string; why?: string | undefined }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.radios}>
      <legend>{label}</legend>
      {choices.map((one) => (
        <label key={one.value} className={styles.check}>
          <input
            type="radio"
            name={name}
            checked={one.value === value}
            disabled={one.why !== undefined}
            onChange={() => onChange(one.value)}
          />
          <span>
            {one.text}
            {one.why && <span className={styles.hint}>{one.why}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** On or off, and it counts at once: a setting. What is saved with a form is a CheckField. */
export function SwitchField({
  label,
  hint,
  checked,
  onChange,
  why,
}: {
  label: string;
  /** What it does, below the name. */
  hint?: string | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Why it can't be changed. It stands there instead of the hint. */
  why?: string | undefined;
}) {
  const id = useId();
  return (
    <label className={styles.switch}>
      <span>
        {label}
        {(why ?? hint) && (
          <span id={id} className={styles.hint}>
            {why ?? hint}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-describedby={(why ?? hint) ? id : undefined}
        aria-disabled={why ? true : undefined}
        checked={checked}
        onChange={(event) => !why && onChange(event.target.checked)}
      />
    </label>
  );
}
