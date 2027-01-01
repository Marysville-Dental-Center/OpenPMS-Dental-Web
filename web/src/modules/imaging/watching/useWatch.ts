// SPDX-License-Identifier: AGPL-3.0-or-later
// Import Automatically with the server: what a file becomes, and where it goes. After ControlImages.Routed.cs (ImportIntoMountRouted).
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, api, ask, currentSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useInPractice, useTimeAt } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { wordsFor } from "../../../app/problems";
import { endingOf, shaOf } from "../bring";
import { isDicom } from "../changes/look";
import { freeSlots } from "../changes/mounts";
import { listOf, viewOf } from "../changes/shown";
import { giveWindows } from "../firstWindows";
import { type Checked, check, readStore } from "../incoming";
import type { FolderHandle } from "./folder";
import { type Filed, type Send, Watch } from "./watch";

/** Where they go: fixed at Start, as the patient is. `from`: the slot that was chosen. */
export type Into =
  { category: number; name: string } | { mountNum: number; name: string; category: number; from: number | null };

const ONLY = "Only pictures, X-rays and PDFs are taken from the folder.";
const LEFT = "Import Automatically ended, because another patient was chosen or Imaging was left.";
/** A file that comes is no use of the page: who isn't there is signed out all the same. */
const background = true;
const nothing = () => () => {};

export function useWatch(patNum: number, onFiled: (filed: Filed, into: Into) => void) {
  const tell = useTell();
  const memory = useQueryClient();
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const [watch, setWatch] = useState<Watch | null>(null);
  const now = useSyncExternalStore(watch?.subscribe ?? nothing, () => watch?.now() ?? null);
  const latest = useRef({ onFiled });
  latest.current = { onFiled };

  const running = useRef<Watch | null>(null);
  const isHere = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: it ends with this patient too
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      const watch = running.current;
      if (!watch || watch.now().ended !== null) return;
      const late = watch.end(LEFT);
      const files = late.slice(0, 10).map(({ name, why }) => `"${name}": ${why}`);
      if (late.length > files.length) files.push(`And ${late.length - files.length} more.`);
      const words = late.length > 0 ? `Still in the folder: ${files.join(" ")}` : "";
      tell({ kind: late.length > 0 ? "warning" : "info", text: [LEFT, words].filter(Boolean).join(" ") });
    };
  }, [tell, patNum]);

  /** Throws when the folder can't be read, or the server says nothing of what it takes. */
  const start = async (folder: FolderHandle, into: Into): Promise<void> => {
    const session = currentSession();
    const store = await readStore();
    if (!store.takesFiles)
      throw new Error("This practice's files don't go through the server yet. Use the Windows app.");
    const whenOf = (at: number) => {
      const { day, minutes } = inPractice(at);
      return timeAt(day, minutes);
    };
    const mount = "mountNum" in into ? into : undefined;
    /** The next one goes into the slot after this one. */
    let from = mount?.from ?? null;

    const screens = [listOf(patNum), ...(mount ? [viewOf({ patNum, mountNum: mount.mountNum })] : [])];
    const showAnew = () =>
      Promise.all(
        screens.map(({ name, inputs }) => memory.invalidateQueries({ queryKey: [name, inputs], exact: true })),
      );

    const placeNow = async (): Promise<{ where: Partial<Schemas["ImageCapture"]>; place: string }> => {
      if (!mount) return { where: {}, place: `"${into.name}"` };
      const { mountNum: MountNum, name } = mount;
      const view = await api("getMountView", { Path: { MountNum } }, { background: true });
      const slot = freeSlots(view, from)[0];
      if (!slot) return { where: { MountNum, Extra: true }, place: `"${name}", beside its slots` };
      return { where: { MountNum, MountItemNum: slot.mountItemNum }, place: `slot ${slot.order} of "${name}"` };
    };
    const sendOf = ({ file: bytes, name, imageType, date, turn }: Checked): Send => {
      const CaptureKey = crypto.randomUUID();
      let FileKey = crypto.randomUUID();
      let form: FormData | undefined;
      let isStored = false;
      let wasMissing = false;
      let record: { body: Schemas["ImageCapture"]; place: string; idempotencyKey: string } | undefined;
      const once = async (): Promise<Filed> => {
        if (!form) {
          const about = { PatNum: patNum, Extension: endingOf(name), FileKey, Sha256: await shaOf(bytes) };
          form = new FormData();
          form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
          form.append("File", bytes, `file${about.Extension}`);
        }
        if (!isStored) {
          await ask("uploadDocumentFile", { Body: form }, { background, idempotencyKey: FileKey });
          isStored = true;
        }
        if (!record) {
          const { where, place } = await placeNow();
          const body = {
            CaptureKey,
            PatNum: patNum,
            ImgType: imageType === "Attachment" ? "Document" : imageType,
            Images: [{ Role: "Single", FileKey, DocCategory: into.category }],
            DateCreated: date,
            // In a slot it lies as the slot turns what is taken into it.
            ...(!where.MountItemNum && turn > 0 && { DegreesRotated: turn as 90 | 180 | 270 }),
            ...where,
            LogText: "Import Automatically, from a folder",
          } satisfies Schemas["ImageCapture"];
          record = { body, place, idempotencyKey: crypto.randomUUID() };
        }
        const { body, place, idempotencyKey } = record;
        const { data } = await ask("fileCapture", { Body: body }, { background, idempotencyKey });
        // Only with its number it is stored.
        const docNum = data.Document.DocNum;
        if (!docNum) throw new TypeError("No number came back");
        if (body.MountItemNum) from = body.MountItemNum;
        if (isDicom(name))
          void giveWindows([docNum]).then((isAny) => {
            if (isAny) void showAnew();
          });
        return { docNum, place, mountItemNum: body.MountItemNum ?? undefined };
      };
      return async () => {
        // A colleague may fill one slot after the other meanwhile.
        for (let round = 0; ; round++)
          try {
            return { ok: true, data: await once() };
          } catch (error) {
            const code = error instanceof ApiError ? error.code : "";
            if (round >= 20) return { ok: false, error };
            if (code === "slot_taken") record = undefined;
            else if (code === "file_missing" && !wasMissing) {
              wasMissing = true;
              FileKey = crypto.randomUUID();
              [form, record, isStored] = [undefined, undefined, false];
            } else return { ok: false, error };
          }
      };
    };

    const next = new Watch(folder, {
      prepare: async (given) => {
        const [one] = await check([{ file: given }], store, { whenOf, isForMount: Boolean(mount), byContent: true });
        if (!one || one.fault || !one.isUsual) return { fault: one?.fault ?? ONLY };
        return { send: sendOf(one) };
      },
      onFiled: async (filed) => {
        await showAnew();
        if (isHere.current && running.current === next) latest.current.onFiled(filed, into);
      },
      wordsFor,
      isOver: () => currentSession() !== session,
    });
    await next.start();
    if (!isHere.current || currentSession() !== session) return void next.end(LEFT);
    running.current?.end("");
    running.current = next;
    setWatch(next);
  };
  const stop = () => running.current?.end("Import Automatically was stopped.");
  return { now, start, stop };
}
export type Watching = ReturnType<typeof useWatch>;
