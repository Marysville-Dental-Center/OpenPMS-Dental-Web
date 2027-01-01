// SPDX-License-Identifier: AGPL-3.0-or-later
// Files go among a patient's images, one after the other (docs/pages/image-import.md). What is on its way stands here and not in the panel, which
// goes while the details of one of them are open. After ControlImageDisplay.cs (ToolBarImportSingle, ToolBarImportMount, panelMain_DragDrop) and
// ControlImages.cs (imageSelector_DragDropImport).
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, currentSession } from "../../api/client";
import { useInPractice, useTimeAt } from "../../app/clock";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf, wordsFor } from "../../app/problems";
import { isInDoubt } from "../../app/saving";
import { type Doubt, type Incoming, useBring } from "./bring";
import type { Definition } from "./categories";
import { isDicom } from "./changes/look";
import { listOf, viewOf } from "./changes/shown";
import { giveWindows } from "./firstWindows";
import { type Checked, check, type Given, readStore, type Store } from "./incoming";
import type { PhotoLayout } from "./newMount";
import { type Beside, useBeside } from "./useBeside";
import type { MountPlace } from "./useListDrag";
import { useTakeBack } from "./useTakeBack";
import { useWho } from "./who";

export type FileState =
  | { is: "here" | "waiting" | "going" | "taken" }
  /** `wrong`: why it couldn't be taken back. */
  | { is: "there"; docNum: number; wrong?: string; isTaking?: boolean }
  | { is: "failed"; error: unknown; doubt: Doubt | undefined };

/** What the panel shows of it. */
export type Shown =
  | { is: "reading" }
  | { is: "unread"; error: unknown }
  | {
      is: "read";
      files: readonly Checked[];
      states: readonly FileState[];
      category: Definition | undefined;
      store: Store;
      /** Why none of them can go. */
      why: string | undefined;
    };

/** A mount that is made when the first file goes. */
export interface NewMount {
  category: Definition | undefined;
  layout: PhotoLayout;
  make: (layout: PhotoLayout, category: number) => () => Promise<MountPlace>;
  onMade: (mount: MountPlace) => void;
}

export interface Order {
  given: readonly Given[];
  /** Where they go. It is fixed when somebody begins, as the patient is, whatever is chosen meanwhile. */
  into: { category: Definition | undefined } | { mount: MountPlace } | NewMount;
  /** They go without another press. Else somebody can choose another category first. */
  isAtOnce: boolean;
  /** They come from outside, as with an e-mail: what they are their first bytes say, and what they are called is their description. */
  byContent?: boolean;
  /** One by itself is there, and the panel isn't needed any more. */
  onAlone: (docNum: number, about: { name: string; who: string }) => void;
  /** All of several are through, and this was the last one that is there. */
  onLast: (docNum: number) => void;
  /** One of several was taken back. */
  onTakenBack: (docNum: number) => void;
}

export interface Batch extends Beside {
  /** The mount that is there already, or the layout of the one that is made for them. */
  mount: MountPlace | undefined;
  layout: PhotoLayout | undefined;
  /** More than one was given. */
  isSeveral: boolean;
  isAtOnce: boolean;
  /** Its panel is open: now it begins. What was in the panel before is left. */
  begin: () => void;
  shown: () => Shown;
  subscribe: (listener: () => void) => () => void;
  read: () => void;
  setCategory: (category: Definition) => void;
  /** Of one that hasn't been sent yet. */
  change: (at: number, to: Partial<Pick<Checked, "date" | "description">>) => void;
  /** All that can go, or those that failed, by their places in the list. */
  send: (which: readonly number[]) => void;
  takeBack: (at: number) => Promise<void>;
  /** `guide`: what the photo in it should show. */
  slotOf: (at: number) => { order: number; guide?: string } | undefined;
}

export const isOnWay = ({ is }: FileState): boolean => is === "waiting" || is === "going";
export const isToRetry = (state: FileState): boolean => state.is === "failed" && state.doubt !== "unknown";
/** Those that can go, by their places. */
export const good = (files: readonly Checked[]): number[] => files.flatMap(({ fault }, at) => (fault ? [] : [at]));
export const filesWords = (count: number): string => (count === 1 ? "1 file" : `${count} files`);

const whyNone = (files: readonly Checked[], { takesFiles }: Store, into: Order["into"]): string | undefined => {
  if (!takesFiles) return "This practice's files don't go through the server yet. Use the Windows app.";
  if ("category" in into && !("layout" in into))
    return into.category ? undefined : "The practice has no image category that isn't hidden.";
  const free = ("layout" in into ? into.layout : into.mount).slots.length;
  return good(files).length > free
    ? `Not enough slots in the mount for the number of files selected. Free: ${free}. Nothing was imported.`
    : undefined;
};

/** Null while others are still on their way. */
export function useImport(patNum: number): (order: Order) => Batch | null {
  const tell = useTell();
  const memory = useQueryClient();
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const { bring, forget } = useBring();
  const remove = useTakeBack(patNum);
  const who = useRef("");
  who.current = useWho(patNum);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [isOpen, setOpen] = useState(false);
  /** The last one that is on its way comes to its end also when nobody waits for it. */
  const isBusy = useRef(false);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  useUnsaved(isOpen);
  useBeside(batch);

  return ({ given, into, isAtOnce, byContent = false, onAlone, onLast, onTakenBack }) => {
    if (isBusy.current) return null;
    const session = currentSession();
    let mount = "mount" in into ? into.mount : undefined;
    const layout = "layout" in into ? into.layout : undefined;
    let make: (() => Promise<MountPlace>) | undefined;
    let now: Shown = { is: "reading" };
    let isLeft = false;
    const listeners = new Set<() => void>();
    /** Each file as it was begun, so that the next try goes on with the same one. */
    const begun = new Map<number, Incoming>();
    /** X-rays in DICOM that are there and have no brightness and contrast yet. */
    const withoutWindow: number[] = [];

    const show = (next: Shown) => {
      now = next;
      if (isLeft || !isHere.current) return;
      const states = next.is === "read" ? next.states : [];
      // At once: what opens next asks whether anything here isn't there yet.
      flushSync(() => {
        setOpen(states.some((one) => isOnWay(one) || isToRetry(one)));
        for (const listener of listeners) listener();
      });
    };
    const put = (at: number, state: FileState) => {
      if (now.is === "read") show({ ...now, states: now.states.with(at, state) });
    };
    const stateOf = (at: number) => (now.is === "read" ? now.states[at] : undefined);
    const placeAt = (at: number) => (now.is === "read" ? good(now.files).indexOf(at) : -1);
    const slotAt = (at: number) => mount?.slots[placeAt(at)];

    const incomingOf = (at: number): Incoming | undefined => {
      const before = begun.get(at);
      if (before || now.is !== "read") return before;
      const { file, name, imageType, date, turn, description = "" } = now.files[at] as Checked;
      const slot = slotAt(at);
      const category = mount ? mount.category : now.category?.DefNum;
      if (category === undefined || (mount && !slot)) return undefined;
      const made: Incoming = {
        ...{ file, name, patNum, category, imageType, date, turn, description: description.trim() },
        hasHeading: imageType === "Radiograph",
        ...(mount && slot && { slot: { mountNum: mount.mountNum, mountItemNum: slot.mountItemNum } }),
      };
      begun.set(at, made);
      return made;
    };
    const goOne = async (at: number) => {
      const incoming = incomingOf(at);
      if (!incoming) return put(at, { is: "here" });
      put(at, { is: "going" });
      const made = await bring(incoming);
      // One by itself opens, and gets it there.
      if (made.ok && isDicom(incoming.name) && (mount || given.length > 1)) withoutWindow.push(made.docNum);
      put(at, made.ok ? { is: "there", docNum: made.docNum } : { is: "failed", error: made.error, doubt: made.doubt });
    };
    /** The mount first, if it is a new one. Without it none of them can go, and all of them can be tried again. */
    const hasMount = async (): Promise<boolean> => {
      if (!("layout" in into) || mount) return true;
      if (now.is !== "read" || !now.category) return false;
      make ??= into.make(into.layout, now.category.DefNum);
      try {
        mount = await make();
      } catch (error) {
        // It was made and somebody has deleted it since: the next try makes another.
        if (error instanceof ApiError && error.status === 404) make = undefined;
        if (isLeft && currentSession() === session)
          tell({ kind: "warning", text: `${wordsFor(error)} Nothing was imported.` });
        const failed = { is: "failed", error, doubt: undefined } as const;
        show({ ...now, states: now.states.map((one) => (isOnWay(one) ? failed : one)) });
        return false;
      }
      if (currentSession() !== session) return false;
      if (isLeft || !isHere.current) {
        const text = `The new mount "${mount.name}" is among the images of ${who.current}. No file was imported into it.`;
        tell({ kind: "warning", text });
      } else into.onMade(mount);
      return true;
    };
    const prepare = async () => {
      if (!(await giveWindows(withoutWindow.splice(0)))) return;
      const screens = [listOf(patNum), ...(mount ? [viewOf({ patNum, mountNum: mount.mountNum })] : [])];
      for (const { name, inputs } of screens) void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
    };
    const nextOne = () => (now.is === "read" ? now.states.findIndex(({ is }) => is === "waiting") : -1);
    /** One after the other, also those that are asked for again meanwhile. */
    const send = async (which: readonly number[]) => {
      if (now.is !== "read" || now.why !== undefined || (layout && !now.category)) return;
      show({ ...now, states: now.states.map((one, at) => (which.includes(at) ? { is: "waiting" } : one)) });
      if (isBusy.current) return;
      isBusy.current = true;
      let last = -1;
      try {
        const has = await hasMount();
        if (!has || currentSession() !== session) return;
        for (let at = nextOne(); at >= 0 && !isLeft; at = nextOne()) {
          last = at;
          await goOne(at);
          // Nobody goes on with what another has begun, and nobody else reads of it.
          if (currentSession() !== session) return;
        }
      } finally {
        isBusy.current = false;
      }
      void prepare();
      if (isLeft) return afterwards(last);
      const { files, states } = now;
      const there = states.findLast((one) => one.is === "there");
      if (there?.is !== "there" || states.some(({ is }) => is === "failed")) return;
      if (given.length === 1) onAlone(there.docNum, { name: files[0]?.file.name ?? "", who: who.current });
      else onLast(there.docNum);
    };

    /** Nobody waits for it any more, and the one that was on its way has come to its end. */
    const afterwards = (at: number) => {
      const state = stateOf(at);
      const incoming = begun.get(at);
      if (!state || !incoming || now.is !== "read") return;
      if (state.is === "failed") forget(incoming);
      const name = `"${now.files[at]?.file.name}"`;
      const left = now.states.filter(({ is }) => is === "waiting").length;
      const what =
        state.is === "there"
          ? `${name} was added to the images of ${who.current}.`
          : state.is === "failed" && state.doubt === "unknown"
            ? `Nobody knows whether ${name} was added to the images of ${who.current}. Look there.`
            : `${name} was not added to the images of ${who.current}.`;
      const others = left > 0 ? ` ${filesWords(left)} after it ${left === 1 ? "was" : "were"} not sent.` : "";
      tell({ kind: state.is === "there" && left === 0 ? "done" : "warning", text: what + others });
    };

    const read = async () => {
      show({ is: "reading" });
      try {
        const whenOf = (at: number) => {
          const { day, minutes } = inPractice(at);
          return timeAt(day, minutes);
        };
        const store = await readStore();
        const files = await check(given, store, {
          whenOf,
          isForMount: mount !== undefined || layout !== undefined,
          byContent,
        });
        if (isLeft || currentSession() !== session) return;
        show({
          ...{ is: "read", files, store, why: whyNone(files, store, into) },
          states: files.map(() => ({ is: "here" })),
          category: "category" in into ? into.category : undefined,
        });
        if (isAtOnce) void send(good(files));
      } catch (error) {
        show({ is: "unread", error });
      }
    };

    const own: Batch = {
      mount,
      layout,
      isSeveral: given.length > 1,
      isAtOnce,
      isShown: false,
      goesAside: false,
      shown: () => now,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      read: () => void read(),
      setCategory: (category) => now.is === "read" && show({ ...now, category }),
      change: (at, to) => {
        if (now.is !== "read") return;
        const one = now.files[at];
        if (one && stateOf(at)?.is === "here") show({ ...now, files: now.files.with(at, { ...one, ...to }) });
      },
      send: (which) => void send(which),
      slotOf: (at) => {
        const [slot, planned] = [slotAt(at), layout?.slots[placeAt(at)]];
        return slot && planned?.order !== slot.order ? slot : planned;
      },
      async takeBack(at) {
        const state = stateOf(at);
        if (state?.is !== "there" || state.isTaking) return;
        const { docNum } = state;
        put(at, { is: "there", docNum, isTaking: true });
        const failed = await remove(docNum, mount?.mountNum);
        if (!failed) {
          put(at, { is: "taken" });
          return isHere.current ? onTakenBack(docNum) : undefined;
        }
        const { title, text } = troubleOf(failed.error);
        const wrong = isInDoubt(failed.error)
          ? "Nobody knows whether it was taken back. Look in the list."
          : `It wasn't taken back. ${title}. ${text}`.trim();
        put(at, { is: "there", docNum, wrong });
        if ((isLeft || !own.isShown) && currentSession() === session)
          tell({ kind: "danger", text: `"${incomingOf(at)?.name}", images of ${who.current}: ${wrong}` });
      },
      leave: () => {
        if (isLeft) return;
        isLeft = true;
        // What failed and isn't tried again is taken out of the store. Of one in doubt the file stays.
        for (const [at, incoming] of begun) if (stateOf(at)?.is === "failed") forget(incoming);
        setBatch((now) => (now === own ? null : now));
        setOpen(false);
      },
      begin: () => {
        batch?.leave();
        setBatch(own);
        void read();
      },
    };
    return own;
  };
}
