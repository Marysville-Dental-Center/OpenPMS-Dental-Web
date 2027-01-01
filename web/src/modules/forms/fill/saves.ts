// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves a sheet: whole, in one save, with who signs. What was lost on the way is sent again only as it was, and only when somebody says so.
// Until that is answered nothing else can be saved, so a lost answer never makes a second sheet.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError, ask, type Signer } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { isForThisTry, isInDoubt, type SaveOptions, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { listOf } from "../reading";
import {
  type AutoNotes,
  bodyOf,
  type Draft,
  type Opened,
  openedOf,
  overwriting,
  type Saving,
  signersIn,
} from "./draft";

export type Stored = { whole: Schemas["SheetWhole"]; etag: string | null };

export type Message =
  /** For whoever fills it: something is missing. */
  | { is: "said"; text: string; kind: "danger" | "info" }
  /** It isn't saved. */
  | { is: "refused"; text: string }
  /** Nobody knows whether it was saved, and **Retry** finds out. Nothing can be changed before. */
  | { is: "open"; text: string }
  /** Nobody knows, and the server can't say it any more: a person looks whether the new sheet is there. */
  | { is: "look"; text: string };

/** One save with all that belongs to it, as it was when somebody pressed Save. */
interface Try {
  opened: Opened;
  draft: Draft;
  how: Saving;
  body: Schemas["SheetSave"];
  options: SaveOptions;
}

/** With more the web server couldn't say whose signature is whose. */
const mostSigners = 2;
/** Refused on the way, before the API had it. */
const surelyNot = new Set(["api_unreachable", "busy"]);
/** The API looked at it and said no. */
const judged = [400, 404, 409, 412, 422];

/** What a save that failed comes to. `wasLost`: an answer to the same one was lost before. */
export function wentWrong(error: unknown, wasLost: boolean): "open" | "look" | "refused" {
  const [status, code] = error instanceof ApiError ? [error.status, error.code] : [0, ""];
  // The first try is still running: its answer can still be had. Who looks now might not find what is there a moment later.
  if (code === "idempotency_in_progress") return "open";
  // From the API itself: it knows this save, and can't give its answer any more.
  if (isInDoubt(error)) return status === 409 ? "look" : "open";
  if (!wasLost) return status >= 500 && !surelyNot.has(code) ? "open" : "refused";
  if (judged.includes(status) && !isForThisTry(error)) return "refused";
  // The session has ended, or who signs: that says nothing about what was lost, and the same can't be sent any more.
  return status >= 400 && status < 500 ? "look" : "open";
}

/** `own`: who is signed in. */
export function useSheetSaves(own: number, notes: AutoNotes) {
  const memory = useQueryClient();
  const question = useAsk();
  const { save, isSaving } = useSave("saveSheet", { hasOwnRule: true });
  const [message, setMessage] = useState<Message | null>(null);
  const lost = useRef<Try | null>(null);

  const refuse = (error: unknown): null => {
    const { title, text } = troubleOf(error);
    setMessage({ is: "refused", text: `Not saved. ${title}. ${text}` });
    return null;
  };

  const send = async (now: Try): Promise<Stored | null> => {
    const { body, options, how } = now;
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
      setMessage({ is, text: "The server hasn't answered. The sheet may be saved already: Retry finds out." });
    else if (is === "look")
      // A stored one can't be saved twice: its version would be an old one, and then one is asked.
      setMessage(
        body.SheetNum
          ? {
              is: "refused",
              text: "It may have been saved. When you save again, it asks before it overwrites anything.",
            }
          : { is, text: "The sheet may have been saved. Look in the patient's Forms before you save it again." },
      );
    // A patient isn't asked about the work of the staff.
    else if (error instanceof ApiError && error.status === 412 && body.SheetNum && !how.InKiosk)
      return overwrite(now, body.SheetNum);
    else refuse(error);
    return null;
  };

  const sendOf = (opened: Opened, draft: Draft, how: Saving, body: Schemas["SheetSave"]) => {
    const [one, other]: readonly (Signer | undefined)[] = signersIn(draft);
    const patients = new Set([opened.head.PatNum, draft.head.PatNum].filter((PatNum) => PatNum !== null));
    const options = {
      etag: opened.etag,
      screens: [...patients].map(listOf),
      ...(one && { signers: [one, other] as const }),
    };
    return send({ opened, draft, how, body, options });
  };

  /** Somebody else has changed it since it was read. `overwriting` says what is then written. */
  const overwrite = async ({ opened, draft, how }: Try, SheetNum: number): Promise<Stored | null> => {
    const isYes = await question({
      title: "Changed meanwhile",
      text: "There have been changes to this sheet since it was loaded. If you continue those changes will be overwritten. Continue anyway?",
      yes: "Overwrite them",
      isDanger: true,
    });
    if (!isYes) return null;
    try {
      const { data: whole, etag } = await ask("getSheetWhole", { Path: { SheetNum } });
      const fresh = openedOf(whole, etag, notes);
      const mine = overwriting(opened, draft, fresh);
      const body = bodyOf(fresh, mine, own, how);
      if (body) return await sendOf(fresh, mine, how, body);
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
    /** The sheet as it is stored then. "same": nothing has changed, and nothing was sent. Null: it isn't saved, and `message` says why. */
    save: async (opened: Opened, draft: Draft, how: Saving = {}): Promise<Stored | "same" | null> => {
      // What is open is found out first, and never by another save.
      if (lost.current) return null;
      const body = bodyOf(opened, draft, own, how);
      if (!body) return "same";
      if (signersIn(draft).length > mostSigners) {
        setMessage({ is: "refused", text: "Save first: two other people at most can sign in one save." });
        return null;
      }
      return sendOf(opened, draft, how, body);
    },
    /** Retry: the same again. */
    retry: async (): Promise<Stored | null> => (lost.current ? send(lost.current) : null),
    /** Somebody has looked, and it isn't there. */
    isNotThere: () => setMessage(null),
  };
}
