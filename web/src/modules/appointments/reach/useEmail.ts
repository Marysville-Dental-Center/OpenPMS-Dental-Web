// SPDX-License-Identifier: AGPL-3.0-or-later
// One email among many, and what became of it. One that the mail service refused is stored, and trying again sends that one and no second.
import { useRef } from "react";
import { ApiError } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { mayHaveGone } from "../../../app/open";
import { textOf, useSave } from "../../../app/saving";
import { type Outcome, outcomeOf } from "./outcomes";
import { noteUnsure, OpenSends } from "./unsure";

type Fields = Operations["sendEmailMessage"]["Body"] & { ToAddress: string; PatNum: number };

export function useEmail() {
  const { save } = useSave("sendEmailMessage", { hasOwnRule: true });
  const opens = useRef(new OpenSends());
  /** Those that are stored and didn't go, or may have. */
  const stored = useRef(new Map<string, { number: number; isInDoubt: boolean }>());
  return async (key: string, fields: Fields, isSure: boolean): Promise<Outcome> => {
    const to = { PatNum: fields.PatNum, to: fields.ToAddress };
    const before = stored.current.get(key);
    const Body: Fields = {
      ...fields,
      ...(before && { EmailMessageNum: before.number }),
      ...(before?.isInDoubt && isSure && { Confirm: ["send_in_doubt"] }),
    };
    const all = textOf(Body);
    if (!isSure && opens.current.isAnother(to, all))
      return { is: "doubt", why: "By now it would be another message than the one before.", isOpen: false };
    const saved = await save({ Body });
    const isLost = !saved.ok && mayHaveGone(saved.error);
    opens.current.went(to, all, saved.ok ? null : saved.error);
    if (!saved.ok) {
      if (isLost) noteUnsure(to, true);
      const code = saved.error instanceof ApiError ? saved.error.code : "";
      // The stored one may have gone, or is another one by now: what goes next is a message of its own, after a question.
      if (code === "email_send_in_doubt" || code === "confirm_required") {
        if (code === "email_send_in_doubt" || !before) stored.current.delete(key);
        else stored.current.set(key, { ...before, isInDoubt: true });
        noteUnsure(to, true);
        return { is: "doubt", why: "The mail service gave no answer.", isOpen: false };
      }
      return outcomeOf(saved.error, true);
    }
    const { EmailMessageNum: number, IsSendInDoubt, SentOrReceived, FailReason } = saved.data;
    const isInDoubt = IsSendInDoubt === true;
    noteUnsure(to, isInDoubt);
    if (isInDoubt || SentOrReceived === "SendFailed") {
      if (number) stored.current.set(key, { number, isInDoubt });
      if (isInDoubt) return { is: "doubt", why: "The mail service gave no answer.", isOpen: false };
      const why = FailReason || "The mail service didn't take it.";
      return { is: "refused", why, stops: `The mail service didn't take the last one. ${why}` };
    }
    stored.current.delete(key);
    return { is: "sent" };
  };
}
