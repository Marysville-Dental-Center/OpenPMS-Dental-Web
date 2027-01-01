// SPDX-License-Identifier: AGPL-3.0-or-later
// A value that is changed where it stands: click or Enter, type, Enter saves, Esc leaves it as it was. How it is saved is the page's matter.
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { readDate, shortDate, useToday } from "../../ui/dates";
import { ChoiceField, NoteField, TextField } from "../../ui/Field";
import { useUnsaved } from "../panel";
import type { Kind } from "./changes";
import styles from "./InPlace.module.css";

export interface InPlaceProps {
  name: string;
  /** Text, where it isn't said. */
  type?: Kind;
  /** As it is stored. */
  before: string;
  /** As one reads it, where that is something else. */
  shown?: string;
  /** What a pick list has, with the value of before. */
  choices?: readonly string[];
  isSaving: boolean;
  onSend: (typed: string) => Promise<{ done: true } | { done: false; fault?: string }>;
}

/** A line of `<InPlaceList>`. */
export function InPlace({ name, type = "Text", before, shown = before, choices = [], isSaving, onSend }: InPlaceProps) {
  const today = useToday();
  const id = useId();
  /** Null while it is only shown. */
  const [typed, setTyped] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const isOpen = typed !== null;
  useUnsaved(isOpen && typed !== before);

  // Where one types, and back to the value afterwards.
  const line = useRef<HTMLLIElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen === wasOpen.current) return;
    wasOpen.current = isOpen;
    line.current?.querySelector<HTMLElement>(isOpen ? "input, select, textarea" : "button")?.focus();
  }, [isOpen]);

  const leave = () => {
    setTyped(null);
    setFault(null);
  };
  const send = async (next: string) => {
    if (isSaving) return;
    const sent = await onSend(next);
    if (sent.done) leave();
    else if (sent.fault !== undefined) setFault(sent.fault);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isOpen || event.defaultPrevented) return;
    const isInNote = event.target instanceof HTMLTextAreaElement && !event.ctrlKey;
    const isOnButton = event.target instanceof HTMLButtonElement;
    if (event.key === "Enter" && !isInNote && !isOnButton) {
      event.preventDefault();
      void send(typed);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      leave();
    }
  };

  if (type === "Checkbox")
    return (
      <li ref={line}>
        <span id={id}>{name}</span>
        <span className={styles.control}>
          <input
            type="checkbox"
            aria-labelledby={id}
            aria-describedby={fault ? `${id}-fault` : undefined}
            checked={before === "1"}
            disabled={isSaving}
            onChange={(event) => void send(event.target.checked ? "1" : "")}
          />
          {fault && (
            <span id={`${id}-fault`} role="alert" className={styles.fault}>
              {fault}
            </span>
          )}
        </span>
      </li>
    );

  const shared = { label: name, labelHidden: true, fault } as const;
  const change = (next: string) => {
    setTyped(next);
    setFault(null);
  };
  const control = () => {
    if (type === "PickList")
      return (
        <ChoiceField
          {...shared}
          value={typed}
          onChange={change}
          choices={[{ value: "", text: "None" }, ...choices.map((one) => ({ value: one, text: one }))]}
          none={typed ?? ""}
        />
      );
    if (type === "Date")
      return (
        <DateField
          {...shared}
          value={readDate(typed ?? "", today).value}
          // What is no date yet stays as it is, so that Enter says so.
          onChange={(day, wrong) => change(wrong === null ? shortDate(day) : "?")}
        />
      );
    if (before.includes("\n"))
      return <NoteField {...shared} value={typed ?? ""} onChange={change} rows={before.split("\n").length + 1} />;
    return <TextField {...shared} value={typed ?? ""} onChange={change} />;
  };
  return (
    <li ref={line} onKeyDown={onKeyDown}>
      <span>{name}</span>
      {isOpen ? (
        <div className={styles.open}>
          {control()}
          <Button kind="subtle" icon="check" iconOnly busy={isSaving} onPress={() => void send(typed)}>
            {`Save ${name}`}
          </Button>
          <Button kind="subtle" icon="close" iconOnly onPress={leave}>
            {`Leave ${name} as it was`}
          </Button>
          {fault && shown && <p className={styles.quiet}>{`Stored now: ${shown}`}</p>}
        </div>
      ) : (
        <span>
          <button type="button" className={styles.change} onClick={() => setTyped(before)}>
            <span className="only-read">{`Change ${name}: `}</span>
            {shown || "Add"}
          </button>
        </span>
      )}
    </li>
  );
}

/** One that is only read, among the others. */
export const ReadOnly = ({ name, children }: { name: string; children: ReactNode }) => (
  <li>
    <span>{name}</span>
    <span className={styles.value}>{children}</span>
  </li>
);

/** `hasHint`: one of them can be changed, so that the keys are said. */
export const InPlaceList = ({ hasHint, children }: { hasHint: boolean; children: ReactNode }) => (
  <>
    <ul className={styles.fields}>{children}</ul>
    {hasHint && <p className={styles.small}>Enter saves, Esc leaves it as it was.</p>}
  </>
);
