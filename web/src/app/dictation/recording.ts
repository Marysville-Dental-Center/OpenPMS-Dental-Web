// SPDX-License-Identifier: AGPL-3.0-or-later
// One recording at a time in this page, a dictation or a visit. Its sound is in the memory of the page until the server has it, and nowhere else: not
// in the browser's storage, not in a file. What isn't finished when the page is left, the session ends or the line stays broken too long is
// thrown away; or, where the server keeps it, interrupted: who spoke it can go on for half an hour, and nobody else hears that it exists.
//
// The microphone is on only while a sign of it can be seen: whoever shows one says so (`showSign`), and without any it is paused.
import { ApiError, beforeSignOut, currentSession, onSession, stillActive } from "../../api/client";
import { saysSo } from "../open";
import { troubleOf } from "../problems";
import { isInDoubt } from "../saving";
import { type Listen, type Listening, listen, microphoneTrouble } from "./microphone";
import { type Ending, mostLeaving, type Server, type SpeechRecording, server } from "./sending";
import { Cutter, floor, levelOf, rate, toWhole } from "./sound";

export interface Aim {
  ending: Ending;
  /** "Group note, 11/12/2026". Where it goes, in words; it isn't sent. */
  where: string;
  /** Whose it is, for the sign over the page; it isn't sent. */
  patient: string;
  /** A visit: recorded from the announcement on, but nothing leaves the page before everybody has agreed. */
  visit?: { agreeSeconds: number; maxSeconds: number; resumeLine: string };
  /** What is said once it is sent, where no panel shows its words. */
  after?: string;
}
/** One that was interrupted in this page: whose it is and where its words go. Never its sound: that is with the server, or gone. */
export interface Held {
  RecordingNum: number;
  aim: Aim;
  /** Only this person can go on. Whoever else signs in here takes it out of the page. */
  UserNum: number;
  seconds: number;
  /** When it was interrupted, and when it is deleted. */
  at: number;
  expires: number;
}
interface HeldHere extends Held {
  key: string;
  gaps: readonly number[];
}

/** "unseen": nobody could see that it records. "other": something else needs it. */
export type Pause = "person" | "unseen" | "lost" | "otherPatient";
export interface State {
  /** "kept": it was interrupted, and can go on. */
  phase: "off" | "starting" | "on" | "paused" | "ending" | "sent" | "over" | "kept";
  aim: Aim | null;
  seconds: number;
  /** The last levels, the newest last. */
  levels: readonly number[];
  isSilent: boolean;
  pause: Pause | null;
  /** Of a visit: null while the question is open. */
  hasAgreed: boolean | null;
  /** So many seconds are left to answer it. */
  agreeLeft: number | null;
  maxSeconds: number;
  /** The server can't be reached. What is said meanwhile waits here. */
  isOffline: boolean;
  JobNum: number | null;
  /** What went wrong, or what became of it. */
  says: string | null;
  /** The end wasn't answered: once more the same, by a press. */
  canRetry: boolean;
  /** Paused for so long that one is asked whether anybody is still there. */
  isLong: boolean;
  /** The server keeps one that is interrupted. */
  canKeep: boolean;
}

/** As long as the specification lets a dictation be. */
const usualMax = 30 * 60;
/** So long before the end one is told. */
export const warned = 5 * 60;
/** A broken line is waited for so long. */
const patience = 5 * 60_000;
/** A pause is no longer than this; a minute before, one is asked. */
const longestPause = 10 * 60_000;
/** So long an interrupted one is there, from the moment when it broke off. The server counts as well, and deletes it. */
export const keptFor = 30 * 60_000;
/** So long the last sound is on its way after an interruption, at most. Then the page lets go of it, whatever has become of it. */
const lastMoments = 3_000;
const levelsKept = 60;
const silence = 5;

const missing = { type: "", title: "", status: 409, code: "pieces_missing" };

const off: State = {
  phase: "off",
  aim: null,
  seconds: 0,
  levels: [],
  isSilent: false,
  pause: null,
  hasAgreed: null,
  agreeLeft: null,
  maxSeconds: usualMax,
  isOffline: false,
  JobNum: null,
  says: null,
  canRetry: false,
  isLong: false,
  canKeep: false,
};

const refusals: Readonly<Record<string, string>> = {
  not_everyone_agreed: "A visit is recorded only when everyone in the room has agreed.",
  no_consent: "The patient hasn't agreed to being recorded, or has declined since.",
  ambient_off: "Recording visits was turned off for the practice.",
  not_an_ambient_appointment: "Visits are not recorded at this type of appointment.",
  dictation_off: "Dictation was turned off for the practice.",
  too_many_recordings: "Too many recordings are under way. Finish another one first, or wait a moment.",
  recordings_unavailable: "The server can't keep a recording now. Tell whoever looks after it.",
  piece_differs: "A part of the recording arrived twice and not the same.",
  pieces_missing: "A part of the recording didn't arrive.",
  too_long: "The recording is longer than the practice allows.",
};

/** What the server says to this page once another one has gone on with the recording. There nothing is thrown away. */
const elsewhere = new Set(["piece_differs", "pieces_missing", "not_everyone_agreed", "not_found"]);

/** The line, and not an answer that says no; also while the try before is still running there. */
const isLine = (error: unknown) =>
  !(error instanceof ApiError) ||
  error.code === "idempotency_in_progress" ||
  (!(error.code in refusals) && (error.status >= 502 || error.status === 408 || error.status === 429));

/** What a recording needs of the world around it, so that a test can be that world. */
export interface World {
  listen: Listen;
  server: Server;
}

export class Recording {
  #state = off;
  readonly #watchers = new Set<() => void>();
  readonly #world: World;
  #microphone: Listening | null = null;
  #cutter = new Cutter();
  /** Full pieces that the server doesn't have yet. The first of them has the number `#next`. */
  #waiting: Int16Array<ArrayBuffer>[] = [];
  #next = 0;
  #expires = Number.POSITIVE_INFINITY;
  #pausedAt = 0;
  #samples = 0;
  #heardAt = 0;
  #number: number | null = null;
  #key = "";
  /** Each recording has its own, so that an answer to one before is known and dropped. */
  #run = {};
  #isSending = false;
  #brokenSince: number | null = null;
  #signs = 0;
  #unseenSince: number | null = null;
  #session: string | null = null;
  #toldAt = 0;
  #agreeUntil: number | null = null;
  #clock: ReturnType<typeof setInterval> | undefined;
  #user: number | null = null;
  #canKeep = false;
  readonly #held = new Map<number, HeldHere>();
  #forget: (() => void) | null = null;
  /** The piece that is on its way, and what follows an end that nobody wished for. */
  #flight: Promise<SpeechRecording> | null = null;
  #last: Promise<unknown> | null = null;
  /** Where something may be missing, in seconds from the beginning. */
  #gaps: readonly number[] = [];
  readonly #gapsOf = new Map<number, readonly number[]>();

  constructor(world: World = { listen, server }) {
    this.#world = world;
  }

  readonly now = (): State => this.#state;
  readonly watch = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => void this.#watchers.delete(watcher);
  };
  #set(more: Partial<State>): void {
    this.#state = { ...this.#state, ...more, canKeep: this.#canKeep };
    for (const watcher of [...this.#watchers]) watcher();
  }

  get isGoing(): boolean {
    return ["starting", "on", "paused", "ending"].includes(this.#state.phase);
  }

  /** From now on a sign of the recording is to be seen. Gives back what takes it away. */
  readonly showSign = (): (() => void) => {
    this.#signs += 1;
    this.#unseenSince = null;
    return () => {
      this.#signs -= 1;
    };
  };

  async start(aim: Aim): Promise<void> {
    if (this.isGoing) return;
    const run = this.#begin(aim);
    try {
      // A visit is told to the server when everybody has agreed, and not before.
      if (!aim.visit) await this.#tellServer(run);
      if (run !== this.#run) return;
      await this.#open(run);
    } catch (error) {
      if (run !== this.#run) return;
      const text = error instanceof ApiError ? wordsOf(error) : microphoneTrouble(error);
      this.#away(text);
    }
  }

  #begin(aim: Aim): object {
    this.#run = {};
    this.#cutter = new Cutter();
    this.#waiting = [];
    this.#next = 0;
    this.#expires = Number.POSITIVE_INFINITY;
    this.#samples = 0;
    this.#number = null;
    this.#key = crypto.randomUUID();
    this.#brokenSince = null;
    this.#agreeUntil = null;
    this.#toldAt = Date.now();
    this.#notBefore = 0;
    const session = currentSession();
    this.#session = session?.SessionId ?? null;
    this.#user = session?.User.UserNum ?? null;
    this.#gaps = [];
    this.#state = off;
    this.#set({ phase: "starting", aim, maxSeconds: aim.visit?.maxSeconds ?? usualMax });
    this.#clock = setInterval(() => this.#look(), 250);
    this.#unwatch = onSession((now) => {
      if (now?.SessionId === this.#session && !now?.InHand) return;
      this.#breakOff(null, "The session ended, so this recording was thrown away.");
    });
    // Before the session ends, as afterwards the server takes nothing more.
    this.#unsay = beforeSignOut(() => {
      this.#breakOff(null, "The session ended, so this recording was thrown away.");
      return this.#last;
    });
    document.addEventListener("visibilitychange", this.#onVisibility);
    window.addEventListener("pagehide", this.#onLeave);
    window.addEventListener("beforeunload", this.#onUnload);
    return this.#run;
  }
  #unwatch = () => {};
  #unsay = () => {};

  async #tellServer(run: object): Promise<void> {
    const { aim } = this.#state;
    if (!aim) return;
    const { Place: _, ...of } = aim.ending;
    const about = { ...of, ...(aim.visit && { EveryoneAgreed: true as const }) };
    const begun = await this.#world.server.begin(about, this.#key);
    if (run !== this.#run) return void this.#world.server.discard(begun.RecordingNum).catch(() => {});
    this.#number = begun.RecordingNum;
    this.#expires = Date.parse(begun.DateTimeExpires);
    this.#cutter.most = Math.floor(begun.MaxPieceBytes / 2);
    this.#set({ maxSeconds: Math.min(this.#state.maxSeconds, begun.MaxSeconds) });
  }

  async #open(run: object): Promise<void> {
    const microphone = await this.#world.listen(
      (samples) => run === this.#run && this.#take(samples),
      () => run === this.#run && this.pause("lost"),
    );
    // It was given up, or paused, while the browser asked.
    if (run !== this.#run || this.#state.phase === "ending") return microphone.stop();
    this.#microphone = microphone;
    this.#heardAt = this.#samples;
    const { aim, hasAgreed } = this.#state;
    if (aim?.visit && hasAgreed === null) this.#agreeUntil ??= Date.now() + aim.visit.agreeSeconds * 1000;
    this.#set({ phase: "on", pause: null, isSilent: false, isLong: false });
    if (document.hidden) this.#unseen();
  }

  #take(samples: Float32Array): void {
    if (this.#state.phase !== "on") return;
    const level = levelOf(samples);
    this.#samples += samples.length;
    if (level > floor) this.#heardAt = this.#samples;
    this.#loudest = Math.max(this.#loudest, level);
    const piece = this.#cutter.add(toWhole(samples));
    if (piece) {
      this.#waiting.push(piece);
      void this.#send();
    }
  }
  #loudest = 0;

  /** Four times a second: what shows, and what time brings. */
  #look(): void {
    const now = Date.now();
    if (this.#state.phase === "on") this.#lookOn(now);
    if (this.#state.phase === "paused") this.#lookPaused(now);
    // With its session the recording would go. So nobody is signed out for not touching a key while it is under way, but not longer than it lives.
    if (this.isGoing && now - this.#toldAt > 60_000 && now < this.#expires) {
      this.#toldAt = now;
      stillActive().catch(() => {});
    }
    const { phase, aim, hasAgreed } = this.#state;
    if (aim?.visit && hasAgreed === null && this.#agreeUntil !== null && (phase === "on" || phase === "paused")) {
      const agreeLeft = Math.max(0, Math.ceil((this.#agreeUntil - now) / 1000));
      if (agreeLeft === 0) this.#away('"Did everyone agree?" was not answered, so the recording was thrown away.');
      else if (agreeLeft !== this.#state.agreeLeft) this.#set({ agreeLeft });
    }
    if (this.#brokenSince !== null && now - this.#brokenSince > patience)
      this.#breakOff(
        "The server could not be reached for 5 minutes, so the recording was stopped.",
        "The server could not be reached for 5 minutes, so this recording was thrown away.",
      );
    void this.#send();
  }
  #lookPaused(now: number): void {
    const since = now - this.#pausedAt;
    if (since >= longestPause) void this.stop("It was paused for 10 minutes, so it was stopped and sent.");
    else if (since >= longestPause - 60_000 && !this.#state.isLong) this.#set({ isLong: true });
  }
  #lookOn(now: number): void {
    const { levels, maxSeconds } = this.#state;
    const seconds = this.#samples / rate;
    const isSilent = (this.#samples - this.#heardAt) / rate >= silence;
    this.#set({ seconds, isSilent, levels: [...levels, this.#loudest].slice(-levelsKept) });
    this.#loudest = 0;
    if (this.#signs === 0) {
      this.#unseenSince ??= now;
      if (now - this.#unseenSince > 1000) this.#unseen();
    }
    if (seconds >= maxSeconds)
      void this.stop(`The recording reached ${Math.round(maxSeconds / 60)} minutes, so it was stopped and sent.`);
  }

  // ---- To the server --------------------------------------------------------------------------------------------------------------------

  /** After a broken line not at once again. */
  #notBefore = 0;
  async #send(): Promise<void> {
    if (this.#isSending || this.#number === null || Date.now() < this.#notBefore) return;
    const run = this.#run;
    this.#isSending = true;
    try {
      while (run === this.#run && this.#waiting[0]) {
        this.#flight = this.#world.server.sendPiece(this.#number, this.#next, this.#waiting[0]);
        const { NextPiece } = await this.#flight;
        if (run !== this.#run) return;
        // What the server has is kept here no more. It says itself from where it goes on.
        const has = NextPiece - this.#next;
        if (has < 0 || has > this.#waiting.length) throw new ApiError(missing, null);
        this.#waiting.splice(0, has);
        this.#next = NextPiece;
        if (has === 0) break;
        this.#brokenSince = null;
        if (this.#state.isOffline) this.#set({ isOffline: false });
      }
    } catch (error) {
      if (run !== this.#run) return;
      if (error instanceof ApiError && error.code === "too_long" && this.#next > 0) {
        // What came before is there, and can become a job.
        this.#waiting = [];
        this.#quiet();
        this.#set({ phase: "ending", says: "The recording was as long as it may be, so it was stopped and sent." });
      } else if (isLine(error)) {
        this.#brokenSince ??= Date.now();
        this.#notBefore = Date.now() + 3000;
        this.#set({ isOffline: true });
      } else if (this.#canKeep && error instanceof ApiError && elsewhere.has(error.code))
        return this.#let("over", {
          says: "This recording goes on in another page, or is over there, so it was stopped here.",
        });
      else return this.#away(`${wordsOf(error)} This recording was thrown away.`);
    } finally {
      this.#isSending = false;
    }
    if (run === this.#run && this.#state.phase === "ending" && this.#waiting.length === 0) await this.#finish();
  }

  #isFinishing = false;
  /** Nobody knows whether the end arrived. A later no for that try alone, as when one has to sign in again, doesn't change that. */
  #isUnsure = false;
  async #finish(): Promise<void> {
    const { aim, canRetry } = this.#state;
    if (!aim || this.#number === null || this.#isFinishing || canRetry) return;
    const run = this.#run;
    this.#isFinishing = true;
    try {
      const job = await this.#world.server.finish(this.#number, this.#next, aim.ending, `${this.#key}-finish`);
      if (run !== this.#run) return;
      if (this.#gaps.length > 0) this.#gapsOf.set(job.JobNum, this.#gaps);
      this.#let("sent", { JobNum: job.JobNum, says: this.#state.says ?? aim.after ?? null });
    } catch (error) {
      if (run !== this.#run) return;
      this.#isUnsure = isLine(error) || isInDoubt(error) || (this.#isUnsure && !saysSo(error));
      if (this.#isUnsure)
        // Nobody knows whether it arrived. The same again makes no second one, but only a person sends it.
        this.#set({
          canRetry: true,
          says: "The server didn't answer, so it isn't known whether the recording arrived.",
        });
      else this.#away(`${wordsOf(error)} This recording was thrown away.`);
    } finally {
      this.#isFinishing = false;
    }
  }

  // ---- What a person does ---------------------------------------------------------------------------------------------------------------

  readonly pause = (why: Pause = "person"): void => {
    const { phase, aim, hasAgreed } = this.#state;
    if (phase !== "on") return;
    this.#quiet();
    this.#cutNow();
    if (aim?.visit && hasAgreed === null && why !== "person")
      this.#away("The recording stopped before everyone was known to agree, so it was thrown away.");
    else {
      this.#pausedAt = Date.now();
      this.#set({ phase: "paused", pause: why, levels: [] });
    }
  };

  readonly resume = async (): Promise<void> => {
    if (this.#state.phase !== "paused") return;
    const run = this.#run;
    this.#set({ phase: "starting" });
    try {
      await this.#open(run);
    } catch (error) {
      // What was said until then is still here.
      if (run === this.#run) this.#set({ phase: "paused", pause: "lost", says: microphoneTrouble(error) });
    }
  };

  /** Did everyone agree? Only a yes lets anything leave the page. */
  readonly answer = async (isYes: boolean): Promise<void> => {
    const { aim, hasAgreed } = this.#state;
    if (!aim?.visit || hasAgreed !== null) return;
    if (!isYes) return this.#away("The recording was thrown away. Nothing of it was sent.");
    const run = this.#run;
    this.#set({ hasAgreed: true, agreeLeft: null });
    await this.#tellAgain(run);
  };
  /** The line may be broken just now: it is told as soon as it is there again. */
  async #tellAgain(run: object): Promise<void> {
    while (run === this.#run && this.#number === null) {
      try {
        await this.#tellServer(run);
        if (run !== this.#run) return;
        this.#brokenSince = null;
        this.#set({ isOffline: false });
        return await this.#send();
      } catch (error) {
        if (run !== this.#run) return;
        if (!isLine(error)) return this.#away(`${wordsOf(error)} This recording was thrown away.`);
        this.#brokenSince ??= Date.now();
        this.#set({ isOffline: true });
        await new Promise((done) => setTimeout(done, 3000));
      }
    }
  }

  /** Who speaks is said at the end, so it can be chosen while one records. */
  readonly speaks = (ProvNum: number | null): void => {
    const { aim } = this.#state;
    if (aim) this.#set({ aim: { ...aim, ending: { ...aim.ending, ProvNum } } });
  };

  /** Somebody is still there: the pause goes on. */
  readonly stay = (): void => {
    this.#pausedAt = Date.now();
    this.#set({ isLong: false });
  };

  /** Ends it and sends the rest. `says`: why, when nobody pressed the button. */
  readonly stop = async (says: string | null = null): Promise<void> => {
    const { phase, aim, hasAgreed } = this.#state;
    if (phase !== "on" && phase !== "paused") return;
    if (aim?.visit && hasAgreed === null) return this.#away("The recording was thrown away. Nothing of it was sent.");
    await this.#end(says);
  };
  async #end(says: string | null): Promise<void> {
    this.#quiet();
    const rest = this.#cutter.rest();
    if (rest) this.#waiting.push(rest);
    if (this.#next === 0 && this.#waiting.length === 0) return this.#away("Nothing was recorded.");
    this.#set({ phase: "ending", seconds: this.#samples / rate, pause: null, isSilent: false, isLong: false, says });
    this.#notBefore = 0;
    await this.#send();
  }

  /** Sends the end once more, after nobody knew whether it arrived. */
  readonly retry = async (): Promise<void> => {
    if (!this.#state.canRetry) return;
    this.#set({ canRetry: false, says: null });
    await this.#finish();
  };

  /** Cancel, or Stop and Delete. */
  readonly cancel = (): void => {
    if (this.isGoing) this.#away(null);
  };

  /** What became of it was read. */
  readonly clear = (): void => {
    if (!this.isGoing && this.#state.phase !== "off") this.#let("off", off);
  };

  /** What was said until now goes to the server, though it is no full piece yet. Of a visit nothing, as long as nobody was asked. */
  #cutNow(): void {
    if (this.#number === null) return;
    const rest = this.#cutter.rest();
    if (!rest) return;
    this.#waiting.push(rest);
    void this.#send();
  }

  // ---- Interrupted ----------------------------------------------------------------------------------------------------------------------

  /** Whether the server keeps one that breaks off: it does when it says which there are. */
  readonly keeps = (is: boolean): void => {
    this.#canKeep = is;
    this.#set({});
  };
  /** The server's number of the one that is under way in this page. */
  get number(): number | null {
    return this.#number;
  }
  /** What is held here for who is signed in now. */
  readonly held = (): readonly Held[] => {
    const user = currentSession()?.User.UserNum;
    return [...this.#held.values()].filter((one) => one.UserNum === user && one.expires > Date.now());
  };
  /** Seconds at which something may be missing in the words of this job. */
  readonly missingIn = (JobNum: number): readonly number[] => this.#gapsOf.get(JobNum) ?? [];

  /** Goes on where the server has the last piece. Of a visit only after everybody was asked once more. Throws when the server says no. */
  readonly goOn = async (RecordingNum: number, aim: Aim): Promise<void> => {
    if (this.isGoing) return;
    const now = await this.#askAgain(RecordingNum, aim);
    if (this.isGoing) return;
    const run = this.#again(now, aim);
    try {
      await this.#open(run);
    } catch (error) {
      if (run === this.#run) this.#breakOff(microphoneTrouble(error), microphoneTrouble(error));
    }
  };
  /** Ends it with what is there. */
  readonly finishKept = async (found: SpeechRecording, aim: Aim): Promise<void> => {
    if (this.isGoing) return;
    this.#again(found, aim);
    await this.#end(null);
  };
  #askAgain(RecordingNum: number, aim: Aim): Promise<SpeechRecording> {
    const { Place: _, ...of } = aim.ending;
    const about = { ...of, RecordingNum, ...(aim.visit && { EveryoneAgreed: true as const }) };
    return this.#world.server.begin(about, crypto.randomUUID());
  }
  /** Deleted at once, there and here. */
  readonly throwAway = async (RecordingNum: number): Promise<void> => {
    try {
      await this.#world.server.discard(RecordingNum);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
    this.#drop(RecordingNum);
    if (this.#state.phase === "kept") this.#let("off", off);
  };

  #again(found: SpeechRecording, aim: Aim): object {
    const held = this.#held.get(found.RecordingNum);
    const run = this.#begin(aim);
    this.#number = found.RecordingNum;
    this.#next = found.NextPiece;
    this.#expires = Date.parse(found.DateTimeExpires);
    if (held) this.#key = held.key;
    this.#cutter.most = Math.floor(found.MaxPieceBytes / 2);
    // Only this page can know that nothing was lost. After a reload some of the last piece may be, and its place is marked.
    const isWhole = held !== undefined && held.seconds - found.Seconds < 0.1;
    this.#gaps = [...(held?.gaps ?? []), ...(isWhole ? [] : [found.Seconds])];
    this.#samples = Math.round(found.Seconds * rate);
    this.#drop(found.RecordingNum);
    this.#set({
      hasAgreed: aim.visit ? true : null,
      seconds: this.#samples / rate,
      maxSeconds: Math.min(aim.visit?.maxSeconds ?? usualMax, found.MaxSeconds),
    });
    return run;
  }

  /** The server has it no more. */
  readonly forget = (RecordingNum: number): void => {
    this.#drop(RecordingNum);
    if (this.#state.phase === "kept") this.#let("off", off);
  };
  #drop(RecordingNum: number): void {
    this.#held.delete(RecordingNum);
    if (this.#held.size > 0) return;
    this.#forget?.();
    this.#forget = null;
  }
  /** As long as something is held: it goes with its time, and as soon as somebody else is signed in here. */
  #watchHeld(): void {
    if (this.#forget) return;
    const look = () => {
      const user = currentSession()?.User.UserNum;
      for (const one of [...this.#held.values()])
        if (one.expires <= Date.now() || (user !== undefined && user !== one.UserNum)) this.#drop(one.RecordingNum);
    };
    const unwatch = onSession(look);
    const timer = setInterval(look, 10_000);
    this.#forget = () => {
      unwatch();
      clearInterval(timer);
    };
  }

  /** It ends without anybody's wish. Where the server keeps it, and has something of it or can get it, it can go on; else nothing is kept. */
  #breakOff(says: string | null, otherwise: string | null, isLeaving = false): void {
    if (!this.isGoing) return;
    const { aim } = this.#state;
    const [number, user] = [this.#number, this.#user];
    const isEmpty = this.#next === 0 && this.#waiting.length === 0 && this.#cutter.length === 0;
    if (!this.#canKeep || !aim || number === null || user === null || isEmpty) {
      this.#away(otherwise, isLeaving);
      return;
    }
    const now = Date.now();
    this.#held.set(number, {
      ...{ RecordingNum: number, aim, UserNum: user, seconds: this.#samples / rate },
      ...{ at: now, expires: Math.min(this.#expires, now + keptFor), key: this.#key, gaps: this.#gaps },
    });
    const rest = this.#cutter.rest();
    const pieces = [...this.#waiting, ...(rest ? [rest] : [])];
    this.#last = this.#sendLast(number, this.#next, pieces, this.#isSending ? this.#flight : null, isLeaving);
    this.#let("kept", { says });
    this.#watchHeld();
  }

  /** What the server doesn't have yet, while there is still a moment. Nothing of it stays here, whatever becomes of it. */
  async #sendLast(
    number: number,
    next: number,
    pieces: readonly Int16Array<ArrayBuffer>[],
    flight: Promise<SpeechRecording> | null,
    isLeaving: boolean,
  ): Promise<void> {
    const { sendPiece } = this.#world.server;
    const [first] = pieces;
    if (isLeaving) {
      // Nobody is here any more to wait for an answer, and the browser takes only a little along.
      if (first && !flight) sendPiece(number, next, first.slice(0, mostLeaving / 2), { isLeaving }).catch(() => {});
      return;
    }
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), lastMoments);
    const isOver = new Promise<never>((_, no) => stop.signal.addEventListener("abort", () => no(stop.signal.reason)));
    try {
      let at = next;
      if (flight) at = (await Promise.race([flight, isOver])).NextPiece;
      for (const piece of pieces.slice(at - next)) {
        const now = await Promise.race([sendPiece(number, at, piece, { signal: stop.signal }), isOver]);
        if (now.NextPiece !== at + 1) return;
        at = now.NextPiece;
      }
    } catch {
      // What the server has says it itself, when somebody goes on.
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- The end --------------------------------------------------------------------------------------------------------------------------

  #quiet(): void {
    this.#microphone?.stop();
    this.#microphone = null;
  }
  #unseen(): void {
    this.pause("unseen");
  }
  readonly #onVisibility = () => {
    if (document.hidden && this.#state.phase === "on") this.#unseen();
  };
  readonly #onUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // While the browser asks whether to leave there is time for it.
    this.#cutNow();
  };
  readonly #onLeave = () => this.#breakOff(null, null, true);

  /** Nothing of it is kept, here or there. */
  #away(says: string | null, isLeaving = false): void {
    if (!this.isGoing) return;
    const number = this.#number;
    this.#let(says === null ? "off" : "over", says === null ? off : { says });
    if (number !== null) this.#last = this.#world.server.discard(number, isLeaving).catch(() => {});
  }
  #let(phase: State["phase"], more: Partial<State>): void {
    this.#run = {};
    this.#quiet();
    clearInterval(this.#clock);
    this.#unwatch();
    this.#unsay();
    document.removeEventListener("visibilitychange", this.#onVisibility);
    window.removeEventListener("pagehide", this.#onLeave);
    window.removeEventListener("beforeunload", this.#onUnload);
    this.#cutter = new Cutter();
    this.#waiting = [];
    this.#number = null;
    this.#brokenSince = null;
    this.#isUnsure = false;
    this.#set({
      ...more,
      phase,
      levels: [],
      isSilent: false,
      isOffline: false,
      canRetry: false,
      isLong: false,
      agreeLeft: null,
    });
  }
}

function wordsOf(error: unknown): string {
  const own = error instanceof ApiError ? refusals[error.code] : undefined;
  if (own) return own;
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ").replace("..", ".");
}

/** The one of this page. */
export const recording = new Recording();
