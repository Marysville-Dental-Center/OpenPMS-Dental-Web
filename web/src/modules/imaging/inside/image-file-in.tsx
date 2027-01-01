// SPDX-License-Identifier: AGPL-3.0-or-later
// A button for a page of another module: one file from this computer goes among the patient's images, into the category that the practice has
// chosen for that work, by the rules of Import. It is there at once, whatever becomes of the page's own form, as in the Windows app.
//
//     <Inside id="image-file-in" PatNum={912} category={7801} origin="TaskAttachment" TaskNum={502} onThere={({ DocNum }) => ...} />
import { useEffect, useRef, useState } from "react";
import { currentSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useInPractice, useTimeAt } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { type Doubt, type Incoming, NO_ANSWER, useBring } from "../bring";
import { check, readStore } from "../incoming";

export interface ImageFileInProps {
  PatNum: number;
  category: number;
  origin: Schemas["DocumentOrigin"];
  TaskNum?: number;
  /** Why none can be taken now. */
  why?: string | undefined;
  onThere: (there: { DocNum: number; name: string }) => void;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "image-file-in": ImageFileInProps;
  }
}

interface Failure {
  text: string;
  doubt?: Doubt | undefined;
}

export default function ImageFileIn({ PatNum, category, origin, TaskNum, why, onThere }: ImageFileInProps) {
  const { bring, forget } = useBring();
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const tell = useTell();
  const picker = useRef<HTMLInputElement>(null);
  /** The one that was begun, until it is there. */
  const begun = useRef<Incoming | null>(null);
  const isHere = useRef(true);
  const isBusy = useRef(false);
  const [isGoing, setGoing] = useState(false);
  const [failed, setFailed] = useState<Failure | null>(null);
  const giveUp = () => {
    if (begun.current) forget(begun.current);
    begun.current = null;
  };
  const leave = useRef(giveUp);
  leave.current = giveUp;
  // One that failed and isn't tried again is taken out of the store. One on its way comes to its end.
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      if (!isBusy.current) leave.current();
    };
  }, []);

  const send = async (file: File | null) => {
    if (isBusy.current) return;
    isBusy.current = true;
    setGoing(true);
    setFailed(null);
    const began = currentSession();
    const notThere = ({ text, doubt }: Failure) => {
      if (currentSession() !== began) return;
      if (isHere.current) return setFailed({ text, doubt });
      giveUp();
      const said = doubt === "unknown" ? "Nobody knows whether the file was imported." : "The file was not imported.";
      tell({ kind: "danger", text: said });
    };
    try {
      if (file) {
        giveUp();
        const whenOf = (at: number) => {
          const { day, minutes } = inPractice(at);
          return timeAt(day, minutes);
        };
        const store = await readStore();
        const [one] = await check([{ file }], store, { whenOf, isForMount: false });
        if (!one || currentSession() !== began) return;
        if (!store.takesFiles) return notThere({ text: "The practice's images can't take files from here." });
        if (one.fault) return notThere({ text: one.fault });
        const { name, imageType, date, turn } = one;
        begun.current = {
          ...{ file, name, patNum: PatNum, category, imageType, origin, date, turn },
          ...(TaskNum && { taskNum: TaskNum }),
        };
      }
      const incoming = begun.current;
      if (!incoming) return;
      const made = await bring(incoming);
      if (!made.ok) {
        const { title, text } = troubleOf(made.error);
        const words = made.doubt === "no answer" ? NO_ANSWER : [title, text].filter(Boolean).join(". ");
        return notThere({ text: words, doubt: made.doubt });
      }
      begun.current = null;
      if (isHere.current) onThere({ DocNum: made.docNum, name: incoming.name });
      else tell({ kind: "done", text: "The file is among the patient's images." });
    } catch (error) {
      const { title, text } = troubleOf(error);
      notThere({ text: [title, text].filter(Boolean).join(". ") });
    } finally {
      isBusy.current = false;
      setGoing(false);
    }
  };
  const isLost = failed?.doubt === "unknown";
  return (
    <>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label="File to import"
        onChange={({ target }) => {
          const [file] = target.files ?? [];
          if (file) void send(file);
          // So that the same file can be chosen once more.
          target.value = "";
        }}
      />
      <Button busy={isGoing} why={why} onPress={() => picker.current?.click()}>
        Import
      </Button>
      {failed && (
        <Bar
          kind="danger"
          actions={!isLost && begun.current && <Button onPress={() => void send(null)}>Try again</Button>}
        >
          <strong>
            {isLost ? "Nobody knows whether the file was imported. Look in the list first." : "Not imported."}
          </strong>{" "}
          {failed.text}
        </Bar>
      )}
    </>
  );
}
