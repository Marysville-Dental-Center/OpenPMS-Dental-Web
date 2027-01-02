// SPDX-License-Identifier: AGPL-3.0-or-later
// The popups of a patient and of everybody in the family and the super family, and writing one (FormPopupsForFam, FrmPopupEdit, FrmPopupAudit).
import { useState } from "react";
import { otherText, useBegun } from "../../app/begun";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { type Lists, prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { nameOf } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { dayWords, timeText, useToday } from "../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import { End, useEnd, useMoment } from "./End";
import { type Entry, entriesOf, inOrder, type SortColumn, sortColumns, useSaid } from "./entries";
import styles from "./Popups.module.css";
import {
  changesOf,
  type Draft,
  draftOf,
  faultOf,
  isOwn,
  lastEdit,
  levelChoices,
  levelNames,
  newBody,
  type Row,
  stateOf,
  usualMinutes,
  versionsOf,
} from "./rules";
import { lastSeen } from "./seen";

type Known = Lists<"Userods" | "Prefs">;
const userName = ({ Userods }: Known, number: number | null | undefined): string =>
  Userods.find(({ UserNum }) => UserNum === number)?.UserName ?? "";

/** For the new one, which has no number yet. */
const fresh = 0;

export function PopupsPanel({
  PatNum,
  edits,
  begins,
  onClose,
}: {
  PatNum: number;
  /** One that is open for changing at once. */
  edits?: number;
  /** What a new one begins with, which is open at once. */
  begins?: string | undefined;
  onClose: () => void;
}) {
  const [withArchived, setWithArchived] = useState(false);
  const inputs = { Query: { PatNum, ...(withArchived && { WithArchived: true }) } };
  const answer = useApi("listFamilyPopups", inputs, { keepsLast: true });
  const { lists, error, refetch } = useLists("Userods", "Prefs");
  const [open, setOpen] = useState<number | null>(begins === undefined ? (edits ?? null) : fresh);
  /** For the first new one only. */
  const [begun, setBegun] = useState(begins);
  const { mayLeave } = useSidePanel();
  /** A form that is open may have something typed. */
  const asking = (then: () => void) => () => void mayLeave().then((isFree) => isFree && then());
  const [sort, setSort] = useState<SortColumn | "">("");
  const [isDown, setDown] = useState(false);
  const said = useSaid(PatNum);
  const rows = answer.data?.data.Items;
  const columns = sortColumns.filter((one) => one !== "Deleted" || withArchived);
  const column = columns.find((one) => one === sort) ?? "";
  const entries = inOrder(entriesOf(rows ?? [], said, PatNum), column, isDown);
  const wrong = rows ? (lists ? null : error) : answer.error;
  const trouble = wrong ? troubleOf(wrong) : null;
  const screens: readonly Screen[] = [
    { name: "listFamilyPopups", inputs },
    // Of this one the card over the page shows what comes up.
    ...(withArchived ? [{ name: "listFamilyPopups" as const, inputs: { Query: { PatNum } } }] : []),
  ];
  const shared = {
    PatNum,
    screens,
    onEnd: () => {
      setOpen(null);
      setBegun(undefined);
    },
  };
  return (
    <Panel
      title="Popups"
      onClose={asking(onClose)}
      buttons={<CheckField label="Show Deleted" checked={withArchived} onChange={setWithArchived} />}
    >
      {trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            void answer.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : !rows || !lists ? (
        <Loading />
      ) : (
        <>
          {entries.length > 1 && (
            <div className={styles.sorting}>
              <ChoiceField
                label="Sort"
                value={column}
                choices={[
                  { value: "" as const, text: "As they come up" },
                  ...columns.map((value) => ({ value, text: value })),
                ]}
                onChange={setSort}
              />
              {column && <CheckField label="Descending" checked={isDown} onChange={setDown} />}
            </div>
          )}
          {entries.length === 0 ? (
            <Empty title="No popups in this family" />
          ) : (
            <ul className={styles.rows} aria-label="Popups">
              {entries.map((entry) => (
                <li key={entry.key}>
                  {!entry.row ? (
                    <SaidLine entry={entry} />
                  ) : open === entry.row.PopupNum ? (
                    <Form row={entry.row} lists={lists} {...shared} />
                  ) : (
                    <Line row={entry.row} lists={lists} onEdit={asking(() => setOpen(entry.row?.PopupNum ?? null))} />
                  )}
                </li>
              ))}
            </ul>
          )}
          {open === fresh ? (
            <Form lists={lists} begins={begun} {...shared} />
          ) : (
            <div className={styles.line}>
              <Button icon="add" onPress={asking(() => setOpen(fresh))}>
                New popup
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

/** What an automation has said. It is no popup of the patient, so there is nothing to change here. */
function SaidLine({ entry }: { entry: Entry }) {
  const inPractice = useInPractice();
  return (
    <>
      <div className={styles.line}>
        <strong>{entry.name}</strong>
        <Mark kind="plain">{entry.level}</Mark>
        <span className={styles.space} />
        {entry.seen !== null && (
          <span className={styles.quiet}>
            {`last viewed ${timeText(inPractice(new Date(entry.seen).toISOString()).minutes)}`}
          </span>
        )}
        <Button kind="subtle" icon="edit" iconOnly why="To edit automations go to Setup | Manage | Automation">
          {`Open the automation's popup for ${entry.name}`}
        </Button>
      </div>
      <p className={styles.text}>{entry.text}</p>
    </>
  );
}

function Line({ row, lists, onEdit }: { row: Row; lists: Known; onEdit: () => void }) {
  const today = useToday();
  const state = stateOf(row, today);
  const isEnded = state === "Deleted" || state === "Disabled";
  const day = row.DateTimeEntry?.slice(0, 10);
  const inPractice = useInPractice();
  const seen = lastSeen(row.PopupNum ?? 0);
  return (
    <>
      <div className={styles.line}>
        <strong>{nameOf(row)}</strong>
        <Mark kind={row.PopupLevel === "Patient" ? "plain" : "accent"}>{levelNames[row.PopupLevel ?? "Patient"]}</Mark>
        {state && <Mark kind={isEnded ? "plain" : "attention"}>{state}</Mark>}
        <span className={styles.space} />
        <span className={styles.quiet}>
          {[
            [userName(lists, row.UserNum), day && dayWords(day, today)].filter(Boolean).join(", "),
            seen !== null && `last viewed ${timeText(inPractice(new Date(seen).toISOString()).minutes)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <Button kind="subtle" icon={row.IsArchived ? "history" : "edit"} iconOnly onPress={onEdit}>
          {`Open the popup for ${nameOf(row)}`}
        </Button>
      </div>
      <p className={`${styles.text} ${isEnded ? styles.ended : ""}`}>{row.Description}</p>
    </>
  );
}

/** A new one, or one that is there: text, for whom, until when. */
function Form({
  row,
  begins,
  PatNum,
  screens,
  lists,
  onEnd,
}: {
  row?: Row;
  begins?: string | undefined;
  PatNum: number;
  screens: readonly Screen[];
  lists: Known;
  onEnd: () => void;
}) {
  const endAfter = useEnd();
  const [first] = useState<Draft>(() => {
    if (row) return draftOf(row);
    const minutes = usualMinutes(prefOf(lists.Prefs, "PopupsDisableTimeSpan"));
    return { text: "", level: "Patient", end: minutes === null ? null : endAfter(minutes) };
  });
  const [draft, setDraft] = useState(begins === undefined ? first : { ...first, text: begins });
  const [isEndUnread, setEndUnread] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const [hasHistory, setHistory] = useState(row?.IsArchived === true);
  const { UserNum } = useSession().session.User;
  const { missing } = useRights();
  const tell = useTell();
  const ask = useAsk();
  const create = useSave("createPopup");
  const update = useSave("updatePopup");
  const superFamily = useApi("getPatient", { Path: { PatNum: row?.PatNum ?? PatNum } }).data?.data.SuperFamily;
  const isChanged = draft !== first;
  // It is open, so somebody is at it.
  const began = useBegun(
    true,
    row && {
      Description: row.Description,
      PopupLevel: row.PopupLevel,
      DateTimeDisabled: row.DateTimeDisabled,
      ETag: row.ETag,
    },
  );
  useUnsaved(isChanged);
  const allowed = !row || isOwn(row, UserNum) ? {} : missing("PopupEdit");
  const readOnly = row?.IsArchived === true || Boolean(allowed.needs || allowed.why);
  const Path = { PopupNum: row?.PopupNum ?? 0 };

  const end = (saved: { ok: true } | { ok: false; error: unknown }) => {
    if (saved.ok) return onEnd();
    began.refused(saved.error);
    const { title, text } = troubleOf(saved.error);
    tell({ kind: "danger", text: `${title}. ${text}` });
  };
  const save = async () => {
    const wrong = faultOf(draft, isEndUnread);
    setFault(wrong);
    if (wrong) return;
    if (!row) return end(await create.save({ Body: newBody(PatNum, draft) }, { screens }));
    const Body = changesOf(draft, began.first ?? row);
    if (Object.keys(Body).length === 0) return onEnd();
    end(await update.save({ Path, Body }, { etag: (began.from ?? row).ETag, screens }));
  };
  // It warns of something, so it never goes by one press. The API doesn't take it back; to read it stays in the list, with "Show Deleted".
  const remove = async () => {
    if (!row) return;
    const isMeant = await ask({
      title: `Delete the popup of ${nameOf(row)}?`,
      text: "It comes up for nobody any more. It can still be read with Show Deleted.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isMeant) return;
    const saved = await update.save({ Path, Body: { IsArchived: true } }, { etag: row.ETag, screens });
    end(saved);
    if (saved.ok) tell({ kind: "done", text: "Popup deleted." });
  };
  return (
    <div className={styles.form}>
      <h3>{row ? `Popup for ${nameOf(row)}` : "New popup"}</h3>
      {row && <Dates row={row} lists={lists} />}
      {row && !row.IsArchived && began.isOther && <Bar kind="warning">{otherText(row.Description)}</Bar>}
      <NoteField
        kind="Popup"
        label="Text"
        labelHidden
        value={draft.text}
        readOnly={readOnly}
        fault={fault}
        onChange={(text) => setDraft({ ...draft, text })}
      />
      <Fields>
        <ChoiceField
          label="For"
          value={draft.level}
          readOnly={readOnly}
          choices={levelChoices(Boolean(superFamily), row?.PopupLevel).map((value) => ({
            value,
            text: levelNames[value],
          }))}
          onChange={(level) => setDraft({ ...draft, level })}
        />
      </Fields>
      <End
        value={draft.end}
        readOnly={readOnly}
        onChange={(next, isWrong) => {
          setDraft({ ...draft, end: next });
          setEndUnread(isWrong);
        }}
      />
      <div className={styles.line}>
        {!row?.IsArchived && (
          <Button kind="primary" {...allowed} busy={create.isSaving || update.isSaving} onPress={() => void save()}>
            Save
          </Button>
        )}
        <Button onPress={onEnd}>{isChanged ? "Cancel" : "Back"}</Button>
        {row && !row.IsArchived && (
          <Button kind="subtle" icon="remove" {...allowed} onPress={() => void remove()}>
            Delete
          </Button>
        )}
        {row && (
          <Button kind="subtle" icon="history" pressed={hasHistory} onPress={() => setHistory(!hasHistory)}>
            Audit Trail
          </Button>
        )}
      </div>
      {row && hasHistory && <Versions row={row} lists={lists} />}
    </div>
  );
}

/** Who wrote it and when, and when its text was changed last. */
function Dates({ row, lists }: { row: Row; lists: Known }) {
  const at = useMoment();
  const older = useApi("listPopups", { Query: { PopupNumArchive: row.PopupNum ?? 0 } }).data?.data.Items;
  const changed = older && lastEdit(older);
  return (
    <p className={styles.quiet}>
      {[
        [userName(lists, row.UserNum), row.DateTimeEntry && at(row.DateTimeEntry)].filter(Boolean).join(", "),
        changed && `changed ${at(changed)}`,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}

function Versions({ row, lists }: { row: Row; lists: Known }) {
  const at = useMoment();
  const answer = useApi("listPopups", { Query: { PopupNumArchive: row.PopupNum ?? 0 } });
  const items = answer.data?.data.Items;
  if (!items) return answer.error ? <p>{troubleOf(answer.error).title}</p> : <Loading />;
  return (
    <ul className={styles.rows} aria-label="Audit Trail">
      {versionsOf(row, items)
        .toReversed()
        .map((one) => (
          <li key={one.number}>
            <span className={styles.quiet}>
              {[
                userName(lists, one.user),
                one.time && at(one.time),
                levelNames[one.level],
                one.end && `until ${at(one.end)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <p className={styles.text}>{one.text}</p>
          </li>
        ))}
    </ul>
  );
}
