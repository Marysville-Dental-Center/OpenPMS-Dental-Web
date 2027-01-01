// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of one row of a list of settings. A page says which fields it has; the rest is the same for all: asking before something is lost,
// what is wrong, and Save.
import { type ReactNode, useState } from "react";
import { useUnsaved } from "../../app/panel";
import { Bar } from "../../ui/Bar";
import { CheckField, ChoiceField, Fields, NoteField, SwitchField, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { fromField, toField } from "./colors";
import { ColorCell } from "./EditList";
import styles from "./Setup.module.css";

type NamesOf<Draft, Value> = { [Name in keyof Draft]: Draft[Name] extends Value ? Name : never }[keyof Draft];

export type FieldOf<Draft> = { label: string; hint?: string | undefined; isOff?: boolean; readOnly?: boolean } & (
  | {
      kind: "text";
      name: NamesOf<Draft, string>;
      maxLength?: number;
      letters?: number;
      required?: boolean;
      isNumber?: boolean | "decimal";
      /** So many letters at the start become capital ones while one types them. */
      capitals?: 1 | 2;
      /** What becomes of the text while one types, as the signs of a telephone number. */
      typed?: (text: string) => string;
    }
  | { kind: "note"; name: NamesOf<Draft, string>; rows?: number }
  | {
      kind: "choice";
      name: NamesOf<Draft, string | number | null>;
      choices: readonly { value: string | number; text: string }[];
      /** Takes both columns. */
      isWide?: boolean;
    }
  /** A record of the practice by its number, or none. */
  | { kind: "record"; name: NamesOf<Draft, number | null>; choices: readonly { value: number; text: string }[] }
  | { kind: "switch"; name: NamesOf<Draft, boolean> }
  /** As the API has it; 0 is none, where a row may have none. */
  | { kind: "color"; name: NamesOf<Draft, number>; mayBeNone?: boolean }
  | { kind: "own"; show: (draft: Draft, set: (change: Partial<Draft>) => void) => ReactNode }
);

const none = 0;

export function RecordPanel<Draft extends object>({
  title,
  about,
  first,
  fields,
  faultOf,
  onSave,
  isSaving,
  readOnly: isReadOnly = false,
  buttons,
  children,
  onClose,
}: {
  title: string;
  about?: string | undefined;
  first: Draft;
  /** They may depend on what is chosen in another one. */
  fields: (draft: Draft) => readonly FieldOf<Draft>[];
  faultOf: (draft: Draft) => string | null;
  /** Nothing when it is saved, otherwise what is wrong. `undefined`: somebody said no to a question. */
  onSave: (draft: Draft) => Promise<string | null | undefined>;
  isSaving?: boolean;
  readOnly?: boolean;
  /** At the bottom left. They get whether something isn't saved. */
  buttons?: (isChanged: boolean) => ReactNode;
  children?: ReactNode;
  onClose: () => void;
}) {
  const [start] = useState(first);
  const [draft, setDraft] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const isChanged = JSON.stringify(draft) !== JSON.stringify(start);
  useUnsaved(isChanged);
  const set = (change: Partial<Draft>) => {
    // What comes after an answer of the server doesn't take back what was typed meanwhile.
    setDraft((now) => ({ ...now, ...change }));
    setFault(null);
  };
  const save = async (): Promise<boolean> => {
    const wrong = faultOf(draft);
    setFault(wrong);
    if (wrong) return false;
    const answer = await onSave(draft);
    if (answer === null) {
      onClose();
      return true;
    }
    if (answer) setFault(answer);
    return false;
  };
  const shown = fields(draft).filter(({ isOff }) => !isOff);
  const put = <Name extends keyof Draft>(name: Name, value: unknown) => set({ [name]: value } as Partial<Draft>);
  const isBeside = (field: FieldOf<Draft>) => ["text", "choice", "record"].includes(field.kind);
  const draw = (field: FieldOf<Draft>): ReactNode => {
    const { label, hint } = field;
    const readOnly = isReadOnly || (field.readOnly ?? false);
    if (field.kind === "own") return <div key={label}>{field.show(draft, set)}</div>;
    const key = String(field.name);
    const value = draft[field.name] as unknown;
    if (field.kind === "text")
      return (
        <TextField
          key={key}
          {...{ label, hint, readOnly }}
          value={value as string}
          {...(field.letters && { letters: field.letters })}
          {...(field.isNumber && {
            inputMode: field.isNumber === "decimal" ? ("decimal" as const) : ("numeric" as const),
          })}
          required={field.required}
          maxLength={field.maxLength ?? 255}
          onChange={(next) => {
            const text = field.typed?.(next) ?? next;
            put(field.name, text.length <= (field.capitals ?? 0) ? text.toUpperCase() : text);
          }}
        />
      );
    if (field.kind === "note")
      return (
        <NoteField
          kind={null}
          key={key}
          {...{ label, hint, readOnly }}
          rows={field.rows ?? 4}
          value={value as string}
          onChange={(next) => put(field.name, next)}
        />
      );
    if (field.kind === "choice")
      return (
        <ChoiceField
          key={key}
          {...{ label, hint, readOnly }}
          isWide={field.isWide}
          value={value as string | number | null}
          choices={field.choices}
          onChange={(next) => put(field.name, next)}
        />
      );
    if (field.kind === "record")
      return (
        <ChoiceField
          key={key}
          {...{ label, hint, readOnly }}
          value={(value as number | null) ?? none}
          choices={[{ value: none, text: "None" }, ...field.choices]}
          onChange={(next) => put(field.name, next || null)}
        />
      );
    if (field.kind === "switch")
      return (
        <SwitchField
          key={key}
          {...{ label, hint }}
          checked={value as boolean}
          why={isReadOnly ? "You may look at it only." : readOnly ? "It can't be changed here." : undefined}
          onChange={(next) => put(field.name, next)}
        />
      );
    return (
      <div key={key} className={styles.line}>
        <span>{label}</span>
        <ColorCell
          name={label}
          color={toField(value as number)}
          onChange={(next) => put(field.name, fromField(next))}
        />
        {field.mayBeNone && (
          <CheckField
            label="None"
            checked={value === 0}
            readOnly={readOnly}
            onChange={(isNone) => put(field.name, isNone ? 0 : -1)}
          />
        )}
      </div>
    );
  };
  // Short fields stand beside each other, in the order that the page gives.
  const groups: { isBeside: boolean; fields: FieldOf<Draft>[] }[] = [];
  for (const field of shown) {
    const last = groups.at(-1);
    if (last && last.isBeside === isBeside(field)) last.fields.push(field);
    else groups.push({ isBeside: isBeside(field), fields: [field] });
  }
  return (
    <Panel
      title={title}
      about={about}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      {...(!isReadOnly && { onSave: save })}
      isSaving={isSaving ?? false}
      isUnsaved={isChanged}
      onClose={onClose}
      buttons={buttons?.(isChanged)}
    >
      {groups.map((group) =>
        group.isBeside ? (
          <Fields key={group.fields[0]?.label}>{group.fields.map(draw)}</Fields>
        ) : (
          <div key={group.fields[0]?.label} className={styles.fields}>
            {group.fields.map(draw)}
          </div>
        ),
      )}
      {children}
    </Panel>
  );
}
