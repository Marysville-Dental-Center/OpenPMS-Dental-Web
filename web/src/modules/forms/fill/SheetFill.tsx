// SPDX-License-Identifier: AGPL-3.0-or-later
// One sheet: its paper to fill and to sign, the card beside it, and what can be done with it. After FormSheetFillEdit of the Windows app.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AutoNotePanel } from "../../../app/AutoNote";
import { hasPrompts, insertAt } from "../../../app/autoNotes";
import { handOverBlocked, InHand } from "../../../app/InHand";
import { Link } from "../../../app/Link";
import { type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { isBuilt } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Dialog, useAsk } from "../../../ui/Dialog";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { askNoteHelp, type NoteAct } from "../../../ui/noteHelp";
import { notYet } from "../later";
import { listOf } from "../reading";
import { momentText } from "../records";
import { copiesOf } from "./copies";
import {
  boxOf,
  type Draft,
  draftOf,
  type Fault,
  type Head,
  type How,
  isChanged,
  isGivenIn,
  isHandSaveDue,
  isKeptAsPdf,
  isLocked,
  isOfPatient,
  isOfPractice,
  isSigned,
  isUnsigned,
  missingIn,
  type Opened,
  openedOf,
  openInConsent,
  type Saving,
  type Signing,
  withFields,
  wrongState,
} from "./draft";
import styles from "./Fill.module.css";
import { HandedSheet, handedPrefix } from "./HandedSheet";
import { handOver, type Next } from "./handed";
import { hasImages, PatientImage } from "./PatientImage";
import { readsOf } from "./Pictures";
import { boxNameOf, type Field, paperOf, smaller } from "./paper";
import { SheetCard } from "./SheetCard";
import { SheetPaper, type Tool } from "./SheetPaper";
import { SignField } from "./SignField";
import { type Stored, useSheetSaves } from "./saves";
import { groupAddress, nextAddress, type ScreeningOf, useScreening } from "./screening";
import { tickedSince } from "./sealants";
import { notShown, SeenProvider, useSeen } from "./seen";
import { useCopies } from "./useCopies";
import { type Output, useOutput } from "./useOutput";

/** So many pictures a patient's page may read (`InHand`). */
const mostPictures = 20;
const signedText = "This form is signed. Unlock it first; its signatures are then cleared.";

export function SheetFill({
  start,
  lists,
  isMadeHere = start.SheetNum === null,
  next = null,
  isCopyDue = false,
  screening = null,
}: {
  start: Opened;
  lists: Lists<"AutoNotes" | "Defs" | "Prefs" | "SheetDefs" | "Userods">;
  /** Who has just made a sheet here goes on with it, whatever they may do with others. */
  isMadeHere?: boolean;
  /** For what it was saved a moment ago. */
  next?: Next;
  /** That save has changed it. */
  isCopyDue?: boolean;
  /** It was opened from a screening group: saving it makes the screening, and then it goes back there. */
  screening?: ScreeningOf | null;
}) {
  const { history } = useRouter();
  const memory = useQueryClient();
  const { session } = useSession();
  const { User } = session;
  const rights = useRights();
  const tell = useTell();
  const question = useAsk();
  const side = useSidePanel();
  const [opened, setOpened] = useState(start);
  const [draft, setDraft] = useState<Draft>(() => draftOf(start));
  const [isAmongNew] = useState(start.SheetNum === null);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [tool, setTool] = useState<Tool>("type");
  const [areTextsOpen, setTextsOpen] = useState(false);
  const [isMoving, setMoving] = useState(false);
  /** One more with each save. */
  const [count, setCount] = useState(0);
  const [isLeaving, setLeaving] = useState(false);
  /** It is saved, and goes once the copies are filed. */
  const [isClosing, setClosing] = useState(false);
  /** `given`: the patient has pressed Done, and it is saved. */
  const [hand, setHand] = useState<"here" | "given" | null>(null);
  /** The patient gave it back without that. */
  const [isHalfDone, setHalfDone] = useState(false);
  const notes = useMemo(() => new Map(lists.AutoNotes.map((one) => [one.AutoNoteNum, one.MainText])), [lists]);
  const saves = useSheetSaves(User.UserNum, notes);
  const remove = useSave("deleteSheet");
  const logs = useSave("logAuditLines");
  const copies = useCopies();
  const screen = useScreening(screening);
  const give = useOutput();
  const text = useRef<{ key: string; at: number | null } | null>(null);
  const seen = useSeen();
  /** Who works here has read it. */
  const [isUnseenTold, setUnseenTold] = useState(false);

  const { sheet, SheetNum } = opened;
  const { head, fields } = draft;
  const isNew = SheetNum === null;
  const layout = lists.SheetDefs.find((one) => one.SheetDefNum === sheet.SheetDefNum);
  const isLimited = !layout || layout.BypassGlobalLock === "NeverBypass";
  const day = opened.head.DateTimeSheet.slice(0, 10) || undefined;
  const about = isLimited ? { day } : {};
  const missing = isMadeHere ? {} : rights.missing("SheetEdit", about);
  const whyNot = blockedText(missing);
  const isBusy = saves.isSaving || remove.isSaving || screen.isGoing || (isClosing && copies.isGoing);
  /** Retry is first: for the save, or for a copy before the page goes. */
  const isDoubt = saves.isOpen || screen.failed !== null || (isClosing && copies.open !== null);
  const isShut = whyNot !== undefined || isBusy || isDoubt;
  const isPaperLocked = isShut || isLocked(opened, draft);
  const isExam = sheet.SheetType === "ExamSheet";
  // Forms doesn't have exams: they stand in a list of their own, once that page is there.
  const isAmongExams = isExam && isBuilt("exam-sheets");
  const listName = screening ? "Screening group" : isAmongExams ? "Exam sheets" : "Forms";
  const ofPatient = opened.head.PatNum
    ? `/patients/${opened.head.PatNum}/${isAmongExams ? "exam-sheets" : "forms"}`
    : null;
  const list = screening ? groupAddress(screening) : ofPatient;
  /** One that was made here stands selected in the patient's forms. */
  const back = list && !screening && isMadeHere && SheetNum && !isAmongExams ? `${list}?Selected=${SheetNum}` : list;
  /** With **Save & Next** the group goes on with whoever comes then. */
  const goesTo = useRef<string | null>(null);
  const unsaved = isChanged(opened, draft);
  useUnsaved(unsaved || isDoubt || copies.isGoing || copies.open !== null);
  /** For what comes back from a panel, which was opened when it may have been another way. */
  const isShutNow = useRef(isPaperLocked);
  isShutNow.current = isPaperLocked;
  const fieldsNow = useRef(fields);
  fieldsNow.current = fields;

  const paper = useMemo(() => paperOf(sheet), [sheet]);
  const isProvider = (UserNum: number) => Boolean(lists.Userods.find((one) => one.UserNum === UserNum)?.ProvNum);
  const userName = (UserNum: number | null | undefined) =>
    lists.Userods.find((one) => one.UserNum === UserNum)?.UserName;

  // The first field that the layout names has the keyboard, but not on a sheet that opens locked.
  // Before the page shows: what somebody does next has the cursor.
  const isFirst = useRef(!isPaperLocked);
  useLayoutEffect(() => {
    if (!isFirst.current) return;
    isFirst.current = false;
    const first = start.fields
      .filter(({ TabOrder }) => TabOrder)
      .sort((one, other) => (one.TabOrder ?? 0) - (other.TabOrder ?? 0))[0];
    if (first?.FieldType === "InputField")
      document.getElementById(`field-${first.key}`)?.focus({ preventScroll: true });
  }, [start]);

  /** What was signed here just now stood for the values as they were. */
  const noteChange = () => {
    const isSignedHere = [...draft.signing.values()].some(
      ({ strokes, isElectronic }) => strokes.length > 0 || isElectronic,
    );
    if (isSignedHere)
      saves.say("Something was changed after the signature, so the signature is gone. Sign again.", "info");
  };
  const change = (next: readonly Field[]) => {
    if (isPaperLocked) return;
    noteChange();
    setDraft((before) => withFields(before, next));
  };
  const put = (key: string, words: (before: string) => string) => {
    noteChange();
    setDraft((before) =>
      withFields(
        before,
        before.fields.map((one) => (one.key === key ? { ...one, FieldValue: words(one.FieldValue) } : one)),
      ),
    );
  };
  const changeHead = (changes: Partial<Head>) =>
    setDraft((before) => ({ ...before, head: { ...before.head, ...changes } }));
  const sign = (key: string, signing: Signing | null) => {
    if (signing && saves.message?.is === "said") saves.say(null);
    setDraft((before) => {
      if (!signing && !before.signing.has(key)) return before;
      const next = new Map(before.signing);
      if (signing) next.set(key, signing);
      else next.delete(key);
      return { ...before, signing: next };
    });
  };

  const compose = (key: string, words?: string) =>
    void side.open(
      <AutoNotePanel
        text={words}
        procedures={null}
        onInsert={(found) => {
          if (isShutNow.current) {
            tell({ kind: "warning", text: "The sheet can't be changed just now, so nothing was inserted." });
            return;
          }
          const at = text.current?.key === key ? text.current.at : null;
          put(key, (before) => (words === undefined ? insertAt(before, found, at) : found));
          side.close();
        }}
        onClose={side.close}
      />,
      { name: `auto note ${key}`, keepsPage: true },
    );
  const autoNote = () => {
    const field = fields.find(({ key }) => key === text.current?.key);
    if (!field) return saves.say("Put the cursor into a field first, then choose Auto Note.");
    compose(field.key, hasPrompts(field.FieldValue) ? field.FieldValue : undefined);
  };

  /** One image of the patient. Null: one more. */
  const editImage = (field: Field | null) => {
    if (head.PatNum === null) return;
    /** What the panel does, if it still can: the sheet may have been saved or locked while it was open. */
    const take = (next: (before: readonly Field[]) => readonly Field[], key: string | null) => {
      if (isShutNow.current || (key !== null && !fieldsNow.current.some((one) => one.key === key)))
        return tell({ kind: "warning", text: "The form was changed meanwhile, so nothing was done with the image." });
      noteChange();
      setDraft((before) => withFields(before, next(before.fields)));
    };
    void side.open(
      <PatientImage
        field={field}
        PatNum={head.PatNum}
        SheetNum={SheetNum}
        paper={paper}
        fields={fields}
        onApply={(image) =>
          take(
            (all) => (field ? all.map((one) => (one.key === image.key ? image : one)) : [...all, image]),
            field?.key ?? null,
          )
        }
        onDelete={() => take((all) => all.filter(({ key }) => key !== field?.key), field?.key ?? null)}
        onClose={side.close}
      />,
      { name: `image ${field?.key ?? "new"}`, keepsPage: true },
    );
  };

  const helpWith = (act: NoteAct) => {
    const place = document.getElementById(`field-${text.current?.key}`);
    if (place) askNoteHelp(place, act);
    else saves.say("Put the cursor into a field first, then choose it.");
  };

  const pointAt = ({ key, text: words }: Fault) => {
    saves.say(words);
    const place = document.getElementById(`${hand ? handedPrefix : "field"}-${key}`);
    (place?.matches("input, select, textarea") ? place : place?.querySelector("button"))?.focus();
  };
  /** It is stored: the page goes on with what the API has now. */
  const take = ({ whole, etag }: Stored): Opened => {
    const next = openedOf(whole, etag, notes);
    setOpened(next);
    setDraft(draftOf(next));
    setHalfDone(false);
    setCount((before) => before + 1);
    if (opened.SheetNum === null && opened.from) {
      const { from } = opened;
      const line = {
        Kind: "SheetCopied" as const,
        SheetNum: from.SheetNum,
        ...(from.IsPreFill && { IsPreFill: true }),
      };
      void logs.save({ Body: { Lines: [line] } }).then((entered) => {
        if (!entered.ok)
          tell({
            kind: "warning",
            text: "The form is saved, but the audit trail doesn't say from which it was copied.",
          });
      });
    }
    return next;
  };
  /** The copies for the patient's images that are due now. */
  const fileCopies = (now: Opened, due: { isChanged: boolean; isOutput: boolean }) =>
    copies.add(now, copiesOf(now, lists, due));
  /** Print, Create PDF or Email, for what is stored. */
  const putOut = (what: Output, now: Opened, isChanged: boolean) => {
    void give(what, now);
    fileCopies(now, { isChanged, isOutput: true });
  };
  /** The page at the sheet's own address takes over. */
  const goOn = (now: Opened, next: Next, isCopyDue: boolean) => {
    handOver(memory, { opened: now, next, isCopyDue });
    const { PatNum } = now.head;
    const address = `/forms/${now.SheetNum}${PatNum ? `?PatNum=${PatNum}` : ""}`;
    history.replace(address, undefined, { ignoreBlocker: true });
  };
  /**
   * After a save that stays here. A sheet that was new goes on at the address with its number: then null, and the page there does what is still
   * to be done.
   */
  const stay = (stored: Stored, then: Next, isCopyDue: boolean): Opened | null => {
    const next = take(stored);
    if (opened.SheetNum !== null || next.SheetNum === null) return next;
    goOn(next, then, isCopyDue);
    return null;
  };
  // It goes once nothing of this page is unsaved any more. What a panel beside it has is still asked about.
  const isReady = isLeaving && !unsaved && !isDoubt && !copies.isGoing && copies.open === null;
  useEffect(() => {
    if (!isReady) return;
    setLeaving(false);
    const to = goesTo.current ?? back;
    if (to) history.push(to);
    else history.back();
  }, [isReady, back, history]);

  const check = (how: How): boolean => {
    saves.say(null);
    if (isNew && side.panel !== null) {
      // With its first save the sheet gets an address of its own, and there the panel is gone.
      saves.say("Finish or close the panel at the side first.");
      return false;
    }
    if (wrong.size > 0) {
      saves.say("Please fix data entry errors first.");
      return false;
    }
    const fault =
      (how.RequiredSkipped ? null : missingIn(opened, draft, how.InKiosk)) ??
      (how.ToKiosk ? null : wrongState(opened, draft));
    if (fault) pointAt(fault);
    return !fault;
  };
  /** What comes after the save, also when its answer came only with Retry. */
  const after = useRef<(stored: Stored | "same") => void>(() => {});
  const saveThen = async (how: Saving, next: (stored: Stored | "same") => void) => {
    if (isBusy || !check(how)) return;
    after.current = next;
    const stored = await saves.save(opened, draft, how);
    if (stored) next(stored);
  };
  const close =
    (word: string, hasCopies = true) =>
    (stored: Stored | "same") => {
      if (stored === "same") return setLeaving(true);
      const now = take(stored);
      tell({ kind: "done", text: word });
      const due = hasCopies ? copiesOf(now, lists, { isChanged: true, isOutput: false }) : [];
      if (due.length === 0) return setLeaving(true);
      // A copy can wait long for Retry. Loading the page anew meanwhile must show this sheet, and not begin another.
      if (isNew) return goOn(now, "leave", true);
      leaveWith(now, due);
    };
  const leaveWith = (now: Opened, due: ReturnType<typeof copiesOf>) => {
    setClosing(true);
    copies.add(now, due, () => {
      setClosing(false);
      setLeaving(true);
    });
  };
  /** The screening is made from the sheet as it is stored, also when nothing was changed in it. */
  const saveScreening = (isNext: boolean) => {
    const before = opened.fields;
    const ticked = tickedSince(before, fields);
    return saveThen({}, async (stored) => {
      const now = stored === "same" ? opened : take(stored);
      if (!screening || now.SheetNum === null) return;
      goesTo.current = isNext ? nextAddress(screening) : groupAddress(screening);
      const done = await screen.finish({ SheetNum: now.SheetNum, PatNum: now.head.PatNum, ticked });
      if (done) goFromScreening(now, stored !== "same", done.isTold);
    });
  };
  const goFromScreening = (now: Opened, isChanged: boolean, isTold: boolean) => {
    // Somebody has to read what the chart refused, so nobody else's sheet opens over it, and no other word takes its place.
    if (isTold && screening) goesTo.current = groupAddress(screening);
    else tell({ kind: "done", text: "The screening is saved." });
    const due = isChanged ? copiesOf(now, lists, { isChanged: true, isOutput: false }) : [];
    if (due.length === 0) setLeaving(true);
    else leaveWith(now, due);
  };
  /** A consent that leaves open what it is for, as the tooth, isn't worth much. Some lines may be for somebody else, so it is a question. */
  const mayLeaveOpen = async (does: string): Promise<boolean> => {
    const names = openInConsent(opened, draft);
    if (names.length === 0) return true;
    const text = `${names.join(", ")}: nothing is entered there. ${does} anyway?`;
    return await question({
      title: "Empty in this consent",
      text,
      yes: `${does} anyway`,
      no: "Go back",
      isCareful: true,
    });
  };
  const save = async () => {
    // Nobody is asked while it is still being prepared, but as it is signed.
    if (draft.signing.size > 0 && !(await mayLeaveOpen("Save"))) return;
    await saveThen({}, (stored) => {
      // One goes on with an examination while it is being done.
      if (!isExam) return close("Saved")(stored);
      if (stored === "same") return;
      const now = stay(stored, null, true);
      if (now) fileCopies(now, { isChanged: true, isOutput: false });
      tell({ kind: "done", text: "Saved" });
    });
  };
  /** What is on paper is what is stored, so what was typed is saved first. Something may still be missing. */
  const output = (what: Output) => {
    if (!isNew && !unsaved && wrong.size === 0) return putOut(what, opened, false);
    void saveThen({ RequiredSkipped: true }, (stored) => {
      if (stored === "same") return putOut(what, opened, false);
      const now = stay(stored, what, true);
      if (now) putOut(what, now, true);
    });
  };
  // ---- In the patient's hands ----

  /** The patient gave it back, and it isn't signed. */
  const givenUnsigned = useRef(false);
  /** The patient has pressed Done without signing. */
  const [isAskedToSign, setAskedToSign] = useState(false);
  const goOnToSign = () => {
    setAskedToSign(false);
    const key = fields.find(isOfPatient)?.key;
    // Once the question is gone.
    requestAnimationFrame(() => document.getElementById(`${handedPrefix}-${key}`)?.querySelector("button")?.focus());
  };
  const handNow = () => {
    saves.say(null);
    setHalfDone(false);
    // A patient changes nothing that is signed.
    setDraft((before) => ({ ...before, isUnlocked: false }));
    setHand("here");
  };
  /** What the staff has done so far is saved first: what the patient does comes back as a save of its own, or not at all. */
  const giveAway = (stored: Stored | "same") => {
    if (stored === "same" || stay(stored, "hand", false)) handNow();
  };
  const handOut = async () => {
    if (!(await mayLeaveOpen("Hand over"))) return;
    if (isNew || isHandSaveDue(opened, draft)) await saveThen({ RequiredSkipped: true, isForHand: true }, giveAway);
    else handNow();
  };
  const toKiosk = async () => {
    if (!(await mayLeaveOpen("Send"))) return;
    await saveThen({ RequiredSkipped: true, ToKiosk: true }, close("The form is in the kiosk", false));
  };
  /** What the patient has given in. With that their session ends, and the copies are filed once somebody of the staff has signed in. */
  const [given, setGiven] = useState<{ opened: Opened; session: string } | null>(null);
  /** In a patient's hands the answer is without what the staff has noted (docs/web-server.md): that stays as it was read before. */
  const fromHand = ({ whole, etag }: Stored): Stored => ({
    whole: { ...whole, Sheet: { ...opened.sheet, ...whole.Sheet }, LaboratoryEmail: opened.laboratoryEmail },
    etag,
  });
  const giveOver = (stored: Stored) => setGiven({ opened: take(fromHand(stored)), session: session.SessionId });
  const isStaffBack = given !== null && session.SessionId !== given.session;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when somebody is back
  useEffect(() => {
    if (!isStaffBack) return;
    setGiven(null);
    fileCopies(given.opened, { isChanged: true, isOutput: false });
  }, [isStaffBack]);
  const giveIn = async (isMeant = false) => {
    setAskedToSign(false);
    if (isBusy) return;
    if (isDoubt) {
      const found = await saves.retry();
      if (!found) return;
      giveOver(found);
    } else {
      if (!check({ InKiosk: true })) return;
      // Nobody of the staff is there to see it, and "Thank you" would sound as if it were signed.
      if (isUnsigned(opened, draft) && !isMeant) return setAskedToSign(true);
      givenUnsigned.current = isUnsigned(opened, draft);
      // What is still missing then is what the practice signs.
      // When the answer comes only to the staff's Retry.
      after.current = (late) => {
        if (late !== "same") fileCopies(take(late), { isChanged: true, isOutput: false });
        tell({ kind: "done", text: "Saved" });
      };
      const skips = missingIn(opened, draft) ? { RequiredSkipped: true as const } : {};
      const stored = await saves.save(opened, draft, { InKiosk: true, ...skips });
      if (!stored) return;
      if (stored !== "same") giveOver(stored);
    }
    setHand("given");
  };
  const isLeft = useRef(false);
  isLeft.current = unsaved && !isDoubt;
  const wasGiven = hand === "given";
  const onBack = useCallback(() => {
    setHand(null);
    if (wasGiven && givenUnsigned.current)
      tell({
        kind: "warning",
        text: "It isn't signed: the patient gave it back without a signature. What they filled in is saved.",
      });
    else if (wasGiven) tell({ kind: "done", text: "The patient has filled it in, and it is saved." });
    else setHalfDone(isLeft.current);
  }, [wasGiven, tell]);

  const first = useRef<{ next: Next; isCopyDue: boolean } | null>({ next, isCopyDue });
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page begins
  useEffect(() => {
    const then = first.current;
    first.current = null;
    if (then?.next === "hand") handNow();
    else if (then?.next === "leave") leaveWith(start, copiesOf(start, lists, { isChanged: true, isOutput: false }));
    else if (then?.next) putOut(then.next, start, then.isCopyDue);
    else if (then?.isCopyDue) fileCopies(start, { isChanged: true, isOutput: false });
  }, []);

  const erase = async () => {
    if (SheetNum === null) return;
    const taken = screening
      ? "Its screening is deleted with it. What was entered in the chart stays there."
      : `It is taken out of the patient's ${isExam ? "exam sheets" : "forms"}.`;
    const isYes = await question({
      title: "Delete this sheet?",
      text:
        opened.head.ShowInTerminal > 0
          ? `It waits in the kiosk: somebody may be filling it there right now. ${taken}`
          : taken,
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    const done = await remove.save(
      { Path: { SheetNum } },
      { etag: opened.etag, screens: opened.head.PatNum ? [listOf(opened.head.PatNum)] : [] },
    );
    if (done.ok) {
      setDraft(draftOf(opened));
      tell({ kind: "done", text: "Deleted" });
      setLeaving(true);
      return;
    }
    const { title, text: words } = troubleOf(done.error);
    saves.say(`${title}. ${words}`);
  };

  const boxOfSigning = (field: Field, isInHand = false, whyNow?: string) => {
    const state = boxOf(opened, draft, field.key);
    const ofOthers = isInHand && isOfPractice(field) ? "Our staff signs here" : undefined;
    const by = userName(field.UserSigned);
    const signField = (
      <SignField
        rules={{
          name: boxNameOf(field, opened.fields),
          allowsElectronic: field.CanElectronicallySign ?? false,
          isForProviders: field.IsSigProvRestricted ?? false,
          isInHand,
          empty: ofOthers,
        }}
        state={state}
        stored={["Signed", momentText(field.DateTimeSig), by && `By: ${by}`].filter(Boolean).join(" ")}
        why={
          ofOthers ??
          whyNot ??
          whyNow ??
          (isShut ? "It is being saved." : isPaperLocked && state.is === "stored" ? signedText : undefined)
        }
        isProvider={isProvider}
        count={count}
        onSign={(signing) => sign(field.key, signing)}
      />
    );
    if (isInHand || !seen.isUnseen) return signField;
    return (
      <>
        {signField}
        <p className={styles.unseen}>{notShown}</p>
      </>
    );
  };

  const whyNoDelete = isDoubt
    ? { why: "Retry first." }
    : isNew
      ? { why: "It isn't saved yet." }
      : head.PatNum
        ? rights.missing("SheetDelete", about)
        : {};
  const letter = isKeptAsPdf(opened) ? notYet : undefined;
  const whySave = letter ?? whyNot ?? (isDoubt ? "Retry first." : undefined);
  // Who may not change it may still have it on paper, as long as nothing needs saving. What was ticked for a screening is entered with Save alone.
  const whyUnsaved = screening ? "Save the screening first." : whyNot;
  const whyNoPaper = letter ?? (isDoubt ? "Retry first." : isNew || unsaved ? whyUnsaved : undefined);
  const noEmail = whyNoPaper
    ? { why: whyNoPaper }
    : head.PatNum === null
      ? { why: "It belongs to no patient." }
      : rights.missing("EmailSend");
  const unlock = () => setDraft((before) => ({ ...before, isUnlocked: true }));
  const onPaper = { why: isPaperLocked ? (whyNot ?? signedText) : undefined };
  const isMovedPatient = head.PatNum !== opened.head.PatNum;
  const whyNoImage =
    onPaper.why ??
    (head.PatNum === null
      ? "Not allowed to add a patient image to an anonymous patient."
      : isMovedPatient
        ? "Save it first. Then the images of this patient are there."
        : prefOf(lists.Prefs, "AtoZfolderUsed") === "0"
          ? "The practice keeps its images in the database. Then a form can't have one."
          : undefined);
  const menu: MenuEntries = [
    { text: "Auto Note", ...onPaper, onSelect: autoNote },
    { text: "Insert Date", keys: "Ctrl+D", ...onPaper, onSelect: () => helpWith("date") },
    { text: "Insert Quick Paste Note", keys: "Ctrl+Q", ...onPaper, onSelect: () => helpWith("quick") },
    {
      text: "Change printed texts",
      isChecked: areTextsOpen,
      ...onPaper,
      onSelect: () => setTextsOpen(!areTextsOpen),
    },
    ...(hasImages(sheet.SheetType)
      ? [{ text: "Add Patient Image", why: whyNoImage, onSelect: () => editImage(null) }]
      : []),
    { text: "Pen", isChecked: tool === "pen", ...onPaper, onSelect: () => setTool(tool === "pen" ? "type" : "pen") },
    {
      text: "Eraser Tool",
      isChecked: tool === "eraser",
      ...onPaper,
      onSelect: () => setTool(tool === "eraser" ? "type" : "eraser"),
    },
    {
      text: "Reduce Font Size",
      note: "All fields of this sheet by 0.5, so that the text fits. It can be done again.",
      why: isNew ? "Save it first." : isShut ? (whyNot ?? "It is being saved.") : undefined,
      onSelect: () => setDraft((before) => ({ ...before, fields: smaller(before.fields) })),
    },
    "line",
    { text: "Email", ...noEmail, onSelect: () => output("email") },
    { text: "Create PDF", why: whyNoPaper, onSelect: () => output("pdf") },
    {
      text: "Change Pat",
      why: screening ? "The screening is this person's." : isNew ? "Save it first." : whySave,
      onSelect: () => setMoving(true),
    },
    "line",
    opened.head.IsDeleted
      ? { text: "UnDelete", why: whySave, onSelect: () => changeHead({ IsDeleted: false }) }
      : { text: "Delete", isDanger: true, ...whyNoDelete, onSelect: () => void erase() },
  ];

  const isSignedNow = isSigned(opened);
  const isForPatient = head.PatNum !== null && !isExam && !screening && (isGivenIn(sheet) || fields.some(isOfPatient));
  const reads = useMemo(() => readsOf(opened, opened.fields), [opened]);
  const whyNoHand =
    whySave ??
    (opened.head.IsDeleted
      ? "This sheet is deleted."
      : isSignedNow && !fields.some((one) => isOfPatient(one) && boxOf(opened, draft, one.key).is === "empty")
        ? "It is signed already."
        : reads.length > mostPictures
          ? "It has too many pictures for that. Fill it in on this screen."
          : seen.isUnseen
            ? notShown
            : handOverBlocked(session).why);
  return (
    <div className={styles.page}>
      <PageHead
        title={head.Description || "Sheet"}
        actions={
          <>
            {isForPatient && (
              <Button why={whyNoHand} busy={isBusy} onPress={() => void handOut()}>
                Hand to patient
              </Button>
            )}
            {!screening && (
              <Button why={whySave} busy={isBusy} onPress={() => void toKiosk()}>
                To Kiosk
              </Button>
            )}
            <Button icon="print" why={whyNoPaper} busy={isBusy} onPress={() => output("print")}>
              Print
            </Button>
            {isExam && (
              <Button why={whySave} busy={isBusy} onPress={() => void saveThen({}, close("Saved"))}>
                Save & Close
              </Button>
            )}
            {/* A group is screened one after the other. One that is opened again is only corrected. */}
            {screening && isAmongNew && (
              <Button kind="primary" why={whySave} busy={isBusy} onPress={() => void saveScreening(true)}>
                Save & Next
              </Button>
            )}
            <Button
              kind={screening && isAmongNew ? "plain" : "primary"}
              why={whySave}
              busy={isBusy}
              onPress={() => void (screening ? saveScreening(false) : save())}
            >
              Save
            </Button>
            <MenuButton icon="more" iconOnly entries={menu}>
              More
            </MenuButton>
          </>
        }
      >
        {back && (
          <Link to={back} className={styles.back}>
            {`‹ ${listName}`}
          </Link>
        )}
      </PageHead>
      <div className={styles.columns}>
        <div className={styles.main}>
          {saves.message && (
            <Bar
              kind={saves.message.is === "said" ? saves.message.kind : "danger"}
              {...(saves.message.is === "open"
                ? {
                    actions: (
                      <Button
                        busy={saves.isSaving}
                        onPress={() => void saves.retry().then((stored) => stored && after.current(stored))}
                      >
                        Retry
                      </Button>
                    ),
                  }
                : saves.message.is === "look"
                  ? {
                      actions: (
                        <>
                          {list && (
                            <Button onPress={() => window.open(list, "_blank", "noopener")}>
                              {`${listName} in a new window`}
                            </Button>
                          )}
                          <Button onPress={saves.isNotThere}>It isn't there</Button>
                        </>
                      ),
                    }
                  : { onClose: () => saves.say(null) })}
            >
              {saves.message.text}
            </Bar>
          )}
          {screen.failed && (
            <Bar
              kind="danger"
              actions={
                <>
                  <Button
                    busy={screen.isGoing}
                    onPress={() =>
                      void screen.retry().then((done) => done && goFromScreening(opened, true, done.isTold))
                    }
                  >
                    Retry
                  </Button>
                  {list && <Link to={list}>Back to the group</Link>}
                </>
              }
            >
              {`The sheet is saved, but its screening isn't, and nothing is entered in the chart. ${screen.failed.why}.`}
            </Bar>
          )}
          {copies.open !== null && (
            <Bar kind="danger" onClose={copies.leave} actions={<Button onPress={copies.retry}>Retry</Button>}>
              {copies.open}
            </Bar>
          )}
          {opened.head.IsDeleted && (
            <Bar kind="warning">
              {head.IsDeleted ? "This sheet is deleted." : "This sheet is taken back with the next save."}
            </Bar>
          )}
          {seen.isUnseen && !isUnseenTold && (
            <Bar kind="warning" onClose={() => setUnseenTold(true)}>
              A picture of this form could not be read.
            </Bar>
          )}
          {isHalfDone && (
            <Bar kind="warning" onClose={() => setHalfDone(false)}>
              The patient gave this back without Done, so it isn't saved yet. Look at it, then save it.
            </Bar>
          )}
          {whyNot && <Bar kind="info">{`This sheet can only be read. ${whyNot}`}</Bar>}
          {isSignedNow && !whyNot && (
            <Bar kind="info" actions={!draft.isUnlocked && <Button onPress={unlock}>Unlock</Button>}>
              Signed. A change removes the signature.
            </Bar>
          )}
          <SeenProvider value={seen.report}>
            <SheetPaper
              opened={opened}
              fields={fields}
              paper={paper}
              isLocked={isPaperLocked}
              areTextsOpen={areTextsOpen}
              tool={tool}
              box={(field) => boxOfSigning(field)}
              onChange={change}
              onText={(key, at) => {
                text.current = { key, at };
              }}
              onPrompt={(key) => {
                const field = fields.find((one) => one.key === key);
                if (field && !isPaperLocked && hasPrompts(field.FieldValue)) compose(key, field.FieldValue);
              }}
              {...(!isMovedPatient && head.PatNum !== null && { onImage: editImage })}
            />
          </SeenProvider>
        </div>
        <div className={styles.side}>
          <SheetCard
            head={head}
            isGivenIn={isGivenIn(sheet)}
            readOnly={isShut}
            onChange={changeHead}
            onWrong={(name, isWrong) =>
              setWrong((before) => {
                const next = new Set(before);
                if (isWrong) next.add(name);
                else next.delete(name);
                return next;
              })
            }
          />
          {!isPaperLocked && <p className={styles.hint}>Tab goes to the next field.</p>}
        </div>
      </div>
      {hand && SheetNum !== null && (
        <InHand
          title={head.Description || "Your form"}
          practice={prefOf(lists.Prefs, "PracticeTitle")}
          saves={[{ Operation: "saveSheet", Body: { SheetNum } }]}
          reads={reads}
          isDone={wasGiven}
          onBack={onBack}
        >
          <HandedSheet
            opened={opened}
            fields={fields}
            paper={paper}
            isLocked={isPaperLocked}
            isBusy={isBusy}
            message={saves.message}
            box={(field, why) => boxOfSigning(field, true, why)}
            onChange={change}
            onDone={() => void giveIn()}
            unsigned={isAskedToSign ? { onSign: goOnToSign, onGiveBack: () => void giveIn(true) } : null}
          />
        </InHand>
      )}
      {isMoving && (
        <MoveDialog
          PatNum={head.PatNum}
          onChoose={(PatNum) => {
            changeHead({ PatNum });
            setMoving(false);
            saves.say(null);
            tell({ kind: "info", text: "The sheet goes to the other patient when you save." });
          }}
          onClose={() => setMoving(false)}
        />
      )}
    </div>
  );
}

function MoveDialog({
  PatNum,
  onChoose,
  onClose,
}: {
  PatNum: number | null;
  onChoose: (PatNum: number) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <Dialog
      title="Change Pat"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            why={chosen === null || chosen === PatNum ? "Choose another patient first." : undefined}
            onPress={() => chosen !== null && onChoose(chosen)}
          >
            Move the sheet
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <PatientField label="Patient" value={chosen} onChange={setChosen} />
    </Dialog>
  );
}
