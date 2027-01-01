// SPDX-License-Identifier: AGPL-3.0-or-later
// Something that was just brought in: its details open, and it stays only when somebody saves them (docs/pages/image-import.md). After
// ControlImages.Reads.cs (ShowInfoOfNew), where the details are a window that nobody can leave without an answer.
import { useEffect, useRef, useState } from "react";
import { currentSession } from "../../api/client";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { isInDoubt } from "../../app/saving";
import { useInfo } from "./Info";
import { type Beside, useBeside } from "./useBeside";
import { useTakeBack } from "./useTakeBack";

export interface Made {
  docNum: number;
  /** What it is, as in "The form was taken back." */
  word: string;
  /** The name of its file, and its patient, for who has left the page already. */
  name: string;
  who: string;
  /** It is gone again, and the page is still there. */
  onTakenBack: () => void;
}

/** What the page and the panel both know of it. It outlives the panel, which is drawn anew after the audit trail. */
export interface IsNew extends Beside, Pick<Made, "word"> {
  /** `doubt`: a save of its details had no answer. Then, as while one is on its way, nobody takes it back. */
  is: "new" | "saving" | "doubt" | "kept" | "taken";
  keep: () => void;
  /** Deletes it, once. What went wrong is the answer, for the panel to show; without the panel it is told. */
  takeBack: () => Promise<{ error: unknown } | null>;
}

export function useNew(patNum: number): (made: Made) => Promise<void> {
  const tell = useTell();
  const openInfo = useInfo(patNum);
  const remove = useTakeBack(patNum);
  const [item, setItem] = useState<IsNew | null>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const settle = () => setItem(null);
  useUnsaved(item !== null);
  useBeside(item);

  const show = async (made: Made) => {
    const { docNum, word, name, who } = made;
    const began = currentSession();
    const what = `The ${word} "${name}"`;
    const takeBack = async () => {
      own.is = "taken";
      const wrong = await remove(docNum);
      if (wrong) return failed(wrong.error);
      settle();
      // To nobody who has signed in meanwhile.
      if (currentSession() !== began) return null;
      tell({ kind: "done", text: `The ${word} was taken back.` });
      if (isHere.current) made.onTakenBack();
      return null;
    };
    const failed = (error: unknown) => {
      own.keep();
      if (own.isShown) return { error };
      if (currentSession() !== began) return null;
      const { title, text } = troubleOf(error);
      tell({
        kind: "danger",
        text: isInDoubt(error)
          ? `Nobody knows whether the ${word} "${name}" was taken back from the images of ${who}. Look there.`
          : `${what} wasn't taken back. It is still among the images of ${who}. ${title}. ${text}`.trim(),
      });
      return null;
    };
    const own: IsNew = {
      word,
      is: "new",
      isShown: false,
      goesAside: false,
      keep: () => {
        own.is = "kept";
        settle();
      },
      takeBack,
      leave: () => {
        if (own.is === "kept" || own.is === "taken") return;
        const { is } = own;
        // Who signs out or is signed out can't delete any more.
        if (currentSession() !== began) return settle();
        if (is === "new") return void takeBack();
        own.keep();
        tell({
          kind: "warning",
          text: `${what} stays among the images of ${who}: ${is === "saving" ? "its details were being saved" : "nobody knows whether its details were saved"}.`,
        });
      },
    };
    if (await openInfo({ docNum }, own)) setItem(own);
  };

  return show;
}
