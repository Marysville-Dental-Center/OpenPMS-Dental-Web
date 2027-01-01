// SPDX-License-Identifier: AGPL-3.0-or-later
// The group note (FormProcGroup in the Windows app): its text, its day and provider, and the procedures it is for. A locked one is added to.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { shortDate, useToday } from "../../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Mark } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import type { Lists } from "../lists";
import { type Live, useNow } from "../live";
import { dateAndTime, type Line } from "../rows";
import { counted } from "../saves";
import { faultOf } from "./merge";
import styles from "./Note.module.css";
import { Addition, NoteText, useNoteEdit } from "./NoteText";
import { whyNotRearrange } from "./rights";
import { draftOf, type GroupDraft, type GroupWindow, newDraft, useGroupNotes, whyNotAttach } from "./useGroupNotes";

const providerChoices = (lists: Lists, now: number | null) =>
  [...new Set([...(now ? [now] : []), ...lists.providers.map((one) => one.ProvNum)])].map((value) => ({
    value,
    text: lists.provider(value)?.Abbr ?? String(value),
  }));

// ---- A new one -------------------------------------------------------------------------------------------------------------------------

export function NewGroupNote({ live, PatNum, lines }: { live: Live; PatNum: number; lines: readonly Line[] }) {
  const { close } = useSidePanel();
  const { lists } = useNow(live);
  const today = useToday();
  const { create, isSaving } = useGroupNotes(PatNum);
  const [start] = useState(() => newDraft(lines, lists.isOn("ProcGroupNoteDoesAggregate")));
  const [draft, setDraft] = useState<GroupDraft>(start);
  const fault = faultOf(draft.note);
  // As the API fills it in when nothing is chosen: the last day of its procedures.
  const day =
    lines
      .map((line) => line.day ?? "")
      .toSorted()
      .at(-1) || today;
  const save = async (isLocked = false) => {
    if (fault) return false;
    const joined = start.joined.filter((one) => draft.procNums.includes(one));
    const isSaved = await create({ ...draft, joined }, start.procNums, { isLocked });
    return isSaved;
  };
  return (
    <Panel
      title="Group Note"
      about={`New, for ${counted(draft.procNums.length, "procedure")}`}
      onClose={close}
      onSave={async () => {
        const isSaved = await save();
        if (isSaved) close();
        return isSaved;
      }}
      isSaving={isSaving}
      isUnsaved={draft !== start}
      buttons={
        lists.isOn("ProcLockingIsAllowed") && (
          <Button busy={isSaving} onPress={() => void save(true).then((isSaved) => isSaved && close())}>
            Save and Lock
          </Button>
        )
      }
    >
      <NoteField
        label="Notes"
        rows={8}
        value={draft.note}
        onChange={(note) => setDraft({ ...draft, note })}
        fault={fault}
        {...(!start.note && { hint: "Left empty, the practice's default note goes in." })}
      />
      <Structure live={live} day={day} draft={draft} onChange={setDraft} />
    </Panel>
  );
}

// ---- One that is there -----------------------------------------------------------------------------------------------------------------

export function GroupNotePanel(props: { live: Live; PatNum: number; ProcNum: number; isAudit: boolean }) {
  const { close } = useSidePanel();
  const shown = { PatNums: [props.PatNum] };
  const { data, error, refetch } = useApi(
    "getProcedureGroupNote",
    { Path: { ProcNum: props.ProcNum } },
    { shown, isReread: true },
  );
  if (data) return <Open {...props} window={data.data} />;
  return (
    <Panel title="Group Note" onClose={close}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading>Reading the group note</Loading>
      )}
    </Panel>
  );
}

function Open(props: { live: Live; PatNum: number; isAudit: boolean; window: GroupWindow }) {
  const { live, PatNum, isAudit, window } = props;
  const { close } = useSidePanel();
  const { lists } = useNow(live);
  const { User } = useSession().session;
  const rights = useRights();
  const groups = useGroupNotes(PatNum);
  const edit = useNoteEdit(props);
  const [rest, setRest] = useState<Omit<GroupDraft, "note"> | null>(null);
  const [addition, setAddition] = useState("");

  const { draft, facts, fault } = edit;
  const arranging = whyNotRearrange(facts, isAudit, User.UserNum, rights);
  const isSaving = edit.isSaving || groups.isSaving;
  const whole: GroupDraft = { ...draftOf(window), ...rest, note: edit.text };

  /** The day, provider and procedures, with the text when that is changed too: one save for all of it. */
  const saveAll = async (isLocked = false) => {
    if (!rest && !isLocked) return edit.save();
    if (fault) return false;
    const before = draft ? { ...window, Note: draft.begun.note, ProcNoteNum: draft.begun.ProcNoteNum } : window;
    const isSaved = edit.settle(await groups.save(before, whole, { isLocked }));
    if (isSaved) setRest(null);
    return isSaved;
  };
  const append = async () => {
    const isSaved = addition.trim() !== "" && (await edit.append(addition));
    if (isSaved) setAddition("");
    return isSaved;
  };

  const isInvalid = window.ProcStatus === "D";
  const removing = isAudit
    ? arranging
    : window.IsLocked
      ? [
          rights.missing("ProcDelete", { day: window.DateEntryC ?? undefined }),
          rights.missing("GroupNoteEditSigned"),
        ].find((one) => blockedText(one))
      : arranging;
  const signed = facts.signers.map((signer) => lists.user(signer)?.UserName).filter(Boolean);
  return (
    <Panel
      title="Group Note"
      about={
        <span className={styles.row}>
          {[shortDate(window.ProcDate ?? null), lists.user(window.UserNum)?.UserName, dateAndTime(window.EntryDateTime)]
            .filter(Boolean)
            .join(", ")}
          {window.IsLocked && !isInvalid && <Mark>Locked</Mark>}
          {isInvalid && <Mark kind="danger">Invalid</Mark>}
          {signed.length > 0 && <Mark kind="good">{`Signed: ${signed.join(", ")}`}</Mark>}
        </span>
      }
      onClose={close}
      onSave={() => (window.IsLocked ? append() : saveAll())}
      isSaving={isSaving}
      isUnsaved={rest !== null || addition.trim() !== ""}
      buttons={
        !isInvalid && (
          <>
            <Button
              kind="danger"
              busy={isSaving}
              onPress={() =>
                void groups.remove(window).then((isGone) => {
                  if (!isGone) return;
                  edit.drop();
                  close();
                })
              }
              {...removing}
            >
              {window.IsLocked ? "Invalidate" : "Delete"}
            </Button>
            {lists.isOn("ProcLockingIsAllowed") && !window.IsLocked && (
              <Button busy={isSaving} onPress={() => void saveAll(true)} {...arranging}>
                Lock
              </Button>
            )}
          </>
        )
      }
    >
      {window.IsLocked ? (
        <>
          <p className={styles.words}>{window.Note}</p>
          {!isInvalid && <Addition edit={edit} value={addition} onChange={setAddition} />}
        </>
      ) : (
        <NoteText edit={edit} />
      )}
      <Structure
        live={live}
        day={window.ProcDate ?? null}
        draft={whole}
        onChange={({ note: _, ...next }) => setRest(next)}
        why={blockedText(arranging)}
      />
    </Panel>
  );
}

// ---- Day, provider, procedures ---------------------------------------------------------------------------------------------------------

const columns: readonly Column<Line>[] = [
  { id: "date", head: "Date", width: 84, text: (line) => shortDate(line.day), sortBy: (line) => line.day },
  { id: "status", head: "Stat", width: 40, text: (line) => line.status },
  { id: "tooth", head: "Th", width: 40, text: (line) => line.tooth },
  { id: "surfaces", head: "Surf", width: 48, text: (line) => line.surfaces },
  { id: "description", head: "Description", width: 130, grow: 1, text: (line) => line.description },
];
const rowKey = (line: Line) => line.row.ObjectNum;

function Structure({
  live,
  day,
  draft,
  onChange,
  why,
}: {
  live: Live;
  /** The day it has when none is chosen. */
  day: string | null;
  draft: GroupDraft;
  onChange: (draft: GroupDraft) => void;
  /** Why it can only be read. */
  why?: string | undefined;
}) {
  const { lines, lists } = useNow(live);
  const today = useToday();
  const [isAdding, setAdding] = useState(false);
  const [marked, setMarked] = useState<ReadonlySet<Key>>(new Set());
  const mayBeLater = lists.isOn("FutureTransDatesAllowed");
  const all = [...lines.values()];
  const attached = draft.procNums.flatMap((one) => lines.get(`Procedure ${one}`) ?? []);
  const others = all.filter(
    (line) => !draft.procNums.includes(line.row.ObjectNum) && whyNotAttach(line, today, mayBeLater) === null,
  );
  const shown = isAdding ? others : attached;
  const numbers = shown.map(rowKey).filter((one) => marked.has(one));
  const change = (procNums: readonly number[]) => {
    onChange({ ...draft, procNums });
    setMarked(new Set());
    setAdding(false);
  };
  return (
    <>
      <Fields>
        <DateField
          label="Date"
          value={draft.day ?? day}
          readOnly={why !== undefined}
          onChange={(next) => onChange({ ...draft, day: next })}
        />
        <ChoiceField
          label="Provider"
          value={draft.provider}
          none="By its procedures"
          readOnly={why !== undefined}
          choices={providerChoices(lists, draft.provider)}
          onChange={(provider) => onChange({ ...draft, provider })}
        />
      </Fields>
      <Section
        title={isAdding ? "Procedures to add" : "Procedures"}
        actions={
          <>
            {isAdding ? (
              <Button
                onPress={() => change([...draft.procNums, ...numbers])}
                {...(numbers.length === 0 && { why: "Mark a row first." })}
              >
                {numbers.length > 0 ? `Add ${numbers.length}` : "Add"}
              </Button>
            ) : (
              <Button
                kind="subtle"
                onPress={() => change(draft.procNums.filter((one) => !marked.has(one)))}
                {...(why ? { why } : numbers.length === 0 && { why: "Mark a row first." })}
              >
                Remove
              </Button>
            )}
            <Button
              kind="subtle"
              icon={isAdding ? "close" : "add"}
              onPress={() => {
                setAdding(!isAdding);
                setMarked(new Set());
              }}
              {...(why && { why })}
            >
              {isAdding ? "Cancel" : "Add Others"}
            </Button>
          </>
        }
      >
        <div className={styles.list}>
          <Grid
            label={isAdding ? "Procedures to add" : "Procedures of the group note"}
            rows={shown}
            columns={columns}
            rowKey={rowKey}
            selection="many"
            selected={marked}
            onSelect={setMarked}
            startsCompact
            empty={isAdding ? "No other procedure can be attached." : "No procedures."}
          />
        </div>
      </Section>
    </>
  );
}
