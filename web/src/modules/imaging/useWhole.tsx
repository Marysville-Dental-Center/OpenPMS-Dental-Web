// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with a whole image or mount of the list. None of it can be taken back, so each asks before, with what is stored at that moment.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { leave } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { isInDoubt, type Screen, useSave } from "../../app/saving";
import { blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { type ImageRow, keyOf } from "./answers";
import { splitQuestion, splitWords } from "./changes/mounts";
import { toEdit, toEditMount } from "./changes/rights";
import { lineOf, oneByOne, type Stays, sortOut } from "./changes/several";
import { listOf, viewOf } from "./changes/shown";
import {
  alongWords,
  deleteQuestion,
  forgetImages,
  imagesOf,
  nameOfRow,
  patientOf,
  readWhole,
  refusedWords,
  seenOf,
  type Whole,
  whyNotGone,
} from "./changes/whole";
import { GroupIntoMount } from "./GroupIntoMount";
import { MoveToPatient } from "./MoveToPatient";
import styles from "./Several.module.css";

export interface WholeActs {
  remove: (row: ImageRow) => void;
  move: (row: ImageRow) => void;
  split: (row: ImageRow) => void;
  /** To another category of the list. */
  file: (row: ImageRow, category: { number: number; name: string }) => void;
  /** One question for all of them, and then one after another. */
  removeAll: (rows: readonly ImageRow[]) => void;
  /** How far `removeAll` is: "Deleting 2 of 4". */
  progress: string;
  /** What `removeAll` left undone, until somebody has read it. */
  left: Left | null;
  forgetLeft: () => void;
  group: (rows: readonly ImageRow[]) => void;
  /** One of them is on its way, or asks. */
  isBusy: boolean;
}

/** Each with its name, and why. */
export interface Left {
  title: string;
  lines: readonly string[];
}

export interface After {
  /** They aren't in this list any more. Another one is to be chosen, at once. */
  onGone: (rows: readonly ImageRow[]) => void;
  /** An image that stands in the list now. */
  onSplit: (docNum: number) => void;
  onGrouped: (mountNum: number) => void;
}

export function useWhole(patNum: number, { onGone, onSplit, onGrouped }: After): WholeActs {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const { open } = useSidePanel();
  const { save: deleteDocument } = useSave("deleteDocument");
  const { save: deleteMount } = useSave("deleteMount");
  const { save: splitMount } = useSave("splitMount");
  const { save: updateDocument } = useSave("updateDocument");
  const { save: updateMount } = useSave("updateMount");
  const [isBusy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [left, setLeft] = useState<Left | null>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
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

  const send = (whole: Whole) => {
    const { row } = whole;
    const WithImages = docNumsOf(whole);
    const deletes = goneWith(whole);
    return whole.is === "mount"
      ? deleteMount(
          { Path: { MountNum: row.MountNum ?? 0 }, ...(WithImages.length > 0 && { Query: { WithImages } }) },
          { etag: whole.view.ETag, deletes },
        )
      : deleteDocument({ Path: { DocNum: row.DocNum ?? 0 } }, { etag: whole.view.ETag, deletes });
  };
  const forget = (whole: Whole) => {
    const others = imagesOf(whole).flatMap(({ Pair }) => Pair?.DocNum ?? []);
    forgetImages(memory, patNum, [...docNumsOf(whole), ...others], whole.row.MountNum ?? null);
  };

  const remove = (row: ImageRow) =>
    alone(async () => {
      const whole = await read(row);
      if (!whole) return;
      const why = whyNotGone(whole, missing);
      if (why) return tell({ kind: "warning", text: why });
      if (!(await ask({ ...deleteQuestion(whole), yes: "Delete", isDanger: true }))) return;
      const saved = await send(whole);
      if (!saved.ok) {
        tell({ kind: "danger", text: refusedWords(saved.error, "deleted") });
        return readList();
      }
      onGone([row]);
      forget(whole);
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
      const { name, inputs } = viewOf({ patNum, mountNum: MountNum });
      // As a rule it is gone afterwards, and nobody asks for it once more.
      leave(memory, [name, inputs]);
      const saved = await splitMount({ Path: { MountNum }, Body: { Documents: view.Documents.map(seenOf) } });
      const isGone = saved.ok && saved.data.MountDeleted;
      if (!isGone) leave(memory, [name, inputs], false);
      readList();
      if (!isGone) void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
      if (!saved.ok) return tell({ kind: "danger", text: refusedWords(saved.error, "split") });
      tell({ kind: "done", text: splitWords(saved.data) });
      const [first] = saved.data.DocNums;
      if (saved.data.MountDeleted && first) onSplit(first);
    });

  const removeAll = (rows: readonly ImageRow[]) =>
    alone(async () => {
      setLeft(null);
      const wholes: Whole[] = [];
      const stays: Stays[] = [];
      try {
        for (let at = 0; at < rows.length; at += AT_ONCE)
          for (const whole of await Promise.all(rows.slice(at, at + AT_ONCE).map(readIfThere))) {
            if ("why" in whole) stays.push(whole);
            else if (patientOf(whole) === patNum) wholes.push(whole);
            else stays.push({ row: whole.row, why: "It was moved to another patient meanwhile." });
          }
      } catch (error) {
        const { title, text } = troubleOf(error);
        return tell({ kind: "danger", text: `Nothing was deleted. ${title}. ${text}`.trim() });
      }
      if (stays.length > 0) readList();
      const sorted = sortOut(wholes, missing);
      const { going } = sorted;
      stays.push(...sorted.stays);
      const begun = "Nothing was deleted.";
      if (going.length === 0) return setLeft({ title: begun, lines: stays.map(staysLine) });
      const question = {
        title: `Permanently delete ${going.length === 1 ? "this one" : `these ${going.length}`}?`,
        text: <DeleteSeveral going={going} stays={stays} />,
        yes: "Delete",
        isDanger: true,
      };
      if (!(await ask(question))) return;
      let sent = 0;
      const isGone = (whole: Whole) => {
        onGone([whole.row]);
        forget(whole);
      };
      const came = await oneByOne(
        going,
        (whole) => {
          sent += 1;
          setProgress(`Deleting ${sent} of ${going.length}`);
          return send(whole);
        },
        isGone,
      );
      setProgress("");
      const lines = [
        ...(came.inDoubt ? [`${nameOfRow(came.inDoubt)}: ${IN_DOUBT}`] : []),
        ...came.notBegun.map((row) => `${nameOfRow(row)}: not deleted, as nothing was sent after that.`),
        ...[...came.stays, ...stays].map(staysLine),
      ];
      const count = came.gone.length;
      const done = count === 0 ? begun : `${count === 1 ? "1 was" : `${count} were`} deleted.`;
      if (lines.length === 0) return tell({ kind: "done", text: done });
      readList();
      const title = `${came.inDoubt && count === 0 ? "" : `${done} `}These still have to be looked at:`;
      if (isHere.current) setLeft({ title, lines });
      // Another patient may show by now.
      else tell({ kind: "danger", text: [`Of the images of patient #${patNum}: ${title}`, ...lines].join(" ") });
    });

  const file = (row: ImageRow, category: { number: number; name: string }) =>
    alone(async () => {
      const whole = await read(row);
      if (!whole) return;
      const now = whole.is === "mount" ? whole.view.Mount.DocCategory : whole.view.Document.DocCategory;
      if (now === category.number) {
        tell({ kind: "done", text: `It is in "${category.name}" already.` });
        return readList();
      }
      const documents = imagesOf(whole).map(({ Document }) => Document);
      const why = blockedText(
        whole.is === "mount" ? toEditMount(missing, whole.view.Mount, documents) : toEdit(missing, whole.view.Document),
      );
      if (why) return tell({ kind: "warning", text: why });
      const isFull = whole.is === "mount" && documents.length > 0;
      const text = `${nameOfRow(row)}${isFull ? ` ${alongWords(whole)}` : ""} goes to "${category.name}".`;
      if (!(await ask({ title: "Move to another category?", text, yes: "Move" }))) return;
      const Body = { DocCategory: category.number, Reason: "Category" as const };
      const options = { etag: whole.view.ETag, screens: [listOf(patNum)] };
      const saved =
        whole.is === "mount"
          ? await updateMount({ Path: { MountNum: row.MountNum ?? 0 }, Body }, options)
          : await updateDocument({ Path: { DocNum: row.DocNum ?? 0 }, Body }, options);
      // The mount's images have its category too.
      const views = [
        ...(row.MountNum === undefined ? [] : [viewOf({ patNum, mountNum: row.MountNum })]),
        ...docNumsOf(whole).map((docNum) => viewOf({ patNum, docNum })),
      ];
      for (const { name, inputs } of views) void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
      if (saved.ok) return tell({ kind: "done", text: `Moved to "${category.name}"` });
      readList();
      const words = isInDoubt(saved.error)
        ? "It may have been moved: the answer was lost. Look in which category it stands before you try again."
        : refusedWords(saved.error, "moved");
      tell({ kind: "danger", text: words });
    });

  const group = (rows: readonly ImageRow[]) =>
    void open(<GroupIntoMount patNum={patNum} rows={rows} onGrouped={onGrouped} />, {
      name: `group ${rows.map(keyOf).join()}`,
    });

  const move = (row: ImageRow) =>
    void open(<MoveToPatient patNum={patNum} row={row} onGone={onGone} />, { name: `move ${keyOf(row)}` });

  return { remove, move, split, file, removeAll, progress, left, forgetLeft: () => setLeft(null), group, isBusy };
}

/** So many are read at the same time. */
const AT_ONCE = 4;
const IN_DOUBT =
  "it may have been deleted: the answer was lost. Look whether it still stands in the list before you try again.";

const docNumsOf = (whole: Whole) => imagesOf(whole).map(({ Document }) => Document.DocNum ?? 0);
/** What the pages have read of it, and needn't ask for again. */
const goneWith = (whole: Whole): Screen[] => [
  ...(whole.is === "mount" ? [viewOf({ patNum: 0, mountNum: whole.row.MountNum ?? 0 })] : []),
  ...docNumsOf(whole).flatMap((DocNum): Screen[] => [
    viewOf({ patNum: 0, docNum: DocNum }),
    { name: "getDocumentSignature", inputs: { Path: { DocNum } } },
  ]),
];
const staysLine = ({ row, why }: Stays) => `${nameOfRow(row)}: ${why}`;

async function readIfThere(row: ImageRow): Promise<Whole | Stays> {
  try {
    return await readWhole(row);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { row, why: "It isn't there any more." };
    throw error;
  }
}

/** Each by its name and date, never only how many. */
function DeleteSeveral({ going, stays }: { going: readonly Whole[]; stays: readonly Stays[] }) {
  return (
    <>
      <p>These will be gone for good:</p>
      <Names label="To be deleted" lines={going.map((whole) => [keyOf(whole.row), lineOf(whole)])} />
      {stays.length > 0 && (
        <>
          <p>These stay:</p>
          <Names label="Not to be deleted" lines={stays.map((one) => [keyOf(one.row), staysLine(one)])} />
        </>
      )}
      <p>They are deleted one after another.</p>
    </>
  );
}

function Names({ label, lines }: { label: string; lines: readonly (readonly [key: string, words: string])[] }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a long list is scrolled with the keyboard
    <ul className={styles.names} aria-label={label} tabIndex={0}>
      {lines.map(([key, words]) => (
        <li key={key}>{words}</li>
      ))}
    </ul>
  );
}
