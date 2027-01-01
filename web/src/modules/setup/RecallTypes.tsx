// SPDX-License-Identifier: AGPL-3.0-or-later
// Recall Types (FormRecallTypes.cs, FormRecallTypeEdit.cs): what brings patients back, after which time, and Recall Sync for all of them.

import { useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import { useApi } from "../../app/data";
import { defsOf, type Lists, prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { CheckField, SwitchField, TextField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { faultText, useListsAgain } from "./asking";
import { CodesField } from "./CodesField";
import { codeOf, codesIn } from "./codes";
import { changedSince } from "./draft";
import { type EditColumn, EditList } from "./EditList";
import { ListPage } from "./ListPage";
import { PatternField } from "./PatternField";
import { stepOf } from "./pattern";
import { RecordPanel } from "./RecordPanel";
import {
  bodyOf,
  type Draft,
  faultOf,
  holderOf,
  intervalFields,
  intervalText,
  isRunning,
  isSameInterval,
  prefChanges,
  progressText,
  type RecallType,
  type Special,
  specialFault,
  specialNames,
  specialOf,
} from "./recallType";
import styles from "./Setup.module.css";
import { changed, type Table, useTable } from "./table";

type Practice = Lists<"RecallTypes" | "RecallTriggers" | "ProcedureCodes" | "Prefs" | "Defs">;
const table: Table<"RecallTypeNum"> = {
  lists: ["RecallTypes", "RecallTriggers", "Prefs"],
  key: "RecallTypeNum",
  get: "getRecallType",
  create: "createRecallType",
  update: "updateRecallType",
  // A type is never deleted, only its recalls.
  remove: "deleteRecallTypeRecalls",
};

const missingCode = "(missing code)";
const triggersOf = (
  { RecallTriggers, ProcedureCodes }: Lists<"RecallTriggers" | "ProcedureCodes">,
  number: number,
): readonly string[] =>
  RecallTriggers.filter(({ RecallTypeNum }) => RecallTypeNum === number).map(
    (one) => ProcedureCodes.find(({ CodeNum }) => CodeNum === one.CodeNum)?.ProcCode ?? missingCode,
  );

export function RecallTypes() {
  const { lists, error, refetch } = useLists("RecallTypes", "RecallTriggers", "ProcedureCodes", "Prefs", "Defs");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  /** Something was changed, so the recalls of the patients don't fit any more. */
  const [isOld, setOld] = useState(false);
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const rows = lists?.RecallTypes ?? [];
  const pref = (name: string) => prefOf(lists?.Prefs ?? [], name);
  const edit = (row?: RecallType) =>
    lists &&
    void open(
      <TypePanel
        key={row?.RecallTypeNum ?? 0}
        {...{ row, readOnly }}
        practice={lists}
        onSaved={() => setOld(true)}
        onClose={close}
      />,
    );
  const columns: readonly EditColumn<RecallType>[] = [
    { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
    {
      id: "special",
      head: "Special Type",
      kind: "show",
      show: (row) => {
        const special = specialOf(pref, row.RecallTypeNum);
        return special === "None" ? "" : <Mark kind="accent">{specialNames[special]}</Mark>;
      },
    },
    {
      id: "triggers",
      head: "Triggers",
      kind: "show",
      isExtra: true,
      show: (row) => (lists && triggersOf(lists, row.RecallTypeNum).join(", ")) || "by hand",
    },
    { id: "interval", head: "Interval", kind: "show", show: (row) => intervalText(row.DefaultInterval) },
    { id: "pattern", head: "Time Pattern", kind: "show", isExtra: true, show: (row) => row.TimePattern },
    { id: "codes", head: "Procedures", kind: "show", isExtra: true, show: (row) => codesIn(row.Procedures).join(", ") },
  ];
  return (
    <>
      <ListPage
        title="Recall Types"
        where="Setup > Appointments"
        about="What brings a patient back, and after which time. A type without triggers is used by hand only."
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        onAdd={() => edit()}
      >
        <EditList
          label="Recall Types"
          rows={rows}
          columns={columns}
          rowKey={(row) => row.RecallTypeNum}
          nameOf={(row) => row.Description}
          onOpen={edit}
        />
      </ListPage>
      <Sync isOld={isOld} readOnly={readOnly} onStarted={() => setOld(false)} />
      <SwitchProphyPerio readOnly={readOnly} />
    </>
  );
}

/** How many patients have a recall of a type. Without the answer nothing that depends on it can be changed. */
function useCount(RecallTypeNum: number): number | undefined {
  const inputs = { Query: { Kind: "RecallType" as const, Num: RecallTypeNum, Limit: 1 } };
  const uses = useApi("listRecordUses", inputs, { isOn: RecallTypeNum > 0, old: { types: ["recall.*"] } });
  if (RecallTypeNum === 0) return 0;
  return uses.data?.data.Uses.find(({ Use }) => Use === "Recalls")?.Count;
}

function TypePanel(props: {
  row: RecallType | undefined;
  practice: Practice;
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const number = props.row?.RecallTypeNum ?? 0;
  const links = useApi(
    "listDefLinks",
    { Query: { FKey: number, LinkType: "RecallType" } },
    { isOn: number > 0, old: { types: ["deflink.*"] } },
  );
  if (number > 0 && !links.data)
    return (
      <Panel title="Edit Recall Type" onClose={props.onClose}>
        {links.error ? <p>{faultText(links.error)}</p> : <Loading />}
      </Panel>
    );
  const blockouts = (links.data?.data.Items ?? []).flatMap(({ DefNum }) => (DefNum ? [DefNum] : []));
  return <TypeForm {...props} number={number} blockouts={blockouts} />;
}

function TypeForm({
  row,
  number,
  blockouts: blockoutsNow,
  practice,
  readOnly,
  onSaved,
  onClose,
}: {
  row: RecallType | undefined;
  number: number;
  /** The blockouts that it may only stand on. */
  blockouts: readonly number[];
  practice: Practice;
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  // As they were when it was opened.
  const [blockouts] = useState(blockoutsNow);
  const newest = useLists("RecallTriggers", "ProcedureCodes").lists;
  const pref = (name: string) => prefOf(practice.Prefs, name);
  const own = specialOf(pref, number);
  const count = useCount(number);
  const counts: Record<Exclude<Special, "None">, number | undefined> = {
    Prophy: useCount(holderOf(pref, "Prophy")),
    ChildProphy: useCount(holderOf(pref, "ChildProphy")),
    Perio: useCount(holderOf(pref, "Perio")),
  };
  const { save, isSaving } = useTable<"RecallTypeNum", RecallType>(table);
  const create = useSave("createRecallType");
  const setTriggers = useSave("setRecallTypeTriggers");
  const setLinks = useSave("setDefLinks");
  const setPrefs = useSave("savePreferences");
  const apply = useSave("applyRecallTypeInterval");
  const erase = useSave("deleteRecallTypeRecalls");
  const again = useListsAgain();
  const { missing } = useRights();
  const sure = useAsk();
  const tell = useTell();
  /** Saved already, when one of the later parts was refused: then only the rest is sent again. */
  const [saved, setSaved] = useState(number);
  const first: Draft = {
    Description: row?.Description ?? "",
    special: own,
    ...intervalFields(row?.DefaultInterval ?? {}),
    TimePattern: row?.TimePattern ?? "",
    AppendToSpecial: row?.AppendToSpecial ?? false,
    procedures: codesIn(row?.Procedures ?? ""),
    triggers: triggersOf(practice, number),
    blockouts,
    adultAge: pref("RecallAgeAdult"),
  };
  const step = stepOf(pref("AppointmentTimeIncrement"));

  const store = async (draft: Draft): Promise<string | null> => {
    const change =
      draft.special === "None"
        ? specialFault("None", { special: own, count: count ?? 1 }, 0)
        : specialFault(draft.special, { special: own, count: count ?? 1 }, counts[draft.special] ?? 1);
    if (change) return change;
    // Triggers and blockouts have no version: what is to be changed has to be still as it was shown.
    const triggers = draft.special === "ChildProphy" ? [] : draft.triggers;
    const isOld = (now: string, before: readonly unknown[], mine: readonly unknown[]) =>
      before.join() !== mine.join() && now !== before.join() && now !== mine.join();
    if (
      (newest && isOld(triggersOf(newest, number).join(), first.triggers, triggers)) ||
      isOld(blockoutsNow.join(), blockouts, draft.blockouts)
    )
      return changedSince;
    const body = bodyOf(draft);
    let key = saved;
    if (key === 0) {
      const made = await create.save({ Body: body });
      if (!made.ok) return faultText(made.error);
      key = made.data.RecallTypeNum ?? 0;
      setSaved(key);
    } else if (row) {
      const fault = await save(row, changed(body, row));
      if (fault) return fault;
    }
    if (triggers.join() !== first.triggers.join()) {
      // One whose code is gone goes with the save.
      const CodeNums = triggers.flatMap((one) => codeOf(practice.ProcedureCodes, one)?.CodeNum ?? []);
      const sent = await setTriggers.save({ Path: { RecallTypeNum: key }, Body: { CodeNums } });
      if (!sent.ok) return faultText(sent.error);
    }
    const Items = prefChanges(pref, key, draft);
    if (Items.length > 0) {
      const sent = await setPrefs.save({ Body: { Items: [...Items] } });
      if (!sent.ok) return faultText(sent.error);
    }
    if (draft.blockouts.join() !== blockouts.join()) {
      const sent = await setLinks.save({ Body: { LinkType: "RecallType", FKey: key, DefNums: [...draft.blockouts] } });
      if (!sent.ok) return faultText(sent.error);
    }
    again("RecallTypes", "RecallTriggers", "Prefs");
    onSaved();
    if (row && body.DefaultInterval && !isSameInterval(body.DefaultInterval, row.DefaultInterval)) {
      const text =
        "Default interval has been changed. Please note that this change will not affect patients with intervals that were set manually. Reset all other current patient intervals of this type?";
      if (
        await sure({ title: "The patients’ intervals", text, yes: "Reset them", no: "Leave them", isCareful: true })
      ) {
        const sent = await apply.save({
          Path: { RecallTypeNum: key },
          Body: { IntervalBefore: row.DefaultInterval },
        });
        tell(
          sent.ok
            ? { kind: "done", text: `${sent.data.RecallsChanged} recalls have the new interval.` }
            : {
                kind: "danger",
                text: `The recall type was saved; the patients' intervals were not reset: ${faultText(sent.error)}`,
              },
        );
      }
    }
    return null;
  };
  const removeAll = async () => {
    const text = "Are you absolutely sure you want to delete all recalls of this type? It can't be undone.";
    if (!(await sure({ title: "Delete all recalls?", text, yes: "Delete", isDanger: true }))) return;
    const sent = await erase.save({ Path: { RecallTypeNum: number } });
    if (!sent.ok) return tell({ kind: "danger", text: faultText(sent.error) });
    tell({ kind: "done", text: `${sent.data.RecallsDeleted} recalls are deleted.` });
  };
  return (
    <RecordPanel
      title={row ? "Edit Recall Type" : "New Recall Type"}
      first={first}
      readOnly={readOnly}
      faultOf={faultOf}
      onSave={store}
      isSaving={isSaving || create.isSaving || setTriggers.isSaving || setPrefs.isSaving || setLinks.isSaving}
      onClose={onClose}
      fields={(draft) => [
        { kind: "text", name: "Description", label: "Description", required: true },
        {
          kind: "choice",
          name: "special",
          label: "Special Type",
          hint:
            draft.special === "Prophy"
              ? "Should include triggers for ChildProphy."
              : draft.special === "Perio"
                ? "Should include triggers."
                : undefined,
          choices: (Object.keys(specialNames) as Special[]).map((value) => ({ value, text: specialNames[value] })),
        },
        {
          kind: "text",
          name: "adultAge",
          label: "Adult from this age",
          hint: "Younger patients get this type instead of Prophy, with the triggers and the interval of Prophy.",
          letters: 4,
          isNumber: true,
          isOff: draft.special !== "ChildProphy",
        },
        {
          kind: "own",
          label: "codes",
          show: (_, set) => (
            <div className={styles.beside}>
              {draft.special !== "ChildProphy" && (
                <CodesField
                  label="Triggers"
                  hint="Procedures that trigger this recall type"
                  codes={practice.ProcedureCodes}
                  value={draft.triggers}
                  readOnly={readOnly}
                  onChange={(triggers) => set({ triggers })}
                />
              )}
              <CodesField
                label="Procedures on Appointment"
                codes={practice.ProcedureCodes}
                value={draft.procedures}
                readOnly={readOnly}
                onChange={(procedures) => set({ procedures })}
              />
            </div>
          ),
        },
        {
          kind: "own",
          label: "interval",
          isOff: draft.special === "ChildProphy",
          show: (_, set) => (
            <fieldset className={styles.ticks}>
              <legend>Default Interval</legend>
              <div className={styles.numbers}>
                {(["years", "months", "weeks", "days"] as const).map((name) => (
                  <TextField
                    key={name}
                    label={name.charAt(0).toUpperCase() + name.slice(1)}
                    letters={4}
                    inputMode="numeric"
                    value={draft[name]}
                    readOnly={readOnly}
                    onChange={(next) => set({ [name]: next })}
                  />
                ))}
              </div>
            </fieldset>
          ),
        },
        {
          kind: "own",
          label: "pattern",
          show: (_, set) => (
            <PatternField
              label="Time Pattern, when an appointment is made by itself"
              steps={draft.TimePattern}
              minutes={step}
              none="None"
              readOnly={readOnly}
              onChange={(TimePattern) => set({ TimePattern })}
            />
          ),
        },
        {
          kind: "switch",
          name: "AppendToSpecial",
          label: "Append to Special",
          hint: "Its procedures go on the appointment of the special type.",
        },
        {
          kind: "own",
          label: "blockouts",
          show: (_, set) => (
            <fieldset className={styles.ticks} disabled={readOnly}>
              <legend>Restrict to Specific Blockouts</legend>
              {defsOf(practice.Defs, "BlockoutTypes", { withHidden: true })
                .filter(({ IsHidden, DefNum }) => !IsHidden || blockouts.includes(DefNum))
                .map(({ DefNum, ItemName, IsHidden }) => (
                  <CheckField
                    key={DefNum}
                    label={IsHidden ? `${ItemName} (hidden)` : ItemName}
                    checked={draft.blockouts.includes(DefNum)}
                    onChange={(isOn) =>
                      set({
                        blockouts: isOn
                          ? [...draft.blockouts, DefNum]
                          : draft.blockouts.filter((one) => one !== DefNum),
                      })
                    }
                  />
                ))}
            </fieldset>
          ),
        },
      ]}
      buttons={() =>
        row &&
        Boolean(count) && (
          <Button
            kind="danger"
            busy={erase.isSaving}
            {...missing("SecurityAdmin")}
            {...(first.triggers.length > 0 && { why: "All triggers must first be deleted." })}
            onPress={() => void removeAll()}
          >
            {`Delete ${count} recalls`}
          </Button>
        )
      }
    />
  );
}

const pause = 1_500;

/** The sync runs on the server, also when one leaves the page. Whoever comes sees one that is running. */
function Sync({ isOld, readOnly, onStarted }: { isOld: boolean; readOnly: boolean; onStarted: () => void }) {
  const progress = useApi("getRecallSynchProgress", {}, { isOn: !readOnly, old: { types: [] } });
  const start = useSave("synchAllRecalls");
  const [fault, setFault] = useState<string | null>(null);
  const now = progress.data?.data;
  const runs = isRunning(now);
  const { refetch } = progress;
  // By the clock and not by the answers: two that are the same, or one that is lost, are no end.
  useEffect(() => {
    if (!runs) return;
    const timer = setInterval(() => void refetch({ cancelRefetch: false }), pause);
    return () => clearInterval(timer);
  }, [runs, refetch]);
  const ask = useAsk();
  const run = async () => {
    const text =
      "The recalls of all patients are worked out anew from the recall types as they are saved now: missing ones are added, and dates are changed, but not a due date that somebody entered by hand. How many change can't be told before; it is said when it is done.";
    if (!(await ask({ title: "Synchronize the recalls of all patients?", text, yes: "Synchronize", isCareful: true })))
      return;
    setFault(null);
    const saved = await start.save({});
    const code = saved.ok || !(saved.error instanceof ApiError) ? "" : saved.error.code;
    if (code === "job_disabled") setFault("Recall Sync is off in Workflow Setup: turn it on there, then try again.");
    else if (!saved.ok && code !== "run_in_progress") setFault(faultText(saved.error));
    else onStarted();
    void refetch();
  };
  return (
    <Card
      title="Recall Sync"
      actions={
        <Button
          {...(readOnly && { why: "You may look at it only." })}
          {...(runs && { why: "It is running." })}
          kind={isOld ? "primary" : "plain"}
          busy={start.isSaving}
          onPress={() => void run()}
        >
          Sync
        </Button>
      }
    >
      <p role="status">
        {fault ??
          (isOld && !runs ? "Recalls for all patients should be synchronized. Synchronize now?" : progressText(now))}
      </p>
    </Card>
  );
}

/** A setting of the server, with a version of its own. */
function SwitchProphyPerio({ readOnly }: { readOnly: boolean }) {
  const inputs = { Query: { Part: "Recalls" as const } };
  const answer = useApi("getSettingValues", inputs, { old: { types: ["settings.updated"] } });
  const { save } = useSave("updateSettingValues");
  const tell = useTell();
  const key = "Recalls.SwitchProphyPerio";
  const values = answer.data?.data.Values;
  if (!values || !(key in values)) return null;
  const set = async (isOn: boolean) => {
    const saved = await save(
      { ...inputs, Body: { Values: { [key]: isOn } } },
      // newest: nothing is typed for it, the row is what one sees
      { etag: answer.data?.etag, screens: [{ name: "getSettingValues", inputs }] },
    );
    if (!saved.ok) tell({ kind: "danger", text: faultText(saved.error) });
  };
  return (
    <Card title="Prophy and Perio">
      <SwitchField
        label="Automatically switch between the Prophy and Perio recall based on completed procedures"
        hint="Both types must have a trigger. A patient's recall switches with the next one that is completed."
        checked={values[key] === true}
        why={readOnly ? "You may look at it only." : undefined}
        onChange={(isOn) => void set(isOn)}
      />
    </Card>
  );
}
