// SPDX-License-Identifier: AGPL-3.0-or-later
// Card Processors: all of them with their state, and the settings of one. Each is also in Program Links.

import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, isPrefOn, type Lists, useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, SwitchField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Loading, Locked } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { bothChanged } from "../draft";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import look from "../preferences/Preferences.module.css";
import styles from "../Setup.module.css";
import { PaySimpleAccount } from "./PaySimple";
import {
  changesOf,
  conflictOf,
  type Draft,
  type Field,
  faultIn,
  keyOf,
  type Processor,
  processors,
  storedOf,
  type Whole,
  writtenTo,
} from "./processors";
import { Terminals } from "./Terminals";

type Given = Lists<"Programs" | "Clinics" | "Prefs" | "Defs" | "PatFieldDefs">;
type Program = Given["Programs"][number];

export function Cards() {
  const { lists, error, refetch } = useLists("Programs", "Clinics", "Prefs", "Defs", "PatFieldDefs");
  const { missing, isKnown } = useRights();
  const [address, setAddress] = useAddress();
  const allowed = missing("Setup");
  if (isKnown && (allowed.needs || allowed.why)) return <Locked {...allowed} />;
  const rows = processors.flatMap((processor) => {
    const program = lists?.Programs.find(({ ProgName }) => ProgName === processor.id);
    return program ? [{ processor, program }] : [];
  });
  const now = rows.find(({ program }) => String(program.ProgramNum) === address.link) ?? rows.find(isOn) ?? rows[0];
  return (
    <>
      <ListPage
        title="Card Processors"
        where="Setup"
        about="Each one is in Program Links too."
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
      >
        <EditList
          label="Card processors"
          rows={rows}
          rowKey={({ program }) => program.ProgramNum}
          nameOf={({ processor }) => processor.title}
          now={now?.program.ProgramNum}
          onOpen={({ program }) => setAddress({ link: String(program.ProgramNum) })}
          columns={[
            { id: "name", head: "Processor", width: "14rem", kind: "show", show: ({ processor }) => processor.title },
            {
              id: "state",
              head: "Status",
              width: "6rem",
              kind: "show",
              show: (row) => (isOn(row) ? <Mark kind="good">On</Mark> : "Off"),
            },
            { id: "about", head: "About", kind: "show", isExtra: true, show: ({ processor }) => processor.about },
          ]}
        />
        {lists && rows.length === 0 && <p className={styles.quiet}>There are none.</p>}
      </ListPage>
      {lists && now && (
        <One
          key={now.program.ProgramNum}
          {...now}
          lists={lists}
          enabled={rows.filter(isOn).map(({ processor }) => processor.id)}
        />
      )}
    </>
  );
}
const isOn = ({ program }: { program: Program }) => program.Enabled;

function One({
  processor,
  program,
  lists,
  enabled,
}: {
  processor: Processor;
  program: Program;
  lists: Given;
  enabled: readonly string[];
}) {
  const inputs = { Path: { ProgramNum: program.ProgramNum } };
  const { data, error, refetch } = useApi("getProgramWhole", inputs, { old: { types: ["program.*"] } });
  if (data)
    return (
      <Settings
        {...{ processor, program, lists, enabled }}
        whole={data.data}
        etag={data.etag}
        onSaved={async () => void (await refetch())}
      />
    );
  return error ? <p role="alert">{faultText(error)}</p> : <Loading />;
}

function Settings({
  processor,
  program,
  lists,
  enabled,
  whole,
  etag,
  onSaved,
}: {
  processor: Processor;
  program: Program;
  lists: Given;
  enabled: readonly string[];
  whole: Whole;
  etag: string | null;
  onSaved: () => Promise<void>;
}) {
  const { missing } = useRights();
  const { save, isSaving } = useSave("saveProgramLink");
  const test = useSave("testSystemProgramLink");
  const again = useListsAgain();
  const ask = useAsk();
  const hasClinics = !isPrefOn(lists.Prefs, "EasyNoClinics");
  const own = useClinics(lists);
  const ofAll =
    hasClinics && own?.isRestricted
      ? "It is for all clinics. Only users without clinic restrictions can change it."
      : undefined;
  // The practice's own settings are for those who aren't limited to some clinics.
  const clinics = [
    ...(hasClinics && own?.isRestricted ? [] : [{ clinic: 0, name: hasClinics ? "Practice" : "" }]),
    ...(hasClinics && own ? own.shown.map(({ ClinicNum, Abbr }) => ({ clinic: ClinicNum, name: Abbr })) : []),
  ];
  const [chosenClinic, setClinic] = useState<number | null>(null);
  const clinic = chosenClinic ?? clinics[0]?.clinic ?? 0;
  const [draft, setDraft] = useState<Draft>({});
  const [isEnabled, setEnabled] = useState<boolean | null>(null);
  /** As it was when somebody began to type; the settings themselves are read anew meanwhile. */
  const [began, setBegan] = useState<{ whole: Whole; etag: string | null; Enabled: boolean } | null>(null);
  const now = { whole, etag, Enabled: program.Enabled };
  const [said, setSaid] = useState<{ kind: "done" | "danger"; text: string } | null>(null);
  const isNowOn = isEnabled ?? program.Enabled;
  const { Properties, Secrets } = changesOf(whole, processor, draft);
  const count = Properties.length + Secrets.length + (isNowOn === program.Enabled ? 0 : 1);
  useUnsaved(count > 0);
  const secrets = missing("ManageHighSecurityProgProperties");
  const fields = processor.fields.filter(({ isWithClinics }) => hasClinics || !isWithClinics);
  /** Why somebody can't change it. */
  const whyNot = ({ kind, isLikeKey, isOfPractice, isForAnybody }: Field): string | undefined =>
    (kind === "secret" || isLikeKey) && secrets.needs
      ? "You need the permission to manage high security program properties."
      : isOfPractice && !isForAnybody
        ? ofAll
        : undefined;
  const put = (field: Field, value: string | null) => {
    const { [keyOf(field, clinic)]: _, ...others } = draft;
    setDraft(value === null ? others : { ...others, [keyOf(field, clinic)]: value });
    setBegan(began ?? now);
    setSaid(null);
  };
  const discard = () => {
    setDraft({});
    setBegan(null);
    setEnabled(null);
    setSaid(null);
  };
  /** Only one processor takes payments on the web for a clinic: the others that would be turned off, or nothing when somebody says no. */
  const othersOnline = async (): Promise<{ ProgramNum: number; ClinicNum: number }[] | null> => {
    const turned = Properties.filter(({ PropertyDesc, Value }) => PropertyDesc === processor.online && Value === "1");
    if (turned.length === 0) return [];
    const found: { ProgramNum: number; ClinicNum: number; title: string }[] = [];
    try {
      for (const other of processors) {
        const its = lists.Programs.find(({ ProgName }) => ProgName === other.id);
        if (other.id === processor.id || !other.online || !its) continue;
        const { data } = await read("getProgramWhole", { Path: { ProgramNum: its.ProgramNum } });
        for (const { ClinicNum } of turned)
          if (
            data.Properties?.some(
              (one) => one.PropertyDesc === other.online && one.ClinicNum === ClinicNum && one.Value === "1",
            )
          )
            found.push({ ProgramNum: its.ProgramNum, ClinicNum, title: other.title });
      }
    } catch (error) {
      setSaid({ kind: "danger", text: faultText(error) });
      return null;
    }
    const names = [...new Set(found.map(({ title }) => title))].join(", ");
    const text = `Online payments are enabled for ${names}, and only one processor can take them. They are turned off there.`;
    const isSure =
      found.length === 0 ||
      (await ask({ title: "Take online payments here?", text, yes: "Take them here", isCareful: true }));
    return isSure ? found.map(({ ProgramNum, ClinicNum }) => ({ ProgramNum, ClinicNum })) : null;
  };
  const store = async () => {
    const looked = clinics.filter(
      (one) =>
        one.clinic === clinic || Object.keys(draft).some((key) => key.startsWith(`${one.clinic}|`)) || one.clinic === 0,
    );
    const fault =
      (isNowOn && !program.Enabled ? conflictOf(processor.id, enabled) : null) ??
      faultIn(whole, processor, draft, isNowOn, hasClinics ? looked : clinics);
    if (fault) return setSaid({ kind: "danger", text: fault });
    // What is saved of a key nobody is told, so of these only that something changed is known.
    const isBoth =
      began !== null &&
      ((isEnabled !== null && began.Enabled !== program.Enabled) ||
        (Secrets.length > 0 && began.etag !== etag) ||
        processor.fields.some((field) =>
          clinics.some(
            (one) =>
              draft[keyOf(field, one.clinic)] !== undefined &&
              storedOf(began.whole, field, one.clinic) !== storedOf(whole, field, one.clinic),
          ),
        ));
    if (isBoth) {
      setBegan(now);
      return setSaid({ kind: "danger", text: bothChanged });
    }
    const TurnOffOnlinePayments = await othersOnline();
    if (!TurnOffOnlinePayments) return;
    const written = writtenTo(
      whole,
      processor,
      clinics.map((one) => one.clinic),
    );
    const sent = await save(
      {
        Body: {
          ProgramNum: program.ProgramNum,
          ...(TurnOffOnlinePayments.length > 0 && { TurnOffOnlinePayments }),
          ...(isNowOn !== program.Enabled && { Enabled: isNowOn }),
          ...(Properties.length + written.length > 0 && { Properties: [...Properties, ...written] }),
          ...(Secrets.length > 0 && { Secrets: [...Secrets] }),
        },
      },
      { etag },
    );
    again("Programs");
    await onSaved();
    if (!sent.ok) return setSaid({ kind: "danger", text: faultText(sent.error) });
    setDraft({});
    setBegan(null);
    setEnabled(null);
    setSaid({ kind: "done", text: `${processor.title} is saved.` });
  };
  const check = async () => {
    const Values: Record<string, string> = {};
    for (const [name, word] of Object.entries(processor.tested ?? {})) {
      const field = processor.fields.find((one) => one.name === name);
      const typed = field && draft[keyOf(field, clinic)]?.trim();
      if (typed) Values[word] = typed;
    }
    const sandbox = processor.fields.find(({ name }) => name === processor.sandbox);
    const IsSandbox = sandbox && (draft[keyOf(sandbox, 0)] ?? storedOf(whole, sandbox, 0)) === "1";
    const sent = await test.save({
      Path: { ProgramNum: program.ProgramNum },
      Body: {
        ClinicNum: clinic,
        ...(Object.keys(Values).length > 0 && { Values }),
        ...(IsSandbox !== undefined && { IsSandbox }),
      },
    });
    if (!sent.ok) return setSaid({ kind: "danger", text: faultText(sent.error) });
    const { Passed, Message, Merchant, Accounts } = sent.data;
    const more = [Merchant?.Name, Accounts?.Names?.join(", ")].filter(Boolean).join(", ");
    setSaid(
      Passed
        ? { kind: "done", text: `Connected.${more ? ` ${more}` : ""}` }
        : { kind: "danger", text: `Not connected. ${Message ?? ""}` },
    );
  };
  const turnOn = async (next: boolean) => {
    const text = "Cards can't be charged with it any more, recurring charges neither.";
    if (!next && !(await ask({ title: `Turn ${processor.title} off?`, text, yes: "Turn it off", isCareful: true })))
      return;
    setEnabled(next);
    setSaid(null);
  };
  return (
    <>
      <Card
        title={`${processor.title} Setup`}
        actions={
          <>
            {hasClinics && (
              <ChoiceField
                label="Clinic"
                labelHidden
                value={clinic}
                choices={clinics.map((one) => ({ value: one.clinic, text: one.name }))}
                onChange={setClinic}
              />
            )}
            {processor.canTest && (
              <Button busy={test.isSaving} onPress={() => void check()}>
                Test connection
              </Button>
            )}
          </>
        }
      >
        <p className={styles.quiet}>{processor.about}</p>
        {said && <Bar kind={said.kind}>{said.text}</Bar>}
        <div>
          <div className={`${look.setting} ${isNowOn === program.Enabled ? "" : look.changed}`}>
            <SwitchField
              label={hasClinics ? "Enabled (affects all clinics)" : "Enabled"}
              checked={isNowOn}
              // Turning it on is for anybody, turning it off for all clinics isn't.
              why={program.Enabled ? ofAll : undefined}
              onChange={(next) => void turnOn(next)}
            />
          </div>
          {fields.map((field) => (
            <Setting
              key={field.name}
              field={field}
              typed={draft[keyOf(field, clinic)]}
              stored={storedOf(whole, field, clinic)}
              lists={lists}
              why={whyNot(field)}
              isOfAll={hasClinics && field.isOfPractice === true}
              onChange={(value) => put(field, value)}
            />
          ))}
        </div>
      </Card>
      {processor.id === "PaySimple" && (
        <PaySimpleAccount
          key={clinic}
          clinic={clinic}
          clinicName={clinics.find((one) => one.clinic === clinic)?.name ?? ""}
          isEnabled={program.Enabled}
          hasAccount={processor.fields
            .filter(({ isOfAccount }) => isOfAccount)
            .every((field) => storedOf(whole, field, clinic) !== "")}
        />
      )}
      {processor.terminals && (
        <Terminals
          processor={processor}
          clinic={clinic}
          clinicName={clinics.find((one) => one.clinic === clinic)?.name ?? ""}
        />
      )}
      {count > 0 && (
        <section aria-label="What you changed" className={look.bar}>
          <strong role="status">{`${count} changed`}</strong>
          <Button kind="primary" busy={isSaving} onPress={() => void store()}>
            Save
          </Button>
          <Button onPress={discard}>Discard</Button>
        </section>
      )}
    </>
  );
}

function Setting({
  field,
  typed,
  stored,
  lists,
  why,
  isOfAll,
  onChange,
}: {
  field: Field;
  typed: string | undefined;
  stored: string;
  lists: Given;
  /** Why it can't be changed. */
  why: string | undefined;
  isOfAll: boolean;
  /** `null`: as it is stored. */
  onChange: (value: string | null) => void;
}) {
  const value = typed ?? stored;
  const isChanged = typed !== undefined && (field.kind === "secret" || typed.trim() !== stored);
  const hint =
    [field.noteOf?.(value), field.hint, isOfAll ? "For all clinics" : ""].filter(Boolean).join(". ") || undefined;
  return <div className={`${look.setting} ${isChanged ? look.changed : ""}`}>{control()}</div>;

  function control() {
    switch (field.kind) {
      case "switch": {
        const now = value === "" ? (field.isOnWithout ?? false) : value !== "0";
        return (
          <SwitchField
            label={field.text}
            hint={hint}
            why={why}
            checked={now}
            onChange={(next) => onChange(next ? "1" : "0")}
          />
        );
      }
      case "secret":
        return <Secret {...{ field, typed, stored, hint, why, onChange }} />;
      case "choice": {
        const first = field.mustBeChosen ? null : (field.choices[0]?.[0] ?? null);
        const shown = field.choices.some(([one]) => one === value) ? value : first;
        return (
          <ChoiceField
            label={field.text}
            hint={hint}
            value={shown}
            none="None"
            choices={field.choices.map(([one, text]) => ({ value: one, text }))}
            onChange={onChange}
          />
        );
      }
      case "payType":
        return (
          <ChoiceField
            label={field.text}
            hint={hint}
            value={Number(value) || null}
            none="None"
            choices={defsOf(lists.Defs, "PaymentTypes", { withHidden: true })
              .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === Number(value))
              .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
            onChange={(next) => onChange(String(next))}
          />
        );
      case "patField":
        return (
          <ChoiceField
            label={field.text}
            hint={hint}
            value={Number(value) || 0}
            choices={[
              { value: 0, text: "None" },
              ...lists.PatFieldDefs.filter(
                ({ IsHidden, FieldType, PatFieldDefNum }) =>
                  (!IsHidden && FieldType === field.type) || PatFieldDefNum === Number(value),
              ).map(({ PatFieldDefNum, FieldName }) => ({ value: PatFieldDefNum, text: FieldName })),
            ]}
            onChange={(next) => onChange(String(next))}
          />
        );
      default:
        return (
          <TextField label={field.text} hint={hint} letters={field.letters ?? 24} value={value} onChange={onChange} />
        );
    }
  }
}

function Secret({
  field,
  typed,
  stored,
  hint,
  why,
  onChange,
}: {
  field: Field;
  typed: string | undefined;
  stored: string;
  hint: string | undefined;
  why: string | undefined;
  onChange: (value: string | null) => void;
}) {
  const state =
    typed === ""
      ? "It is taken away when you save."
      : stored
        ? "One is saved, and never shown. Leave it blank to keep it."
        : "Not set.";
  return (
    <>
      <TextField
        label={field.text}
        hint={[state, hint, why].filter(Boolean).join(" ")}
        type="password"
        letters={24}
        readOnly={why !== undefined}
        value={typed ?? ""}
        onChange={(next) => onChange(next || null)}
      />
      {stored && typed === undefined && !why && (
        // Below its field, not beside it: as a part of the field it would take the place of the words.
        <span>
          <Button kind="link" onPress={() => onChange("")}>{`Take away the ${field.text}`}</Button>
        </span>
      )}
    </>
  );
}
