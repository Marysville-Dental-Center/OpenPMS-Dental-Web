// SPDX-License-Identifier: AGPL-3.0-or-later
// One referral source (FrmReferralEdit.xaml.cs), and what was said with it (FrmCommReferral.xaml.cs).
import { useRef, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { AutoNotePanel } from "../../../app/AutoNote";
import { hasPrompts, insertAt } from "../../../app/autoNotes";
import { CallButton } from "../../../app/call";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { defsOf, type Lists, prefOf } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, timeText } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { PickManyField } from "../../../ui/PickField";
import { faultText, versionFor } from "../asking";
import { Opened } from "../Opened";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import styles from "./Lists.module.css";
import {
  changeOf,
  type Draft,
  draftOf,
  entriesShown,
  type NewEntry,
  nameOf,
  needsTrust,
  notTrusted,
  phoneTyped,
  referralFault,
  type Source,
} from "./referral";
import { UsedBy } from "./UsedBy";

export type Practice = Lists<"Defs" | "Prefs" | "SheetDefs" | "Userods">;
interface Shared {
  lists: Practice;
  /** Those one may choose; nothing where the practice has none. */
  clinics: readonly { ClinicNum: number; Abbr: string }[] | null;
  /** Before it closes, with what is stored now. */
  onSaved: (source: Source) => void;
  onClose: () => void;
}
interface First {
  PatNum: number | null;
  draft: Draft;
}

/** `number`: one that is there. `first`: a new one. */
export function ReferralPanel({
  number,
  first,
  remove,
  ...shared
}: Shared & { remove?: () => Promise<string | null | undefined> } & (
    | { number: number; first?: undefined }
    | { number?: undefined; first: First }
  )) {
  if (number === undefined) return <Form {...shared} first={first} />;
  return (
    <Opened
      name="getReferralWhole"
      inputs={{ Path: { ReferralNum: number } }}
      title="Edit Referral"
      onClose={shared.onClose}
    >
      {({ Referral, ClinicNums }) => (
        <Form
          {...shared}
          number={number}
          etag={Referral.ETag}
          first={{ PatNum: Referral.PatNum ?? null, draft: draftOf(Referral, ClinicNums) }}
          {...(remove && { remove })}
        />
      )}
    </Opened>
  );
}

const fromPatient = new Set<keyof Draft>([
  "LName",
  "FName",
  "MName",
  "Title",
  "Specialty",
  "BusinessName",
  "Telephone",
  "EMail",
  "Address",
  "Address2",
  "City",
  "ST",
  "Zip",
  "IsDoctor",
  "NotPerson",
]);

function Form({
  number,
  etag = null,
  first: { PatNum, draft: first },
  lists,
  clinics,
  remove,
  onSaved,
  onClose,
}: Shared & {
  number?: number;
  etag?: string | null;
  first: First;
  remove?: () => Promise<string | null | undefined>;
}) {
  const { may, isKnown } = useRights();
  const create = useSave("createReferral");
  const update = useSave("updateReferral");
  const log = useSave("createCommlogs");
  const trust = useSave("trustEmailCorrespondent");
  /** Once it is there: a new one too, when only its communications couldn't be saved. */
  const stored = useRef(number ? { ReferralNum: number, etag, was: first } : null);
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const readOnly = !may(number ? "ReferralEdit" : "ReferralAdd");
  const isPatient = PatNum !== null;
  const hasClinics = clinics !== null && clinics.length > 0;

  const save = async (draft: Draft): Promise<string | null | undefined> => {
    const ClinicNums = [...draft.clinics];
    // Before anything is stored: an address that isn't trusted is corrected first.
    if (needsTrust(draft, stored.current?.was)) {
      const Address = draft.EMail.trim();
      if (!Address) return notTrusted;
      const trusted = await trust.save({ Body: { Address } });
      if (!trusted.ok) {
        const isUnknown = trusted.error instanceof ApiError && trusted.error.code === "no_certificate_found";
        return isUnknown ? notTrusted : faultText(trusted.error);
      }
      if (!trusted.data.Items[0]?.Trusted) return notTrusted;
    }
    if (stored.current) {
      const { ReferralNum, was } = stored.current;
      const isMoved = JSON.stringify(draft.clinics) !== JSON.stringify(was.clinics);
      const Body = { ...changeOf(draft, was), ...(hasClinics && isMoved && { ClinicNums }) };
      if (Object.keys(Body).length > 0) {
        // newest: it is the one of when the panel opened, or of its own last save
        const saved = await update.save({ Path: { ReferralNum }, Body }, { etag: stored.current.etag });
        if (!saved.ok) return faultText(saved.error);
        stored.current = { ReferralNum, etag: saved.etag, was: draft };
      }
    } else {
      // Of a new one everything counts that isn't empty, also what came from the patient.
      const Body = {
        ...changeOf(draft, draftOf({})),
        LName: draft.LName,
        // The number of a patient isn't here: the server takes it along.
        ...(PatNum !== null && { PatNum, SSNFromPatient: true }),
        ...(hasClinics && { ClinicNums }),
      };
      let saved = await create.save({ Body: { ...Body, DuplicateOk: false } });
      if (!saved.ok && saved.error instanceof ApiError && saved.error.code === "duplicate_referral") {
        const text = "Referral of same name exists. Add anyway?";
        if (!(await ask({ title: "The same name", text, yes: "Add" }))) return undefined;
        saved = await create.save({ Body: { ...Body, DuplicateOk: true } });
      }
      if (!saved.ok) return faultText(saved.error);
      stored.current = { ReferralNum: saved.data.ReferralNum ?? 0, etag: saved.etag, was: draft };
    }
    const { ReferralNum } = stored.current;
    if (draft.entries.length > 0) {
      const Items = draft.entries.map((entry) => ({ ReferralNum, ...entry }));
      const saved = await log.save({ Body: { Origin: "Referral", Items } });
      if (!saved.ok) return `The referral is saved, its communications aren't yet. ${faultText(saved.error)}`;
    }
    onSaved({ ReferralNum, IsDoctor: draft.IsDoctor });
    return null;
  };
  const erase = async () => {
    const wrong = await remove?.();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  const specialties = defsOf(lists.Defs, "ProviderSpecialties", { withHidden: true })
    .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === first.Specialty)
    .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));
  const slips = lists.SheetDefs.filter(({ SheetType }) => SheetType === "ReferralSlip").map(
    ({ SheetDefNum, Description }) => ({ value: SheetDefNum, text: Description }),
  );
  const region = prefOf(lists.Prefs, "LanguageAndRegion") || "en-US";
  const isInCanada = region.endsWith("CA");
  const phone = (text: string) => phoneTyped(text, region);
  const own = (field: FieldOf<Draft>): FieldOf<Draft> =>
    isPatient && "name" in field && fromPatient.has(field.name) ? { ...field, readOnly: true } : field;
  const fields: readonly FieldOf<Draft>[] = [
    { kind: "text", name: "LName", label: "Last Name", required: true, maxLength: 100 },
    { kind: "text", name: "FName", label: "First Name", maxLength: 100 },
    { kind: "text", name: "MName", label: "Middle Name", maxLength: 100 },
    { kind: "text", name: "Title", label: "Title (DDS)" },
    { kind: "record", name: "Specialty", label: "Specialty", choices: specialties },
    { kind: "text", name: "BusinessName", label: "Business Name" },
    { kind: "text", name: "Telephone", label: "Phone", typed: phone },
    { kind: "text", name: "Phone2", label: "Other Phone", maxLength: 30, typed: phone },
    { kind: "text", name: "EMail", label: "E-mail" },
    {
      kind: "switch",
      name: "IsTrustedDirect",
      label: "E-mail Trust for Direct",
      ...(!may("EmailSend") && { hint: "To trust an address needs the permission Email Send" }),
    },
    { kind: "text", name: "NationalProvID", label: "National Provider ID" },
    { kind: "text", name: "Address", label: "Address", maxLength: 100 },
    { kind: "text", name: "Address2", label: "Address2", maxLength: 100 },
    { kind: "text", name: "City", label: "City", maxLength: 100 },
    { kind: "text", name: "ST", label: isInCanada ? "Province" : "ST", maxLength: 2 },
    { kind: "text", name: "Zip", label: isInCanada ? "Postal Code" : "Zip", maxLength: 10 },
    {
      kind: "own",
      label: "call",
      show: ({ Telephone, Phone2, FName, LName }) => (
        <CallButton
          who={nameOf({ FName, LName })}
          numbers={[
            { name: "Phone", number: Telephone },
            { name: "Other Phone", number: Phone2 },
          ]}
        />
      ),
    },
    { kind: "switch", name: "IsDoctor", label: "Is Doctor" },
    { kind: "switch", name: "NotPerson", label: "Not Person" },
    { kind: "switch", name: "IsPreferred", label: "Preferred Referral", hint: "Just for filtering in the list" },
    { kind: "switch", name: "IsHidden", label: "Hidden" },
    { kind: "note", name: "Note", label: "Notes", rows: 3 },
    { kind: "note", name: "DisplayNote", label: "Display Notes (shows in Family module)", rows: 3 },
    {
      kind: "own",
      label: "number",
      show: (draft, set) => (
        <TaxNumber {...{ draft, set, PatNum, number, isInCanada }} readOnly={readOnly || isPatient} />
      ),
    },
    {
      kind: "record",
      name: "Slip",
      label: "Referral Slip",
      hint: "None: the default one. Others are added in Sheets",
      choices: slips,
    },
    {
      kind: "own",
      label: "clinics",
      isOff: !hasClinics,
      show: (draft, set) => (
        <PickManyField
          label="Clinics"
          things="clinics"
          none="All"
          readOnly={readOnly}
          values={new Set(draft.clinics)}
          choices={(clinics ?? []).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr }))}
          onChange={(values) => set({ clinics: [...values] })}
        />
      ),
    },
    {
      kind: "own",
      label: "communications",
      show: (draft, set) => (
        <>
          {number && <UsedBy Kind="Referral" Num={number} title="Used By Patients" />}
          {number ? (
            <Entries ReferralNum={number} lists={lists} onWriting={(isWriting) => set({ isWriting })} />
          ) : (
            <NewEntries lists={lists} draft={draft} set={set} />
          )}
        </>
      ),
    },
  ];
  return (
    <RecordPanel<Draft>
      title={`${number ? "Edit Referral" : "Add Referral"}${readOnly && isKnown ? " - Read Only" : ""}`}
      about={
        isPatient
          ? "This referral is a patient. Some information can only be changed from the patient's edit form."
          : undefined
      }
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => referralFault(draft, first)}
      onSave={save}
      isSaving={trust.isSaving || create.isSaving || update.isSaving || log.isSaving}
      onClose={onClose}
      buttons={() =>
        remove &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => fields.map(own)}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

/** The number stays hidden until somebody asks. That of a patient is asked for at the server, which writes down who looked. */
function TaxNumber({
  draft,
  set,
  PatNum,
  number,
  isInCanada,
  readOnly,
}: {
  draft: Draft;
  set: (change: Partial<Draft>) => void;
  PatNum: number | null;
  number: number | undefined;
  /** One kind of number only, by another name. */
  isInCanada: boolean;
  readOnly: boolean;
}) {
  const { missing } = useRights();
  const look = useSave("showPatientField");
  const [seen, setSeen] = useState<string | null>(draft.SSN ? null : "");
  const [fault, setFault] = useState<string | null>(null);
  const kind = isInCanada ? "CDA Number" : draft.UsingTIN ? "TIN" : "SSN";
  if (PatNum !== null && !number)
    return <p className={styles.quiet}>{`${kind}: that of the patient is taken when this is saved.`}</p>;
  const view = async () => {
    if (PatNum === null) return setSeen("");
    const Body = { Field: "SSN", Place: "ReferralEdit", ReferralNum: number ?? 0 } as const;
    const shown = await look.save({ Path: { PatNum }, Body });
    if (shown.ok) setSeen(shown.data.SSN ?? "");
    else setFault(faultText(shown.error));
  };
  return (
    <Fields>
      {seen === null ? (
        <div>
          <p className={styles.quiet}>{kind}</p>
          <Button
            busy={look.isSaving}
            {...(PatNum !== null && missing("PatientSSNView"))}
            onPress={() => void view()}
          >{`View ${kind}`}</Button>
          {fault && <p role="alert">{fault}</p>}
        </div>
      ) : (
        <TextField
          label={isInCanada ? kind : "SSN or TIN (no dashes)"}
          maxLength={11}
          readOnly={readOnly}
          value={PatNum === null ? draft.SSN : seen}
          onChange={(SSN) => set({ SSN })}
        />
      )}
      {!isInCanada && (
        <ChoiceField
          label="It is"
          value={draft.UsingTIN ? "tin" : "ssn"}
          readOnly={readOnly}
          choices={[
            { value: "ssn", text: "SSN" },
            { value: "tin", text: "TIN" },
          ]}
          onChange={(value) => set({ UsingTIN: value === "tin" })}
        />
      )}
    </Fields>
  );
}

// ---- Communications Log -------------------------------------------------------------------------------------------------------------

type Entry = Required<Schemas["Commlog"]>;
const modes = {
  None: "None",
  Email: "Email",
  Mail: "Mail",
  Phone: "Phone",
  InPerson: "In Person",
  Text: "Text",
  EmailAndText: "Email and Text",
  PhoneAndText: "Phone and Text",
  Fax: "Fax",
} satisfies Record<Entry["Mode_"], string>;

function useTypes(lists: Practice) {
  const types = defsOf(lists.Defs, "CommLogReferralTypes", { withHidden: true });
  return (key: number | null, isOfStored = true) => {
    const type = types.find(({ DefNum }) => DefNum === key);
    const unknown = key && isOfStored ? `Unknown type #${key}` : "";
    return {
      text: type ? `${type.ItemName}${type.IsHidden ? " (hidden)" : ""}` : unknown,
      color: type && fromArgb(type.ItemColor),
    };
  };
}

/** Those of a source that is there: they are saved at once, not with the referral. */
function Entries({
  ReferralNum,
  lists,
  onWriting,
}: {
  ReferralNum: number;
  lists: Practice;
  onWriting: (isWriting: boolean) => void;
}) {
  const { may } = useRights();
  const answer = useApi("getReferralWhole", { Path: { ReferralNum } });
  const create = useSave("createCommlogs");
  const update = useSave("updateCommlog");
  if (!may("ReferralEdit"))
    return (
      <section aria-label="Communications Log">
        <h3>Communications Log</h3>
        <p>Not authorized: it needs the permission Referral Edit.</p>
      </section>
    );
  const save = async (Body: NewEntry, entry: Entry | undefined): Promise<string | null> => {
    let saved: { ok: true } | { ok: false; error: unknown };
    if (entry) {
      const Path = { CommlogNum: entry.CommlogNum };
      const { etag, fault } = await versionFor<object>(() => askApi("getCommlog", { Path }), entry, Body);
      if (fault) return fault;
      saved = await update.save({ Path, Body }, { etag });
    } else saved = await create.save({ Body: { Origin: "Referral", Items: [{ ReferralNum, ...Body }] } });
    if (!saved.ok) return faultText(saved.error);
    void answer.refetch();
    return null;
  };
  return (
    <Log
      entries={(answer.data?.data.Commlogs ?? []) as readonly Entry[]}
      fault={answer.error ? faultText(answer.error) : null}
      isSaving={create.isSaving || update.isSaving}
      {...{ lists, save, onWriting }}
    />
  );
}

/** Those of a new source wait here until it is saved. */
function NewEntries({
  lists,
  draft: { entries },
  set,
}: {
  lists: Practice;
  draft: Draft;
  set: (change: Partial<Draft>) => void;
}) {
  const save = async (given: NewEntry, old: NewEntry | undefined): Promise<string | null> => {
    set({ entries: old ? entries.map((one) => (one === old ? given : one)) : [...entries, given], isWriting: false });
    return null;
  };
  return <Log {...{ lists, entries, save }} onWriting={(isWriting) => set({ isWriting })} />;
}

type Any = NewEntry & Partial<Pick<Entry, "CommlogNum" | "CommDateTime" | "DateTEntry" | "UserNum">>;

function Log<Row extends Any>({
  entries,
  lists,
  save,
  onWriting,
  fault = null,
  isSaving = false,
}: {
  entries: readonly Row[];
  lists: Practice;
  /** Nothing when it is saved, otherwise what is wrong. */
  save: (given: NewEntry, old: Row | undefined) => Promise<string | null>;
  onWriting: (isWriting: boolean) => void;
  fault?: string | null;
  isSaving?: boolean;
}) {
  const typeOf = useTypes(lists);
  const [withHidden, setWithHidden] = useState(false);
  const [edited, setEdited] = useState<Row | "new" | null>(null);
  const old = edited === "new" || edited === null ? undefined : edited;
  const ask = useAsk();
  const [isWriting, setWriting] = useState(false);
  const write = (is: boolean) => {
    setWriting(is);
    onWriting(is);
  };
  const open = async (next: Row | "new") => {
    const question = {
      title: "Leave without saving?",
      text: "The communication that you are writing isn't saved yet.",
    };
    if (isWriting && !(await ask({ ...question, yes: "Leave without saving", no: "Stay" }))) return;
    setEdited(next);
    write(false);
  };
  const shown = entriesShown(entries, withHidden);
  const types = defsOf(lists.Defs, "CommLogReferralTypes", { withHidden: true });
  return (
    <section aria-label="Communications Log">
      <div className={styles.sieve}>
        <h3>Communications Log</h3>
        <CheckField label="Show Hidden" checked={withHidden} onChange={setWithHidden} />
        <Button icon="add" onPress={() => void open("new")}>
          Add Comm
        </Button>
      </div>
      {edited && (
        <EntryForm
          key={edited === "new" ? "new" : (edited.CommlogNum ?? entries.indexOf(edited))}
          entry={old}
          types={types.map((type) => ({ ...type, text: typeOf(type.DefNum).text }))}
          unknown={old ? typeOf(old.CommType).text : ""}
          userOf={(key) => lists.Userods.find(({ UserNum }) => UserNum === key)?.UserName ?? ""}
          isSaving={isSaving}
          onWriting={write}
          onSave={(given) => save(given, old)}
          onDone={() => setEdited(null)}
        />
      )}
      {fault && <p role="alert">{fault}</p>}
      {shown.length === 0 ? (
        <p className={styles.quiet}>Nothing yet.</p>
      ) : (
        <ul className={styles.entries}>
          {shown.map((entry) => {
            const { text, color } = typeOf(entry.CommType);
            return (
              <li
                key={entry.CommlogNum ?? entries.indexOf(entry)}
                data-anchored={entry.CommReferralBehavior === "TopAnchored" || undefined}
              >
                <button type="button" onClick={() => void open(entry)}>
                  {color && <span className={styles.type} style={{ backgroundColor: color }} />}
                  <strong>{entry.CommDateTime ? shortDate(entry.CommDateTime.slice(0, 10)) : "New"}</strong>
                  {` ${text} `}
                  {entry.CommReferralBehavior === "Hidden" && <Mark>Hidden</Mark>}
                  <span>{entry.Note}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function EntryForm({
  entry,
  types,
  unknown,
  userOf,
  isSaving,
  onWriting,
  onSave,
  onDone,
}: {
  entry: Any | undefined;
  types: readonly { DefNum: number; IsHidden: boolean; text: string }[];
  /** What stands for a type that isn't in the list any more. */
  unknown: string;
  userOf: (key: number | null) => string;
  isSaving: boolean;
  onWriting: (isWriting: boolean) => void;
  onSave: (given: NewEntry) => Promise<string | null>;
  onDone: () => void;
}) {
  const inPractice = useInPractice();
  const [draft, setDraft] = useState({
    CommType: entry ? entry.CommType : (types.find(({ IsHidden }) => !IsHidden)?.DefNum ?? null),
    Mode_: entry?.Mode_ ?? "None",
    SentOrReceived: entry?.SentOrReceived ?? "Neither",
    Note: entry?.Note ?? "",
    isAnchored: entry?.CommReferralBehavior === "TopAnchored",
    isHidden: entry?.CommReferralBehavior === "Hidden",
  });
  const [fault, setFault] = useState<string | null>(null);
  const set = (change: Partial<typeof draft>) => {
    setDraft((now) => ({ ...now, ...change }));
    onWriting(true);
  };
  const { open } = useSidePanel();
  const caret = useRef<number | null>(null);
  /** An auto note goes in where the cursor was, and one whose prompts are answered takes the note's place. */
  const compose = (text?: string) => {
    const insert = (words: string) =>
      set({ Note: text === undefined ? insertAt(draft.Note, words, caret.current) : words });
    void open((close) => <AutoNotePanel text={text} onInsert={insert} onClose={close} />, {
      name: "auto note of a communication",
      comesBack: true,
      keepsPage: true,
    });
  };
  const end = () => {
    onWriting(false);
    onDone();
  };
  const save = async () => {
    const { isAnchored, isHidden, ...rest } = draft;
    // Without a note there is nothing to save.
    if (!rest.Note) return end();
    const wrong = await onSave({
      ...rest,
      CommReferralBehavior: isHidden ? "Hidden" : isAnchored ? "TopAnchored" : "None",
    });
    if (wrong) setFault(wrong);
    else end();
  };
  const created = entry?.DateTEntry ? inPractice(entry.DateTEntry) : null;
  return (
    <section aria-label={entry ? "Edit Communication" : "Add Communication"} className={styles.entry}>
      {created && (
        <p className={styles.quiet}>
          {[userOf(entry?.UserNum ?? null), `created ${shortDate(created.day)} ${timeText(created.minutes)}`]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      <Fields>
        <ChoiceField
          label="Type"
          value={draft.CommType ?? 0}
          choices={[
            { value: 0, text: "None" },
            ...types
              .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === entry?.CommType)
              .map(({ DefNum, text }) => ({ value: DefNum, text })),
            ...(entry?.CommType && !types.some(({ DefNum }) => DefNum === entry.CommType)
              ? [{ value: entry.CommType, text: unknown }]
              : []),
          ]}
          onChange={(value) => set({ CommType: value || null })}
        />
        <ChoiceField
          label="Mode"
          value={draft.Mode_}
          choices={(Object.keys(modes) as Entry["Mode_"][]).map((value) => ({ value, text: modes[value] }))}
          onChange={(Mode_) => set({ Mode_ })}
        />
        <ChoiceField
          label="Sent or Received"
          value={draft.SentOrReceived}
          choices={(["Neither", "Sent", "Received"] as const).map((value) => ({ value, text: value }))}
          onChange={(SentOrReceived) => set({ SentOrReceived })}
        />
      </Fields>
      <div
        onSelect={({ target }) => {
          if (target instanceof HTMLTextAreaElement) caret.current = target.selectionStart;
        }}
      >
        <NoteField kind="Referral" label="Note" rows={3} value={draft.Note} onChange={(Note) => set({ Note })} />
      </div>
      <div className={styles.sieve}>
        <Button onPress={() => compose()}>Auto Note</Button>
        {hasPrompts(draft.Note) && <Button onPress={() => compose(draft.Note)}>Edit Auto Note</Button>}
      </div>
      <SwitchField
        label="Anchored at the top"
        checked={draft.isAnchored}
        onChange={(isAnchored) => set({ isAnchored })}
      />
      <SwitchField label="Hidden" checked={draft.isHidden} onChange={(isHidden) => set({ isHidden })} />
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.sieve}>
        <Button kind="primary" busy={isSaving} onPress={() => void save()}>
          Save Comm
        </Button>
        <Button onPress={end}>Cancel Comm</Button>
      </div>
    </section>
  );
}
