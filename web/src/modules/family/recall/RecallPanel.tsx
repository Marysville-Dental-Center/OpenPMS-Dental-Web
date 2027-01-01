// SPDX-License-Identifier: AGPL-3.0-or-later
// The recalls of one patient: the list, and below it the one that is open.
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { MoneyField } from "../../../ui/MoneyField";
import { toCents, toDollars } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { Cancel, FamilyPanel, faultText, type Given, NotNow, type OfPatient } from "../insurance/FamilyPanel";
import type { Lists } from "../lists";
import { amount, date, interval, isPast, nameFL } from "../words";
import { changedText, isChanged, useDraft } from "../useDraft";
import styles from "./Recall.module.css";
import {
  changesOf,
  chooseType,
  creation,
  type Draft,
  disable,
  draftOf,
  faultOf,
  hasSeveral,
  isSame,
  newRecall,
  partFault,
  parts,
  prophyPerio,
} from "./recall";

type Recall = Schemas["Recall"];
type Triggers = Parameters<typeof prophyPerio>[2];

const title = "Recall";
/** The form of one that isn't there yet. */
const isNew = 0;
const blank = { data: newRecall, etag: null };

export const RecallPanel = ({ PatNum, RecallNum, onClose }: OfPatient & { RecallNum?: number | undefined }) => (
  <FamilyPanel PatNum={PatNum} title={title} onClose={onClose}>
    {(given) => <Loaded {...given} RecallNum={RecallNum} />}
  </FamilyPanel>
);

/** Brings the patient's recalls up to date. It is no fault of the person's when it fails: what is stored then stays. */
function useSynch(PatNum: number) {
  const { save } = useSave("synchRecalls");
  return useCallback(async () => {
    const done = await save({ Body: { PatNum } });
    return done.ok ? done.data.Items : undefined;
  }, [save, PatNum]);
}

function Loaded({ answer, lists, onScreen, onClose, RecallNum }: Given & { RecallNum: number | undefined }) {
  const { PatNum, Recalls = [], Family } = answer;
  const own = useMemo(() => Recalls.filter((one) => one.PatNum === PatNum), [Recalls, PatNum]);
  const more = useLists("RecallTriggers");
  const synch = useSynch(PatNum);
  const change = useSave("switchRecallType");
  const create = useSave("createRecall");
  const { mayLeave } = useSidePanel();
  const [open, setOpen] = useState<number | null>(RecallNum ?? own[0]?.RecallNum ?? null);
  const [fault, setFault] = useState<string | null>(null);
  const handle = useRef<Handle>(null);
  const [state, setState] = useState(noForm);

  // As the window does when it opens: procedures and appointments may have moved the dates since.
  const isSynched = useRef(false);
  const before = useRef({ own, reread: onScreen.reread });
  useEffect(() => {
    if (isSynched.current) return;
    isSynched.current = true;
    const { own: shown, reread } = before.current;
    void synch().then((now) => {
      if (now && !isSame(now, shown)) reread();
    });
  }, [synch]);

  const show = async (next: number) => {
    if (next === open || !(await mayLeave())) return;
    setFault(null);
    setOpen(next);
  };
  const triggers: Triggers = more.lists?.RecallTriggers ?? [];
  const { name, todo } = prophyPerio(own, lists, triggers);
  const setType = async () => {
    if (!(await mayLeave())) return;
    setFault(null);
    if (todo.does === "nothing") return setFault(todo.why);
    const { RecallTypeNum } = todo;
    const screens = [onScreen.screen];
    const done =
      todo.does === "switch"
        ? await change.save({ Path: { RecallNum: todo.RecallNum }, Body: { RecallTypeNum } }, { screens })
        : await create.save({ Body: { PatNum, RecallTypeNum } }, { screens });
    if (!done.ok) return setFault(faultText(done.error));
    setOpen(done.data.RecallNum ?? null);
    if (todo.does === "add") await synch();
    onScreen.reread();
  };
  const shown = own.find((one) => one.RecallNum === open);
  const given = { PatNum, lists, triggers, onScreen, onClose, synch, handle, onState: setState };
  const said = state.fault ?? fault;
  return (
    <Panel
      title={title}
      about={nameFL(Family.Members.find((one) => one.PatNum === PatNum) ?? {})}
      isWide
      onClose={onClose}
      {...(state.isThere && { onSave: async () => (await handle.current?.store()) ?? false })}
      isSaving={state.isSaving}
      isUnsaved={state.isUnsaved}
      message={said && <Bar kind="danger">{said}</Bar>}
      buttons={
        <>
          <Cancel onClose={onClose} />
          {state.isThere && shown && (
            <span className={styles.right}>
              <Button
                kind="danger"
                icon="delete"
                busy={state.isSaving}
                onPress={() => void handle.current?.deleteIt()}
              >
                Delete
              </Button>
            </span>
          )}
        </>
      }
    >
      {hasSeveral(own, lists) && (
        <Bar kind="warning">
          Multiple prophy and/or perio recalls detected. A patient should have only one prophy or perio recall, and the
          calculations will not work correctly otherwise.
        </Bar>
      )}
      <List recalls={own} lists={lists} open={open} onOpen={(one) => void show(one)} />
      <div className={styles.buttons}>
        <Button icon="add" onPress={() => void show(isNew)}>
          Add
        </Button>
        <Button
          busy={change.isSaving || create.isSaving}
          {...(!more.lists && { why: "The recall types are not here yet." })}
          onPress={() => void setType()}
        >
          {name}
        </Button>
      </div>
      {open === isNew ? (
        <Form key="new" {...given} read={blank} />
      ) : (
        shown && <Stored key={open} {...given} row={shown} />
      )}
    </Panel>
  );
}

function List({
  recalls,
  lists,
  open,
  onOpen,
}: {
  recalls: readonly Recall[];
  lists: Lists;
  open: number | null;
  onOpen: (RecallNum: number) => void;
}) {
  const today = useToday();
  const columns = useMemo<readonly Column<Recall>[]>(
    () => [
      {
        id: "type",
        head: "Type",
        width: 90,
        grow: 1,
        text: (one) => lists.find("RecallTypes", "RecallTypeNum", one.RecallTypeNum)?.Description ?? "",
      },
      {
        id: "previous",
        head: "Previous Date",
        width: 92,
        text: (one) => date(one.DatePrevious),
        sortBy: (one) => one.DatePrevious ?? null,
      },
      {
        id: "due",
        head: "Due Date",
        width: 92,
        text: (one) => date(one.DateDue),
        sortBy: (one) => one.DateDue ?? null,
        look: (one) => (isPast(one.DateDue, today) ? { isBold: true, ink: "#b22222" } : undefined),
      },
      {
        id: "scheduled",
        head: "Sched Date",
        width: 92,
        text: (one) => date(one.DateScheduled),
        sortBy: (one) => one.DateScheduled ?? null,
      },
      { id: "interval", head: "Interval", width: 66, text: (one) => interval(one.RecallInterval) },
      {
        id: "status",
        head: "Status",
        width: 84,
        grow: 1,
        text: (one) => lists.definition(one.RecallStatus)?.ItemName ?? "",
      },
      { id: "pattern", head: "Time Override", width: 90, isExtra: true, text: (one) => one.TimePatternOverride ?? "" },
      { id: "note", head: "Note", width: 120, grow: 2, isWrapped: true, text: (one) => noteOf(one) },
    ],
    [lists, today],
  );
  const selected = useMemo(() => new Set(open === null ? [] : [open]), [open]);
  return (
    <Grid
      label="Recalls"
      rows={recalls}
      columns={columns}
      rowKey={(one) => one.RecallNum ?? 0}
      selection="one"
      selected={selected}
      onSelect={(now) => {
        const [one] = now;
        if (typeof one === "number") onOpen(one);
      }}
      empty="No recalls."
    />
  );
}

/** Why it doesn't count just now, and the note. */
const noteOf = (one: Recall): string => {
  const until = date(one.DisableUntilDate);
  const balance = one.DisableUntilBalance ?? 0;
  return [
    one.IsDisabled && "Disabled",
    until && `Disabled until ${until}`,
    balance > 0 && `Disabled until balance ${amount(balance)}`,
    one.Note,
  ]
    .filter(Boolean)
    .join(", ");
};

/** What the panel's buttons do with the form. The panel and its list stay where they are while one goes from recall to recall. */
interface Handle {
  store: () => Promise<boolean>;
  deleteIt: () => Promise<void>;
}
interface State {
  isThere: boolean;
  isSaving: boolean;
  isUnsaved: boolean;
  fault: string | null;
}
const noForm: State = { isThere: false, isSaving: false, isUnsaved: false, fault: null };

interface FormProps {
  PatNum: number;
  lists: Lists;
  triggers: Triggers;
  onScreen: Given["onScreen"];
  onClose: () => void;
  synch: () => Promise<unknown>;
  handle: Ref<Handle>;
  onState: (state: State) => void;
}

/** Read anew for its version: somebody else may change it meanwhile. */
function Stored(props: FormProps & { row: Recall }) {
  const { row } = props;
  const { RecallNum = 0, DateTStamp } = row;
  const read = useApi("getRecall", { Path: { RecallNum } }, { old: { as: "getFamilyModule" } });
  const isOlder = read.data !== undefined && read.data.data.DateTStamp !== DateTStamp;
  const ask = useRef(read.refetch);
  // The list has a newer one: after a sync, or after Set Perio.
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once for each newer one
  useEffect(() => {
    if (isOlder) void ask.current();
  }, [DateTStamp]);
  const newest = async () => (await read.refetch()).data;
  if (read.data) return <Form {...props} read={read.data} newest={newest} />;
  return read.isError ? <NotNow error={read.error} onRetry={() => void read.refetch()} /> : <Loading />;
}

function Form({
  PatNum,
  lists,
  triggers,
  onScreen,
  onClose,
  synch,
  handle,
  onState,
  read,
  newest,
}: FormProps & {
  read: { data: Recall; etag: string | null };
  newest?: () => Promise<{ data: Recall; etag: string | null } | undefined>;
}) {
  const { now, etag, draft, setDraft, isUnsaved: isTyped, goOnWith } = useDraft(read, draftOf);
  const { RecallNum } = now;
  const today = useToday();
  const ask = useAsk();
  const create = useSave("createRecall");
  const update = useSave("updateRecall");
  const remove = useSave("deleteRecall");
  const [wrong, setWrong] = useState({ due: false, until: false, balance: false });
  const [fault, setFault] = useState<string | null>(null);
  const isUnsaved = isTyped || Object.values(wrong).includes(true);
  useUnsaved(isUnsaved);
  const change = (part: Partial<Draft>) => {
    setFault(null);
    setDraft((all) => ({ ...all, ...part }));
  };
  const note = (place: keyof typeof wrong, text: string | null) =>
    setWrong((all) => ({ ...all, [place]: text !== null }));

  const types = lists.all("RecallTypes").map((one) => ({ value: one.RecallTypeNum, text: one.Description }));
  const statuses = useMemo(() => {
    const shown = defsOf(lists.all("Defs"), "RecallUnschedStatus");
    const kept = lists.definition(now.RecallStatus);
    return [...shown, ...(kept && !shown.some((one) => one.DefNum === kept.DefNum) ? [kept] : [])].map((one) => ({
      value: one.DefNum,
      text: one.ItemName,
    }));
  }, [lists, now.RecallStatus]);
  const typeName = types.find((one) => one.value === draft.RecallTypeNum)?.text;

  const stop = (text: string) => {
    setFault(text);
    return false;
  };
  const finish = async () => {
    await synch();
    onScreen.reread();
    onClose();
    return true;
  };
  const store = async () => {
    const why = faultOf(draft, Object.values(wrong).includes(true));
    if (why) return stop(why);
    const screens = [onScreen.screen];
    if (!RecallNum) {
      const made = await create.save({ Body: creation(draft, PatNum) }, { screens });
      return made.ok ? finish() : stop(faultText(made.error));
    }
    const changes = changesOf(draft, now);
    if (Object.keys(changes).length === 0) {
      onClose();
      return true;
    }
    const saved = await update.save({ Path: { RecallNum }, Body: changes }, { etag, screens });
    if (saved.ok) return finish();
    const newer = isChanged(saved.error) ? await newest?.() : undefined;
    if (!newer) return stop(faultText(saved.error));
    goOnWith(newer);
    return stop(changedText);
  };
  const deleteIt = async () => {
    if (!RecallNum) return;
    const text = date(now.DatePrevious)
      ? "This recall should not normally be deleted because the Previous Date has a value.  You should use the Disabled check box instead.  But if you are just deleting a duplicate, it's ok to continue.  Recalls cannot be deleted unless all recall procedures have been deleted for this patient."
      : `${typeName ?? "It"} is then gone from the patient's recalls.`;
    if (!(await ask({ title: "Delete this recall?", text, yes: "Delete", isDanger: true }))) return;
    const gone = await remove.save({ Path: { RecallNum } }, { etag, screens: [onScreen.screen] });
    if (gone.ok) await finish();
    else setFault(faultText(gone.error));
  };
  useImperativeHandle(handle, () => ({ store, deleteIt }));
  const isSaving = create.isSaving || update.isSaving || remove.isSaving;
  useEffect(() => onState({ isThere: true, isSaving, isUnsaved, fault }), [onState, isSaving, isUnsaved, fault]);
  useEffect(() => () => onState(noForm), [onState]);
  return (
      <Section title={RecallNum ? (typeName ?? "Edit Recall") : "New recall"}>
        <Fields columns={4}>
          <ChoiceField
            label="Type"
            value={draft.RecallTypeNum}
            choices={types}
            readOnly={Boolean(RecallNum)}
            onChange={(RecallTypeNum) => {
              const type = lists.find("RecallTypes", "RecallTypeNum", RecallTypeNum);
              if (type) change(chooseType(draft, type, triggers, today));
            }}
            required
          />
          <TextField label="Previous Date" value={date(now.DatePrevious)} onChange={() => {}} readOnly />
          <TextField label="Calculated Due Date" value={date(now.DateDueCalc)} onChange={() => {}} readOnly />
          <DateField
            label="Actual Due Date"
            value={draft.DateDue}
            readOnly={draft.IsDisabled}
            onChange={(DateDue, text) => {
              change({ DateDue });
              note("due", text);
            }}
          />
          <PickField
            label="Status"
            value={draft.RecallStatus}
            choices={statuses}
            none="None"
            canBeNone
            onChange={(RecallStatus) => change({ RecallStatus })}
          />
          <TextField label="Scheduled Date" value={date(now.DateScheduled)} onChange={() => {}} readOnly />
          <DateField
            label="Disable until date"
            value={draft.DisableUntilDate}
            onChange={(DisableUntilDate, text) => {
              change({ DisableUntilDate });
              note("until", text);
            }}
          />
          <MoneyField
            label="Until balance is below"
            value={draft.DisableUntilBalance === 0 ? null : toCents(draft.DisableUntilBalance)}
            onChange={(value, text) => {
              change({ DisableUntilBalance: toDollars(value ?? 0) });
              note("balance", text);
            }}
          />
        </Fields>
        <fieldset className={styles.interval}>
          <legend>Recall Interval</legend>
          <Fields columns={4}>
            {parts.map((part) => (
              <TextField
                key={part}
                label={part}
                value={draft.interval[part]}
                inputMode="numeric"
                fault={partFault(part, draft.interval[part])}
                onChange={(text) => change({ interval: { ...draft.interval, [part]: text } })}
              />
            ))}
          </Fields>
        </fieldset>
        <Fields>
          <TextField
            label="Time Pattern Override"
            hint="Only /'s and X's"
            maxLength={255}
            value={draft.TimePatternOverride}
            onChange={(TimePatternOverride) => change({ TimePatternOverride })}
          />
          <div className={styles.checks}>
            <CheckField label="Schedule ASAP" checked={draft.isAsap} onChange={(isAsap) => change({ isAsap })} />
            <CheckField
              label="Always Disabled"
              checked={draft.IsDisabled}
              onChange={(isOn) => {
                change(disable(draft, isOn, now));
                note("due", null);
              }}
            />
          </div>
        </Fields>
        <NoteField
          label="Administrative Note"
          hint="This note is deleted every time the recall is reset."
          rows={2}
          value={draft.Note}
          onChange={(Note) => change({ Note })}
        />
      </Section>
  );
}
