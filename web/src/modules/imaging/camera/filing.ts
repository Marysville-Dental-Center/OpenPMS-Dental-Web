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
  slotsOf: (mountNum: number) => Promise<Said<ReadonlyMap<number, number>>>;
  /** Takes this photo out of its slot, if it is still there. It stays in the mount, beside the slots. */
  makeRoom: (mountNum: number, slot: number, docNum: number) => Promise<Said<null>>;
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
  /** It was filed, but not where it was said that it would be. */
  isBeside: boolean;
}
interface Item extends Entry {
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
interface Mount {
  key: string;
  number?: number;
  slots?: ReadonlyMap<number, number>;
  /** The photo of this page that is in each slot, by the slot's number in the mount. */
  own: Map<number, number>;
}
/** One mount of each layout, however many photos go into it. Null: it can't be made, and its photos are filed without one. */
type Mounts = Map<number, Mount | null>;

/** Between the tries without a network, in milliseconds. */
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
      isBeside: false,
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

  /** What is taken from now on goes into mounts of its own. */
  newSet(): void {
    this.#mounts = new Map();
  }

  /** The network is back: what waits for it goes now. */
  flush(): void {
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
    this.#shown = this.#items.map(({ id, shot, state, trouble, isBeside }) => ({ id, shot, state, trouble, isBeside }));
    for (const tell of this.#tell) tell();
  }

  #goOn(): void {
    if (this.#isBusy || this.#isOver) return;
    clearTimeout(this.#timer);
    const next = this.#items.find(({ state }) => state === "waits");
    if (!next) return;
    // Under the cover of a sign-in they wait; of another person they never go.
    if (this.#ways.userNow() !== this.#user) {
      this.#timer = setTimeout(() => this.#goOn(), pauses[1]);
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
      // Changed since it was read a moment ago: it is read again.
      if (error instanceof ApiError && error.status === 412) continue;
      if (code === "slot_taken" && item.place === "slot") Object.assign(item, { place: "extra", isBeside: true });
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
    const order = shot.slot?.order ?? 0;
    let slot = item.place === "slot" ? into?.slots.get(order) : undefined;
    const before = into?.own.get(order);
    // The view was taken again. The new file is with the server by now, so nothing can get lost between the two.
    if (into && slot && before) {
      const room = await this.#ways.makeRoom(into.number, slot, before);
      if (!room.ok) {
        const { error } = room;
        const isPassing =
          isInDoubt(error) || isForThisTry(error) || (error instanceof ApiError && error.status === 412);
        if (isPassing) return error;
        // It may not leave its place: the new one goes beside it, and the page says so.
        Object.assign(item, { place: "extra", isBeside: true });
        slot = undefined;
      }
    }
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
    if (!filed.ok) return filed.error;
    if (into && slot) into.own.set(order, filed.data);
    return null;
  }

  async #mountFor({ shot, mounts }: Item): Promise<Required<Omit<Mount, "key">> | null | Failure> {
    if (!shot.slot) return null;
    const { layout } = shot.slot;
    const mount: Mount = mounts.get(layout) ?? { key: crypto.randomUUID(), own: new Map() };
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
      const read = await this.#ways.slotsOf(mount.number);
      if (!read.ok) return orWithout(read.error);
      mount.slots = read.data;
    }
    return { number: mount.number, slots: mount.slots, own: mount.own };
  }
}

class Failure {
  constructor(readonly error: unknown) {}
}
