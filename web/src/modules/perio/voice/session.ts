// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: LiveVoiceSession.cs and PerioVoiceSession.cs in OpenPmsDentalBusiness/Api/Speech (see NOTICE).
// Charting one perio exam by voice, as long as its page is open. What the words mean is the API's. Here it is decided what is never entered, as a wrong
// number on a chart is far worse than one that is missing:
//
// - a phrase begun before somebody clicked or typed, before a colleague's change came in, or before another exam was shown;
// - an answer that comes after one of these, or after the end or a sign-out: the phrase is then read again as one of before;
// - anything, when the chart doesn't show what was entered.
//
// One phrase after the other, each seen before the next is entered. Sound and words are kept in memory only, and are in no message but the panel's.
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { Listening } from "../../../app/dictation/microphone";
import { levelOf, floor as quietLevel, rate, toWhole } from "../../../app/dictation/sound";
import { numberAt } from "../chart";
import { numberOf } from "../exams";
import { type Cell, isSame } from "../places";
import type { Keeper, Now } from "../saving";
import { kept, type Phrase, PhraseCutter, step, wavOf } from "./cutter";
import { type Action, type Body, cellAt, type Event, enter, eventOf, go, setTriplets, shownNow } from "./onChart";

export type Answer = Schemas["SpeechPerioAnswer"];
export interface Parts {
  listen: (onSound: (samples: Float32Array) => void, onLost: () => void) => Promise<Listening>;
  /** Why there is no sound. */
  microphoneTrouble: (error: unknown) => string;
  /** The text of a phrase. Throws what the API says. */
  transcribe: (Audio: string, signal: AbortSignal) => Promise<string>;
  read: (body: Body, signal: AbortSignal) => Promise<Answer>;
  /** What the transcription computer says of itself; "" while it can work. */
  transcriber: () => Promise<string>;
  skip: (teeth: readonly number[]) => Promise<boolean>;
  addExam: (isCopy: boolean) => Promise<boolean>;
  /** The exam of today that there is, the one that is shown before another. `null`: none yet. */
  today: () => Today | null;
  /** Shows that one, if it doesn't show already. */
  showToday: () => Promise<boolean>;
  /** Aloud, by a voice of this computer alone; false when it has none. */
  say: (text: string) => Promise<boolean>;
  /** Be quiet: the question is answered. */
  hush: () => void;
  tone: (is: "started" | "ended") => void;
  /** Done when what was entered is on the screen. */
  seen: () => Promise<void>;
  /** A question stands over the chart. */
  isCovered: () => boolean;
}

export interface Today {
  /** Neither a number nor a mark. */
  isEmpty: boolean;
  numbers: number;
}
export type State = "off" | "starting" | "listening" | "paused" | "speaking" | "finishing";
export interface Mark {
  readonly kind: Schemas["SpeechPerioMark"]["Kind"];
  readonly tooth: number | null;
  readonly readings: readonly { readonly cell: Cell; readonly number: number }[];
}
export interface Shown {
  readonly state: State;
  /** Why it is off; "" when that was asked for. */
  readonly end: string;
  readonly heard: string;
  readonly isEntered: boolean;
  /** Why nothing of it was entered, or another thing worth knowing. */
  readonly notice: string;
  /** What has to be said before anything is entered again. */
  readonly say: string | null;
  /** The places that the last phrase wrote. */
  readonly written: readonly Cell[];
  readonly marks: readonly Mark[];
  readonly skippedQuestion: string | null;
  /** "New exam" or "copy previous exam" was said, and there is one of today. Until it is answered nothing that is said is entered. */
  readonly question: string | null;
  readonly isAtEnd: boolean;
  /** After "stop listening": only "start listening" is heard. */
  readonly isPausedByVoice: boolean;
  /** Phrases whose text isn't here yet. */
  readonly waiting: number;
  readonly level: number;
}
export const words = {
  offline: "The transcription computer is off.",
  busy: "The transcription computer is busy with another program.",
  loading: "The transcription computer is getting ready. Try again in a minute.",
  notServed: "Voice Charting comes with a later version of the server.",
  noExam: "Add an exam first. Then start voice charting.",
  readOnly: "You cannot change this exam, so nothing can be charted in it.",
  examGone: "No exam is selected any more, so voice charting stopped.",
  nowReadOnly: "You cannot change the exam selected now, so voice charting stopped.",
  notCaught: "Voice charting stopped: three phrases in a row were not caught.",
  disconnected: "The microphone was disconnected, so voice charting stopped.",
  disagree: "Voice charting stopped: the chart does not show what was heard. Check the marked places.",
  failed: "Voice charting stopped: the server could not read what was said. Check the last readings.",
  lastLost: "The last words were not entered.",
  covered: "Not entered: a question was open over the chart.",
  buttonDropped: "The button was not done: the position was changed first.",
  notSkipped: "The teeth could not be marked. What you say is not entered until the tooth and side are said.",
  notAdded: "No exam was added. What you say is not entered until the tooth and side are said.",
  noFeedback: 'Entries are not said aloud here. Say "repeat" to hear the last ones.',
  nothingToRepeat: "Nothing to repeat.",
  stillEmpty: "Today's exam is still empty: its numbers go in here.",
  notShown: "Today's exam could not be shown. What you say is not entered until the tooth and side are said.",
  answerFirst: 'Not entered: the question is still open. Say "go on" or "new one".',
  noSound: "No sound from the microphone.",
  idle: "Paused: nothing was charted for 5 minutes.",
} as const;

/** What is asked before a second exam of today. */
export const todayQuestion = ({ isEmpty, numbers }: Today, isCopy = false): string => {
  const has = numbers === 0 ? "with marks" : `with ${numbers} ${numbers === 1 ? "number" : "numbers"}`;
  const other = isCopy ? "copy the last exam into a new one" : "begin a new one";
  return `There is an exam of today${isEmpty ? ", still empty" : ` ${has}`}. Go on with it, or ${other}?`;
};
/** Only these, and as the whole phrase. Neither yes nor no, which say nothing to "this or that"; nor "new perio exam" said once more, which asked. */
const replies: readonly (readonly [Reply, readonly string[]])[] = [
  ["goOn", ["go on", "go on with it", "go on with todays", "go on with todays exam", "continue", "continue with it"]],
  ["new", ["new one", "a new one", "begin a new one", "begin new one", "start a new one", "new 1"]],
];
export type Reply = "goOn" | "new";
export function replyIn(text: string): Reply | null {
  const said = text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return replies.find(([, all]) => all.includes(said))?.[0] ?? null;
}

/** What the microphone may not have given yet when somebody clicks. */
const late = rate / 10;
const idleTime = 5 * 60_000;
const noSoundTime = 5_000;
/** What is heard of the own tone is let go by. */
const toneSamples = rate / 2;
const mostMisses = 3;
/** So many events fit into a question. */
const mostEvents = 50;

/** What an answer may have to leave as it was. */
type Before = { memory: string | null } & Pick<Shown, "say" | "skippedQuestion">;
type Item =
  { is: "phrase"; phrase: Phrase } | { is: "word"; word: string } | { is: "reply"; reply: Reply } | { is: "events" };
const isGone = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : "");

export class PerioVoice {
  #shown: Shown = {
    ...{ state: "off", end: "", heard: "", isEntered: false, notice: "", say: null, written: [], marks: [] },
    ...{ skippedQuestion: null, question: null, isAtEnd: false, isPausedByVoice: false, waiting: 0, level: 0 },
  };
  #watchers = new Set<() => void>();
  #memory: string | null = null;
  #events: Event[] = [];
  #items: Item[] = [];
  #isRunning = false;
  /** Buttons that were pressed while somebody spoke: they come after that phrase. */
  #held: string[] = [];
  /** The microphone went in the middle of a phrase. */
  #isCut = false;
  #cutter = new PhraseCutter();
  #microphone: Listening | null = null;
  /** So much of what comes now is the own tone. */
  #toDrop = 0;
  #misses = 0;
  /** One more with each thing that makes an answer under way out of date. */
  #turn = 0;
  /** In samples: what was begun before it was said before the last move, or before another exam. `taken`: what had come by then. */
  #moved = { before: 0, taken: 0 };
  #exam = { before: 0, taken: 0 };
  /** Each start; what belongs to one before is over. */
  #stop = new AbortController();
  #before: Now;
  /** What changes now is the voice's own doing. */
  #isOwn = false;
  /** What was said before the question was over is no answer to it. */
  #askedAt = 0;
  /** Words were said while it stood, that were no answer: who spoke may believe that they are in the chart. */
  #isMissed = false;
  #isCopyAsked = false;
  /** Why what is said isn't entered: it is told as long as that holds, and not only until the next words. */
  #cause = "";
  #isSkipping = false;
  #isAdding = false;
  #theirs: number;
  #enteredAt = 0;
  #soundAt = 0;
  readonly #unwatch: () => void;
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly keeper: Keeper,
    private readonly parts: Parts,
    private readonly clock: () => number = Date.now,
  ) {
    this.#before = keeper.now;
    this.#theirs = keeper.asked?.theirs ?? 0;
    this.#unwatch = keeper.watch(() => this.#look());
  }

  get shown(): Shown {
    return this.#shown;
  }
  watch = (tell: () => void): (() => void) => {
    this.#watchers.add(tell);
    return () => this.#watchers.delete(tell);
  };
  #show(change: Partial<Shown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const tell of this.#watchers) tell();
  }
  get isOn(): boolean {
    return this.#shown.state !== "off";
  }
  /** Something was said that isn't in the chart yet. */
  get hasUnanswered(): boolean {
    return this.#cutter.isInPhrase || this.#items.some(({ is }) => is === "phrase") || this.#shown.waiting > 0;
  }

  // ---- What happens to the chart without the voice ------------------------------------------------------------------------------------

  #look(): void {
    const [before, now] = [this.#before, this.keeper.now];
    this.#before = now;
    const theirs = this.keeper.asked?.theirs ?? 0;
    const isTheirs = theirs !== this.#theirs;
    this.#theirs = theirs;
    if (before.opening !== now.opening) {
      this.#tell({ Kind: "ExamChanged", IsNew: this.#isAdding }, true);
      const problem = this.isOn ? this.#problem() : "";
      if (problem) this.#end(problem === words.noExam ? words.examGone : words.nowReadOnly);
      return;
    }
    if (before.exam && now.exam && numberOf(before.exam) !== numberOf(now.exam))
      this.#events.push({ Kind: "ExamSavedAsNew" });
    if (this.isOn && before.entering?.canEdit && now.entering && !now.entering.canEdit) {
      this.#end(words.nowReadOnly);
      return;
    }
    if (this.#isOwn || !before.entering || !now.entering) return;
    const marks = this.#marksNow();
    if (marks.length !== this.#shown.marks.length) this.#show({ marks });
    const event = isTheirs ? ({ Kind: "OptionChanged" } as const) : eventOf(before.entering, now.entering);
    if (!event) return;
    // The teeth that were said to be skipped.
    const isSkipOnly = this.#isSkipping && !isTheirs && before.entering.cells === now.entering.cells;
    if (!isSkipOnly) this.#tell(event, false);
  }
  /** `isExam`: another one is shown. */
  #tell(event: Event, isExam: boolean): void {
    // Nobody has spoken here yet, and nothing is remembered of it.
    if (!this.isOn && this.#memory === null) return;
    this.#turn++;
    this.#cause = "";
    const { taken } = this.#cutter;
    const moment = this.#microphone ? { before: taken + late, taken } : { before: taken, taken };
    if (isExam) this.#exam = moment;
    else this.#moved = moment;
    this.#events.push(event);
    if (this.#events.length > mostEvents - 2)
      this.#events = [
        ...this.#events.filter(({ Kind }) => /^Exam|Lost/.test(Kind)).slice(-9),
        { Kind: "OptionChanged" },
      ];
    this.#enteredAt = this.clock();
    const dropped = this.#held.length > 0 || this.#items.some(({ is }) => is === "word");
    this.#held = [];
    this.#items = this.#items.filter(({ is }) => is !== "word");
    this.#show({
      ...{ written: [], isAtEnd: false, notice: dropped ? words.buttonDropped : "" },
      ...(isExam && {
        ...{ marks: [], heard: "", say: null, skippedQuestion: null, question: null, isPausedByVoice: false },
      }),
    });
    if (this.isOn && this.#shown.state !== "starting") this.#add({ is: "events" });
  }

  // ---- Start, pause, end ----------------------------------------------------------------------------------------------------------------

  #problem(): string {
    const { exam, entering } = this.keeper.now;
    if (!exam || !entering) return words.noExam;
    return entering.canEdit ? "" : words.readOnly;
  }

  async start(): Promise<void> {
    if (this.isOn) return;
    const problem = this.#problem();
    if (problem) return this.#show({ end: problem });
    this.#stop = new AbortController();
    const { signal } = this.#stop;
    this.#misses = 0;
    this.#cause = "";
    this.#show({
      state: "starting",
      end: "",
      heard: "",
      isEntered: false,
      notice: "",
      written: [],
      question: null,
      isPausedByVoice: false,
    });
    const away = await this.parts.transcriber().catch(() => "");
    if (signal.aborted) return;
    if (away) return this.#end(away);
    // Before anybody speaks: whether the server can read it at all, and what has to be said first.
    this.#events.push({ Kind: "Started" });
    if (!(await this.#read(null)) || signal.aborted) return;
    this.#toDrop = toneSamples;
    if (!(await this.#open())) return;
    this.#enteredAt = this.clock();
    this.#timer = setInterval(() => this.#tick(), 1000);
    this.#show({ state: "listening" });
    this.parts.tone("started");
    void this.#run();
  }
  async #open(): Promise<boolean> {
    const { signal } = this.#stop;
    try {
      const microphone = await this.parts.listen(
        (samples) => !signal.aborted && this.#hear(samples),
        () => !signal.aborted && this.#lostMicrophone(),
      );
      if (signal.aborted) {
        microphone.stop();
        return false;
      }
      this.#microphone = microphone;
      this.#soundAt = this.clock();
      return true;
    } catch (error) {
      if (!signal.aborted) this.#end(this.parts.microphoneTrouble(error));
      return false;
    }
  }
  /** What is being said as it closes is a phrase as it is. */
  #close(): void {
    this.#microphone?.stop();
    this.#microphone = null;
    const phrase = this.#cutter.finish();
    if (phrase) this.#add({ is: "phrase", phrase });
    this.#letGo();
  }
  /** The microphone is off until Resume; what was said before is still entered. */
  pause(notice = ""): void {
    if (this.#shown.state !== "listening") return;
    this.#close();
    this.#show({ state: "paused", notice, level: 0 });
  }
  async resume(): Promise<void> {
    if (this.#shown.isPausedByVoice) this.press("start listening");
    if (this.#shown.state !== "paused") return;
    if (!(await this.#open())) return;
    this.#enteredAt = this.clock();
    this.#show({ state: "listening", notice: "" });
  }
  /** What was said before is still entered. */
  stop(): void {
    if (!this.isOn || this.#shown.state === "finishing") return;
    if (this.#shown.state === "starting") {
      this.#end("");
      return;
    }
    this.#close();
    this.#show({ state: "finishing", level: 0 });
    void this.#run();
  }
  #lostMicrophone(): void {
    // A phrase that the end cut in two is not read: "3 2" would be two whole readings.
    const isCut = this.#cutter.isInPhrase;
    this.#cutter.finish();
    this.#microphone = null;
    this.#isCut = isCut;
    this.#show({ state: "finishing", end: words.disconnected + (isCut ? ` ${words.lastLost}` : ""), level: 0 });
    void this.#run();
  }
  /** Off, at once. No answer is entered after this. */
  #end(why: string): void {
    const isLost = this.hasUnanswered;
    this.#stop.abort();
    clearInterval(this.#timer);
    this.#microphone?.stop();
    this.#microphone = null;
    this.#cutter = new PhraseCutter();
    this.#moved = { before: 0, taken: 0 };
    this.#exam = { before: 0, taken: 0 };
    this.#askedAt = 0;
    this.#items = [];
    this.#held = [];
    this.#isRunning = false;
    this.#turn++;
    // It counts for the next start as well: nobody knows whether the chart is where the speaker believes it to be.
    if (isLost) this.#events.push({ Kind: "PositionLost", IsSkipPossible: true });
    const wasOn = this.#shown.state !== "starting" && this.isOn;
    this.#show({
      ...{ state: "off", end: [why, isLost && words.lastLost].filter(Boolean).join(" ") },
      ...{ waiting: 0, level: 0, written: [], question: null, isPausedByVoice: false },
    });
    if (wasOn) this.parts.tone("ended");
  }
  /** The page closes, or somebody signs out. True: words that were said are not in the chart. */
  leave(): boolean {
    const isLost = this.isOn && this.hasUnanswered;
    if (this.isOn) this.#end("");
    return isLost;
  }
  dispose(): void {
    this.leave();
    this.#unwatch();
    this.#memory = null;
  }
  /** Somebody has read why it ended. */
  dismiss(): void {
    if (!this.isOn) this.#show({ end: "", notice: "" });
  }

  // ---- The sound --------------------------------------------------------------------------------------------------------------------

  #hear(samples: Float32Array): void {
    if (!this.#microphone) return;
    const level = levelOf(samples);
    if (level > quietLevel) this.#soundAt = this.clock();
    const drop = Math.min(this.#toDrop, samples.length);
    this.#toDrop -= drop;
    const found = this.#cutter.add(toWhole(samples.subarray(drop)));
    for (const phrase of found) this.#add({ is: "phrase", phrase });
    if (found.length > 0 || !this.#cutter.isInPhrase) this.#letGo();
    // Ten times a second is enough for the eye.
    if (Math.abs(level - this.#shown.level) > 0.05 && this.#cutter.taken % (step * 5) < samples.length)
      this.#show({ level });
  }
  #tick(): void {
    if (this.#shown.state !== "listening") return;
    const now = this.clock();
    if (now - this.#enteredAt > idleTime && !this.hasUnanswered) {
      this.pause(words.idle);
      return;
    }
    const isSilent = now - this.#soundAt > noSoundTime;
    if (isSilent && !this.#shown.notice) this.#show({ notice: words.noSound });
    else if (!isSilent && this.#shown.notice === words.noSound) this.#show({ notice: "" });
  }

  // ---- What was said, one after the other ------------------------------------------------------------------------------------------------

  /** Undo, Back, Repeat, Next Tooth: the same as the word, and after what was said before it. */
  press(word: "undo" | "back" | "repeat" | "next tooth" | "start listening"): void {
    if (this.#shown.state !== "listening" && this.#shown.state !== "paused") return;
    this.#enteredAt = this.clock();
    if (this.#cutter.isInPhrase) this.#held.push(word);
    else this.#add({ is: "word", word });
  }
  #letGo(): void {
    const held = this.#held;
    this.#held = [];
    for (const word of held) this.#add({ is: "word", word });
  }
  #add(item: Item): void {
    if (item.is === "events" && this.#items.some(({ is }) => is === "events")) return;
    this.#items.push(item);
    this.#count();
    void this.#run();
  }
  #count(more = 0): void {
    const waiting = this.#items.filter(({ is }) => is === "phrase").length + more;
    if (waiting !== this.#shown.waiting) this.#show({ waiting });
  }

  async #run(): Promise<void> {
    if (this.#isRunning || this.#shown.state === "starting") return;
    this.#isRunning = true;
    const { signal } = this.#stop;
    for (;;) {
      const item = this.#items.shift();
      if (!item) break;
      this.#count(item.is === "phrase" ? 1 : 0);
      await this.#do(item, signal);
      if (signal.aborted) return;
      this.#count();
    }
    this.#isRunning = false;
    if (this.#shown.state !== "finishing") return;
    if (this.#isCut) this.#events.push({ Kind: "PositionLost", IsSkipPossible: true });
    this.#isCut = false;
    this.#events.push({ Kind: "Stopped" });
    const { end } = this.#shown;
    if (await this.#read(null)) this.#end(end);
  }

  async #do(item: Item, signal: AbortSignal): Promise<void> {
    if (item.is === "reply") return await this.#reply(item.reply);
    if (item.is === "events") {
      if (this.#events.length > 0) await this.#read(null);
      return;
    }
    if (item.is === "word") {
      if (this.#shown.question) return await this.#toQuestion(item.word, null);
      await this.#read({ text: item.word, phrase: null });
      return;
    }
    let text: string | null = null;
    try {
      text = await this.parts.transcribe(wavOf(item.phrase.samples), signal);
      this.#misses = 0;
    } catch (error) {
      if (signal.aborted || isGone(error)) return;
      const why = { transcriber_offline: words.offline, transcriber_paused: words.busy }[codeOf(error)];
      if (why) return this.#end(why);
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return this.#end(words.failed);
      this.#misses++;
      if (this.#misses >= mostMisses) return this.#end(words.notCaught);
    }
    if (signal.aborted) return;
    if (this.#shown.question) return await this.#toQuestion(text, item.phrase);
    await this.#read({ text, phrase: item.phrase });
  }

  /** Whether the phrase belongs to the chart as it was before somebody moved it, and whether it went on after that. */
  #belonging({ speechStart, end }: Phrase): Pick<Schemas["SpeechPerioPhrase"], "BegunBefore" | "IsAcross"> {
    const soundEnd = end - kept * step;
    if (speechStart < this.#exam.before) return { BegunBefore: "Exam", IsAcross: soundEnd > this.#exam.taken };
    if (speechStart < this.#moved.before) return { BegunBefore: "Move", IsAcross: soundEnd > this.#moved.taken };
    return {};
  }

  /** Asks what it means, and does it. False: it ended. */
  async #read(said: { text: string | null; phrase: Phrase | null } | null): Promise<boolean> {
    const { signal } = this.#stop;
    // A question over the chart may be about to change what is under it.
    if (said && this.#shown.state !== "finishing" && this.parts.isCovered()) {
      this.#events.push({ Kind: "PositionLost", IsSkipPossible: true });
      this.#show({
        heard: said.phrase ? (said.text ?? "") : this.#shown.heard,
        isEntered: false,
        notice: words.covered,
        written: [],
      });
      return await this.#read(null);
    }
    let tries = 0;
    for (;;) {
      const shown = shownNow(this.keeper.now);
      if (!shown) {
        this.#end(words.examGone);
        return false;
      }
      const [turn, events] = [this.#turn, this.#events.length];
      const Phrase = said && { Text: said.text, ...(said.phrase && this.#belonging(said.phrase)) };
      let answer: Answer;
      try {
        answer = await this.parts.read(
          { ...shown, Memory: this.#memory, Events: this.#events.slice(0, events), Phrase },
          signal,
        );
      } catch (error) {
        if (signal.aborted || isGone(error)) return false;
        const isNotServed = error instanceof ApiError && error.status === 404;
        // It changes nothing, so it can be asked once more.
        if (!isNotServed && !(error instanceof ApiError && error.status < 500) && tries++ < 1) continue;
        this.#end(isNotServed ? words.notServed : words.failed);
        return false;
      }
      if (signal.aborted) return false;
      // Somebody did something meanwhile: what came of it is out of date, and the phrase is now one of before.
      if (turn !== this.#turn) continue;
      const { say, skippedQuestion } = this.#shown;
      const before = { memory: this.#memory, say, skippedQuestion };
      this.#memory = answer.Memory;
      this.#events = this.#events.slice(events);
      await this.#apply(answer, said, before);
      return !signal.aborted;
    }
  }

  #own<Result>(work: () => Result): Result {
    this.#isOwn = true;
    try {
      return work();
    } finally {
      this.#isOwn = false;
    }
  }

  /** `before`: what was remembered and shown until this answer. */
  async #apply(
    answer: Answer,
    said: { text: string | null; phrase: Phrase | null } | null,
    before: Before,
  ): Promise<void> {
    const { signal } = this.#stop;
    const { Actions, Position, Say: say, SkippedTeethQuestion: skippedQuestion, IsAtEnd: isAtEnd } = answer;
    const state = { say, skippedQuestion, isAtEnd, isPausedByVoice: answer.IsPaused };
    const heard = said?.phrase ? (said.text ?? "") : this.#shown.heard;
    if (!answer.IsEntered) {
      // After "stop listening" nothing that is said is shown.
      const isSilent = said === null || answer.Reason === "Paused";
      this.#show({ ...state, marks: [...this.#marksNow(), ...this.#marksOf(answer)] });
      if (!isSilent) this.#show({ heard, isEntered: false, notice: this.#cause || (answer.Text ?? ""), written: [] });
      return;
    }
    this.#cause = "";
    const written = this.#own(() => enter(this.keeper, Actions));
    if (!written) return this.#disagree();
    const skips = Actions.filter(({ Kind }) => Kind === "Skip");
    if (skips.length > 0 && !(await this.#skip(skips))) {
      if (signal.aborted) return;
      this.#events.push({ Kind: "PositionLost", IsSkipPossible: false });
      this.#show({ ...state, heard, isEntered: false, notice: words.notSkipped, written });
      this.#add({ is: "events" });
      return;
    }
    if (signal.aborted) return;
    if (Position && !this.#own(() => go(this.keeper, Position))) return this.#disagree();
    this.#enteredAt = this.clock();
    this.#show({
      ...state,
      heard,
      isEntered: true,
      notice: "",
      written,
      marks: [...this.#marksNow(), ...this.#marksOf(answer)],
    });
    await this.parts.seen();
    for (const { Kind, Command } of Actions) {
      if (signal.aborted) return;
      if (Kind === "Command" && Command) await this.#command(Command, answer, before);
    }
  }
  /** The chart doesn't show what was entered: nothing more goes in. */
  #disagree(): void {
    this.#events.push({ Kind: "PositionLost", IsSkipPossible: false });
    // This phrase has had its answer; others behind it are lost.
    this.#count();
    this.#end(words.disagree);
  }
  async #skip(actions: readonly Action[]): Promise<boolean> {
    const skipped = new Set(this.keeper.now.entering?.skipped);
    for (const { Tooth, IsOn = true } of actions) {
      if (!Tooth) continue;
      if (IsOn) skipped.add(Tooth);
      else skipped.delete(Tooth);
    }
    this.#isSkipping = true;
    try {
      return await this.parts.skip([...skipped].toSorted((one, other) => one - other));
    } finally {
      this.#isSkipping = false;
    }
  }

  async #command(command: NonNullable<Action["Command"]>, answer: Answer, before: Before): Promise<void> {
    switch (command) {
      case "Stop":
        // What is said after it is not for the chart.
        this.#items = [];
        this.#cutter = new PhraseCutter();
        this.#show({ waiting: 0 });
        return this.#end("");
      case "TripletsOn":
      case "TripletsOff":
        return this.#own(() => setTriplets(this.keeper, command === "TripletsOn"));
      case "CreateExam":
        return await this.#newExam(before, false);
      case "CopyPreviousExam":
        return await this.#newExam(before, true);
      case "GiveFeedback":
      case "StopGivingFeedback":
        return this.#show({ notice: words.noFeedback });
      case "Repeat":
        return await this.#repeat(answer.Repeat);
      default:
    }
  }
  async #addExam(isCopy: boolean): Promise<void> {
    this.#isAdding = true;
    const isAdded = await this.parts.addExam(isCopy).catch(() => false);
    this.#isAdding = false;
    if (!isAdded) this.#stays(words.notAdded);
  }
  /** What was said since was meant for another exam than the one that still shows, and must not go into that. */
  #stays(notice: string): void {
    if (!this.isOn) return;
    this.#tell({ Kind: "PositionLost", IsSkipPossible: false }, false);
    this.#cause = notice;
    this.#show({ notice });
  }

  // ---- A second exam of today ------------------------------------------------------------------------------------------------------------

  /**
   * As the button Add: an empty one of today is enough, and beside one with numbers a second is asked about. Copy is asked about beside an empty one
   * too, as that has nothing of what was wanted.
   */
  async #newExam({ memory, ...shown }: Before, isCopy: boolean): Promise<void> {
    const today = this.parts.today();
    if (!today) return await this.#addExam(isCopy);
    // The API has forgotten the place, as for an exam that is new. This one goes on where it was.
    this.#memory = memory;
    this.#show(shown);
    if (today.isEmpty && !isCopy) return await this.#toToday(words.stillEmpty);
    const question = todayQuestion(today, isCopy);
    this.#isCopyAsked = isCopy;
    this.#isMissed = false;
    this.#show({ question });
    await this.#ask(question);
  }
  async #ask(question: string): Promise<void> {
    await this.#aloud(question);
    this.#askedAt = this.#cutter.taken;
  }
  async #toToday(notice: string): Promise<void> {
    const { signal } = this.#stop;
    const isThere = await this.parts.showToday().catch(() => false);
    if (signal.aborted) return;
    if (!isThere) return this.#stays(words.notShown);
    this.#show({ notice });
    // What the API was told of the place may be out of date, as another exam may show now.
    this.#add({ is: "events" });
  }
  /** By touch. What was said before it is heard first. */
  reply(reply: Reply): void {
    if (!this.#shown.question) return;
    this.parts.hush();
    this.#add({ is: "reply", reply });
  }
  async #reply(reply: Reply): Promise<void> {
    if (!this.#shown.question) return;
    this.#enteredAt = this.clock();
    if (this.#isMissed) this.#events.push({ Kind: "PositionLost", IsSkipPossible: true });
    this.#isMissed = false;
    this.#show({ question: null, notice: "" });
    if (reply === "new") await this.#addExam(this.#isCopyAsked);
    else await this.#toToday("");
  }
  /** No number that is said now goes anywhere, and it says so. `phrase`: none for a button. */
  async #toQuestion(text: string | null, phrase: Phrase | null): Promise<void> {
    const { question, state } = this.#shown;
    if (!question || state === "finishing") return;
    if (!phrase) return text === "repeat" ? await this.#ask(question) : this.#show({ notice: words.answerFirst });
    const reply = this.parts.isCovered() || phrase.speechStart < this.#askedAt ? null : replyIn(text ?? "");
    this.#show({ heard: text ?? "", isEntered: false, written: [] });
    if (reply) return await this.#reply(reply);
    this.#isMissed = true;
    this.#show({ notice: words.answerFirst });
  }

  async #repeat(text: string | null): Promise<void> {
    if (!text) return this.#show({ notice: words.nothingToRepeat });
    const { signal } = this.#stop;
    const isSaid = await this.#aloud(text);
    if (!signal.aborted && !isSaid) this.#show({ notice: `The last readings: ${text}.` });
  }
  /** The microphone is closed meanwhile: it would hear the words, and they would be readings. False: this computer has no voice. */
  async #aloud(text: string): Promise<boolean> {
    const { signal } = this.#stop;
    const wasListening = this.#shown.state === "listening";
    if (wasListening) {
      this.#close();
      this.#show({ state: "speaking", level: 0 });
    }
    const isSaid = await this.parts.say(text).catch(() => false);
    if (signal.aborted) return isSaid;
    if (wasListening && this.#shown.state === "speaking" && (await this.#open())) this.#show({ state: "listening" });
    return isSaid;
  }

  // ---- What somebody has to look at ------------------------------------------------------------------------------------------------------

  #numberAt = (cell: Cell) => {
    const { entering } = this.keeper.now;
    return entering && numberAt(entering.chart, cell);
  };
  /** A mark goes when one of its readings is another one now. */
  #marksNow = () =>
    this.#shown.marks.filter(({ readings }) => readings.every(({ cell, number }) => this.#numberAt(cell) === number));
  #marksOf({ Marks }: Answer): Mark[] {
    return Marks.flatMap(({ Kind, Sites, Tooth }) => {
      const readings = Sites.flatMap((site) => {
        const cell = cellAt(site);
        const number = cell && this.#numberAt(cell);
        return cell && number !== null ? [{ cell, number }] : [];
      });
      return readings.length > 0 ? [{ kind: Kind, tooth: Tooth ?? null, readings }] : [];
    });
  }
  marksChecked(): void {
    this.#show({ marks: [] });
  }
  skippedTeethConfirmed(): void {
    this.#events.push({ Kind: "SkippedTeethConfirmed" });
    this.#show({ skippedQuestion: null });
    if (this.isOn) this.#add({ is: "events" });
  }
}

/** Whether a place is among them. */
export const isAmong = (cells: readonly Cell[], cell: Cell) => cells.some((one) => isSame(one, cell));
