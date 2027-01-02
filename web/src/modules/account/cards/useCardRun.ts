// SPDX-License-Identifier: AGPL-3.0-or-later
// One card transaction from its start to its end. The server sends it to the card company, once; the page waits and asks what became of it. When
// an answer is lost nothing is charged again: the same call answers what is on record, as the API promises for it.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useSaveAsking } from "../../../app/questions";
import { isForThisTry, isInDoubt, useSave } from "../../../app/saving";
import { wordsOf } from "../claims/FinalizePayment";
import { screensOf } from "../claims/saves";
import { planOverpayment } from "../payments/payment-save";
import { isAtEnd, isOnPage, longestWait, openApproval, type Transaction } from "./charge";

export type Run =
  | { is: "idle" }
  | { is: "starting" }
  /** `isSilent`: the server gives no answer just now. `isLeft`: staff have stopped waiting. */
  | { is: "waiting"; one: Transaction; isSilent: boolean }
  | { is: "done"; one: Transaction; isLeft: boolean }
  /** Waited long enough. The list of card transactions tells its end. */
  | { is: "open"; one: Transaction };

const second = 1000;

export function useCardRun({
  onApproved,
  /** Before it runs: the account is another clinic's than the payment's. */
  mayAsk,
  mayCharge,
}: {
  onApproved: (one: Transaction) => void;
  mayAsk: (AccountClinicNum: number) => Promise<boolean>;
  /** Before a patient's card is charged: something else may still go through for them (`useMayCharge`). Words say why not. */
  mayCharge: (PatNum: number) => Promise<boolean | string>;
}) {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const inPractice = useInPractice();
  const { save: start } = useSave("startCardTransaction", { words: { done: "started", again: "Try again" } });
  const { save: run } = useSave("runCardTransaction", { hasOwnRule: true });
  const { save: leave } = useSave("leaveCardTransaction");
  const { save: sign } = useSave("signCardTransaction");
  const [now, setNow] = useState<Run>({ is: "idle" });
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const heard = useRef({ onApproved, mayAsk, mayCharge });
  heard.current = { onApproved, mayAsk, mayCharge };
  /** It went out without an answer, so it may not have arrived: then it is run once more, which sends it only if it wasn't sent. */
  const isRunLost = useRef(false);

  const end = useCallback(
    (one: Transaction, isLeft = false) => {
      for (const name of ["getAccountModule", "getPaymentEdit", "getAccountCharges", "listCreditCards"])
        void memory.invalidateQueries({ queryKey: [name] });
      setNow({ is: "done", one, isLeft });
      if (one.State === "Approved") heard.current.onApproved(one);
    },
    [memory],
  );
  const take = useCallback(
    (one: Transaction) => {
      if (!isHere.current) return;
      if (isAtEnd(one)) end(one);
      else setNow({ is: "waiting", one, isSilent: false });
    },
    [end],
  );

  const runIt = useCallback(
    async (one: Transaction): Promise<unknown> => {
      const Path = { CardTransactionNum: one.CardTransactionNum };
      const { saved, answers } = await asking((Answers) =>
        run({ Path, Body: { Answers } }, { screens: screensOf(memory, "getAccountModule") }),
      );
      if (saved.ok) {
        isRunLost.current = false;
        // Somebody answered No, and nothing was sent.
        if (saved.data.State === "Prepared" || Object.values(answers).includes("No")) {
          setNow({ is: "idle" });
          return null;
        }
        // Only this answer has the address of the page.
        take(saved.data);
        return null;
      }
      const { error } = saved;
      const isClear = error instanceof ApiError && error.status > 0 && error.status < 500 && !isInDoubt(error);
      // After a lost one, a no for this try alone says nothing of that one.
      if (isClear && !(isRunLost.current && isForThisTry(error))) {
        isRunLost.current = false;
        setNow({ is: "idle" });
        return error;
      }
      isRunLost.current = true;
      setNow({ is: "waiting", one, isSilent: true });
      return null;
    },
    [asking, run, memory, take],
  );

  /** `null`, or why it didn't begin. Then nothing was sent to the card company. */
  const begin = useCallback(
    async (Body: Operations["startCardTransaction"]["Body"]): Promise<unknown> => {
      setNow({ is: "starting" });
      // It may have been approved before, in another window or after somebody left this one.
      if (Body.PatNum && Body.Kind !== "SaveCard")
        try {
          const { data } = await ask("listOpenCardApprovals", { Query: { PatNum: Body.PatNum } });
          const why = openApproval(data.Items, inPractice);
          if (why) {
            setNow({ is: "idle" });
            return why;
          }
        } catch (error) {
          setNow({ is: "idle" });
          return `No card was run, as it isn't known whether one of this patient was approved already. ${wordsOf(error)}`;
        }
      if (Body.PatNum && Body.Kind === "Sale") {
        const may = await heard.current.mayCharge(Body.PatNum);
        if (may !== true) {
          setNow({ is: "idle" });
          return may || null;
        }
      }
      const { saved } = await asking<"startCardTransaction", "Yes" | "No" | "Principal" | "Prepayment">((all) => {
        const { plan_overpaid, ...others } = all;
        const Payment = Body.Payment && { Payment: { ...Body.Payment, ...planOverpayment(plan_overpaid) } };
        return start({ Body: { ...Body, ...Payment, Answers: others as Record<string, "Yes" | "No"> } });
      });
      if (!saved.ok) {
        setNow({ is: "idle" });
        return saved.error;
      }
      const { CardTransaction: one } = saved.data;
      const { AccountClinicNum: other } = one;
      // One that isn't run is in nobody's way, and ends by itself.
      const why = one.RunBy !== "Server" ? "Use the Windows app for this card company. Nothing was charged." : null;
      if (why || (other !== undefined && !(await heard.current.mayAsk(other)))) {
        setNow({ is: "idle" });
        return why;
      }
      return await runIt(one);
    },
    [asking, start, runIt, inPractice],
  );

  // ---- Waiting ------------------------------------------------------------------------------------------------------------------------------

  const waiting = now.is === "waiting" ? now.one : null;
  const CardTransactionNum = waiting?.CardTransactionNum;
  const since = useRef(0);
  const latest = useRef(waiting);
  latest.current = waiting;
  useEffect(() => {
    if (!CardTransactionNum) return;
    since.current = Date.now();
    let isAsking = false;
    const look = async () => {
      const before = latest.current;
      if (isAsking || !before) return;
      isAsking = true;
      try {
        const inputs = { Path: { CardTransactionNum }, Query: { Watching: true } };
        const { data } = await ask("getCardTransaction", inputs, { background: true });
        if (!isHere.current || latest.current === null) return;
        // Of one on a page, only the answer to the run has the address.
        if (isRunLost.current && (data.State === "Prepared" || isOnPage(data))) await runIt(data);
        else take(before.Page ? { ...data, Page: before.Page } : data);
      } catch {
        if (isHere.current && latest.current) setNow({ is: "waiting", one: before, isSilent: true });
      } finally {
        isAsking = false;
        const last = latest.current;
        if (isHere.current && last && Date.now() - since.current > longestWait(last)) setNow({ is: "open", one: last });
      }
    };
    const timer = setInterval(() => void look(), 2 * second);
    return () => clearInterval(timer);
  }, [CardTransactionNum, take, runIt]);

  /** `null`, or why nobody can stop now: then it is still waited for. */
  const stop = useCallback(
    async (How: "StoppedWaiting" | "NotShown" | "InBrowser", IfApproved: "Keep" | "Void"): Promise<unknown> => {
      const one = latest.current;
      if (!one) return null;
      const Path = { CardTransactionNum: one.CardTransactionNum };
      const left = await leave({ Path, Body: { How, IfApproved } }, { screens: screensOf(memory, "getAccountModule") });
      if (!left.ok) return left.error;
      // Its end may have come meanwhile.
      if (isHere.current && latest.current) end(left.data, left.data.State === "Sent");
      return null;
    },
    [leave, memory, end],
  );
  const putSignature = useCallback(
    async (one: Transaction, Signature: string): Promise<unknown> => {
      const signed = await sign({ Path: { CardTransactionNum: one.CardTransactionNum }, Body: { Signature } });
      if (!signed.ok) return signed.error;
      setNow({ is: "done", one: signed.data, isLeft: false });
      return null;
    },
    [sign],
  );
  return { now, begin, stop, sign: putSignature, again: useCallback(() => setNow({ is: "idle" }), []) };
}
