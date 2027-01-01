// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Fee Schedule with its dated notes (FrmFeeSchedEdit.xaml.cs, FrmFeeSchedNotes.xaml.cs, FrmFeeSchedNoteEdit.xaml.cs).
import { useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { NoteField, SwitchField } from "../../../ui/Field";
import { PickManyField } from "../../../ui/PickField";
import { faultText, versionFor } from "../asking";
import { groupsIn } from "../procedure-codes/fees";
import { notesFor, type SchedNote } from "../procedure-codes/notes";
import { RecordPanel } from "../RecordPanel";
import { changed, useTable } from "../table";
import styles from "./FeeSchedules.module.css";
import { type Draft, draftOf, type FeeSched, faultOf, type Type, types } from "./sched";

const table = {
  lists: ["FeeScheds"],
  key: "FeeSchedNum",
  get: "getFeeSched",
  create: "createFeeSched",
  update: "updateFeeSched",
  // None is ever deleted by itself: it is hidden.
  remove: "cleanUpFeeScheds",
} as const;

type Given = Lists<"FeeScheds" | "Prefs" | "Providers" | "Clinics" | "Userods">;

export function SchedPanel({
  row,
  type,
  place,
  lists,
  hasBlueBook,
  readOnly,
  onClose,
}: {
  row: FeeSched | undefined;
  /** Of a new one: the one that the list shows. */
  type: Type | null;
  place: number;
  lists: Given;
  hasBlueBook: boolean;
  readOnly: boolean;
  onClose: () => void;
}) {
  const [first] = useState(() => draftOf(row, type));
  const { save, isSaving } = useTable<"FeeSchedNum", FeeSched>(table);
  const me = useApi("getAuthMe", {}).data?.data;
  const isRestricted = Boolean(me?.Clinics.Enabled && me.Clinics.IsRestricted);
  const hasGroupsOn = isPrefOn(lists.Prefs, "ShowFeeSchedGroups");
  const key = row?.FeeSchedNum ?? 0;
  const answer = useApi(
    "listFeeSchedGroups",
    { Query: { FeeSchedNum: key, Limit: 1000 } },
    { isOn: hasGroupsOn && key > 0 },
  );
  const hasGroups = groupsIn(answer.data?.data.Items ?? []).length > 0;
  const ask = useAsk();

  const global = async (IsGlobal: boolean, set: (change: Partial<Draft>) => void) => {
    const text = IsGlobal
      ? "Checking this option will use the global HQ fees and hide any clinic or provider specific fees. Are you sure?"
      : "Fees can then be different for other clinics or other providers for this same fee schedule. Are you sure?";
    if (await ask({ title: "Use Global Fees?", text, yes: "Yes", no: "No" })) set({ IsGlobal });
  };
  const hide = async (IsHidden: boolean, set: (change: Partial<Draft>) => void) => {
    if (!IsHidden || !row) return set({ IsHidden });
    const users = lists.Providers.filter((one) => !one.IsHidden && one.FeeSched === key).map(({ Abbr }) => Abbr);
    if (users.length > 0) {
      const text = `Fee schedule is currently in use by the following providers: ${users.join(", ")}`;
      await ask({ title: "Cannot hide.", text, yes: "OK", no: "Close" });
      return;
    }
    const uses = await read("listRecordUses", { Query: { Kind: "FeeSched", Num: key } }, {}).then(
      ({ data }) => data.Uses,
      () => null,
    );
    const countOf = (kind: Schemas["RecordUseKind"]) => uses?.find(({ Use }) => Use === kind)?.Count ?? 0;
    if (countOf("Patients") > 0) {
      const names = (uses?.find(({ Use }) => Use === "Patients")?.Items ?? []).map(
        ({ LName, FName }) => `${LName}, ${FName}`,
      );
      const more = countOf("Patients") - names.length;
      const text = `Fee schedule currently in use by the following non-deleted patients: ${names.join("; ")}${more > 0 ? ` and ${more} more` : ""}`;
      await ask({ title: "Cannot hide.", text, yes: "OK", no: "Close" });
      return;
    }
    // In any of the four places a plan has for a fee schedule.
    const plans = uses && countOf("Plans");
    const text =
      plans === null
        ? "How many insurance plans use it can't be said now. Continue?"
        : `This fee schedule is tied to ${plans} insurance plans. Continue?`;
    if (plans === 0 || (await ask({ title: "Hide it?", text, yes: "Hide" }))) set({ IsHidden });
  };
  return (
    <RecordPanel<Draft>
      title={row ? "Edit Fee Schedule" : "Add Fee Schedule"}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => faultOf(draft, { isNew: !row, hasBlueBook, hasGroups })}
      onSave={(draft) => save(row, row ? changed(draft, row) : { ...draft, ItemOrder: place })}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        { kind: "text", name: "Description", label: "Description", required: true },
        {
          kind: "choice",
          name: "FeeSchedType",
          label: "Type",
          hint: row ? "It can't be changed any more" : undefined,
          choices: row ? types.filter(({ value }) => value === row.FeeSchedType) : types,
        },
        {
          kind: "own",
          label: "switches",
          show: (_, set) => (
            <div className={styles.switches}>
              <SwitchField
                label="Use Global Fees"
                hint="One fee for all clinics and providers"
                checked={draft.IsGlobal}
                why={
                  readOnly ? "You may look at it only." : isRestricted ? "You may see only some clinics." : undefined
                }
                onChange={(isOn) => void global(isOn, set)}
              />
              <SwitchField
                label="Hidden"
                checked={draft.IsHidden}
                why={readOnly ? "You may look at it only." : undefined}
                onChange={(isOn) => void hide(isOn, set)}
              />
            </div>
          ),
        },
      ]}
    >
      {row ? <Notes sched={key} lists={lists} readOnly={readOnly} /> : <p>It can have notes once it is saved.</p>}
    </RecordPanel>
  );
}

function Notes({ sched, lists, readOnly }: { sched: number; lists: Given; readOnly: boolean }) {
  const today = useToday();
  const { data, error, refetch } = useApi("listFeeSchedNotes", { Query: { FeeSchedNum: sched, Limit: 1000 } });
  const [edited, setEdited] = useState<SchedNote | "new" | null>(null);
  const hasClinics = lists.Clinics.length > 0 && !isPrefOn(lists.Prefs, "EasyNoClinics");
  const nameOf = (key: number) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === key)?.Abbr ?? "";
  const notes = notesFor(data?.data.Items ?? [], 0);
  const end = () => {
    setEdited(null);
    void refetch();
  };
  return (
    <section aria-label="Fee Schedule Notes" className={styles.notes}>
      <div className={styles.head}>
        <h3>Fee Schedule Notes</h3>
        {!edited && !readOnly && (
          <Button icon="add" onPress={() => setEdited("new")}>
            Add a note
          </Button>
        )}
      </div>
      {edited && (
        <NoteForm
          key={edited === "new" ? 0 : edited.key}
          sched={sched}
          note={edited === "new" ? null : edited}
          today={today}
          clinics={hasClinics ? lists.Clinics : []}
          onClose={end}
        />
      )}
      {error && !data ? (
        <Bar kind="danger">{faultText(error)}</Bar>
      ) : (
        <ul>
          {notes.map((note) => (
            <li key={note.key}>
              <div>
                <strong>{shortDate(note.day)}</strong>{" "}
                <span className={styles.quiet}>
                  {[
                    hasClinics &&
                      (note.clinics.length === 0 ? "All clinics" : note.clinics.map(nameOf).filter(Boolean).join(", ")),
                    lists.Userods.find(({ UserNum }) => UserNum === note.user)?.UserName,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <p className={styles.text}>{note.text}</p>
              </div>
              {!readOnly && edited === null && (
                <Button icon="edit" iconOnly onPress={() => setEdited(note)}>
                  {`Edit the note of ${shortDate(note.day)}`}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function NoteForm({
  sched,
  note,
  today,
  clinics,
  onClose,
}: {
  sched: number;
  note: SchedNote | null;
  today: Day;
  clinics: Given["Clinics"];
  onClose: () => void;
}) {
  const [first] = useState({
    day: note ? note.day : (today as Day | null),
    clinics: note?.clinics ?? ([] as readonly number[]),
    text: note?.text ?? "",
  });
  const [draft, setDraft] = useState(first);
  const [fault, setFault] = useState<string | null>(null);
  const create = useSave("createFeeSchedNote");
  const update = useSave("updateFeeSchedNote");
  const erase = useSave("deleteFeeSchedNote");
  const ask = useAsk();
  useUnsaved(JSON.stringify(draft) !== JSON.stringify(first));
  const shown = new Set(clinics.map(({ ClinicNum }) => ClinicNum));
  const Path = { FeeSchedNoteNum: note?.key ?? 0 };
  const stored = note && {
    DateEntry: first.day,
    ClinicNums: first.clinics.join(","),
    Note: first.text,
  };
  const version = (change: object) =>
    versionFor<Schemas["FeeSchedNote"]>(() => read("getFeeSchedNote", { Path }, {}), stored ?? {}, change);
  const end = (saved: { ok: true } | { ok: false; error: unknown }) =>
    saved.ok ? onClose() : setFault(faultText(saved.error));
  const store = async () => {
    if (!draft.day) return setFault("Please enter a date.");
    if (!draft.text.trim()) return setFault("Please enter a note.");
    const Body = { DateEntry: draft.day, ClinicNums: draft.clinics.join(","), Note: draft.text };
    if (!stored) return end(await create.save({ Body: { ...Body, FeeSchedNum: sched } }));
    const change = changed<Partial<typeof Body>>(Body, stored as Partial<typeof Body>);
    if (Object.keys(change).length === 0) return onClose();
    const { etag, fault: old } = await version(change);
    if (old) return setFault(old);
    end(await update.save({ Path, Body: change }, { etag }));
  };
  const remove = async () => {
    const text = "The fees stay as they are.";
    if (!(await ask({ title: "Delete this fee schedule note?", text, yes: "Delete", isCareful: true }))) return;
    const { etag, fault: old } = await version(stored ?? {});
    if (old) return setFault(old);
    end(await erase.save({ Path }, { etag }));
  };
  return (
    <fieldset className={styles.form}>
      <legend>{note ? "The note" : "A new note"}</legend>
      {fault && <Bar kind="danger">{fault}</Bar>}
      <DateField
        label="Date"
        required
        value={draft.day}
        onChange={(day, wrong) => {
          setDraft({ ...draft, day });
          setFault(wrong);
        }}
      />
      {clinics.length > 0 && (
        <PickManyField
          label="Clinics"
          hint="None chosen: it goes for all"
          things="clinics"
          none="All clinics"
          values={new Set(draft.clinics.filter((one) => shown.has(one)))}
          choices={clinics.map(({ ClinicNum, Abbr, IsHidden }) => ({
            value: ClinicNum,
            text: Abbr,
            isHidden: IsHidden,
          }))}
          onChange={(some) =>
            // Those that one may not see stay as they are.
            setDraft({ ...draft, clinics: [...draft.clinics.filter((one) => !shown.has(one)), ...some] })
          }
        />
      )}
      <NoteField label="Note" required value={draft.text} onChange={(text) => setDraft({ ...draft, text })} />
      <div className={styles.line}>
        <Button kind="primary" busy={create.isSaving || update.isSaving} onPress={() => void store()}>
          Save the note
        </Button>
        <Button onPress={onClose}>Cancel the note</Button>
        {note && (
          <Button kind="danger" busy={erase.isSaving} onPress={() => void remove()}>
            Delete the note
          </Button>
        )}
      </div>
    </fieldset>
  );
}
