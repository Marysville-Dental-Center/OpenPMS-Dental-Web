// SPDX-License-Identifier: AGPL-3.0-or-later
// Files copies of a stored sheet in the patient's images, one after the other. Each is made once: when an answer is lost it waits here until
// somebody says Retry, and goes again as the very same.
import { useRef, useState } from "react";
import { ApiError, currentSession } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useWholePaper } from "../../../app/files";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isForThisTry, isInDoubt, mayBeDone, useSave } from "../../../app/saving";
import { listOf } from "../reading";
import { type Copy, formOf, recordOf } from "./copies";
import type { Opened } from "./draft";

interface Work {
  SheetNum: number;
  PatNum: number;
  copy: Copy;
  session: ReturnType<typeof currentSession>;
  /** The paper as it was after that save. The copies of one save share it. */
  paper: { file: Blob | null };
  FileKey: string;
  form?: FormData;
  /** Its file is there. What records it is sent again as it was. */
  record?: Operations["createDocument"]["Body"];
  /** An answer to it was lost: until one comes, a no for one try alone says nothing of it. */
  wasLost?: boolean;
}

/** Title and text of a trouble, each of which may end with its own period. */
const sentences = ({ title, text }: { title: string; text: string }): string =>
  [title, text].flatMap((one) => (one ? [`${one.replace(/\.$/, "")}.`] : [])).join(" ");

/** The server was away, or its answer was: the same can still go through. Anything else was looked at and refused. */
const isLost = (error: unknown): boolean =>
  isInDoubt(error) ||
  (error instanceof ApiError &&
    (error.status >= 500 || [408, 429].includes(error.status) || error.code === "record_busy"));

const notKnown =
  "It isn't known whether a copy of the sheet is in the patient's images. Look there before you file one.";

export function useCopies() {
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true });
  const { save: create } = useSave("createDocument", { hasOwnRule: true });
  const { save: discard } = useSave("discardDocumentFile", { hasOwnRule: true });
  const readWholePaper = useWholePaper();
  const tell = useTell();
  const waiting = useRef<Work[]>([]);
  const isGoing = useRef(false);
  const then = useRef<(() => void) | null>(null);
  const [state, setState] = useState<"none" | "going" | { why: string }>("none");
  /** Something was sent and nobody knows what became of it. */
  const isInQuestion = useRef(false);

  const fileOne = async (work: Work): Promise<void> => {
    const { PatNum, SheetNum, copy, paper } = work;
    // Nobody files anything in another one's name.
    const isSame = () => currentSession()?.SessionId === work.session?.SessionId;
    if (!isSame()) {
      // What was lost can't be found out any more.
      if (work.wasLost) tell({ kind: "warning", text: notKnown });
      return;
    }
    paper.file ??= await readWholePaper({ StoredSheet: SheetNum });
    work.form ??= await formOf(PatNum, paper.file, work.FileKey, copy);
    if (!isSame()) return;
    if (!work.record) {
      const stored = await upload({ Body: work.form });
      if (!stored.ok) throw stored.error;
      work.record = recordOf(stored.data, copy);
    }
    if (!isSame()) return;
    const made = await create({ Body: work.record }, { screens: [listOf(PatNum)] });
    if (!made.ok) throw made.error;
  };

  const finish = () => {
    setState("none");
    const next = then.current;
    then.current = null;
    next?.();
  };
  const go = async () => {
    if (isGoing.current) return;
    isGoing.current = true;
    isInQuestion.current = false;
    try {
      for (let work = waiting.current[0]; work; work = waiting.current[0]) {
        setState("going");
        try {
          await fileOne(work);
        } catch (error) {
          if (work.form !== undefined && mayBeDone(error)) work.wasLost = true;
          if (isLost(error) || (work.wasLost && isForThisTry(error))) {
            isInQuestion.current = work.wasLost === true;
            setState({
              why: isInQuestion.current
                ? "The sheet is saved, but there was no answer about its copy for the patient's images. Retry files it once."
                : `The sheet is saved, but its copy isn't in the patient's images yet. ${sentences(troubleOf(error))}`,
            });
            return;
          }
          // A file that nobody records or takes back would become a document after a day.
          if (work.record) void discard({ Body: { FileKey: work.FileKey } });
          const words = `The sheet is saved, but its copy isn't in the patient's images. ${sentences(troubleOf(error))}`;
          tell({ kind: "danger", text: words });
        }
        waiting.current.shift();
      }
      finish();
    } finally {
      isGoing.current = false;
    }
  };

  return {
    /** Files them, and then does what comes after. */
    add: ({ SheetNum, head: { PatNum } }: Opened, copies: readonly Copy[], next?: () => void) => {
      if (SheetNum !== null && PatNum !== null) {
        // One that waits without its paper would now be drawn from what this save has stored, and there would be two alike.
        const isReplaced = (one: Work) =>
          one.SheetNum === SheetNum &&
          one.paper.file === null &&
          copies.some(({ name, DocCategory }) => name === one.copy.name && DocCategory === one.copy.DocCategory);
        // What goes now is the first.
        waiting.current = waiting.current.filter((one, at) => (isGoing.current && at === 0) || !isReplaced(one));
        const same = { SheetNum, PatNum, session: currentSession(), paper: { file: null } };
        waiting.current.push(...copies.map((copy): Work => ({ ...same, copy, FileKey: crypto.randomUUID() })));
      }
      if (next) then.current = next;
      // The one in question goes again only when somebody says so, and the others after it.
      if (!isInQuestion.current) void go();
    },
    isGoing: state === "going",
    /** Why one waits for somebody's Retry: nobody knows whether it is there, or the server couldn't take it. */
    open: typeof state === "object" ? state.why : null,
    retry: () => void go(),
    /** Somebody goes on without them. */
    leave: () => {
      waiting.current = [];
      isInQuestion.current = false;
      finish();
    },
  };
}
