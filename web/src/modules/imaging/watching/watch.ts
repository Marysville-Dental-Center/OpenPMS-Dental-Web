// SPDX-License-Identifier: AGPL-3.0-or-later
// Import Automatically, from Start to its end: one folder and one patient. A file that is new in the folder becomes an image, and leaves the folder
// only after the server has said that it is stored. After the Windows app (FolderImport.cs; ControlImages.cs, ImportAutoFile;
// ControlImages.ImportFolder.cs, DeleteImportedFile).
import { isForThisTry, isInDoubt, mayBeDone } from "../../../app/saving";
import { type FolderHandle, filesIn, onChange } from "./folder";

/** Where the last one went, in words: "slot 3". */
export interface Filed {
  docNum: number;
  place: string;
  mountItemNum?: number | undefined;
}
type Said<T> = { ok: true; data: T } | { ok: false; error: unknown };

/** One file on its way. It can be sent again and again: the keys in it make that it is stored once. */
export type Send = () => Promise<Said<Filed>>;

export interface Ways {
  /** Why it isn't taken; else how it is sent. `file` is in memory, and nobody can change it any more. */
  prepare: (file: File) => Promise<{ fault: string } | { send: Send }>;
  onFiled: (filed: Filed, name: string) => void;
  wordsFor: (error: unknown) => string;
  /** Somebody else has signed in, or nobody is there. */
  isOver: () => boolean;
}

/** One that stays in the folder, and why. */
export interface Left {
  name: string;
  why: string;
}
export interface Now {
  /** Null while it runs. */
  ended: string | null;
  /** How many lay there at Start. They stay. */
  before: number;
  stored: number;
  last: (Filed & { name: string }) | null;
  /** On its way, or waiting for the one before it. */
  waiting: readonly string[];
  left: readonly Left[];
  /** Why it takes longer. */
  trouble: string | null;
}

/** So long a file must stay as it is before it is taken: the other program may still be writing. */
export const SETTLED = 1_000;
/** It looks by itself, as no browser tells of each folder. */
export const EACH = 2_000;
const PAUSES = [2_000, 5_000, 10_000, 20_000];

const MAYBE = "It may have been imported, or not. Look at the patient's images before you import it again.";
export const NOT_DELETED =
  "It was imported, but it couldn't be deleted from the folder. Delete it there, so that nobody imports it again.";
const NOT_IMPORTED = "Not imported.";

/** As long as this is the same it is the same file. */
const stampOf = ({ size, lastModified }: File) => `${size} ${lastModified}`;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export class Watch {
  readonly #folder: FolderHandle;
  readonly #ways: Ways;
  readonly #tell = new Set<() => void>();
  #now: Now = { ended: null, before: 0, stored: 0, last: null, waiting: [], left: [], trouble: null };
  /** By name, those that aren't taken: with the stamp that they had, or null for whatever lay there at Start. */
  readonly #known = new Map<string, string | null>();
  /** Those that came, and since when they have been as they are. */
  readonly #coming = new Map<string, { stamp: string; since: number }>();
  #queue: string[] = [];
  #isBusy = false;
  #isLooking = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #clock: ReturnType<typeof setInterval> | undefined;
  #endTelling = () => {};
  #wake = () => {};
  /** The first of those that wait is on its way, or its answer got lost. */
  #isMaybeThere = false;

  constructor(folder: FolderHandle, ways: Ways) {
    this.#folder = folder;
    this.#ways = ways;
  }

  readonly now = (): Now => this.#now;
  readonly subscribe = (tell: () => void): (() => void) => {
    this.#tell.add(tell);
    return () => this.#tell.delete(tell);
  };
  #show(next: Partial<Now>): void {
    this.#now = { ...this.#now, ...next };
    for (const tell of this.#tell) tell();
  }

  /** What lies there now stays. Throws when the folder can't be read. */
  async start(): Promise<void> {
    for (const name of (await filesIn(this.#folder)).keys()) this.#known.set(name, null);
    if (this.#now.ended !== null) return;
    this.#show({ before: this.#known.size });
    this.#endTelling = onChange(this.#folder, () => void this.#look());
    this.#clock = setInterval(() => void this.#look(), EACH);
  }

  /** Nothing of the folder is taken any more. Those that have come and aren't stored are named. Says which these are. */
  end(why: string): readonly Left[] {
    if (this.#now.ended !== null) return [];
    clearInterval(this.#clock);
    clearTimeout(this.#timer);
    this.#endTelling();
    const [first, ...rest] = this.#now.waiting;
    const late: Left[] = [
      ...(first === undefined ? [] : [{ name: first, why: this.#isMaybeThere ? MAYBE : NOT_IMPORTED }]),
      ...rest.map((name) => ({ name, why: NOT_IMPORTED })),
      ...[...this.#coming.keys()]
        .filter((name) => !this.#now.waiting.includes(name))
        .map((name) => ({ name, why: NOT_IMPORTED })),
    ];
    this.#queue = [];
    this.#coming.clear();
    this.#show({ ended: why, trouble: null, waiting: [], left: [...this.#now.left, ...late] });
    this.#wake();
    return late;
  }

  async #look(): Promise<void> {
    if (this.#isLooking || this.#now.ended !== null) return;
    if (this.#ways.isOver()) return void this.end("Import Automatically ended with the sign-in.");
    this.#isLooking = true;
    try {
      const files = await filesIn(this.#folder);
      // One that is gone and comes again under the same name is a new one.
      for (const name of this.#known.keys()) if (!files.has(name)) this.#known.delete(name);
      for (const name of this.#coming.keys()) if (!files.has(name)) this.#coming.delete(name);
      const settled: { name: string; at: number }[] = [];
      for (const [name, getFile] of files) {
        if (this.#known.get(name) === null || this.#now.waiting.includes(name)) continue;
        const file = await getFile().catch(() => null);
        // Another program holds it. The next look tries again.
        if (!file) continue;
        const stamp = stampOf(file);
        if (this.#known.get(name) === stamp) continue;
        const before = this.#coming.get(name);
        if (before?.stamp !== stamp || file.size === 0) this.#coming.set(name, { stamp, since: Date.now() });
        else if (Date.now() - before.since >= SETTLED) settled.push({ name, at: file.lastModified });
      }
      if (this.#now.ended !== null) return;
      // In the order in which they were made.
      settled.sort((one, other) => one.at - other.at || one.name.localeCompare(other.name, "en", { numeric: true }));
      for (const { name } of settled) this.#coming.delete(name);
      this.#queue.push(...settled.map(({ name }) => name));
      if (settled.length > 0) this.#show({ waiting: [...this.#now.waiting, ...settled.map(({ name }) => name)] });
      // Not by the clock: that one runs once a minute behind another program.
      if (this.#coming.size > 0) {
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => void this.#look(), SETTLED);
      }
    } catch (error) {
      this.end(`Import Automatically was stopped: the folder can't be read any more. ${this.#ways.wordsFor(error)}`);
    } finally {
      this.#isLooking = false;
    }
    void this.#goOn();
  }

  /** One after the other. */
  async #goOn(): Promise<void> {
    if (this.#isBusy) return;
    this.#isBusy = true;
    try {
      for (let name = this.#queue.shift(); name !== undefined; name = this.#queue.shift()) await this.#take(name);
    } finally {
      this.#isBusy = false;
    }
  }

  #done(name: string, left: Left | null, stamp: string | null): void {
    if (stamp !== null) this.#known.set(name, stamp);
    this.#show({
      waiting: this.#now.waiting.filter((one) => one !== name),
      ...(left && { left: [...this.#now.left.filter((one) => one.name !== name), left] }),
      trouble: null,
    });
  }

  async #read(name: string): Promise<File | null> {
    try {
      return (await (await filesIn(this.#folder)).get(name)?.()) ?? null;
    } catch {
      return null;
    }
  }

  async #take(name: string): Promise<void> {
    const onDisk = await this.#read(name);
    // Whole, and as it is now: the other program may write another one under this name.
    const bytes = await onDisk?.arrayBuffer().catch(() => null);
    if (this.#now.ended !== null) return;
    // It is gone, or held: when it is there again, it is found again.
    if (!onDisk || !bytes) return this.#done(name, null, null);
    const stamp = stampOf(onDisk);
    const { type, lastModified } = onDisk;
    const prepared = await this.#ways.prepare(new File([bytes], name, { type, lastModified }));
    if (this.#now.ended !== null) return;
    if ("fault" in prepared) return this.#done(name, { name, why: prepared.fault }, stamp);

    const filed = await this.#deliver(name, prepared.send);
    if (!filed) return;
    const isGone = await this.#empty(name, stamp);
    const left = isGone ? null : { name, why: NOT_DELETED };
    // Also when it ended meanwhile: it is stored, so what was said of it then isn't so any more.
    if (this.#now.ended !== null) this.#show({ left: this.#now.left.filter((one) => one.name !== name) });
    this.#done(name, left, isGone ? null : stamp);
    this.#show({ stored: this.#now.stored + 1, last: { ...filed, name } });
    this.#ways.onFiled(filed, name);
  }

  /** Until the server has said yes or no, or somebody ends it. */
  async #deliver(name: string, send: Send): Promise<Filed | null> {
    let isMaybe = false;
    for (let tries = 0; ; tries++) {
      if (this.#ways.isOver()) return null;
      this.#isMaybeThere = true;
      const said = await send();
      if (said.ok) {
        this.#isMaybeThere = false;
        return said.data;
      }
      // A clear no says what became of the tries before it too: they had the same keys.
      const isClear = !isInDoubt(said.error) && !isForThisTry(said.error);
      isMaybe = !isClear && (isMaybe || mayBeDone(said.error));
      this.#isMaybeThere = isMaybe;
      if (this.#now.ended !== null) {
        if (!isMaybe)
          this.#show({ left: this.#now.left.map((one) => (one.name === name ? { name, why: NOT_IMPORTED } : one)) });
        return null;
      }
      if (isClear) {
        // As in the Windows app: what is wrong with one is likely to be wrong with the next.
        this.end(`Import Automatically was stopped. ${this.#ways.wordsFor(said.error)}`);
        return null;
      }
      this.#show({ trouble: "The server doesn't answer. It goes on by itself as soon as it does." });
      await Promise.race([
        wait(PAUSES[Math.min(tries, PAUSES.length - 1)] ?? 0),
        new Promise<void>((done) => {
          this.#wake = done;
        }),
      ]);
      if (this.#now.ended !== null) return null;
    }
  }

  /** Only the one that was read. Another that has been written under its name meanwhile stays, and is a new one. True also when it is gone already. */
  async #empty(name: string, stamp: string): Promise<boolean> {
    try {
      const file = (await filesIn(this.#folder)).get(name);
      if (!file || stampOf(await file()) !== stamp) return true;
      await this.#folder.removeEntry(name);
      return true;
    } catch {
      return false;
    }
  }
}
