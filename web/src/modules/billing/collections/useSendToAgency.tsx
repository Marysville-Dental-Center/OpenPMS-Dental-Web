// SPDX-License-Identifier: AGPL-3.0-or-later
// Sends accounts to the collection agency: what has to be asked first, then how many and how much, and only then it goes.
import { useRef, useState } from "react";
import { isInDoubt, useSave } from "../../../app/saving";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { wordsFor } from "../parts";
import { nameOf } from "./AccountList";
import { type Account, type Service, serviceText } from "./accounts";
import * as rules from "./sending";

export interface Told {
  kind: "done" | "warning" | "danger";
  lines: readonly string[];
}
/** What was done. `stays`: these stay marked. */
export interface Done {
  told: Told | null;
  stays: readonly number[];
}

export function useSendToAgency(served: rules.Served) {
  const today = useToday();
  const ask = useAsk();
  const choose = useChoose();
  const place = useSave("sendTransworldPlacements", { hasOwnRule: true }).save;
  const restrict = useSave("restrictFamilySchedules").save;
  const isRunning = useRef(false);
  const [isSending, setSending] = useState(false);

  /** "Send them too" or "Leave them out". Null: nothing is sent at all. */
  const either = (title: string, text: string) =>
    choose({
      title,
      text,
      choices: [
        { value: "send", label: "Send them too" },
        { value: "leave", label: "Leave them out" },
      ],
    });

  const steps = async (marked: readonly Account[], service: Service): Promise<Done | null> => {
    const waiting = marked.filter(({ HasUnreceivedClaim }) => HasUnreceivedClaim);
    if (waiting.length > 0) {
      const isSure = await ask({
        title: "There are outstanding claims",
        text: `On ${rules.countText(waiting.length)} of the marked ones a claim is not received yet. Send to the agency anyway?`,
        yes: "Send anyway",
      });
      if (!isSure) return null;
    }
    const groups = rules.leftOut(marked, service, served);
    const out = new Set(groups.flatMap(({ accounts }) => accounts).map(({ PatNum }) => PatNum));
    const old = rules.tooOld(marked, service, today).filter(({ PatNum }) => !out.has(PatNum));
    const stays = new Set(out);
    const leave = (accounts: readonly Account[]) => {
      for (const { PatNum } of accounts) stays.add(PatNum);
    };
    if (old.length > 0) {
      const { title, text } = rules.oldQuestion(old.length, service);
      const answer = await either(title, text);
      if (answer === null) return null;
      if (answer === "leave") leave(old);
    }
    const nothing = rules.notPositive(marked).filter(({ PatNum }) => !stays.has(PatNum));
    if (nothing.length > 0) {
      const answer = await either(
        `${rules.countText(nothing.length)} with a balance of 0 or less`,
        "Are you sure that they are to be sent to the agency?",
      );
      if (answer === null) return null;
      if (answer === "leave") leave(nothing);
    }
    let going = marked.filter(({ PatNum }) => !stays.has(PatNum));
    const left = rules.leftOutText(groups);
    if (going.length === 0)
      return { told: { kind: "warning", lines: [left, "Nothing was sent."].filter(Boolean) }, stays: [...stays] };
    const isSure = await ask({
      title: `Send ${rules.sumText(going)}, to the agency?`,
      text: [`Service: ${serviceText(service)}.`, left].filter(Boolean).join(" "),
      yes: "Send to Agency",
      isCareful: true,
    });
    if (!isSure) return null;

    const nums = () => going.map(({ PatNum }) => PatNum);
    const nameFor = (PatNum: number) => {
      const one = marked.find((account) => account.PatNum === PatNum);
      return one ? nameOf(one) : `#${PatNum}`;
    };
    let told: Told | null = null;
    let isConfirmed = false;
    setSending(true);
    while (going.length > 0) {
      const PatNums = nums();
      const sent = await place({
        Body: { PatNums, ServiceType: service, ...(isConfirmed && { Confirm: ["sent_before" as const] }) },
      });
      if (sent.ok) {
        const { sent: count, notSent, lines } = rules.outcomeOf(sent.data, PatNums);
        for (const num of notSent) stays.add(num);
        told =
          lines.length > 0
            ? { kind: "warning", lines }
            : { kind: "done", lines: [`${rules.countText(count)} sent to the agency.`] };
        break;
      }
      const before = isConfirmed ? [] : rules.sentBefore(sent.error, PatNums);
      if (before.length === 0) {
        for (const num of PatNums) stays.add(num);
        told = isInDoubt(sent.error)
          ? { kind: "danger", lines: [rules.maybeSent(PatNums.length)] }
          : { kind: "danger", lines: [wordsFor(sent.error)] };
        break;
      }
      const text = rules.beforeText(before, nameFor);
      const answer =
        PatNums.length > before.length
          ? await either("Sent before", text)
          : (await ask({ title: "Sent before", text, yes: "Send again", isCareful: true }))
            ? "send"
            : null;
      if (answer === null) return { told: null, stays: nums() };
      if (answer === "send") {
        isConfirmed = true;
        continue;
      }
      for (const { PatNum } of before) stays.add(PatNum);
      going = going.filter(({ PatNum }) => !stays.has(PatNum));
      if (going.length === 0) return { told: null, stays: [...stays] };
    }
    setSending(false);
    if (waiting.length > 0) {
      const isToStop = await ask({
        title: "Restrict appointment scheduling?",
        text: `For the ${waiting.length === 1 ? "family" : "families"} with outstanding claims (${waiting.length}).`,
        yes: "Restrict",
        no: "No",
      });
      if (isToStop) {
        const saved = await restrict({ Body: { Guarantors: waiting.map(({ PatNum }) => PatNum) } });
        if (!saved.ok)
          told = { kind: "danger", lines: [...(told?.lines ?? []), `Not restricted: ${wordsFor(saved.error)}`] };
      }
    }
    return { told, stays: [...stays] };
  };

  /** Null: nothing was done. A second click while one is asked or sends does nothing. */
  const send = async (marked: readonly Account[], service: Service): Promise<Done | null> => {
    if (isRunning.current || marked.length === 0) return null;
    isRunning.current = true;
    try {
      return await steps(marked, service);
    } finally {
      isRunning.current = false;
      setSending(false);
    }
  };
  return { send, isSending };
}
