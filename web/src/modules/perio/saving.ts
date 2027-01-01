// SPDX-License-Identifier: AGPL-3.0-or-later
// Keeps one exam while somebody types into it: what is on the screen, what is on its way to the server, and what came of it. No React here.
//
// - It saves by itself after each number. While a save is under way the next numbers wait, and go together in the next one.
// - When somebody else has changed or deleted the exam meanwhile, nothing of theirs is written over: everything shown goes into a new exam.
// - A save whose answer was lost, or after which the server had a fault, is never sent again by itself. The chart is read, and what is found
//   there says whether it was saved.
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { mayBeDone, type Saved } from "../../app/saving";
import { allReadings, chartOf, hasReadings, type Reading } from "./chart";
import { type Changed, changedReadings, type Entering, type Options, opened, renewed, together } from "./entering";
import { afterDeleting, clashes, type Described, describedOf, type Exam, lastOf, numberOf } from "./exams";

type NewExam = Operations["createPerioExam"]["Body"];

/** The saves, as `useSave` makes them. */
export interface Sends {
  readings: (PerioExamNum: number, etag: string, readings: Reading[]) => Promise<Saved<"savePerioExam">>;
  exam: (body: NewExam) => Promise<Saved<"createPerioExam">>;
  skips: (PerioExamNum: number, etag: string, teeth: number[]) => Promise<Saved<"setPerioExamSkippedTeeth">>;
  described: (PerioExamNum: number, etag: string, changes: Described) => Promise<Saved<"updatePerioExam">>;
  deleted: (PerioExamNum: number, etag: string) => Promise<Saved<"deletePerioExam">>;
  /** Reads the chart again. What it finds comes to `take`, also when nothing is new. */
  read: () => void;
}

/** What is wrong with the last save. */
export type Trouble =
  /** Refused, or the server is away. What was typed stays, and goes with the next number or with Save. */
  | { is: "refused"; error: unknown }
  /** The answer was lost. Nothing is sent until somebody has looked. */
  | { is: "doubt" }
  /** Somebody has looked: it isn't there. */
  | { is: "notSaved" };

/** What was sent when the answer was lost. */
type Lost =
  | { readings: readonly Reading[]; names: readonly Changed[]; etag: string }
  | { newExam: readonly Reading[]; names: readonly Changed[]; known: ReadonlySet<number> };

export interface Now {
  /** The exam that is shown, as it was last read or saved; `null`: the patient has none. */
  readonly exam: Exam | null;
  readonly entering: Entering | null;
  readonly isSaving: boolean;
  /** When the last number was saved, in milliseconds; `null`: nothing was since the exam opened. */
  readonly savedAt: number | null;
  readonly trouble: Trouble | null;
  /** Another user changed this exam, and what was typed became this new one. */
  readonly isSavedAsNew: boolean;
  /** One more each time that an exam is opened. An exam that became a new one while it was typed is the same opening. */
  readonly opening: number;
}

/** So often a save is tried again when another one is under way on the same record. Nothing was saved then. */
const mostBusy = 2;
const isBusy = (error: unknown) => error instanceof ApiError && error.code === "record_busy";
/** Somebody else has changed the exam, or deleted it. */
const isAltered = (error: unknown) => error instanceof ApiError && (error.status === 412 || error.status === 404);

/** Somebody else's change was read before one's own went out: nothing is sent, as the server would refuse it with the version of before. */
const altered = () => new ApiError({ type: "", title: "Changed", status: 412, code: "precondition_failed" }, null);

/** As the server says it of an exam that isn't there any more. */
const deleted = () => new ApiError({ type: "", title: "", status: 404, code: "not_found" }, null);

const time = (exam: Pick<Exam, "DateTMeasureEdit">) => (exam.DateTMeasureEdit ? Date.parse(exam.DateTMeasureEdit) : 0);

export class Keeper {
  #now: Now = {
    exam: null,
    entering: null,
    isSaving: false,
    savedAt: null,
    trouble: null,
    isSavedAsNew: false,
    opening: 0,
  };
  #watchers = new Set<() => void>();
  /** Everything that moves the exam's version on goes one after the other, or one's own save would look like somebody else's. */
  #last: Promise<unknown> = Promise.resolve();
  /** The save of readings that waits or is under way. */
  #sending: Promise<boolean> | null = null;
  #lost: Lost | null = null;
  /** The new exam whose answer was lost and that wasn't there when somebody looked: it may still come, so the very same is sent again. */
  #unsure: NewExam | null = null;
  #exams: readonly Exam[] = [];
  /** Exams made here that no reading has had yet. */
  #made = new Set<number>();
  /** How often a colleague's change came into the exam that is shown. */
  #theirs = 0;
  /** Versions of the exam that were here already. One of them that comes again is an answer from before. */
  #had = new Set<string>();

  constructor(
    private readonly sends: Sends,
    private readonly mayEdit: (exam: Exam) => boolean,
    /** What the person uses: it goes from exam to exam. */
    private options: Options,
    private savesWhileTyping: boolean,
    private readonly clock: () => number = Date.now,
  ) {}

  get now(): Now {
    return this.#now;
  }
  watch = (tell: () => void): (() => void) => {
    this.#watchers.add(tell);
    return () => this.#watchers.delete(tell);
  };
  #set(change: Partial<Now>): void {
    this.#now = { ...this.#now, ...change };
    if (change.exam) this.#had.add(change.exam.ETag);
    for (const tell of this.#watchers) tell();
  }

  /** The practice's setting and what the person uses, when they are there, or have changed. */
  prefer({ savesWhileTyping, ...options }: Partial<Options> & { savesWhileTyping?: boolean }): void {
    this.options = { ...this.options, ...options };
    if (savesWhileTyping !== undefined) this.savesWhileTyping = savesWhileTyping;
  }
  /** The person's rights have changed. */
  checkRights(): void {
    const { exam, entering } = this.#now;
    if (!exam || !entering) return;
    const canEdit = this.mayEdit(exam);
    if (canEdit !== entering.canEdit) this.#set({ entering: { ...entering, canEdit } });
  }

  /** Something in the exam that isn't on the server yet. */
  get isUnsaved(): boolean {
    return this.#now.isSaving || (this.#now.entering?.changed.length ?? 0) > 0;
  }

  #open(exam: Exam | undefined): void {
    this.#lost = null;
    this.#unsure = null;
    this.#had.clear();
    this.#set({
      exam: exam ?? null,
      entering: exam ? opened(chartOf(exam.Measures), exam.SkippedTeeth, this.options, this.mayEdit(exam)) : null,
      savedAt: null,
      trouble: null,
      isSavedAsNew: false,
      opening: this.#now.opening + 1,
    });
  }

  /**
   * The chart was read: at the beginning, after a save, or because a colleague changed something. What is being typed is never written over; the
   * next save finds out whether this exam was changed.
   */
  take(exams: readonly Exam[]): void {
    this.#exams = exams;
    for (const exam of exams) this.#made.delete(numberOf(exam));
    const { exam, isSaving } = this.#now;
    if (this.#lost && !isSaving) {
      this.#look(this.#lost);
      return;
    }
    if (!exam) {
      this.#open(lastOf(exams));
      return;
    }
    if (this.isUnsaved) return;
    const own = exams.find((one) => numberOf(one) === numberOf(exam));
    if (!own) {
      if (!this.#made.has(numberOf(exam))) this.#open(lastOf(exams));
    }
    // An answer from before one's own last save says nothing new.
    else if (!this.#had.has(own.ETag) && time(own) >= time(exam)) this.#renew(own);
  }
  #renew(exam: Exam): void {
    const { entering } = this.#now;
    if (!entering) return;
    this.#theirs += 1;
    this.#set({
      exam,
      entering: renewed(entering, chartOf(exam.Measures), exam.SkippedTeeth, this.mayEdit(exam)),
    });
  }

  /** A key, a click, a button: `change` makes the next state of the exam. */
  do(change: (now: Entering) => Entering): void {
    const { entering } = this.#now;
    if (!entering) return;
    const next = change(entering);
    if (next === entering) return;
    this.options = next.options;
    this.#set({ entering: next });
    const isTyped = next.chart !== entering.chart;
    // After a lost answer, and after "it isn't there", a person decides.
    const mayGo = !this.#now.trouble || this.#now.trouble.is === "refused";
    if (isTyped && this.savesWhileTyping && mayGo) void this.#save();
  }

  /** Save, by a person or before something else is done. False: it is not saved, and `trouble` says why. */
  async save(): Promise<boolean> {
    if (this.#now.trouble?.is === "doubt") return false;
    return await this.#save();
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = this.#last.then(work);
    this.#last = turn.catch(() => undefined);
    return turn;
  }
  #save(): Promise<boolean> {
    this.#sending ??= this.#inTurn(() => this.#send());
    return this.#sending;
  }

  async #send(): Promise<boolean> {
    if (!this.isUnsaved) {
      this.#sending = null;
      return true;
    }
    this.#set({ isSaving: true });
    let busy = 0;
    for (;;) {
      const { exam, entering } = this.#now;
      if (!exam || !entering || entering.changed.length === 0) break;
      const { changed: names, chart } = entering;
      const readings = changedReadings(chart, names);
      this.#set({ entering: { ...entering, changed: [] } });
      const saved = await this.sends.readings(numberOf(exam), exam.ETag, readings);
      if (saved.ok) {
        this.#stored({ ...saved.data, ETag: saved.etag ?? exam.ETag });
        busy = 0;
        continue;
      }
      const error = isAltered(saved.error) ? await this.#saveAsNew(names) : saved.error;
      if (error === null) continue;
      if (isBusy(error) && busy < mostBusy) {
        this.#putBack(names);
        busy += 1;
        continue;
      }
      if (mayBeDone(error) && !this.#lost) this.#lost = { readings, names, etag: exam.ETag };
      this.#putBack(names);
      this.#sending = null;
      this.#set({ isSaving: false, trouble: this.#lost ? { is: "doubt" } : { is: "refused", error } });
      if (this.#lost) this.sends.read();
      return false;
    }
    this.#sending = null;
    this.#set({ isSaving: false, trouble: null });
    // What a colleague did while this was on its way.
    if (this.#exams.length > 0) this.take(this.#exams);
    return true;
  }

  #stored(exam: Exam, more: Partial<Now> = {}): void {
    this.#set({ exam, savedAt: this.clock(), trouble: null, ...more });
  }
  #putBack(names: readonly Changed[]): void {
    const { entering } = this.#now;
    if (entering) this.#set({ entering: { ...entering, changed: together(names, entering.changed) } });
  }

  /** Everything that is shown becomes a new exam, with the date, the provider and the note of this one. `null`: it is done. */
  async #saveAsNew(sent: readonly Changed[]): Promise<unknown> {
    const { exam, entering } = this.#now;
    if (!exam || !entering) return null;
    const names = entering.changed;
    const again = this.#unsure;
    const body: NewExam = again ?? {
      PatNum: exam.PatNum ?? null,
      ExamDate: exam.ExamDate ?? null,
      ProvNum: exam.ProvNum ?? null,
      Note: exam.Note ?? "",
      Kind: "New",
      SkippedTeeth: [...entering.skipped],
      Measures: allReadings(entering.chart),
    };
    // What was typed since isn't in the one that is sent again: it goes after it.
    this.#set({ entering: { ...entering, changed: again ? together(sent, names) : [] } });
    const saved = await this.sends.exam(body);
    if (saved.ok) {
      this.#unsure = null;
      this.#made.add(numberOf({ ...saved.data, ETag: "" }));
      this.#stored({ ...saved.data, ETag: saved.etag ?? "" }, { isSavedAsNew: true });
      return null;
    }
    this.#putBack(names);
    if (mayBeDone(saved.error)) this.#unsure = body;
    // One that is refused for what is in it never comes: the next one is made anew.
    else if (saved.error instanceof ApiError && [400, 422].includes(saved.error.status)) this.#unsure = null;
    if (mayBeDone(saved.error))
      this.#lost = {
        newExam: body.Measures ?? [],
        names,
        known: new Set([...this.#exams.map(numberOf), numberOf(exam)]),
      };
    return saved.error;
  }

  /** The answer of a save was lost, and the chart was read since: is it there? */
  #look(lost: Lost): void {
    const { exam, entering } = this.#now;
    if (!exam || !entering) return;
    const found =
      "readings" in lost
        ? this.#exams.find((one) => numberOf(one) === numberOf(exam) && hasReadings(one.Measures, lost.readings))
        : this.#exams.find(
            (one) =>
              !lost.known.has(numberOf(one)) &&
              one.ExamDate === exam.ExamDate &&
              hasReadings(one.Measures, lost.newExam),
          );
    this.#lost = null;
    if (!found) {
      this.#set({ trouble: { is: "notSaved" } });
      return;
    }
    this.#unsure = null;
    // What was typed again meanwhile still has to go.
    const stored = chartOf(found.Measures);
    const open = entering.changed.filter(
      (name) => !hasReadings(found.Measures, changedReadings(entering.chart, [name])),
    );
    const isNew = "newExam" in lost;
    this.#stored(found, {
      entering: { ...entering, changed: open, ...(open.length === 0 && { chart: stored }) },
      ...(isNew && { isSavedAsNew: true }),
    });
  }

  /** Another exam from the list. This one is saved first; if that fails it stays, with everything that was typed. */
  async show(PerioExamNum: number): Promise<boolean> {
    if (numberOf(this.#now.exam ?? ({} as Exam)) === PerioExamNum) return true;
    if (!(await this.save())) return false;
    const exam = this.#exams.find((one) => numberOf(one) === PerioExamNum);
    if (exam) this.#open(exam);
    return exam !== undefined;
  }

  /** A new exam was made, by Add, Default or Copy. */
  added(exam: Exam): void {
    this.#made.add(numberOf(exam));
    this.#open(exam);
  }

  /** Somebody wants to know after all whether the save without an answer is there. */
  lookAgain(): void {
    if (this.#lost) this.sends.read();
  }

  /** SkipTeeth. First what was typed, which then belongs to the same exam. `null`: that couldn't be saved, and nothing was done. */
  async skip(teeth: readonly number[]): Promise<Saved<"setPerioExamSkippedTeeth"> | null> {
    // The list is sent whole, so it has to be made of the one that is stored.
    const seen = String(this.#now.entering?.skipped);
    if (!(await this.save())) return null;
    return await this.#inTurn(async () => {
      const exam = this.#now.exam;
      if (!exam) return null;
      if (String(exam.SkippedTeeth) !== seen) return { ok: false, error: altered() };
      const saved = await this.sends.skips(numberOf(exam), exam.ETag, [...teeth]);
      const { entering } = this.#now;
      if (saved.ok && entering)
        this.#set({
          exam: { ...saved.data, ETag: saved.etag ?? exam.ETag },
          entering: { ...entering, skipped: saved.data.SkippedTeeth, teeth: [] },
        });
      return saved;
    });
  }

  /** An exam as it is known here: the one that is shown with its own last version. */
  examOf(PerioExamNum: number): Exam | undefined {
    const { exam } = this.#now;
    if (exam && numberOf(exam) === PerioExamNum) return exam;
    return this.#exams.find((one) => numberOf(one) === PerioExamNum);
  }

  /**
   * Exam Notes, and Edit Perio Date, also of an exam that somebody has just left. Only what was changed is sent. The version is the newest that is
   * known here, as one's own numbers move it on too; so what the form began with (`before`) says whether somebody else was faster.
   */
  describe(PerioExamNum: number, changes: Described, before: Described): Promise<Saved<"updatePerioExam">> {
    return this.#inTurn(async () => {
      const exam = this.examOf(PerioExamNum);
      if (!exam) return { ok: false, error: deleted() };
      if (clashes(before, { ...before, ...changes }, describedOf(exam)).length > 0)
        return { ok: false, error: altered() };
      const saved = await this.sends.described(numberOf(exam), exam.ETag, changes);
      const { exam: own } = this.#now;
      if (saved.ok && own && numberOf(own) === PerioExamNum)
        this.#set({ exam: { ...own, ...saved.data, ETag: saved.etag ?? own.ETag } });
      return saved;
    });
  }

  /** What somebody is asked about: the exam as it is now. One's own numbers that are still on their way belong to it. */
  get asked(): { PerioExamNum: number; theirs: number } | null {
    const { exam } = this.#now;
    return exam && { PerioExamNum: numberOf(exam), theirs: this.#theirs };
  }

  /**
   * Delete, after the question: what was typed and isn't saved goes with the exam, but nothing that a colleague has entered since somebody was
   * asked. Afterwards the one shows that stands in its place.
   */
  delete(asked = this.asked): Promise<Saved<"deletePerioExam"> | null> {
    return this.#inTurn(async () => {
      const { exam } = this.#now;
      if (!exam || !asked) return null;
      if (numberOf(exam) !== asked.PerioExamNum || this.#theirs !== asked.theirs)
        return { ok: false, error: altered() };
      const at = this.#exams.findIndex((one) => numberOf(one) === numberOf(exam));
      const left = this.#exams.filter((one) => numberOf(one) !== numberOf(exam));
      const saved = await this.sends.deleted(numberOf(exam), exam.ETag);
      if (saved.ok) {
        this.#exams = left;
        this.#open(afterDeleting(left, at));
      }
      return saved;
    });
  }
}
