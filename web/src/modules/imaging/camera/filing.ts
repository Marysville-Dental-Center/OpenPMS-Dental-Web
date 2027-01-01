// SPDX-License-Identifier: AGPL-3.0-or-later
// The photos on their way into the chart, one after the other, in memory only. Each part may be sent again with its key and is done once: the
// mount, the file, and the photo itself. So a lost answer or a dead network asks nobody anything; it goes again by itself until the server says
// yes or no. What the server refuses a person decides.
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { isForThisTry, isInDoubt } from "../../../app/saving";
import type { Lie, Photo } from "./jpeg";
import { lieOf, type Shot } from "./views";

export type ToFile = Schemas["ImageCapture"] & { ViewOfDocNum?: number };
type Said<T> = { ok: true; data: T } | { ok: false; error: unknown };
/** What it needs of the server. None of these throws. */
export interface Ways {
  makeMount: (about: { PatNum: number; MountDefNum: number; MountKey: string }) => Promise<Said<number>>;
  /** The slots of a mount, by their number in it. */
  slotsOf: (mountNum: number, patNum: number) => Promise<Said<ReadonlyMap<number, number>>>;
  upload: (form: FormData) => Promise<Said<unknown>>;
  file: (capture: ToFile) => Promise<Said<number>>;
  formOf: (photo: Blob, patNum: number, key: string) => Promise<FormData>;
  /** Who is signed in: nobody sends another's photos. */
  userNow: () => number | null;
}

/** `waits`: for the one before it, or for the network. */
export interface Entry {
  id: string;
  shot: Shot;
  state: "waits" | "sending" | "filed" | "refused";
  trouble: string | null;
}
interface Item extends Entry {
  /** Until then it may still be taken back: somebody sees it was blurred and takes it again. */
  from: number;
  lie: Lie;
  file: Blob | null;
  at: string;
  about: string;
  patNum: number;
  captureKey: string;
  fileKey: string;
  form?: FormData | undefined;
  isStored: boolean;
  /** Not into its slot: that one is taken, or is gone. */
  place: "slot" | "extra" | "single";
  hasNewFile?: boolean;
  mounts: Mounts;
}
/** One mount of each layout, however many photos go into it. Null: it can't be made, and its photos are filed without one. */
type Mounts = Map<number, { key: string; number?: number; slots?: ReadonlyMap<number, number> } | null>;

/** So long a photo waits for its "Again", and between the tries without a network, in milliseconds. */
export const rest = 10_000;
const pauses = [2_000, 5_000, 10_000, 20_000];

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : "");
const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

export class Filing {
  readonly #ways: Ways;
  readonly #patNum: number;
  readonly #user: number | null;
  #items: Item[] = [];
  #shown: readonly Entry[] = [];
  readonly #tell = new Set<() => void>();
  #mounts: Mounts = new Map();
  #isBusy = false;
  #isOver = false;
  #tries = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(patNum: number, ways: Ways) {
    this.#patNum = patNum;
    this.#ways = ways;
    this.#user = ways.userNow();
  }

  readonly subscribe = (tell: () => void): (() => void) => {
    this.#tell.add(tell);
    return () => this.#tell.delete(tell);
  };
  readonly entries = (): readonly Entry[] => this.#shown;

  /** `at`: when it was taken. `about`: the camera, for the security log. */
  add(shot: Shot, photo: Photo, { at, about }: { at: string; about: string }): string {
    const id = crypto.randomUUID();
    this.#items.push({
      id,
      shot,
      state: "waits",
      trouble: null,
      from: Date.now() + rest,
      lie: lieOf(shot, photo),
      mounts: this.#mounts,
      file: photo.file,
      at,
      about,
      patNum: this.#patNum,
      captureKey: crypto.randomUUID(),
      fileKey: crypto.randomUUID(),
      isStored: false,
      place: shot.slot ? "slot" : "single",
    });
    this.#changed();
    this.#goOn();
    return id;
  }

  /** It was taken again before it went. False: it is on its way or there already, and the new one comes beside it. */
  takeBack(id: string): boolean {
    const item = this.#items.find((one) => one.id === id);
    if (item?.state !== "waits" || item.form) return false;
    this.#drop(item);
    return true;
  }

  /** What is taken from now on goes into mounts of its own. */
  newSet(): void {
    this.#mounts = new Map();
  }

  /** All that waits for an "Again" goes now: the last view is taken, or somebody leaves. */
  flush(): void {
    for (const item of this.#items) item.from = 0;
    this.#tries = 0;
    this.#goOn();
  }

  /** One that was refused, once more. */
  again(id: string): void {
    const item = this.#items.find((one) => one.id === id && one.state === "refused");
    if (!item) return;
    this.#set(item, "waits");
    this.flush();
  }

  throwAway(id: string): void {
    const item = this.#items.find((one) => one.id === id && one.state === "refused");
    if (item) this.#drop(item);
  }

  start(): void {
    this.#isOver = false;
  }
  /** The page is gone. */
  stop(): void {
    this.#isOver = true;
    clearTimeout(this.#timer);
    this.#items = [];
  }

  #drop(item: Item): void {
    this.#items = this.#items.filter((one) => one !== item);
    this.#changed();
  }
  #set(item: Item, state: Entry["state"], trouble: string | null = null): void {
    Object.assign(item, { state, trouble });
    this.#changed();
  }
  #changed(): void {
    this.#shown = this.#items.map(({ id, shot, state, trouble }) => ({ id, shot, state, trouble }));
    for (const tell of this.#tell) tell();
  }

  #goOn(): void {
    if (this.#isBusy || this.#isOver) return;
    clearTimeout(this.#timer);
    const next = this.#items.find(({ state }) => state === "waits");
    if (!next) return;
    // Under the cover of a sign-in they wait; of another person they never go.
    const wait = this.#ways.userNow() === this.#user ? next.from - Date.now() : (pauses[1] ?? 0);
    if (wait > 0) {
      this.#timer = setTimeout(() => this.#goOn(), wait);
      return;
    }
    this.#isBusy = true;
    this.#set(next, "sending");
    void this.#send(next).then((error) => {
      this.#isBusy = false;
      if (this.#isOver) return;
      if (error === null) {
        this.#tries = 0;
        // Nothing of it stays in memory.
        Object.assign(next, { file: null, form: undefined });
        this.#set(next, "filed");
      } else if (isInDoubt(error) || isForThisTry(error)) {
        this.#set(next, "waits", "It goes by itself as soon as the server answers.");
        this.#timer = setTimeout(() => this.#goOn(), pauses[Math.min(this.#tries, pauses.length - 1)]);
        this.#tries++;
        return;
      } else {
        const { title, text } = troubleOf(error);
        this.#set(next, "refused", `${title}. ${text}`);
      }
      this.#goOn();
    });
  }

  /** What became of it: null, or why not. */
  async #send(item: Item): Promise<unknown> {
    // Each round puts away one reason at most, and none comes twice.
    for (let round = 0; round < 6; round++) {
      const error = await this.#try(item);
      if (error === null) return null;
      const code = codeOf(error);
      if (code === "slot_taken" && item.place === "slot") item.place = "extra";
      else if (code === "patient_merged" && item.patNum === this.#patNum) {
        const kept = (error as ApiError).problem.references?.find(({ kind }) => kind === "Patient")?.num;
        if (!kept) return error;
        Object.assign(item, { patNum: kept, place: "single", fileKey: crypto.randomUUID(), form: undefined });
        item.isStored = false;
      } else if (code === "file_missing" && !item.hasNewFile) {
        Object.assign(item, { hasNewFile: true, isStored: false, form: undefined, fileKey: crypto.randomUUID() });
      } else if (
        (isGone(error) || code === "mount_of_other_patient" || code === "not_a_slot") &&
        item.place !== "single"
      )
        item.place = "single";
      else return error;
    }
    return new Error("It was refused again and again.");
  }

  async #try(item: Item): Promise<unknown> {
    const into = item.place === "single" ? null : await this.#mountFor(item);
    if (into instanceof Failure) return into.error;
    if (!item.isStored) {
      if (!item.file) return null;
      try {
        item.form ??= await this.#ways.formOf(item.file, item.patNum, item.fileKey);
      } catch (error) {
        return error;
      }
      const stored = await this.#ways.upload(item.form);
      if (!stored.ok) return stored.error;
      item.isStored = true;
    }
    const { shot } = item;
    const slot = item.place === "slot" && shot.slot ? into?.slots?.get(shot.slot.order) : undefined;
    const filed = await this.#ways.file({
      CaptureKey: item.captureKey,
      PatNum: item.patNum,
      ImgType: "Photo",
      Images: [{ Role: "Single", FileKey: item.fileKey, DocCategory: shot.category }],
      DateCreated: item.at,
      DegreesRotated: item.lie.turn,
      IsFlipped: item.lie.isFlipped,
      LogText: item.about,
      ...(into?.number && { MountNum: into.number, ...(slot ? { MountItemNum: slot } : { Extra: true }) }),
      ...(!slot && { Description: shot.label }),
      ...(shot.teeth && { ToothNumbers: shot.teeth }),
      ...(shot.earlier && { ViewOfDocNum: shot.earlier.docNum }),
    });
    return filed.ok ? null : filed.error;
  }

  async #mountFor({
    shot,
    mounts,
  }: Item): Promise<{ number: number; slots: ReadonlyMap<number, number> } | null | Failure> {
    if (!shot.slot) return null;
    const { layout } = shot.slot;
    const mount = mounts.get(layout) ?? { key: crypto.randomUUID() };
    if (mounts.get(layout) === null) return null;
    mounts.set(layout, mount);
    /** A mount that can't be made is no reason to lose a photo. */
    const orWithout = (error: unknown) => {
      if (isInDoubt(error) || isForThisTry(error) || codeOf(error) === "patient_merged") return new Failure(error);
      mounts.set(layout, null);
      return null;
    };
    if (mount.number === undefined) {
      const made = await this.#ways.makeMount({ PatNum: this.#patNum, MountDefNum: layout, MountKey: mount.key });
      if (!made.ok) return orWithout(made.error);
      mount.number = made.data;
    }
    if (!mount.slots) {
      const read = await this.#ways.slotsOf(mount.number, this.#patNum);
      if (!read.ok) return orWithout(read.error);
      mount.slots = read.data;
    }
    return { number: mount.number, slots: mount.slots };
  }
}

class Failure {
  constructor(readonly error: unknown) {}
}
