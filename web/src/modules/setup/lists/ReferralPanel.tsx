// SPDX-License-Identifier: AGPL-3.0-or-later
// One referral source (FrmReferralEdit.xaml.cs), and what was said with it (FrmCommReferral.xaml.cs).
import { useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, type Lists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { PickManyField } from "../../../ui/PickField";
import { faultText, versionFor } from "../asking";
import { Opened } from "../Opened";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import styles from "./Lists.module.css";
import { changeOf, type Draft, draftOf, entriesShown, referralFault } from "./referral";
import { UsedBy } from "./UsedBy";

type Practice = Lists<"Defs" | "SheetDefs" | "Userods">;
interface Shared {
  lists: Practice;
  /** Those one may choose; nothing where the practice has none. */
  clinics: readonly { ClinicNum: number; Abbr: string }[] | null;
  onSaved: () => void;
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
  const { may } = useRights();
  const create = useSave("createReferral");
  const update = useSave("updateReferral");
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const readOnly = !may(number ? "ReferralEdit" : "ReferralAdd");
  const isPatient = PatNum !== null;
  const hasClinics = clinics !== null && clinics.length > 0;

  const save = async (draft: Draft): Promise<string | null | undefined> => {
    const ClinicNums = [...draft.clinics];
    const change = changeOf(draft, first);
    if (number) {
      const isMoved = JSON.stringify(draft.clinics) !== JSON.stringify(first.clinics);
      const Body = { ...change, ...(hasClinics && isMoved && { ClinicNums }) };
      if (Object.keys(Body).length === 0) return null;
      const saved = await update.save({ Path: { ReferralNum: number }, Body }, { etag });
      if (!saved.ok) return faultText(saved.error);
    } else {
      // Of a new one everything counts that isn't empty, also what came from the patient.
      const Body = {
        ...changeOf(draft, draftOf({})),
        LName: draft.LName,
        ...(PatNum !== null && { PatNum }),
        ...(hasClinics && { ClinicNums }),
      };
      let saved = await create.save({ Body: { ...Body, DuplicateOk: false } });
      if (!saved.ok && saved.error instanceof ApiError && saved.error.code === "duplicate_referral") {
        const text = "Referral of same name exists. Add anyway?";
        if (!(await ask({ title: "The same name", text, yes: "Add" }))) return undefined;
        saved = await create.save({ Body: { ...Body, DuplicateOk: true } });
      }
      if (!saved.ok) return faultText(saved.error);
    }
    onSaved();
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
  const own = (field: FieldOf<Draft>): FieldOf<Draft> =>
    isPatient && "name" in field && fromPatient.has(field.name) ? { ...field, readOnly: true } : field;
  const fields: readonly FieldOf<Draft>[] = [
    { kind: "text", name: "LName", label: "Last Name", required: true, maxLength: 100 },
    { kind: "text", name: "FName", label: "First Name", maxLength: 100 },
    { kind: "text", name: "MName", label: "Middle Name", maxLength: 100 },
    { kind: "text", name: "Title", label: "Title (DDS)" },
    { kind: "record", name: "Specialty", label: "Specialty", choices: specialties },
    { kind: "text", name: "BusinessName", label: "Business Name" },
    { kind: "text", name: "Telephone", label: "Phone" },
    { kind: "text", name: "Phone2", label: "Other Phone", maxLength: 30 },
    { kind: "text", name: "EMail", label: "E-mail" },
    { kind: "text", name: "NationalProvID", label: "National Provider ID" },
    { kind: "text", name: "Address", label: "Address", maxLength: 100 },
    { kind: "text", name: "Address2", label: "Address2", maxLength: 100 },
    { kind: "text", name: "City", label: "City", maxLength: 100 },
    { kind: "text", name: "ST", label: "ST", maxLength: 2 },
    { kind: "text", name: "Zip", label: "Zip", maxLength: 10 },
    { kind: "switch", name: "IsDoctor", label: "Is Doctor" },
    { kind: "switch", name: "NotPerson", label: "Not Person" },
    { kind: "switch", name: "IsPreferred", label: "Preferred Referral", hint: "Just for filtering in the list" },
    { kind: "switch", name: "IsHidden", label: "Hidden" },
    { kind: "note", name: "Note", label: "Notes", rows: 3 },
    { kind: "note", name: "DisplayNote", label: "Display Notes (shows in Family module)", rows: 3 },
    {
      kind: "own",
      label: "number",
      show: (draft, set) => <TaxNumber {...{ draft, set, PatNum, number }} readOnly={readOnly || isPatient} />,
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
  ];
  return (
    <RecordPanel<Draft>
      title={number ? "Edit Referral" : "Add Referral"}
      about={
        isPatient
          ? "This referral is a patient. Some information can only be changed from the patient's edit form."
          : undefined
      }
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => referralFault(draft, first)}
      onSave={save}
      isSaving={create.isSaving || update.isSaving}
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
      {number ? (
        <>
          <UsedBy Kind="Referral" Num={number} title="Used By Patients" />
          <Entries ReferralNum={number} lists={lists} />
        </>
      ) : (
        <p>Communications can be added when it is saved.</p>
      )}
    </RecordPanel>
  );
}

/** The number stays hidden until somebody asks. That of a patient is asked for at the server, which writes down who looked. */
function TaxNumber({
  draft,
  set,
  PatNum,
  number,
  readOnly,
}: {
  draft: Draft;
  set: (change: Partial<Draft>) => void;
  PatNum: number | null;
  number: number | undefined;
  readOnly: boolean;
}) {
  const { missing } = useRights();
  const look = useSave("showPatientField");
  const [seen, setSeen] = useState<string | null>(draft.SSN ? null : "");
  const [fault, setFault] = useState<string | null>(null);
  if (PatNum !== null && !number) return <p className={styles.quiet}>SSN: it stays in the patient's record.</p>;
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
          <p className={styles.quiet}>{draft.UsingTIN ? "TIN" : "SSN"}</p>
          <Button
            busy={look.isSaving}
            {...(PatNum !== null && missing("PatientSSNView"))}
            onPress={() => void view()}
          >{`View ${draft.UsingTIN ? "TIN" : "SSN"}`}</Button>
          {fault && <p role="alert">{fault}</p>}
        </div>
      ) : (
        <TextField
          label="SSN or TIN (no dashes)"
          maxLength={11}
          readOnly={readOnly}
          value={PatNum === null ? draft.SSN : seen}
          onChange={(SSN) => set({ SSN })}
        />
      )}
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

/** They are saved at once, not with the referral. */
function Entries({ ReferralNum, lists }: { ReferralNum: number; lists: Practice }) {
  const { missing, may } = useRights();
  const inputs = { Path: { ReferralNum } };
  const answer = useApi("getReferralWhole", inputs);
  const [withHidden, setWithHidden] = useState(false);
  const [edited, setEdited] = useState<Entry | "new" | null>(null);
  const types = defsOf(lists.Defs, "CommLogReferralTypes", { withHidden: true });
  const typeOf = (key: number | null) => {
    const type = types.find(({ DefNum }) => DefNum === key);
    return type ? `${type.ItemName}${type.IsHidden ? " (hidden)" : ""}` : "";
  };
  if (!may("ReferralEdit"))
    return (
      <section aria-label="Communications Log">
        <h3>Communications Log</h3>
        <p>Not authorized: it needs the permission Referral Edit.</p>
      </section>
    );
  const entries = entriesShown((answer.data?.data.Commlogs ?? []) as readonly Entry[], withHidden);
  return (
    <section aria-label="Communications Log">
      <div className={styles.sieve}>
        <h3>Communications Log</h3>
        <CheckField label="Show Hidden" checked={withHidden} onChange={setWithHidden} />
        <Button icon="add" {...missing("ReferralEdit")} onPress={() => setEdited("new")}>
          Add Comm
        </Button>
      </div>
      {edited && (
        <EntryForm
          key={edited === "new" ? 0 : edited.CommlogNum}
          entry={edited === "new" ? undefined : edited}
          ReferralNum={ReferralNum}
          types={types.map((type) => ({ ...type, text: typeOf(type.DefNum) }))}
          userOf={(key) => lists.Userods.find(({ UserNum }) => UserNum === key)?.UserName ?? ""}
          onDone={() => {
            setEdited(null);
            void answer.refetch();
          }}
        />
      )}
      {answer.error && <p role="alert">{faultText(answer.error)}</p>}
      {entries.length === 0 ? (
        <p className={styles.quiet}>Nothing yet.</p>
      ) : (
        <ul className={styles.entries}>
          {entries.map((entry) => (
            <li key={entry.CommlogNum} data-anchored={entry.CommReferralBehavior === "TopAnchored" || undefined}>
              <button type="button" onClick={() => setEdited(entry)}>
                <strong>{shortDate(entry.CommDateTime?.slice(0, 10))}</strong>
                {` ${typeOf(entry.CommType)}${entry.CommReferralBehavior === "Hidden" ? " (hidden)" : ""}`}
                <span>{entry.Note}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EntryForm({
  entry,
  ReferralNum,
  types,
  userOf,
  onDone,
}: {
  entry: Entry | undefined;
  ReferralNum: number;
  types: readonly { DefNum: number; IsHidden: boolean; text: string }[];
  userOf: (key: number | null) => string;
  onDone: () => void;
}) {
  const create = useSave("createCommlogs");
  const update = useSave("updateCommlog");
  const [draft, setDraft] = useState({
    CommType: entry ? entry.CommType : (types.find(({ IsHidden }) => !IsHidden)?.DefNum ?? null),
    Mode_: entry?.Mode_ ?? "None",
    SentOrReceived: entry?.SentOrReceived ?? "Neither",
    Note: entry?.Note ?? "",
    isAnchored: entry?.CommReferralBehavior === "TopAnchored",
    isHidden: entry?.CommReferralBehavior === "Hidden",
  });
  const [fault, setFault] = useState<string | null>(null);
  const set = (change: Partial<typeof draft>) => setDraft({ ...draft, ...change });
  const save = async () => {
    const { isAnchored, isHidden, ...rest } = draft;
    // Without a note there is nothing to save.
    if (!rest.Note) return onDone();
    const Body = {
      ...rest,
      CommReferralBehavior: isHidden ? ("Hidden" as const) : isAnchored ? ("TopAnchored" as const) : ("None" as const),
    };
    let saved: { ok: true } | { ok: false; error: unknown };
    if (entry) {
      const Path = { CommlogNum: entry.CommlogNum };
      const { etag, fault: old } = await versionFor<object>(() => askApi("getCommlog", { Path }), entry, Body);
      if (old) return setFault(old);
      saved = await update.save({ Path, Body }, { etag });
    } else saved = await create.save({ Body: { Origin: "Referral", Items: [{ ReferralNum, ...Body }] } });
    if (saved.ok) onDone();
    else setFault(faultText(saved.error));
  };
  return (
    <section aria-label={entry ? "Edit Communication" : "Add Communication"} className={styles.entry}>
      {entry && (
        <p className={styles.quiet}>
          {[userOf(entry.UserNum), entry.DateTEntry && `created ${shortDate(entry.DateTEntry.slice(0, 10))}`]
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
      <NoteField kind="Referral" label="Note" rows={3} value={draft.Note} onChange={(Note) => set({ Note })} />
      <SwitchField
        label="Anchored at the top"
        checked={draft.isAnchored}
        onChange={(isAnchored) => set({ isAnchored })}
      />
      <SwitchField label="Hidden" checked={draft.isHidden} onChange={(isHidden) => set({ isHidden })} />
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.sieve}>
        <Button kind="primary" busy={create.isSaving || update.isSaving} onPress={() => void save()}>
          Save Comm
        </Button>
        <Button onPress={onDone}>Cancel Comm</Button>
      </div>
    </section>
  );
}
