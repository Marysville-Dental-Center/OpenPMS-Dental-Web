// SPDX-License-Identifier: AGPL-3.0-or-later
// Something that was just brought in: its details open, and it stays only when somebody saves them (docs/pages/image-import.md). After
// ControlImages.Reads.cs (ShowInfoOfNew), where the details are a window that nobody can leave without an answer.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { type Answer, ApiError, ask, currentSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";
import { listOf, viewOf } from "./changes/shown";
import { useInfo } from "./Info";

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
export interface IsNew extends Pick<Made, "word"> {
  /** `doubt`: a save of its details had no answer. Then, as while one is on its way, nobody takes it back. */
  is: "new" | "saving" | "doubt" | "kept" | "taken";
  /** Its details are open. */
  isShown: boolean;
  /** Another panel opens over the details, and they come back after it. */
  goesAside: boolean;
  keep: () => void;
  /** Deletes it, once. What went wrong is the answer, for the panel to show; without the panel it is told. */
  takeBack: () => Promise<{ error: unknown } | null>;
  /** Somebody goes away from it without saving. */
  leave: () => void;
}

export function useNew(patNum: number): (made: Made) => Promise<void> {
  const router = useRouter();
  const memory = useQueryClient();
  const tell = useTell();
  const openInfo = useInfo(patNum);
  const { panel } = useSidePanel();
  const { save: remove } = useSave("deleteDocument");
  const [item, setItem] = useState<IsNew | null>(null);
  const now = useRef<IsNew | null>(null);
  const isHere = useRef(true);
  const settle = () => {
    now.current = null;
    setItem(null);
  };
  useUnsaved(item !== null);

  const show = async (made: Made) => {
    const { docNum, word, name, who } = made;
    const began = currentSession();
    const what = `The ${word} "${name}"`;
    const view = viewOf({ patNum, docNum });
    const versionOf = async () => {
      type View = Answer<Schemas["DocumentView"]>;
      const seen = memory.getQueryData<View>([view.name, view.inputs])?.data.ETag;
      return seen ?? (await ask("getDocumentView", { Path: { DocNum: docNum } })).data.ETag;
    };
    const takeBack = async () => {
      own.is = "taken";
      try {
        const gone = await remove(
          { Path: { DocNum: docNum }, Query: { Reason: "Cancelled" } },
          { etag: await versionOf(), screens: [listOf(patNum)], deletes: [view] },
        );
        if (!gone.ok) throw gone.error;
      } catch (error) {
        // Somebody else was faster.
        if (!(error instanceof ApiError && error.status === 404)) return failed(error);
      }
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
    if (!(await openInfo({ docNum }, own))) return;
    now.current = own;
    setItem(own);
  };

  /** The panel that stands in place of the details for a while. */
  const aside = useRef<unknown>(null);
  useEffect(() => {
    if (!item) return;
    if (item.goesAside && !item.isShown) {
      item.goesAside = false;
      aside.current = panel;
    } else if (!item.isShown && panel !== aside.current) item.leave();
  }, [panel, item]);

  // Another page, or another patient. When the page is drawn anew at the same address nobody has left.
  const path = useRef(router.history.location.pathname);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      if (router.history.location.pathname !== path.current) now.current?.leave();
    };
  }, [router]);
  return show;
}
