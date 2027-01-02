// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of claims: each with the version that was read and a key of its own, its questions asked in the API's words, and the account or
// the claim on the screen as it is afterwards. None of them is sent again by itself: one whose answer was lost is in doubt, and the page says so.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ask as askApi } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useSaveAsking } from "../../../app/questions";
import { type Screen, useSave } from "../../../app/saving";
import { recalculateBody } from "./claim-save";
import { batchBody } from "./finalize";
import type { Making } from "./making";

type Shown = "getAccountModule" | "getClaimEdit";

/** What is on the screen and the save answers with, the first of them. Older rows of the account follow it by themselves. */
export const screensOf = (memory: QueryClient, ...names: readonly Shown[]): Screen[] =>
  names.flatMap((name) =>
    memory
      .getQueryCache()
      .findAll({ queryKey: [name], type: "active" })
      .map(({ queryKey }) => ({ name, inputs: queryKey[1] }) as Screen)
      .filter(({ inputs }) => {
        const { Query = {} } = inputs as { Query?: object };
        return !("EntriesBefore" in Query || "CommLogBefore" in Query);
      }),
  );

export function useNewClaims() {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save: create } = useSave("createClaimsFromProcedures", { record: "the claim" });
  const { save: cancel } = useSave("cancelNewClaim");
  return useMemo(() => {
    const screens = () => screensOf(memory, "getAccountModule", "getClaimEdit");
    return {
      /** `cancelled` in the error: somebody decided against it, and nothing was made. */
      create: async (Body: Operations["createClaimsFromProcedures"]["Body"]) =>
        (await asking((Answers) => create({ Body: { ...Body, Answers } }, { screens: screens() }))).saved,
      /** Takes back a claim that nobody saved. */
      cancel: (ClaimNum: number, etag: string) =>
        cancel({ Path: { ClaimNum } }, { etag, screens: screensOf(memory, "getAccountModule") }),
    };
  }, [memory, asking, create, cancel]);
}

/** Of one claim as it was read, with its version. */
export function useClaimSaves({ ClaimNum, ETag }: { ClaimNum: number; ETag: string }) {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save } = useSave("saveClaimEdit");
  const { save: send } = useSave("sendClaims", { record: "the claim" });
  const { save: resend } = useSave("resendClaim");
  const { save: receive } = useSave("receiveClaimPayment");
  const { save: writeRow } = useSave("updateClaimProc");
  const { save: mark } = useSave("markClaimsPrinted");
  const { save: split } = useSave("splitClaim", { record: "the split" });
  const { save: remove } = useSave("deleteClaimWithProcedures");
  const { save: track } = useSave("updateClaimsCustomTracking");
  const { save: changeTracking } = useSave("updateClaimTracking");
  const { save: toProcedures } = useSave("updateProcedures", { record: "the procedures of the claim" });
  const { save: batch } = useSave("createClaimPaymentBatch", { record: "the insurance payment" });
  const { save: writeCheck } = useSave("updateClaimPayment");
  const { save: dropCheck } = useSave("deleteClaimPayment");
  const { save: waitForSeat } = useSave("waitClaimSeatHold");
  const { save: release } = useSave("releaseClaimSeatHold");
  const { save: finish } = useSave("finalizeClaimPaymentDates", { record: "the insurance payment" });
  return useMemo(() => {
    const Path = { ClaimNum };
    const options = (...names: readonly Shown[]) => ({
      screens: screensOf(memory, ...(names.length > 0 ? names : (["getClaimEdit", "getAccountModule"] as const))),
    });
    const ofClaim = () => ({ etag: ETag, ...options() });
    /** `etag`: the version on which somebody began to type, where that isn't the one of this hook. */
    const saveClaim = async (body: Schemas["ClaimEditSave"], etag = ETag) =>
      (await asking((Answers) => save({ Path, Body: { ...body, Answers } }, { ...ofClaim(), etag }))).saved;
    return {
      save: saveClaim,
      /** The place of service and the prosthesis, which the claim's procedures keep. */
      changeProcedures: (Body: Operations["updateProcedures"]["Body"]) => toProcedures({ Body }, options()),
      recalculate: () => saveClaim(recalculateBody),
      /**
       * A claim of the next insurance, after this one was received: what it expects is worked out anew, and nothing else is changed. One that went out
       * already, or is about to, stays as it is. `isHeld`: it still waits for this one. Without `isWanted` it is only looked at.
       */
      recalculateNext: async (
        next: number,
        isWanted: boolean,
      ): Promise<{ ok: true; isHeld: boolean } | { ok: false; error: unknown }> => {
        try {
          const row = { Path: { ClaimNum: next } };
          const { data } = await askApi("getClaimEdit", row);
          const isHeld = ["U", "H", "I"].includes(data.Claim.ClaimStatus ?? "");
          if (!isHeld || !isWanted) return { ok: true, isHeld };
          const Query = { Context: "NextInsuranceRecalc" as const };
          const saved = await save({ ...row, Query, Body: recalculateBody }, { etag: data.Claim.ETag, ...options() });
          return saved.ok ? { ok: true, isHeld } : saved;
        } catch (error) {
          return { ok: false, error };
        }
      },
      send: async () =>
        (await asking((Answers) => send({ Body: { ClaimNums: [ClaimNum], Context: "EditClaim", Answers } }, options())))
          .saved,
      resend: async (AsReplacement: boolean) =>
        (await asking((Answers) => resend({ Path, Body: { AsReplacement, Answers } }, ofClaim()))).saved,
      receive: async (body: Schemas["ClaimPaymentEntry"]) =>
        (await asking((Answers) => receive({ Path, Body: { ...body, Answers } }, ofClaim()))).saved,
      /** What By Procedure left open is received as well, one after the other, up to the first that isn't taken. */
      receiveRest: async (numbers: readonly number[]): Promise<{ error: unknown } | undefined> => {
        try {
          for (const ClaimProcNum of numbers) {
            const row = { Path: { ClaimProcNum } };
            const { etag } = await askApi("getClaimProc", row);
            const inputs = {
              ...row,
              Query: { Context: "MarkAllReceived" as const },
              Body: { Status: "Received" as const },
            };
            const saved = await writeRow(inputs, { etag, ...options() });
            if (!saved.ok) return { error: saved.error };
          }
        } catch (error) {
          return { error };
        }
      },
      /** Its paper came out: it counts as sent. */
      printed: async () =>
        (await asking((Answers) => mark({ Body: { ClaimNums: [ClaimNum], Answers } }, options()))).saved,
      /** The patient comes back for the seat later. */
      waitForSeat: () => waitForSeat({ Path }, ofClaim()),
      /** The claim stops waiting: dated on its seat, or sent without it. */
      release: (Body: Operations["releaseClaimSeatHold"]["Body"]) => release({ Path, Body }, ofClaim()),
      /** A row whose payment is on the claim with the banding is received with nothing. */
      receiveWithNothing: async (ClaimProcNum: number): Promise<{ ok: true } | { ok: false; error: unknown }> => {
        try {
          const row = { Path: { ClaimProcNum } };
          const { etag } = await askApi("getClaimProc", row);
          const Query = { Context: "OrthoAutoZero" as const };
          return await writeRow({ ...row, Query, Body: { Status: "Received", InsPayAmt: 0 } }, { etag, ...options() });
        } catch (error) {
          return { ok: false, error };
        }
      },
      split: (ProcNums: number[]) => split({ Path, Body: { ProcNums } }, options()),
      /** The claim's own page closes, so only the account is read again. */
      remove: () =>
        remove(
          { Path, Query: { Context: "EditClaim" } },
          { etag: ETag, deletes: screensOf(memory, "getClaimEdit"), ...options("getAccountModule") },
        ),
      track: (Body: Omit<Operations["updateClaimsCustomTracking"]["Body"], "ClaimNums">) =>
        track({ Body: { ClaimNums: [ClaimNum], ...Body } }, options("getClaimEdit")),
      changeTracking: async (
        ClaimTrackingNum: number,
        Body: Operations["updateClaimTracking"]["Body"],
        etag: string,
      ) => {
        const saved = await changeTracking({ Path: { ClaimTrackingNum }, Body }, { etag, ...options("getClaimEdit") });
        void memory.invalidateQueries({ queryKey: ["getClaimTracking"] });
        return saved;
      },
      /** Makes the insurance payment, which is not finished until its check is saved. */
      finalize: (isThisClaimOnly: boolean) => batch({ Body: batchBody(ClaimNum, { isThisClaimOnly }) }, options()),
      saveCheck: (ClaimPaymentNum: number, Body: Schemas["ClaimPaymentToUpdate"], etag: string) =>
        writeCheck({ Path: { ClaimPaymentNum }, Body }, { etag, ...options() }),
      /** After the check was saved: the day on which insurance paid. */
      finish: (ClaimPaymentNum: number, isThisClaimOnly: boolean) =>
        finish({ Path: { ClaimPaymentNum }, Body: isThisClaimOnly ? { OnlyClaimNum: ClaimNum } : {} }, options()),
      /** A new payment that one doesn't keep. */
      dropCheck: (ClaimPaymentNum: number, etag: string) =>
        dropCheck({ Path: { ClaimPaymentNum }, Query: { DeleteEobs: true } }, { etag, ...options() }),
    };
  }, [
    ClaimNum,
    ETag,
    toProcedures,
    memory,
    asking,
    save,
    send,
    resend,
    receive,
    writeRow,
    mark,
    split,
    remove,
    track,
    changeTracking,
    batch,
    writeCheck,
    dropCheck,
    finish,
    waitForSeat,
    release,
  ]);
}

/** What New Claim still has to do goes from the account to the page of the claim and back. It is gone when the page is loaded anew. */
const kept = new WeakMap<QueryClient, Making>();
export const keepMaking = (memory: QueryClient, making: Making): void => void kept.set(memory, making);
export const forgetMaking = (memory: QueryClient): void => void kept.delete(memory);
/** Only while this claim is one of those that wait to be looked at: then its page is that of a new claim. */
export function makingWith(memory: QueryClient, ClaimNum: number): Making | undefined {
  const making = kept.get(memory);
  return making?.waiting.includes(ClaimNum) ? making : undefined;
}
/** Allocate Unearned was asked for by New Claim, which still goes on: no claim waits to be looked at, and the steps aren't at their end. */
export function makingAfter(memory: QueryClient, PatNum: number): Making | undefined {
  const making = kept.get(memory);
  return making?.first.PatNum === PatNum && making.isUnearnedDone && making.waiting.length === 0 ? making : undefined;
}
