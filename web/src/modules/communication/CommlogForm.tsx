// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of a commlog, new or stored. A new one saves itself while one writes, if the practice wants that; closed without Save it is
// deleted again. One that was there before is only changed by Save.
import { useEffect, useRef, useState } from "react";
import { ApiError, ask as askApi, currentSession } from "../../api/client";
import { AutoNotePanel } from "../../app/AutoNote";
import { hasPrompts, insertAt } from "../../app/autoNotes";
import { useInPractice, useNow } from "../../app/clock";
import { isPrefOn, type Lists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { nameOf, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { isForThisTry, mayBeDone, type Saved, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { shortDate, timeText } from "../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { TimeField } from "../../ui/TimeField";
import styles from "./commlog.module.css";
import {
  categoryOf,
  type Draft,
  type Drawn,
  draftOf,
  type Faults,
  faultsOf,
  isSame,
  joined,
  modes,
  newDraft,
  typesOf,
  ways,
} from "./draft";
import { Entry, type Outcome, type Stored, type Wire } from "./entry";
import { History } from "./History";
import { SignBox } from "./SignBox";

/** As in the Windows app: every ten seconds, if there is something new. */
const pause = 10_000;
const title = "Commlog";

const wordsOf = (error: unknown): string => {
  if (error instanceof ApiError && error.code === "card_number")
    return "The note has a card number, and a signed note is stored as it is. Take the number out and sign again.";
  if (error instanceof ApiError && error.code === "text_message")
    return "Not allowed to delete a commlog attached to a text message.";
  const { title, text } = troubleOf(error);
  return [title, text]
    .filter(Boolean)
    .join(". ")
    .replace(/([.?!])\. /g, "$1 ");
};

/** How the page talks to the API about one entry. */
function useWire(): Wire {
  const { save: create } = useSave("createCommlog", { hasOwnRule: true });
  const { save: update } = useSave("updateCommlog");
  const { save: remove } = useSave("deleteCommlog");
  /** The entry that got no answer. */
  const lost = useRef<Saved<"createCommlog"> | null>(null);
  return {
    create: async (Body) => {
      const answer = await create({ Body });
      // The sign-in has ended, or the server is away: of the one before it that says nothing. It stays open, or another text would be entered beside it.
      if (lost.current && !answer.ok && isForThisTry(answer.error)) return lost.current;
      lost.current = !answer.ok && mayBeDone(answer.error) ? answer : null;
      return answer;
    },
    update: (CommlogNum, Body, etag) => update({ Path: { CommlogNum }, Body }, { etag }),
    remove: (CommlogNum, Reason, etag) =>
      remove({ Path: { CommlogNum }, ...(Reason !== "Deleted" && { Query: { Reason } }) }, { etag }),
    read: async (CommlogNum) => {
      const { data, etag } = await askApi("getCommlog", { Path: { CommlogNum } });
      return { commlog: data, etag };
    },
  };
}

export function CommlogForm({
  of,
  lists,
  onClose,
}: {
  of: { PatNum: number } | Stored;
  lists: Lists<"Defs" | "Prefs" | "Userods">;
  onClose: () => void;
}) {
  const zone = useInPractice();
  const now = useNow();
  const tell = useTell();
  const ask = useAsk();
  const rights = useRights();
  const wire = useWire();
  const stored = "commlog" in of ? of : null;
  const isNew = stored === null;
  const isOfReferral = Boolean(stored?.commlog.ReferralNum);
  const omitsDefaults = isNew && isPrefOn(lists.Prefs, "EnterpriseCommlogOmitDefaults");
  const savesItself = isNew && isPrefOn(lists.Prefs, "CommLogAutoSave");

  const [entry] = useState(() => new Entry(wire, zone, of));
  /** What the fields began with, or what a colleague has made of it since. */
  const [base, setBase] = useState<Draft>(() =>
    stored ? draftOf(stored.commlog, zone) : newDraft(now, lists.Defs, omitsDefaults),
  );
  const [draft, setDraft] = useState(base);
  const [typedWrong, setTypedWrong] = useState({ day: false, minutes: false });
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [isCleared, setCleared] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** What a colleague changed too. */
  const [both, setBoth] = useState<readonly string[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [notSaved, setNotSaved] = useState<string | null>(null);
  /** No answer came to a save, also not when it went again. Nothing goes out by itself until Retry or Save has found out. */
  const [isOpen, setOpen] = useState(false);
  const [isRetrying, setRetrying] = useState(false);
  const [busy, setBusy] = useState<"saving" | "deleting" | null>(null);
  const [wasTried, setTried] = useState(false);
  /** An auto note is composed: where in the note it goes, or the note whose prompts are answered. */
  const [auto, setAuto] = useState<{ at: number } | { text: string } | null>(null);

  const PatNum = stored ? stored.commlog.PatNum : "PatNum" in of ? of.PatNum : null;
  const { rows } = usePatients(PatNum ? [PatNum] : []);
  const patient = rows?.[0];
  const blocked = isNew
    ? rights.missing("CommlogCreate")
    : isOfReferral
      ? {}
      : rights.missing("CommlogEdit", { day: draftOf(stored.commlog, zone).day ?? undefined });
  const why = blockedText(blocked);
  const readOnly = why !== undefined || busy !== null;

  const isChanged = !isSame(draft, base) || typedWrong.day || typedWrong.minutes || drawn !== null || isCleared;
  const isUnsaved = isChanged || savedAt !== null || isOpen;
  useUnsaved(isUnsaved);

  const take = (theirs: Draft) => {
    const { draft: next, both } = joined(base, theirs, draft);
    setBase(theirs);
    setDraft(next);
    setBoth(both);
    return both;
  };

  // A colleague has changed the entry that is open here.
  // newest: the save takes its own from `entry`, which puts both together (joined)
  const etag = stored?.etag;
  const seen = useRef(etag);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another version counts
  useEffect(() => {
    if (!stored || etag === seen.current) return;
    seen.current = etag;
    entry.takes(stored);
    take(draftOf(stored.commlog, zone));
  }, [etag]);

  /** What to say about a save that didn't work. Nothing, if the bar about what both changed says it. */
  const wrongWith = (outcome: Extract<Outcome, { ok: false }>): string | null => {
    if (!outcome.theirs) return wordsOf(outcome.error);
    return take(outcome.theirs).length > 0
      ? null
      : "Someone else changed this commlog just now. Their change stands here too. Look at it, then save again.";
  };

  const faults = faultsOf(draft, omitsDefaults);
  const hasFaults = Object.keys(faults).length > 0;

  // ---- By itself -------------------------------------------------------------------------------------------------------------------

  const [me] = useState(() => currentSession()?.User.UserNum);
  const isStillMe = () => currentSession()?.User.UserNum === me;
  const saveItself = async () => {
    if (!savesItself || busy || why !== undefined || !isStillMe()) return;
    // One without an answer goes again whatever stands here now.
    const isWaiting = entry.openAs !== null;
    if (hasFaults && !isWaiting) return;
    // Nothing is entered before something was written.
    if (!isWaiting && (entry.saved ? isSame(entry.saved, draft) : !draft.note.trim())) return;
    sayOf(await entry.save(hasFaults ? null : draft, "Autosave"));
  };
  const sayOf = (outcome: Outcome) => {
    setOpen(!outcome.ok && outcome.isOpen === true);
    if (outcome.ok) setSavedAt(Date.now());
    if (outcome.ok || outcome.isOpen) setNotSaved(null);
    else
      setNotSaved(outcome.goesAgain ? "The server hasn't answered. It is sent again by itself." : wrongWith(outcome));
  };
  const tick = useRef(saveItself);
  tick.current = saveItself;
  useEffect(() => {
    if (!savesItself) return;
    const timer = setInterval(() => void tick.current(), pause);
    return () => clearInterval(timer);
  }, [savesItself]);

  /** Saved or deleted: there is nothing to take back. */
  const isDone = useRef(false);
  // However the panel goes away, by its cross, another panel or another page: it was asked about, and what saved itself is deleted. Only
  // when somebody else works here by now, or nobody, it stays: nobody was asked then.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, at the end
  useEffect(
    () => () => {
      if (isDone.current || !isStillMe()) return;
      void entry.discard().then((outcome) => {
        if (!outcome.ok)
          tell({
            kind: "danger",
            text: outcome.isOpen
              ? "No answer came for the commlog. It may still be in the chart. Look at the patient's commlogs."
              : `The commlog that was saved by itself is still in the chart. ${wordsOf(outcome.error)}`,
          });
      });
    },
    [],
  );

  // ---- By Save and Delete ----------------------------------------------------------------------------------------------------------

  /** With Ctrl+Enter the panel closes too, after Save has. The second time would close the one that comes back. */
  const closeOnce = () => {
    if (isDone.current) return;
    isDone.current = true;
    onClose();
  };
  const save = async () => {
    setTried(true);
    if (why !== undefined || hasFaults || busy) return false;
    setMessage(null);
    setBusy("saving");
    const outcome = await entry.save(draft, "Save", { drawn: drawn ?? undefined, isCleared });
    setBusy(null);
    if (!outcome.ok) {
      setOpen(outcome.isOpen === true);
      setNotSaved(null);
      if (!outcome.isOpen) setMessage(wrongWith(outcome));
      if (outcome.error instanceof ApiError && outcome.error.code === "card_number") setDrawn(null);
      return false;
    }
    closeOnce();
    return true;
  };

  /** The save that got no answer goes again, and then what was written since. What was sent by Save ends as Save does. */
  const retry = async () => {
    if (busy || isRetrying || !isStillMe()) return;
    if (entry.openAs === "Save") {
      await save();
      return;
    }
    setRetrying(true);
    const outcome = await entry.save(hasFaults ? null : draft, "Autosave", {}, true);
    setRetrying(false);
    sayOf(outcome);
  };

  const remove = async () => {
    const asked = entry.toDelete(draft);
    if (
      busy ||
      !(await ask({ title: "Delete this commlog?", text: "It can't be undone.", yes: "Delete", isDanger: true }))
    )
      return;
    setMessage(null);
    setBusy("deleting");
    const outcome = await entry.remove(asked);
    setBusy(null);
    if (!outcome.ok) {
      setMessage(wordsOf(outcome.error));
      return;
    }
    closeOnce();
    tell({ kind: "done", text: "Commlog deleted" });
  };

  // ---- What one sees ---------------------------------------------------------------------------------------------------------------

  const form = useRef<HTMLDivElement>(null);
  const isComposing = auto !== null;
  // One begins in the note, at its end, and comes back there from an auto note.
  useEffect(() => {
    const note = isComposing ? null : form.current?.querySelector("textarea");
    if (!note || note.readOnly) return;
    note.focus();
    note.setSelectionRange(note.value.length, note.value.length);
  }, [isComposing]);

  const change = (next: Partial<Draft>) => setDraft((before) => ({ ...before, ...next }));
  const shown: Faults = wasTried ? faults : faults.note ? { note: faults.note } : {};
  const userName = (number: number | null | undefined) =>
    lists.Userods.find(({ UserNum }) => UserNum === number)?.UserName ?? "";
  const commlog = stored?.commlog;
  const created = commlog?.DateTEntry ? zone(commlog.DateTEntry) : null;
  // The API takes the signature away with each of these.
  const isSigned = Boolean(commlog?.Signature) && !isCleared && isSame(draft, base);
  const signature = drawn
    ? "It is stored with Save, for what stands here then."
    : commlog?.Signature && !isSigned
      ? "The signature goes with what you changed. Sign again if it shall be signed."
      : undefined;

  if (auto !== null) {
    const insert = (words: string) => {
      if (!("text" in auto)) return change({ note: insertAt(draft.note, words, auto.at) });
      // Somebody else has changed the note while its prompts were answered.
      if (draft.note !== auto.text) setBoth(["the note"]);
      change({ note: words });
    };
    return (
      <AutoNotePanel {...("text" in auto && { text: auto.text })} onInsert={insert} onClose={() => setAuto(null)} />
    );
  }

  const messages = [
    !isNew && why && (
      <Bar key="why" kind="info">
        {`To read only. ${why}`}
      </Bar>
    ),
    both.length > 0 && (
      <Bar key="both" kind="warning" onClose={() => setBoth([])}>
        {`Someone else changed ${both.join(", ")} just now. What you typed is still here; Save puts it in place of theirs.`}
      </Bar>
    ),
    message && (
      <Bar key="message" kind="danger" onClose={() => setMessage(null)}>
        {message}
      </Bar>
    ),
    isOpen && (
      <Bar
        key="open"
        kind="warning"
        actions={
          <Button busy={isRetrying} onPress={() => void retry()}>
            Retry
          </Button>
        }
      >
        {`Not saved yet. The server hasn't answered. ${isNew ? "The entry" : "Your change"} may be in the chart already: Retry or Save finds out.`}
      </Bar>
    ),
    notSaved && (
      <Bar key="notSaved" kind="warning">
        {`Not saved yet. ${notSaved}`}
      </Bar>
    ),
  ].filter(Boolean);

  return (
    <Panel
      title={title}
      about={patient ? nameOf(patient) : undefined}
      onClose={() => !isDone.current && onClose()}
      isUnsaved={isUnsaved}
      isSaving={busy === "saving"}
      {...(!why && { onSave: save })}
      message={messages.length > 0 ? <div className={styles.part}>{messages}</div> : undefined}
      buttons={
        <>
          {!isNew && (
            <Button kind="danger" {...blocked} busy={busy === "deleting"} onPress={() => void remove()}>
              Delete
            </Button>
          )}
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              {
                text: "Clear note",
                onSelect: () => change({ note: "" }),
                ...(readOnly && { why: why ?? "It is being saved." }),
              },
            ]}
          >
            More for this commlog
          </MenuButton>
        </>
      }
    >
      <div ref={form} className={styles.form}>
        <Fields>
          <DateField
            label="Date"
            required
            value={draft.day}
            fault={shown.day}
            readOnly={readOnly}
            onChange={(day, fault) => {
              change({ day });
              setTypedWrong((before) => ({ ...before, day: fault !== null }));
            }}
          />
          <TimeField
            label="Time"
            required
            now={now.minutes}
            value={draft.minutes}
            fault={shown.minutes}
            readOnly={readOnly}
            onChange={(minutes, fault) => {
              change({ minutes });
              setTypedWrong((before) => ({ ...before, minutes: fault !== null }));
            }}
          />
          <PickField
            label="Type"
            required={omitsDefaults}
            value={draft.type}
            fault={shown.type}
            readOnly={readOnly}
            choices={typesOf(lists.Defs, categoryOf(commlog ?? {})).map(({ DefNum, ItemName, IsHidden }) => ({
              value: DefNum,
              text: ItemName,
              isHidden: IsHidden,
            }))}
            onChange={(type) => change({ type })}
          />
          <ChoiceField
            label="Mode"
            required={omitsDefaults}
            value={draft.mode}
            fault={shown.mode}
            readOnly={readOnly}
            choices={modes}
            onChange={(mode) => change({ mode })}
          />
        </Fields>
        <div className={`${styles.part} ${styles.way}`}>
          <span className={styles.label} aria-hidden="true">
            Sent or Received
          </span>
          {readOnly ? (
            <span>{ways.find(({ value }) => value === draft.way)?.text}</span>
          ) : (
            <Segments
              label="Sent or Received"
              value={draft.way ?? ""}
              segments={ways}
              onChange={(way) => way && change({ way })}
            />
          )}
          {shown.way && (
            <p role="alert" className={styles.fault}>
              {shown.way}
            </p>
          )}
        </div>
        <NoteField
          kind="CommLog"
          label="Note"
          rows={6}
          value={draft.note}
          fault={shown.note}
          readOnly={readOnly}
          onChange={(note) => change({ note })}
        />
        {!why && (
          <div className={styles.buttons}>
            <Button
              {...(readOnly && { why: "It is being saved." })}
              onPress={() =>
                setAuto({ at: form.current?.querySelector("textarea")?.selectionStart ?? draft.note.length })
              }
            >
              Auto Note
            </Button>
            {hasPrompts(draft.note) && (
              <Button {...(readOnly && { why: "It is being saved." })} onPress={() => setAuto({ text: draft.note })}>
                Edit Auto Note
              </Button>
            )}
          </div>
        )}
        <SignBox
          drawn={drawn}
          isSigned={isSigned}
          about={signature}
          readOnly={readOnly}
          onChange={(next) => {
            setDrawn(next);
            setCleared(next === null && Boolean(commlog?.Signature));
          }}
        />
        {savesItself && !why && !isOpen && (
          <p className={styles.quiet}>
            {savedAt === null
              ? "Saves itself while you write. Closed without Save, it is deleted again."
              : `Saved by itself while you write. Last at ${timeText(zone(savedAt).minutes)}.`}
          </p>
        )}
        {commlog && (
          <Facts
            facts={[
              { name: "User", value: userName(commlog.UserNum) },
              { name: "Created", value: created && `${shortDate(created.day)} ${timeText(created.minutes)}` },
            ]}
          />
        )}
        {commlog?.CommlogNum && <History CommlogNum={commlog.CommlogNum} zone={zone} userName={userName} />}
      </div>
    </Panel>
  );
}
