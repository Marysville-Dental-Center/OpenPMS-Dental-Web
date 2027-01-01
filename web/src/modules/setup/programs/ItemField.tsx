// SPDX-License-Identifier: AGPL-3.0-or-later
// One setting of a program link, as a field.
import { useState } from "react";
import { defsOf, type Lists, prefOf } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { TimeField } from "../../../ui/TimeField";
import { ifRead } from "../../../ui/wrong";
import { minutesOf } from "../preferences/rows";
import { keyOf, secretState, withValue } from "./link";
import styles from "./Programs.module.css";
import { get, type Item, type Now } from "./windows";

export type Practice = Lists<"Defs" | "Prefs" | "UserGroups">;

const secretWords = {
  set: "One is saved. Leave it blank to keep it.",
  practice: "Not set. This clinic uses the practice's.",
  none: "Not set.",
  cleared: "It is taken away when you save.",
};

export function ItemField({
  item,
  now,
  practice,
  readOnly,
  mayKeys,
  credential,
  onChange,
}: {
  item: Item;
  now: Now;
  practice: Practice;
  readOnly: boolean;
  /** Passwords and keys need a permission of their own. */
  mayKeys: boolean;
  /** Whether the server has one, where it keeps it itself. Nothing while that isn't known. */
  credential: (name: string) => boolean | undefined;
  onChange: (draft: Now["draft"]) => void;
}) {
  const { whole, draft, clinic } = now;
  const ask = useAsk();
  const at = item.byClinic ? clinic : 0;
  const here: Now = { ...now, clinic: at };
  const value = get(here, item.name);
  const why = readOnly ? "You may look at it only." : undefined;
  const put = (next: string) => onChange(withValue(whole, draft, at, item.name, next));
  const common = { label: item.text, hint: item.hint, readOnly };
  switch (item.is) {
    case "words":
      return <p>{item.text}</p>;
    case "text":
      return item.lines ? (
        <NoteField kind={null} {...common} rows={item.lines} value={value} onChange={put} />
      ) : (
        <TextField {...common} value={value} onChange={put} />
      );
    case "number":
      return (
        <TextField
          {...common}
          inputMode={item.decimals ? "decimal" : "numeric"}
          letters={8}
          value={value}
          onChange={(typed) => put(typed.replace(item.decimals ? /[^\d.]/g : /\D/g, ""))}
        />
      );
    case "switch":
      return (
        <SwitchField
          label={item.text}
          hint={item.hint}
          why={why}
          checked={["1", "true", "True"].includes(value)}
          onChange={(isOn) => put(isOn ? "1" : "0")}
        />
      );
    case "choice":
      return (
        <ChoiceField
          {...common}
          none={value || "Choose one"}
          value={item.choices.some(([one]) => one === value) ? value : null}
          choices={item.choices.map(([one, text]) => ({ value: one, text }))}
          onChange={async (next) => {
            if (item.ask && !(await ask({ title: item.text, text: item.ask, yes: "Continue", isCareful: true })))
              return;
            put(next);
          }}
        />
      );
    case "marks": {
      const marked = value.split(",").filter(Boolean);
      return (
        <fieldset className={styles.marks}>
          <legend>{item.text}</legend>
          {item.choices.map(([one, text]) => (
            <CheckField
              key={one}
              label={text}
              readOnly={readOnly}
              checked={marked.includes(one)}
              onChange={(isOn) =>
                put(
                  item.choices
                    .map(([other]) => other)
                    .filter((other) => (other === one ? isOn : marked.includes(other)))
                    .join(","),
                )
              }
            />
          ))}
        </fieldset>
      );
    }
    case "def":
      return (
        <ChoiceField
          {...common}
          value={Number(value) || 0}
          none="No longer in the list"
          choices={[
            { value: 0, text: "None" },
            ...defsOf(practice.Defs, item.category)
              .filter(({ ItemValue }) => !item.like || ItemValue.includes(item.like))
              .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
          ]}
          onChange={(next) => put(String(next))}
        />
      );
    case "userGroup":
      return (
        <ChoiceField
          {...common}
          value={Number(value) || null}
          none="Choose one"
          choices={practice.UserGroups.map(({ UserGroupNum, Description }) => ({
            value: UserGroupNum,
            text: Description,
          }))}
          onChange={(next) => put(String(next))}
        />
      );
    case "secret": {
      const key = keyOf(at, item.name);
      const state = secretState(whole, draft, at, item.name);
      return (
        <Secret
          label={item.text}
          hint={mayKeys ? secretWords[state] : "Changing it needs Manage High Security Program Properties."}
          value={draft.secrets[key]}
          readOnly={readOnly || !mayKeys}
          canClear={state === "set"}
          onChange={(next) => {
            const { [key]: _, ...others } = draft.secrets;
            onChange({ ...draft, secrets: next === undefined ? others : { ...others, [key]: next } });
          }}
        />
      );
    }
    case "credential": {
      const key = keyOf(at, item.name);
      const isSet = credential(key);
      return (
        <Secret
          label={item.text}
          hint={
            !mayKeys
              ? "Changing it needs Manage High Security Program Properties."
              : isSet === undefined
                ? "The server hasn't said whether one is saved."
                : secretWords[draft.credentials[key] === "" ? "cleared" : isSet ? "set" : at > 0 ? "practice" : "none"]
          }
          value={draft.credentials[key]}
          readOnly={readOnly || !mayKeys}
          canClear={isSet === true}
          onChange={(next) => {
            const { [key]: _, ...others } = draft.credentials;
            onChange({ ...draft, credentials: next === undefined ? others : { ...others, [key]: next } });
          }}
        />
      );
    }
    case "pref": {
      const stored = prefOf(practice.Prefs, item.name);
      const putPref = (next: string) => onChange({ ...draft, prefs: { ...draft.prefs, [item.name]: next } });
      if (item.as === "time")
        return (
          <TimeField
            label={item.text}
            hint={item.hint}
            readOnly={readOnly}
            value={minutesOf(draft.prefs[item.name] ?? stored)}
            onChange={ifRead((minutes) => putPref(minutes === null ? "" : clock(minutes)))}
          />
        );
      const typed = draft.prefs[item.name] ?? stored;
      if (item.as === "every") return <Every {...common} value={typed || "1 Days"} onChange={putPref} />;
      if (item.as === "billingType")
        return (
          <ChoiceField
            {...common}
            value={Number(typed) || null}
            none="Choose one"
            choices={defsOf(practice.Defs, "BillingTypes")
              .filter(({ ItemValue }) => ItemValue.toLowerCase() !== "c")
              .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
            onChange={(next) => putPref(String(next))}
          />
        );
      return <TextField {...common} value={typed} onChange={putPref} />;
    }
  }
}

const clock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** It never shows what is saved, only whether something is. */
function Secret({
  label,
  hint,
  value,
  readOnly,
  canClear,
  onChange,
}: {
  label: string;
  hint: string;
  value: string | undefined;
  readOnly: boolean;
  canClear: boolean;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <TextField
      label={label}
      hint={hint}
      type="password"
      readOnly={readOnly}
      value={value ?? ""}
      onChange={(next) => onChange(next || undefined)}
      {...(canClear &&
        !readOnly && {
          after: (
            <Button kind="link" onPress={() => onChange(value === "" ? undefined : "")}>
              {value === "" ? "Keep it" : "Clear"}
            </Button>
          ),
        })}
    />
  );
}

const most = { Days: 30, Hours: 24, Minutes: 60 } as const;
type Unit = keyof typeof most;
function Every({
  label,
  value,
  readOnly,
  onChange,
}: {
  label: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const [count = "1", word = "Days"] = value.split(" ");
  const unit: Unit = word in most ? (word as Unit) : "Days";
  const [typed, setTyped] = useState(count);
  const put = (next: string, of: Unit) => {
    const number = Math.min(most[of], Math.max(1, Number(next) || 1));
    onChange(`${number} ${of}`);
    return String(number);
  };
  return (
    <div className={styles.pair}>
      <TextField
        label={label}
        hint={`1 to ${most[unit]}`}
        inputMode="numeric"
        readOnly={readOnly}
        value={typed}
        onChange={(next) => {
          const digits = next.replace(/\D/g, "");
          setTyped(digits && put(digits, unit));
        }}
      />
      <ChoiceField
        label="Unit"
        readOnly={readOnly}
        value={unit}
        choices={(Object.keys(most) as Unit[]).map((one) => ({ value: one, text: one }))}
        onChange={(next) => setTyped(put(typed, next))}
      />
    </div>
  );
}
