// SPDX-License-Identifier: AGPL-3.0-or-later
// A page of the settings that the server keeps for one part of the program, in cards, with the bar that saves what was changed.

import { useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, type ListName, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { type Permission, permissionName, useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField, ChoiceField, SwitchField, TextField } from "../../../ui/Field";
import { PickField, PickManyField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { bothChanged } from "../draft";
import { EditList } from "../EditList";
import look from "../preferences/Preferences.module.css";
import styles from "../Setup.module.css";
import {
  canSet,
  type Entry,
  faultsOf,
  groupsOf,
  isSame,
  read,
  storedOf,
  type Typed,
  typedOf,
  weekdays,
  wordsOf,
} from "./part";

interface Named {
  value: number;
  text: string;
}
const listOf: Partial<Record<Schemas["SystemSettingReferenceKind"], ListName>> = {
  User: "Userods",
  Provider: "Providers",
  Clinic: "Clinics",
  Operatory: "Operatories",
  AppointmentType: "AppointmentTypes",
  Definition: "Defs",
  Carrier: "Carriers",
  EFormDef: "EFormDefs",
  DiseaseDef: "DiseaseDefs",
};

/** The records that the settings of this page can name. Hidden ones keep their name, but aren't offered. */
function useRecords(entries: readonly Entry[]) {
  const names = [...new Set(entries.flatMap(({ ReferenceKind }) => (ReferenceKind && listOf[ReferenceKind]) || []))];
  const { lists, error, refetch } = useLists(...names);
  const hasTasks = entries.some(({ ReferenceKind }) => ReferenceKind === "TaskList");
  const tree = useApi("getTaskListTree", {}, { isOn: hasTasks });
  type Row = Readonly<Record<string, unknown>> & { IsHidden?: boolean };
  const rows = (name: ListName): readonly Row[] => (lists?.[name] ?? []) as unknown as readonly Row[];
  const pick = (name: ListName, key: string, text: (row: Row) => unknown, isAll = false): readonly Named[] =>
    rows(name)
      .filter((row) => isAll || !row.IsHidden)
      .map((row) => ({ value: Number(row[key]), text: String(text(row) ?? "") }));
  const of = ({ ReferenceKind, DefinitionCategory }: Entry, isAll = false): readonly Named[] => {
    switch (ReferenceKind) {
      case "User":
        return pick("Userods", "UserNum", (row) => row.UserName, isAll);
      case "Provider":
        return pick("Providers", "ProvNum", (row) => row.Abbr, isAll);
      case "Clinic":
        return pick("Clinics", "ClinicNum", (row) => row.Abbr, isAll);
      case "Operatory":
        return pick("Operatories", "OperatoryNum", (row) => row.Abbrev || row.OpName, isAll);
      case "AppointmentType":
        return pick("AppointmentTypes", "AppointmentTypeNum", (row) => row.AppointmentTypeName, isAll);
      case "Carrier":
        return pick("Carriers", "CarrierNum", (row) => row.CarrierName, isAll);
      case "EFormDef":
        return pick("EFormDefs", "EFormDefNum", (row) => row.Description, isAll);
      case "DiseaseDef":
        return pick("DiseaseDefs", "DiseaseDefNum", (row) => row.DiseaseName, isAll);
      case "TaskList":
        return (tree.data?.data.Items ?? [])
          .filter(({ IsArchived }) => isAll || !IsArchived)
          .map((one) => ({ value: one.TaskListNum, text: one.Descript }));
      case "Definition":
        return defsOf(lists?.Defs ?? [], DefinitionCategory ?? "", { withHidden: isAll }).map((one) => ({
          value: one.DefNum,
          text: one.ItemName,
        }));
      default:
        return [];
    }
  };
  return {
    isReady: lists !== undefined && (!hasTasks || tree.data !== undefined),
    error: error ?? tree.error,
    refetch: () => {
      refetch();
      if (hasTasks) void tree.refetch();
    },
    of,
    nameOf: (entry: Entry, number: number) =>
      of(entry, true).find(({ value }) => value === number)?.text ?? `#${number}`,
  };
}
type Records = ReturnType<typeof useRecords>;

export function PartSettings({
  Part,
  title,
  where,
  about,
}: {
  Part: Schemas["SystemSettingsPart"];
  title: string;
  /** "Setup > CRM" */
  where: string;
  about?: string;
}) {
  const Query = { Part };
  const catalog = useApi("getSettingsCatalog", { Query }, { old: { types: [] } });
  const values = useApi("getSettingValues", { Query }, { old: { types: ["settings.updated"] } });
  const error = catalog.error ?? values.error;
  const trouble = error ? troubleOf(error) : undefined;
  return (
    <>
      <div>
        <h2>{title}</h2>
        <p className={styles.quiet}>{where}</p>
        {about && <p className={styles.quiet}>{about}</p>}
      </div>
      {catalog.data && values.data ? (
        <Ready
          Part={Part}
          entries={catalog.data.data.Items}
          values={values.data.data.Values}
          etag={values.data.etag}
          onSaved={async () => void (await values.refetch())}
        />
      ) : trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            void catalog.refetch();
            void values.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </>
  );
}

function Ready({
  Part,
  entries,
  values,
  etag,
  onSaved,
}: {
  Part: Schemas["SystemSettingsPart"];
  entries: readonly Entry[];
  values: Readonly<Record<string, unknown>>;
  etag: string | null;
  onSaved: () => Promise<void>;
}) {
  const records = useRecords(entries);
  const { missing } = useRights();
  const { save, isSaving } = useSave("updateSettingValues");
  const tell = useTell();
  const [typed, setTyped] = useState<Readonly<Record<string, Typed>>>({});
  /** As they were when somebody began to type; the values themselves are read anew meanwhile. */
  const [began, setBegan] = useState<typeof values | null>(null);
  const [told, setTold] = useState<Readonly<Record<string, string>>>({});
  const [hasTried, setTried] = useState(false);
  /** What was typed and isn't what is stored. */
  const changed = entries.filter((entry) => {
    const now = typed[entry.Key];
    if (now === undefined) return false;
    const found = read(entry, now);
    return "fault" in found || !isSame(found.value, storedOf(entry, values));
  });
  const faultOf = (entry: Entry): string | undefined => {
    const now = typed[entry.Key];
    const found = now === undefined ? undefined : read(entry, now);
    return told[entry.Key] ?? (hasTried && found && "fault" in found ? found.fault : undefined);
  };
  useUnsaved(changed.length > 0 && !isSaving);
  const store = async () => {
    setTried(true);
    const all = changed.map((entry) => [entry.Key, read(entry, typed[entry.Key] ?? null)] as const);
    if (all.some(([, found]) => "fault" in found)) return;
    const both = changed.filter((entry) => began && !isSame(storedOf(entry, began), storedOf(entry, values)));
    if (both.length > 0) {
      setTold(Object.fromEntries(both.map(({ Key }) => [Key, bothChanged])));
      return setBegan(values);
    }
    // Compared with this version: what others changed beside mine stays.
    const Values = Object.fromEntries(all.map(([key, found]) => [key, "value" in found ? found.value : null]));
    const saved = await save({ Query: { Part }, Body: { Values } }, { etag });
    if (!saved.ok) {
      const errors = saved.error instanceof ApiError ? (saved.error.problem.errors ?? []) : [];
      setTold(faultsOf(errors, Object.keys(Values)));
      tell({ kind: "danger", text: faultText(saved.error) });
      return void onSaved();
    }
    await onSaved();
    setTyped({});
    setBegan(null);
    setTold({});
    setTried(false);
    tell({ kind: "done", text: "Saved." });
  };
  if (!records.isReady)
    return records.error ? <Failed title={troubleOf(records.error).title} onRetry={records.refetch} /> : <Loading />;
  const whyNot = (entry: Entry): string | undefined => {
    if (entry.Kind === "Derived") return `It is set in ${entry.DerivedFrom ?? "the practice's setup"}.`;
    if (!canSet(entry)) return "It can't be changed here yet.";
    const needs = entry.Permission as Permission | null | undefined;
    const blocked = needs ? missing(needs) : {};
    return blocked.needs || blocked.why ? `You need the permission "${permissionName(needs ?? "")}".` : undefined;
  };
  const settable = entries.filter(canSet);
  // Said once, where it is the same for all of them.
  const [first] = settable;
  const isLocked = first !== undefined && settable.every((entry) => whyNot(entry) !== undefined);
  return (
    <>
      {isLocked && <p className={styles.quiet}>You may look at it only.</p>}
      <div className={look.groups}>
        {groupsOf(entries).map((group) => (
          <Card key={group.title} title={group.title} level={3}>
            <div>
              {group.entries.map((entry) => {
                const stored = storedOf(entry, values);
                return (
                  <One
                    key={entry.Key}
                    entry={entry}
                    typed={typed[entry.Key] ?? typedOf(entry, stored)}
                    was={changed.includes(entry) ? wordsOf(entry, stored, records.nameOf) : undefined}
                    words={wordsOf(entry, stored, records.nameOf)}
                    why={whyNot(entry)}
                    isSaid={isLocked && canSet(entry)}
                    fault={faultOf(entry)}
                    records={records}
                    onChange={(next) => {
                      setTyped({ ...typed, [entry.Key]: next });
                      setBegan(began ?? values);
                      const { [entry.Key]: _, ...others } = told;
                      setTold(others);
                    }}
                  />
                );
              })}
            </div>
          </Card>
        ))}
      </div>
      {changed.length > 0 && (
        <section aria-label="What you changed" className={look.bar}>
          <strong role="status">{`${changed.length} changed`}</strong>
          <Button kind="primary" busy={isSaving} onPress={() => void store()}>
            Save
          </Button>
          <Button
            onPress={() => {
              setTyped({});
              setBegan(null);
              setTold({});
              setTried(false);
            }}
          >
            Discard
          </Button>
        </section>
      )}
    </>
  );
}

interface OneProps {
  entry: Entry;
  typed: Typed;
  /** What is stored, in words, when it was changed. */
  was: string | undefined;
  words: string;
  why: string | undefined;
  /** That stands over the page already. */
  isSaid: boolean;
  fault: string | undefined;
  records: Records;
  onChange: (typed: Typed) => void;
}

function One(props: OneProps) {
  const { entry, was, why, isSaid } = props;
  const isBlock = ["TextList", "Weekdays", "ReferenceList"].includes(entry.Type) && !why;
  const hint =
    [isSaid ? "" : why, entry.Description, was === undefined ? "" : `Was: ${was}`].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className={`${look.setting} ${was === undefined ? "" : look.changed} ${isBlock ? look.block : ""}`}>
      <Control {...props} hint={hint} />
    </div>
  );
}

function Control({
  entry,
  typed,
  words,
  why,
  fault,
  records,
  hint,
  onChange,
}: OneProps & { hint: string | undefined }) {
  const { Label, Type, Unit, Choices, IsNullable } = entry;
  const label = Unit ? `${Label} (${Unit})` : Label;
  const shared = { label, hint, fault };
  if (why && Type !== "Boolean")
    return (
      <TextField
        {...shared}
        letters={Math.min(28, Math.max(8, words.length + 2))}
        value={words}
        readOnly
        onChange={() => {}}
      />
    );
  switch (Type) {
    case "Boolean":
      return <SwitchField label={label} hint={hint} why={why} checked={typed === true} onChange={onChange} />;
    case "Choice":
      return (
        <ChoiceField
          {...shared}
          value={typeof typed === "string" ? typed : null}
          choices={[
            ...(IsNullable ? [{ value: "", text: "None" }] : []),
            ...(Choices ?? []).map(({ Value, Label: text }) => ({ value: Value, text })),
          ]}
          onChange={(next) => onChange(next || null)}
        />
      );
    case "Weekdays": {
      const chosen = (typed ?? []) as readonly string[];
      return (
        <fieldset className={look.fields}>
          <legend>{label}</legend>
          {weekdays.map((day) => (
            <CheckField
              key={day}
              label={day}
              checked={chosen.includes(day)}
              onChange={(is) => onChange(weekdays.filter((one) => (one === day ? is : chosen.includes(one))))}
            />
          ))}
          {hint && <p className={look.hint}>{hint}</p>}
        </fieldset>
      );
    }
    case "TextList":
      return (
        <Texts label={label} hint={hint} fault={fault} all={(typed ?? []) as readonly string[]} onChange={onChange} />
      );
    case "Reference":
      return (
        <PickField
          {...shared}
          value={typeof typed === "number" ? typed : null}
          canBeNone={IsNullable ?? false}
          none="None"
          choices={withNow(records, entry, typed === null ? [] : [Number(typed)])}
          onChange={onChange}
        />
      );
    case "ReferenceList": {
      const chosen = (typed ?? []) as readonly number[];
      return (
        <PickManyField
          {...shared}
          things="chosen"
          none="None"
          values={new Set(chosen)}
          choices={withNow(records, entry, chosen)}
          onChange={(next) => onChange([...next])}
        />
      );
    }
    default:
      return (
        <TextField
          {...shared}
          letters={Type === "Text" ? 28 : 9}
          {...(Type === "Integer" && { inputMode: "numeric" as const })}
          value={String(typed ?? "")}
          onChange={onChange}
        />
      );
  }
}

/** One that is hidden now stays where it is chosen. */
function withNow(records: Records, entry: Entry, chosen: readonly number[]): readonly Named[] {
  const offered = records.of(entry);
  const gone = chosen.filter((one) => !offered.some(({ value }) => value === one));
  return [...offered, ...gone.map((value) => ({ value, text: records.nameOf(entry, value) }))];
}

/** Words in an order of their own: typed in their lines, and dragged. */
function Texts({
  label,
  hint,
  fault,
  all,
  onChange,
}: {
  label: string;
  hint: string | undefined;
  fault: string | undefined;
  all: readonly string[];
  onChange: (all: readonly string[]) => void;
}) {
  const [next, setNext] = useState("");
  const add = () => {
    if (next.trim()) onChange([...all, next.trim()]);
    setNext("");
  };
  return (
    <div>
      <h3>{label}</h3>
      {hint && <p className={look.hint}>{hint}</p>}
      <EditList
        label={label}
        rows={all.map((text, at) => ({ text, at }))}
        rowKey={({ at }) => at}
        nameOf={({ text }) => text}
        columns={[
          {
            id: "text",
            head: "Words",
            kind: "text",
            text: ({ text }) => text,
            onSave: async ({ at }, text) => {
              if (!text.trim()) return "It can't be blank.";
              onChange(all.with(at, text.trim()));
              return null;
            },
          },
        ]}
        onOrder={(keys) => onChange(keys.map((key) => all[key] ?? ""))}
        menu={({ at }) => [{ text: "Remove", isDanger: true, onSelect: () => onChange(all.toSpliced(at, 1)) }]}
      />
      {fault && (
        <p role="alert" className={look.fault}>
          {fault}
        </p>
      )}
      <div className={styles.line}>
        <TextField
          label={`Add to ${label}`}
          labelHidden
          placeholder="Another one"
          letters={22}
          value={next}
          onChange={setNext}
          onKeyDown={(event) => event.key === "Enter" && add()}
        />
        <Button icon="add" onPress={add}>
          Add
        </Button>
      </div>
    </div>
  );
}
