// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves an eForm: whole, in one save. What was lost on the way is sent again only as it was, and only when somebody says so. Until that is
// answered nothing else can be saved, so a lost answer never makes a second form.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { type SaveOptions, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { type Message, wentWrong } from "../fill/saves";
import { listOf } from "../reading";
import { bodyOf, type Draft, handedBody, type Opened, openedOf, overwriting } from "./draft";

export type Stored = { whole: Schemas["EFormWhole"]; etag: string | null };

/** One save with all that belongs to it, as it was when somebody pressed Save. */
interface Try {
  draft: Draft;
  body: Schemas["EFormSaveWhole"];
  options: SaveOptions;
  isInHand: boolean;
}

/** Where the server lists `UnfinishedForms` on `/eforms`. Our types don't have it yet. */
const skippedIf = (isSkipped: boolean) => (isSkipped ? { RequiredSkipped: true } : {});

export function useEFormSaves() {
  const memory = useQueryClient();
  const question = useAsk();
  const { save, isSaving } = useSave("saveEForm", { hasOwnRule: true });
  const [message, setMessage] = useState<Message | null>(null);
  const lost = useRef<Try | null>(null);

  const refuse = (error: unknown): null => {
    if (error instanceof ApiError && error.code === "not_of_family") {
      const text =
        "Not saved. A person or an insurance that was chosen on this form no longer belongs to the patient's family. Choose again.";
      setMessage({ is: "refused", text });
      return null;
    }
    const { title, text } = troubleOf(error);
    setMessage({ is: "refused", text: `Not saved. ${title}. ${text}` });
    return null;
  };

  const send = async (now: Try): Promise<Stored | null> => {
    const { body, options, isInHand } = now;
    const answer = await save({ Body: body }, options);
    if (answer.ok) {
      lost.current = null;
      setMessage(null);
      return { whole: answer.data, etag: answer.etag };
    }
    const { error } = answer;
    const is = wentWrong(error, lost.current !== null);
    lost.current = is === "open" ? now : null;
    if (is !== "refused")
      for (const { name, inputs } of options.screens ?? [])
        void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
    if (is === "open")
      setMessage({ is, text: "The server hasn't answered. The form may be saved already: Retry finds out." });
    else if (is === "look")
      // A stored one can't be saved twice: its version would be an old one, and then one is asked.
      setMessage(
        body.EFormNum
          ? {
              is: "refused",
              text: "It may have been saved. When you save again, it asks before it overwrites anything.",
            }
          : { is, text: "The form may have been saved. Look in the patient's Forms before you save it again." },
      );
    // A patient isn't asked about the work of the staff.
    else if (error instanceof ApiError && error.status === 412 && body.EFormNum && !isInHand)
      return overwrite(now.draft, body.EFormNum, skippedIf("RequiredSkipped" in body));
    else refuse(error);
    return null;
  };

  const sendOf = (opened: Opened, draft: Draft, body: Schemas["EFormSaveWhole"]) => {
    const patients = [...new Set([opened.head.PatNum, draft.head.PatNum])].filter((PatNum) => PatNum > 0);
    return send({ draft, body, options: { etag: opened.etag, screens: patients.map(listOf) }, isInHand: false });
  };

  /** Somebody else has changed it since it was read. What is on this screen is then saved over that, as it was seen and signed here. */
  const overwrite = async (draft: Draft, EFormNum: number, skipped: object): Promise<Stored | null> => {
    const isYes = await question({
      title: "Changed meanwhile",
      text: "There have been changes to this form since it was loaded. If you continue those changes will be overwritten. Continue anyway?",
      yes: "Overwrite them",
      isDanger: true,
    });
    if (!isYes) return null;
    try {
      const { data: whole, etag } = await ask("getEFormWhole", { Path: { EFormNum } });
      const fresh = openedOf(whole, etag);
      const mine = overwriting(draft, fresh);
      const body = bodyOf(fresh, mine);
      if (body) return await sendOf(fresh, mine, { ...body, ...skipped });
      setMessage(null);
      return { whole, etag };
    } catch (error) {
      return refuse(error);
    }
  };

  return {
    isSaving,
    message,
    /** Nobody knows yet whether the last save was done. */
    isOpen: message?.is === "open" || message?.is === "look",
    say: (text: string | null, kind: "danger" | "info" = "danger") =>
      setMessage(text === null ? null : { is: "said", text, kind }),
    /** The form as it is stored then. "same": nothing has changed, and nothing was sent. Null: it isn't saved, and `message` says why. */
    save: async (
      opened: Opened,
      draft: Draft,
      /** The staff's save before a patient gets the form: what is required, the patient answers. */
      { isRequiredSkipped = false }: { isRequiredSkipped?: boolean } = {},
    ): Promise<Stored | "same" | null> => {
      // What is open is found out first, and never by another save.
      if (lost.current) return null;
      const body = bodyOf(opened, draft);
      if (!body) return "same";
      return sendOf(opened, draft, { ...body, ...skippedIf(isRequiredSkipped) });
    },
    /** Of a patient who holds the browser: the one save that the web server lets through, and alone. */
    giveIn: async (opened: Opened & { EFormNum: number }, draft: Draft, now: string): Promise<Stored | null> => {
      if (lost.current) return null;
      const body = handedBody(opened, draft, now);
      return send({ draft, body, options: { etag: opened.etag }, isInHand: true });
    },
    /** Retry: the same again. */
    retry: async (): Promise<Stored | null> => (lost.current ? send(lost.current) : null),
    /** Somebody has looked, and it isn't there. */
    isNotThere: () => setMessage(null),
  };
}
