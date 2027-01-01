// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim that New Claim made just now, on its page: Save keeps it, Cancel takes it back. Then comes what useGoOn.ts does.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { useToday } from "../../../ui/dates";
import type { Lists } from "../lists";
import type { Data } from "./claim-rows";
import { saveBody } from "./claim-save";
import { closed, type Making } from "./making";
import { makingWith, useClaimSaves, useNewClaims } from "./saves";
import { useGoOn } from "./useGoOn";

const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};

export function useFreshClaim(data: Data, lists: Lists) {
  const { ClaimNum, PatNum, Claim } = data;
  const memory = useQueryClient();
  const router = useRouter();
  const today = useToday();
  const [making] = useState(() => makingWith(memory, ClaimNum));
  const { save: keep } = useClaimSaves({ ClaimNum, ETag: Claim.ETag });
  const { cancel: takeBack } = useNewClaims();
  const follow = useGoOn(PatNum);
  const [busy, setBusy] = useState<"save" | "cancel" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** Where one goes, once the claim is saved or gone. */
  const [leaves, setLeaves] = useState<string | null>(null);
  const isNew = making !== undefined && leaves === null;
  useUnsaved(isNew);
  useEffect(() => {
    if (leaves) router.history.push(leaves);
  }, [leaves, router]);

  const goOn = async (from: Making) =>
    setLeaves(
      await follow(from, {
        asks: lists.isOn("ShowAllocateUnearnedPaymentPrompt"),
        portion: data.Totals.PatPortion,
      }),
    );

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
