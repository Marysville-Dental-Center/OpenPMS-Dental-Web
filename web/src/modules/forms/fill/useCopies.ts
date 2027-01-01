// SPDX-License-Identifier: AGPL-3.0-or-later
// Files copies of a stored sheet in the patient's images, one after the other. Each is made once: when an answer is lost it waits here until
// somebody says Retry, and goes again as the very same.
import { useRef, useState } from "react";
import { ApiError, currentSession } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { readWholePaper } from "../../../app/files";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isInDoubt, useSave } from "../../../app/saving";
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
}

/** The server was away, or its answer was: the same can still go through. Anything else was looked at and refused. */
const isLost = (error: unknown): boolean =>
  isInDoubt(error) ||
  (error instanceof ApiError &&
    (error.status >= 500 || [408, 429].includes(error.status) || error.code === "record_busy"));

export function useCopies() {
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true });
  const { save: create } = useSave("createDocument", { hasOwnRule: true });
  const { save: discard } = useSave("discardDocumentFile", { hasOwnRule: true });
  const tell = useTell();
  const waiting = useRef<Work[]>([]);
  const isGoing = useRef(false);
  const then = useRef<(() => void) | null>(null);
  const [state, setState] = useState<"none" | "going" | "open">("none");

  const fileOne = async (work: Work): Promise<void> => {
    const { PatNum, SheetNum, copy, paper } = work;
    // Nobody files anything in another one's name.
    const isSame = () => currentSession()?.SessionId === work.session?.SessionId;
    if (!isSame()) return;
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
    try {
      for (let work = waiting.current[0]; work; work = waiting.current[0]) {
        setState("going");
        try {
          await fileOne(work);
        } catch (error) {
          if (isLost(error)) {
            setState("open");
            return;
          }
          // A file that nobody records or takes back would become a document after a day.
          if (work.record) void discard({ Body: { FileKey: work.FileKey } });
          const { title, text } = troubleOf(error);
          const words = `The sheet is saved, but its copy isn't in the patient's images. ${title}. ${text}`;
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
        const same = { SheetNum, PatNum, session: currentSession(), paper: { file: null } };
        waiting.current.push(...copies.map((copy): Work => ({ ...same, copy, FileKey: crypto.randomUUID() })));
      }
      if (next) then.current = next;
      void go();
    },
    isGoing: state === "going",
    /** Nobody knows whether one is there, or the server was away. */
    isOpen: state === "open",
    retry: () => void go(),
    /** Somebody goes on without them. */
    leave: () => {
      waiting.current = [];
      finish();
    },
  };
}
