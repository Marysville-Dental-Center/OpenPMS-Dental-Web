// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim that New Claim made just now, on its page: Save keeps it, Cancel takes it back. Then comes what making.ts says: the next claim,
// a word about Unearned, the claims of the other plans, and at last the account.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { later } from "../../../app/later";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { useToday } from "../../../ui/dates";
import type { Lists } from "../lists";
import { dollars } from "../words";
import type { Data } from "./claim-rows";
import { saveBody } from "./claim-save";
import { asksUnearned, closed, type Making, messagesOf, next, othersDone, unearnedDone } from "./making";
import { forgetMaking, keepMaking, makingWith, useClaimSaves, useNewClaims } from "./saves";

const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};

export function useFreshClaim(data: Data, lists: Lists) {
  const { ClaimNum, PatNum, Claim } = data;
  const memory = useQueryClient();
  const router = useRouter();
  const tell = useTell();
  const today = useToday();
  const [making] = useState(() => makingWith(memory, ClaimNum));
  const { save: keep } = useClaimSaves({ ClaimNum, ETag: Claim.ETag });
  const { create, cancel: takeBack } = useNewClaims();
  const [busy, setBusy] = useState<"save" | "cancel" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** Where one goes, once the claim is saved or gone. */
  const [leaves, setLeaves] = useState<string | null>(null);
  const isNew = making !== undefined && leaves === null;
  useUnsaved(isNew);
  useEffect(() => {
    if (leaves) router.history.push(leaves);
  }, [leaves, router]);

  /** What one hears is told at once: one word takes the place of the one before. */
  const goOn = async (from: Making) => {
    let now = from;
    const heard: { kind: "danger" | "info" | "warning"; text: string }[] = [];
    for (;;) {
      const step = next(now);
      if (step.do === "open") {
        keepMaking(memory, now);
        setLeaves(`/claims/${step.ClaimNum}`);
        break;
      }
      if (step.do === "nothing") {
        forgetMaking(memory);
        setLeaves(`/patients/${PatNum}/account`);
        break;
      }
      if (step.do === "unearned") {
        if (asksUnearned(lists.isOn("ShowAllocateUnearnedPaymentPrompt"), now.unearned, data.Totals.PatPortion))
          heard.push({ kind: "info", text: `Unearned is ${dollars(now.unearned)}. Allocate Unearned: ${later}` });
        now = unearnedDone(now);
        continue;
      }
      const made = await create(step.body);
      if (made.ok) heard.push(...messagesOf(made.data));
      else if (!isCancelled(made.error))
        heard.push({ kind: "danger", text: `The claims of the other plans: ${wordsOf(made.error)}` });
      now = othersDone(now);
    }
    if (heard.length > 0)
      tell({
        kind: heard.some(({ kind }) => kind === "danger") ? "danger" : "info",
        text: heard.map(({ text }) => text).join(" "),
      });
  };

  const end = async (name: "save" | "cancel", act: () => Promise<{ ok: true } | { ok: false; error: unknown }>) => {
    if (!making || busy) return;
    setMessage(null);
    setBusy(name);
    const done = await act();
    if (done.ok) await goOn(closed(making, ClaimNum, { isSaved: name === "save" }));
    else if (!isCancelled(done.error)) setMessage(wordsOf(done.error));
    setBusy(null);
  };
  return {
    isNew,
    busy,
    message,
    save: () => end("save", () => keep(saveBody(data, {}, { today, isNew: true }) ?? { Claim: {}, IsNew: true })),
    cancel: () => end("cancel", () => takeBack(ClaimNum, Claim.ETag)),
    /** The panel Edit Claim has saved it. */
    onSaved: () => void (making && goOn(closed(making, ClaimNum, { isSaved: true }))),
  };
}
