// SPDX-License-Identifier: AGPL-3.0-or-later
// The perio chart of a patient: reads it, keeps the exam that is shown, and has everything that can be done with it as one call each.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useOpening } from "../../app/opening";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { mayBeDone, type Saved, type Screen, useSave } from "../../app/saving";
import { isForSignIn, useIsAnothers, useSignedInAgain } from "../../app/whosePage";
import { useToday } from "../../ui/dates";
import type { Sequence } from "./advance";
import { usualOptions, withOptions } from "./entering";
import { changesOf, clashes, type Described, describedOf, type Exam, isIn, type Previous, whichExam } from "./exams";
import { pictureForm, pictureRecord, toothChartCategory } from "./filing";
import { type Act, acted } from "./keys";
import type { Kind } from "./places";
import { nextLimit } from "./red";
import { Keeper, type Sends } from "./saving";
import { limitPrefs, listNames, ownPrevious, ownSequence, settingsOf } from "./settings";

export type Failed = { ok: false; error: unknown };
export type Done = { ok: true } | Failed;
/** Of a change that somebody else's stood in the way of: the fields that both have changed, and what is stored now. */
export type DescribeDone = { ok: true } | (Failed & { clash: readonly (keyof Described)[]; theirs?: Described });
const done: Done = { ok: true };
/** What was typed couldn't be saved first; the exam's own trouble says why. */
const notYet = (keeper: Keeper): Failed => {
  const { trouble } = keeper.now;
  return { ok: false, error: trouble?.is === "refused" ? trouble.error : null };
};
const doneOf = (saved: Saved<keyof Operations>): Done => (saved.ok ? done : { ok: false, error: saved.error });

/** The limits for red numbers, and one step up or down. They are the practice's, for everybody. */
export function useLimits() {
  const { lists } = useLists(...listNames);
  const settings = useMemo(() => lists && settingsOf(lists), [lists]);
  const { save } = useSave("savePreferences");
  const changeLimit = async (kind: Kind, isUp: boolean): Promise<Done> => {
    const PrefName = limitPrefs[kind];
    const limit = settings?.limits[kind] ?? null;
    const next = nextLimit(kind, limit, isUp);
    if (!lists || next === limit) return done;
    const ValueOld = lists.Prefs.find((one) => one.PrefName === PrefName)?.ValueString ?? null;
    const Items = [{ PrefName, ValueString: next === null ? "" : String(next), ValueOld }];
    return doneOf(await save({ Body: { Items } }));
  };
  return { settings, changeLimit };
}

/**
 * For one patient; a page gives it a `key` by the patient, so that nothing of one is left for the next. `onLost`: what to say when the page is
 * left and its last numbers can't be saved.
 */
export function usePerio(PatNum: number, onLost: (text: string) => void = () => {}) {
  const today = useToday();
  const rights = useRights();
  const { lists, error: listError, refetch: readLists } = useLists(...listNames);
  const settings = useMemo(() => lists && settingsOf(lists), [lists]);
  const inputs = useMemo(() => ({ Path: { PatNum } }), [PatNum]);
  const opening = useOpening(PatNum);
  const [isOwnSave, setOwnSave] = useState(false);
  // Each save answers with the chart as it is after it, while the changes that it made are told before that. So nothing is read because of them:
  // what a colleague did meanwhile and isn't in the answer is read when the save is over.
  const chart = useApi("getPerioChart", inputs, { isOn: opening.isOpen && !isOwnSave });
  const screens = useMemo<readonly Screen[]>(() => [{ name: "getPerioChart", inputs }], [inputs]);

  const { save: saveReadings } = useSave("savePerioExam");
  // Without an answer the page waits under a question, and only the very same goes again.
  const { save: create, isSaving: isAdding } = useSave("createPerioExam", { record: "the exam" });
  // The exam that what was typed becomes: that one saves by itself while one types, and the keeper looks in the chart what became of it.
  const { save: saveAsNew, isSaving: isSavingAsNew } = useSave("createPerioExam", { hasOwnRule: true });
  const { save: setSkips, isSaving: isSkipping } = useSave("setPerioExamSkippedTeeth");
  const { save: update, isSaving: isDescribing } = useSave("updatePerioExam");
  const { save: remove, isSaving: isDeleting } = useSave("deletePerioExam");
  const { save: saveOwn } = useSave("setUserOdPrefs");
  const { save: upload } = useSave("uploadDocumentFile");
  const { save: record } = useSave("createDocument");

  const latest = useRef({ rights, refetch: chart.refetch });
  latest.current = { rights, refetch: chart.refetch };
  const [keeper] = useState(() => {
    const at = (PerioExamNum: number) => ({ Path: { PerioExamNum } });
    const sends: Sends = {
      readings: (num, etag, Measures) => saveReadings({ ...at(num), Body: { Measures } }, { etag, screens }),
      exam: (Body) => saveAsNew({ Body }, { screens }),
      skips: (num, etag, ToothNums) => setSkips({ ...at(num), Body: { ToothNums } }, { etag, screens }),
      described: (num, etag, Body) => update({ ...at(num), Body }, { etag, screens }),
      deleted: (num, etag) => remove(at(num), { etag, screens }),
      read: () => void readAgain(),
    };
    const mayEdit = ({ ExamDate }: Exam) => latest.current.rights.may("PerioEdit", { day: ExamDate ?? undefined });
    return new Keeper(sends, mayEdit, usualOptions, true);
  });
  const now = useSyncExternalStore(keeper.watch, () => keeper.now);
  const isOneUnderWay = now.isSaving || isAdding || isSavingAsNew || isSkipping || isDescribing || isDeleting;
  if (isOneUnderWay !== isOwnSave) setOwnSave(isOneUnderWay);
  const readAgain = useCallback(async () => {
    const { data } = await latest.current.refetch();
    // Also an answer that says nothing new is one: what was lost isn't there.
    if (data) keeper.take(data.data.Exams);
    return data?.data.Exams;
  }, [keeper]);

  const exams = chart.data?.data.Exams;
  const isReady = opening.isOpen && settings !== undefined && rights.isKnown && exams !== undefined;
  const hasBegun = useRef(false);
  useEffect(() => {
    if (!isReady) return;
    const { savesWhileTyping, sequence } = settings;
    keeper.prefer(hasBegun.current ? { savesWhileTyping } : { savesWhileTyping, sequence });
    hasBegun.current = true;
    keeper.take(exams);
  }, [isReady, settings, exams, keeper]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the rights themselves are what it is about
  useEffect(() => keeper.checkRights(), [rights, keeper]);
  const isAnothers = useIsAnothers();
  const lost = useRef(onLost);
  lost.current = onLost;
  // Leaving saves, as closing the window did. Nobody sees the chart any more then, so what wasn't saved is said.
  useEffect(
    () => () => {
      const { exam, trouble } = keeper.now;
      // Somebody else has signed in: nothing goes out in their name, and they don't read of it.
      if (trouble || !exam || !keeper.isUnsaved || isAnothers()) return;
      void keeper.save().then((isSaved) => {
        if (isSaved) return;
        const { trouble: what } = keeper.now;
        const why = what?.is === "refused" ? troubleOf(what.error) : null;
        const text =
          why === null
            ? "may have been saved, or not. Look at the exam before you enter them again."
            : `were not saved. ${why.title}. ${why.text}`;
        lost.current(`The last numbers of the perio exam of ${whichExam(exam, PatNum)} ${text}`);
      });
    },
    [keeper, PatNum, isAnothers],
  );
  // The sign-in had ended: what was typed is still here, and goes out when the same person is back.
  const { trouble } = now;
  useSignedInAgain(trouble?.is === "refused" && isForSignIn(trouble.error), () => void keeper.save());

  const [chosen, setChosen] = useState<Previous | null>(null);
  const previous = chosen ?? settings?.previous ?? { exams: true, probing: true };

  const act = useCallback((one: Act) => keeper.do((entering) => acted(entering, one)), [keeper]);

  /** Add, Default, Copy. What was typed in the exam that is shown is saved first. Which teeth are skipped the API knows. */
  const add = async (Kind: "New" | "Default" | "Copy"): Promise<Done> => {
    if (!(await keeper.save())) return notYet(keeper);
    const saved = await create({ Body: { PatNum, ExamDate: today, Kind } }, { screens });
    if (saved.ok) keeper.added({ ...saved.data, ETag: saved.etag ?? "" });
    // One may have gone on without the answer.
    else if (mayBeDone(saved.error)) void readAgain();
    return doneOf(saved);
  };

  const skipTeeth = async (teeth: readonly number[]): Promise<Done> => {
    const saved = await keeper.skip(teeth);
    return saved ? doneOf(saved) : notYet(keeper);
  };

  /** Exam Notes and Edit Perio Date: `before` is what the form began with. Nothing changed, nothing is sent. */
  const describe = async (PerioExamNum: number, before: Described, mine: Described): Promise<DescribeDone> => {
    const changes = changesOf(before, mine);
    if (!changes) return { ok: true };
    const began = { ...before, Note: before.Note ?? "" };
    const saved = await keeper.describe(PerioExamNum, changes, began);
    if (saved.ok) return { ok: true };
    const isAltered = saved.error instanceof ApiError && [404, 412].includes(saved.error.status);
    const isOpen = mayBeDone(saved.error);
    const read = isAltered || isOpen ? await readAgain() : undefined;
    // No answer came, and the chart has it: it is saved.
    const stored = read?.find((one) => one.PerioExamNum === PerioExamNum);
    if (isOpen && stored && isIn(changes, stored)) return { ok: true };
    const exam = keeper.examOf(PerioExamNum);
    if (!isAltered || !exam) return { ok: false, error: saved.error, clash: [] };
    const theirs = describedOf(exam);
    return { ok: false, error: saved.error, clash: clashes(began, mine, theirs), theirs };
  };

  /** `asked`: `keeper.asked` from when the question was put. */
  const deleteExam = async (asked = keeper.asked): Promise<Done> => {
    const saved = await keeper.delete(asked);
    if (!saved) return { ok: false, error: null };
    if (!saved.ok) void readAgain();
    return doneOf(saved);
  };

  /** One's own choices hold at once; that they are kept for the next time is a save of its own. */
  const chooseSequence = async (sequence: Sequence): Promise<Done> => {
    keeper.do((entering) => withOptions(entering, { sequence }));
    return doneOf(await saveOwn({ Body: { Items: ownSequence(sequence) } }));
  };
  const choosePrevious = async (next: Previous): Promise<Done> => {
    setChosen(next);
    return doneOf(await saveOwn({ Body: { Items: ownPrevious(next) } }));
  };

  /** The same picture sent again, after an answer that was lost, is the same file. */
  const file = useRef<{ picture: Blob; form: Promise<FormData> } | null>(null);
  const saveToImages = async (picture: Blob): Promise<Done> => {
    const category = lists && toothChartCategory(lists.Defs);
    if (!category) return { ok: false, error: null };
    if (file.current?.picture !== picture)
      file.current = { picture, form: pictureForm(PatNum, picture, crypto.randomUUID()) };
    const stored = await upload({ Body: await file.current.form });
    if (!stored.ok) return doneOf(stored);
    return doneOf(await record({ Body: pictureRecord(stored.data, category) }));
  };

  return {
    PatNum,
    isReady,
    error: opening.error ?? chart.error ?? listError,
    retry: () => {
      if (opening.isOpen) void chart.refetch();
      else opening.retry();
      readLists();
    },
    settings,
    rights,
    today,
    chart: chart.data?.data,
    now,
    previous,
    hasImageCategory: lists !== undefined && toothChartCategory(lists.Defs) !== null,
    isAdding,
    keeper,
    act,
    add,
    skipTeeth,
    describe,
    deleteExam,
    chooseSequence,
    choosePrevious,
    saveToImages,
  };
}
export type Perio = ReturnType<typeof usePerio>;
