// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own fields, changed where they stand: click or Enter, type, Enter saves, Esc leaves it as it was.
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { isInDoubt, type Saved, useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { readDate, shortDate, useToday } from "../../ui/dates";
import { ChoiceField, NoteField, TextField } from "../../ui/Field";
import type { OnScreen } from "./data";
import styles from "./Family.module.css";
import { changeOf, choicesOf, type FieldChange } from "./field-changes";
import type { Lists } from "./lists";
import type { InfoRow } from "./patient-rows";
import { Value } from "./Value";

type Def = ListRows["PatFieldDefs"];

function useFieldSave(answer: Schemas["FamilyModule"], { screen }: OnScreen) {
  const create = useSave("createPatField");
  const update = useSave("updatePatField");
  const remove = useSave("deletePatField");
  const save = (
    change: Exclude<FieldChange, { kind: "none" | "fault" }>,
  ): Promise<Saved<"createPatField" | "updatePatField" | "deletePatField">> => {
    const screens = [screen];
    if (change.kind === "create") return create.save({ Body: change.body }, { screens });
    const { PatFieldNum } = change;
    const etag = answer.ETags.find((one) => one.Resource === "patfields" && one.Key === PatFieldNum)?.ETag;
    return change.kind === "update"
      ? update.save({ Path: { PatFieldNum }, Body: change.body }, { etag, screens })
      : remove.save({ Path: { PatFieldNum } }, { etag, screens });
  };
  return { save, isSaving: create.isSaving || update.isSaving || remove.isSaving };
}

interface Given {
  answer: Schemas["FamilyModule"];
  lists: Lists;
  onScreen: OnScreen;
}

function FieldRow({ def, shown, answer, lists, onScreen }: Given & { def: Def; shown: string }) {
  const { PatNum } = answer;
  const { FieldName: name, FieldType: type } = def;
  const stored = answer.PatFields?.find((one) => one.FieldName === name);
  const before = stored?.FieldValue ?? "";
  const today = useToday();
  const ask = useAsk();
  const id = useId();
  const { save, isSaving } = useFieldSave(answer, onScreen);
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
    const change = changeOf(def, { PatNum, stored, typed: next }, lists, today);
    if (change.kind === "none") return leave();
    if (change.kind === "fault") return setFault(change.fault);
    if (change.asks && !(await ask({ title: "Hidden value", text: change.asks, yes: "Continue" }))) return;
    const saved = await save(change);
    if (saved.ok) return leave();
    const { error } = saved;
    const { title, text } = troubleOf(error);
    setFault([title, text].filter(Boolean).join(". "));
    // What a colleague has made of it stands beside what one typed.
    if (isInDoubt(error) || (error instanceof ApiError && [404, 409, 412].includes(error.status))) onScreen.reread();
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
          choices={[
            { value: "", text: "None" },
            ...choicesOf(def.PatFieldDefNum, before, lists).map((one) => ({ value: one.Name, text: one.Name })),
          ]}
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

export function PatientFields({ rows, ...given }: Given & { rows: readonly InfoRow[] }) {
  const { lists } = given;
  return (
    <Card title="Patient fields" icon="tasks">
      <ul className={styles.fields}>
        {rows.map(({ key, label, value, look }) => {
          const def = key.startsWith("field ")
            ? lists.find("PatFieldDefs", "PatFieldDefNum", Number(key.slice(6)))
            : undefined;
          return def ? (
            <FieldRow key={key} def={def} shown={value} {...given} />
          ) : (
            // Of a field that the practice has renamed or hidden: there is nothing to change any more.
            <li key={key}>
              <span>{label}</span>
              <Value value={value} look={look} />
            </li>
          );
        })}
      </ul>
      <p className={styles.small}>Enter saves, Esc leaves it as it was.</p>
    </Card>
  );
}
