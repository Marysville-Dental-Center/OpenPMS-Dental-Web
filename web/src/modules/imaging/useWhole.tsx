// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with a whole image or mount of the list. None of it can be taken back, so each asks before, with what is stored at that moment.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { type ImageRow, keyOf } from "./answers";
import { splitQuestion, splitWords } from "./changes/mounts";
import { toEdit } from "./changes/rights";
import { listOf, viewOf } from "./changes/shown";
import {
  deleteQuestion,
  forgetImages,
  imagesOf,
  patientOf,
  readWhole,
  refusedWords,
  seenOf,
  type Whole,
  whyNotGone,
} from "./changes/whole";
import { MoveToPatient } from "./MoveToPatient";

export interface WholeActs {
  remove: (row: ImageRow) => void;
  move: (row: ImageRow) => void;
  split: (row: ImageRow) => void;
  /** One of them is on its way, or asks. */
  isBusy: boolean;
}

export interface After {
  /** It isn't in this list any more. Another one is to be chosen, at once. */
  onGone: (row: ImageRow) => void;
  /** An image that stands in the list now. */
  onSplit: (docNum: number) => void;
}

export function useWhole(patNum: number, { onGone, onSplit }: After): WholeActs {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const { open } = useSidePanel();
  const { save: deleteDocument } = useSave("deleteDocument");
  const { save: deleteMount } = useSave("deleteMount");
  const { save: splitMount } = useSave("splitMount");
  const [isBusy, setBusy] = useState(false);
  const isOn = useRef(false);

  const readList = useCallback(() => {
    const { name, inputs } = listOf(patNum);
    void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
  }, [memory, patNum]);

  /** One after another: a key that is pressed twice asks once. */
  const alone = (task: () => Promise<void>) => {
    if (isOn.current) return;
    isOn.current = true;
    setBusy(true);
    void task().finally(() => {
      isOn.current = false;
      setBusy(false);
    });
  };
  const read = async (row: ImageRow): Promise<Whole | null> => {
    try {
      const whole = await readWhole(row);
      if (patientOf(whole) === patNum) return whole;
      tell({ kind: "warning", text: "It was moved to another patient meanwhile. Nothing was done." });
    } catch (error) {
      const { title, text } = troubleOf(error);
      tell({ kind: "danger", text: `Nothing was done. ${title}. ${text}`.trim() });
    }
    readList();
    return null;
  };

  const remove = (row: ImageRow) =>
    alone(async () => {
      const whole = await read(row);
      if (!whole) return;
      const why = whyNotGone(whole, missing);
      if (why) return tell({ kind: "warning", text: why });
      if (!(await ask({ ...deleteQuestion(whole), yes: "Delete", isDanger: true }))) return;
      const docNums = imagesOf(whole).map(({ Document }) => Document.DocNum ?? 0);
      const saved =
        whole.is === "mount"
          ? await deleteMount(
              { Path: { MountNum: row.MountNum ?? 0 }, ...(docNums.length > 0 && { Query: { WithImages: docNums } }) },
              { etag: whole.view.ETag },
            )
          : await deleteDocument({ Path: { DocNum: row.DocNum ?? 0 } }, { etag: whole.view.ETag });
      if (!saved.ok) {
        tell({ kind: "danger", text: refusedWords(saved.error, "deleted") });
        return readList();
      }
      onGone(row);
      const others = imagesOf(whole).flatMap(({ Pair }) => Pair?.DocNum ?? []);
      forgetImages(memory, patNum, [...docNums, ...others], row.MountNum ?? null);
      tell({ kind: "done", text: "Deleted" });
    });

  const split = (row: ImageRow) =>
    alone(async () => {
      const whole = await read(row);
      if (whole?.is !== "mount") return;
      const { view } = whole;
      const why = view.Documents.map(({ Document }) => blockedText(toEdit(missing, Document))).find(Boolean);
      if (why) return tell({ kind: "warning", text: why });
      if (!(await ask({ ...splitQuestion(view), yes: "Split into Single Images" }))) return;
      const MountNum = row.MountNum ?? 0;
      const saved = await splitMount({ Path: { MountNum }, Body: { Documents: view.Documents.map(seenOf) } });
      // The list, and then the mount, which as a rule is gone.
      readList();
      const { name, inputs } = viewOf({ patNum, mountNum: MountNum });
      if (!saved.ok || !saved.data.MountDeleted)
        void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
      if (!saved.ok) return tell({ kind: "danger", text: refusedWords(saved.error, "split") });
      tell({ kind: "done", text: splitWords(saved.data) });
      const [first] = saved.data.DocNums;
      if (saved.data.MountDeleted && first) onSplit(first);
    });

  const move = (row: ImageRow) =>
    void open(<MoveToPatient patNum={patNum} row={row} onGone={onGone} />, { name: `move ${keyOf(row)}` });

  return { remove, move, split, isBusy };
}
