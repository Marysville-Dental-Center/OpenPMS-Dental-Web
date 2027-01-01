// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with a claim that is held: sent, sent again, printed and mailed, or dated on the preparation day.

import { useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import styles from "../Billing.module.css";
import { PdfPanel } from "../PdfPanel";
import { wordsFor } from "../parts";
import { canSend, type Delivery, type Mailing, notWaiting, prepDateQuestion, retryOf, sentWords } from "./held";
import { CancelMailing, MarkMailed } from "./MailingPanels";
import { versionOfClaim } from "./version";

export type Way = "Same" | "Mail" | "Fax";
export type Labels = "Packet" | "Sheet" | "None";
/** So many packets in one PDF. */
const mostPackets = 100;

export function useHeldSaves(refetch: () => Promise<void>) {
  const ask = useAsk();
  const tell = useTell();
  const { open } = useSidePanel();
  const [wrong, setWrong] = useState<string | null>(null);
  /** Packets that are at the printer, until somebody says whether they came out. */
  const [printed, setPrinted] = useState<readonly Mailing[] | null>(null);
  const [isBusy, setBusy] = useState(false);
  const sendNow = useSave("sendClearinghouseDelivery").save;
  const retryNow = useSave("retryClaim").save;
  const markPrinted = useSave("markClearinghouseMailingPrinted").save;
  const markMailed = useSave("markClearinghouseMailingMailed").save;
  const markClaims = useSave("markClaimsPrinted").save;
  const cancelNow = useSave("cancelClearinghouseMailing").save;
  const wait = useSave("waitClaimSeatHold").save;
  const release = useSave("releaseClaimSeatHold").save;
  const isRunning = useRef(false);

  /** One at a time. Afterwards the lists are read again, whatever came of it. */
  const run = async (work: () => Promise<string | null>) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setBusy(true);
    setWrong(null);
    try {
      const done = await work();
      if (done) tell({ kind: "done", text: done });
    } catch (error) {
      setWrong(wordsFor(error));
    } finally {
      isRunning.current = false;
      setBusy(false);
      await refetch();
    }
  };
  const need = <T extends { ok: true } | { ok: false; error: unknown }>(answer: T): Extract<T, { ok: true }> => {
    if (!answer.ok) throw answer.error;
    return answer as Extract<T, { ok: true }>;
  };

  const send = (delivery: Delivery, way?: "Mail" | "Fax") => {
    if (!canSend(delivery)) return setWrong(notWaiting);
    void run(async () => {
      const { DeliveryNum } = delivery;
      need(await sendNow({ Path: { DeliveryNum }, ...(way && { Body: { Channel: way } }) }));
      return sentWords(way);
    });
  };

  const retry = (delivery: Delivery, patient: string, way: Way) =>
    void run(async () => {
      const { DeliveryNum } = delivery;
      const { data: now } = await askApi("getClearinghouseDelivery", { Path: { DeliveryNum } });
      const question = retryOf(now, way);
      if ("blocked" in question) {
        setWrong(question.blocked);
        return null;
      }
      const isSure = await ask({
        title: `Retry the claim of ${patient}?`,
        text: (
          <div className={styles.stack}>
            <p>{question.text}</p>
            {question.lines.map((line) => (
              <p key={line} className={styles.quiet}>
                {line}
              </p>
            ))}
          </div>
        ),
        yes: "Retry",
        no: "Don't retry",
        isCareful: question.isRisky,
      });
      if (!isSure || !now.ClaimNum) return null;
      const { channel } = question;
      need(
        await retryNow({
          Path: { ClaimNum: now.ClaimNum },
          Body: { DeliveryNum, ...(channel && { Channel: channel }) },
        }),
      );
      return sentWords(channel === "Mail" || channel === "Fax" ? channel : undefined);
    });

  const print = (mailings: readonly Mailing[], Labels: Labels) =>
    void run(async () => {
      const some = mailings.slice(0, mostPackets);
      if (some.length === 0) {
        setWrong("No mailing is waiting to be printed.");
        return null;
      }
      const MailingNums = some.map(({ MailingNum }) => MailingNum);
      const { data } = await askApi("printClearinghouseMailings", { Query: { MailingNums, Labels } });
      setPrinted(some);
      await open(<PdfPanel title="Claims to Mail" pdf={data} />);
      return null;
    });

  const view = (mailing: Mailing) =>
    void run(async () => {
      const { data } = await askApi("getClearinghouseMailingDocument", { Path: { MailingNum: mailing.MailingNum } });
      await open(<PdfPanel title={`Claim ${mailing.ClaimIdentifier ?? ""}`.trim()} pdf={data} />);
      return null;
    });

  /** Each by itself, and the claims of those that went. What was refused is said, and the others are done all the same. */
  const mail = async (mailings: readonly Mailing[], DateMailed: Day, TrackingNumber: string, isToMark: boolean) => {
    const faults: string[] = [];
    const done: Mailing[] = [];
    for (const mailing of mailings) {
      const Path = { MailingNum: mailing.MailingNum };
      const first = isToMark && mailing.State !== "Printed" ? await markPrinted({ Path }) : ({ ok: true } as const);
      const Body = { DateMailed, ...(TrackingNumber && { TrackingNumber }) };
      const last = first.ok ? await markMailed({ Path, Body }) : first;
      if (last.ok) done.push(mailing);
      else faults.push(`Claim ${mailing.ClaimIdentifier ?? mailing.MailingNum}: ${wordsFor(last.error)}`);
    }
    const ClaimNums = [...new Set(done.flatMap(({ ClaimNum }) => (ClaimNum ? [ClaimNum] : [])))];
    if (ClaimNums.length > 0) {
      const marked = await markClaims({ Body: { ClaimNums, AskNextInsurance: false } });
      if (!marked.ok) faults.push(wordsFor(marked.error));
    }
    if (faults.length > 0) setWrong(faults.join("\n"));
    return done.length > 0 ? `${done.length} ${done.length === 1 ? "mailing" : "mailings"} marked mailed.` : null;
  };

  return {
    wrong,
    setWrong,
    isBusy,
    printed,
    send,
    retry,
    print,
    view,
    /** "Did every packet print?" */
    answerPrinted: (isPrinted: boolean, today: Day) => {
      const some = printed;
      setPrinted(null);
      if (isPrinted && some) void run(() => mail(some, today, "", true));
    },
    markMailed: (mailings: readonly Mailing[]) =>
      void open(
        <MarkMailed
          count={mailings.length}
          onSave={(day, tracking) => void run(() => mail(mailings, day, tracking, false))}
        />,
      ),
    cancelMailing: (mailing: Mailing) =>
      void open(
        <CancelMailing
          onSave={(Reason) =>
            void run(async () => {
              need(await cancelNow({ Path: { MailingNum: mailing.MailingNum }, Body: { Reason } }));
              return "The mailing is canceled.";
            })
          }
        />,
      ),
    keepWaiting: (ClaimNum: number) =>
      void run(async () => {
        need(await wait({ Path: { ClaimNum } }, { etag: await versionOfClaim(ClaimNum) }));
        return "The claim goes on waiting for its seat.";
      }),
    sendOnPrepDate: (ClaimNum: number) =>
      void run(async () => {
        const etag = await versionOfClaim(ClaimNum);
        const isSure = await ask({
          title: "Send on the preparation date?",
          text: prepDateQuestion,
          yes: "Send on Prep Date",
          isCareful: true,
        });
        if (!isSure) return null;
        need(await release({ Path: { ClaimNum }, Body: { On: "PrepDate" } }, { etag }));
        return "The claim waits to be sent, dated on the preparation day.";
      }),
  };
}
