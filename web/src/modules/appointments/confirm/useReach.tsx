// SPDX-License-Identifier: AGPL-3.0-or-later
// Texts and emails to those of the Confirmation List. Each message marks only its own appointments, and none when it didn't go out.
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { ask as read } from "../../../api/client";
import { useTimeAt } from "../../../app/clock";
import { type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { mayHaveGone } from "../../../app/open";
import { useSidePanel } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { textOf, useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { dayWords, timeText, useToday } from "../../../ui/dates";
import { minutesOf } from "../book/answers";
import { addressChoices, fromFor } from "../reach/from";
import { type Outcome, outcomeOf, reasonText, textRefused } from "../reach/outcomes";
import { type Check, type Draft, ReachPanel } from "../reach/ReachPanel";
import { addressKey, isUnsure, noteUnsure, OpenSends, textsInDoubt } from "../reach/unsure";
import { useEmail } from "../reach/useEmail";
import {
  bodyOf,
  changedSince,
  doneStatuses,
  type Message,
  messagesFor,
  type Row,
  textsOf,
  usualFor,
  type Way,
  type Who,
  wayWords,
} from "./rows";

export type ReachLists = Lists<"Prefs" | "Defs" | "Clinics" | "Providers" | "EmailAddresses">;

/** So many questions at once at most. */
async function each<T>(all: readonly T[], run: (one: T) => Promise<void>, most = 4): Promise<void> {
  const left = [...all];
  const work = async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await run(one);
  };
  await Promise.all(Array.from({ length: most }, work));
}

export function useReach(
  lists: ReachLists,
  whoOf: (PatNum: number) => Who | undefined,
  isGrouped: boolean,
  Source: "ConfirmationListMessage" | "ScheduleMessage" = "ConfirmationListMessage",
) {
  const memory = useQueryClient();
  const today = useToday();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { session } = useSession();
  const texting = useSave("sendCommText", { hasOwnRule: true });
  const email = useEmail();
  const opens = useRef(new OpenSends());
  const timeAt = useTimeAt();
  const marking = useSave("confirmAppointments", { hasOwnRule: true });
  const logging = useSave("logAuditLines");

  const statusOf = (way: Way) => Number(prefOf(lists.Prefs, wayWords[way].pref));
  /** Why none can be sent at all. */
  const whyNot = (way: Way): string | null => {
    if (!statusOf(way))
      return way === "text"
        ? "You need to set a status for text message confirmations in the Confirmation Setup window."
        : "No 'Status for e-mailed confirmation' set in the Setup Confirmation window.";
    if (way === "email" && lists.EmailAddresses.length === 0)
      return "You need to enter an SMTP server name in e-mail setup before you can send e-mail.";
    return null;
  };

  const checkOf = async (way: Way, messages: readonly Message[]): Promise<Check> => {
    const left: { key: string; name: string; why: string }[] = [];
    let isQuiet = false;
    if (way === "email") {
      const Recipients = messages.map(({ PatNum, to }) => ({ PatNum, Address: to }));
      const { data } = await read("checkEmailRecipients", { Body: { Purpose: "Confirmation", Recipients } });
      data.Items.forEach((item, at) => {
        const message = messages[at];
        if (!item.Allowed && message)
          left.push({ key: keyOf(message), name: message.name, why: reasonText(item.Reason) });
      });
      return { left, isQuiet };
    }
    await each(messages, async (message) => {
      const { data } = await read("checkCommTextRecipient", { Body: { PatNum: message.PatNum } });
      if (data.NeedsQuietHoursConfirmation) isQuiet = true;
      if (!data.Allowed && data.Code !== "quiet_hours")
        left.push({ key: keyOf(message), name: message.name, why: reasonText(data.Code) });
    });
    return { left, isQuiet };
  };

  /** As they are now, and only these. One that is deleted isn't there any more. */
  const readNow = async ({ AptNums }: Message): Promise<readonly Row[]> => {
    const { data } = await read("listConfirmations", { Query: { AptNums: [...AptNums] } });
    return AptNums.flatMap((number) => data.Items.find((one) => one.AptNum === number) ?? []);
  };
  /** Nobody who has confirmed, before or meanwhile, is set back to "Texted". */
  const markOf = async (way: Way, message: Message): Promise<Outcome> => {
    const unmarked: Outcome = { is: "unmarked", what: "the status" };
    let rows: readonly Row[];
    try {
      rows = await readNow(message);
    } catch {
      return unmarked;
    }
    const status = statusOf(way);
    const done = doneStatuses(lists);
    const open = rows.filter(
      (row) =>
        row.Confirmed !== status &&
        !done.has(row.Confirmed ?? 0) &&
        message.rows.some((one) => one.AptNum === row.AptNum && one.Confirmed === row.Confirmed),
    );
    if (open.length > 0) {
      const AptNums = open.map((row) => row.AptNum);
      const marked = await marking.save({ Body: { AptNums, Confirmed: status, Source } });
      if (!marked.ok) return unmarked;
    }
    const others = rows.find((row) => row.Confirmed !== status && !open.includes(row));
    if (!others) return { is: "sent" };
    const name = lists.Defs.find((one) => one.DefNum === others.Confirmed)?.ItemName ?? "as it is";
    return { is: "sent", note: `Sent. The status stays: ${name}` };
  };

  const sendOf = async (way: Way, message: Message, draft: Draft, isSure: boolean): Promise<Outcome> => {
    // The list may be older than what has happened to the visit, and who has confirmed by now needs no message.
    let rows: readonly Row[];
    try {
      rows = await readNow(message);
    } catch (error) {
      return outcomeOf(error, false);
    }
    const changed = changedSince(message.rows, rows, lists.Defs);
    if (changed) return { is: "refused", why: changed, isFinal: true };
    const [visit] = rows;
    if (!visit) return { is: "refused", why: "There is no visit", isFinal: true };
    const now = { ...message, rows, visit, who: whoOf(visit.PatNum) ?? message.who };
    const words = bodyOf(way, now, draft.texts, whoOf, lists);
    let outcome: Outcome;
    if (way === "text") {
      const Body = { PatNum: message.PatNum, Body: words, ...(draft.isLateOk && { AllowQuietHours: true }) };
      const all = textOf(Body);
      if (!isSure && opens.current.isAnother(message, all))
        return { is: "doubt", why: "By now it would be another message than the one before.", isOpen: false };
      const saved = await texting.save({ Body });
      const isLost = !saved.ok && mayHaveGone(saved.error);
      opens.current.went(message, all, saved.ok ? null : saved.error);
      if (!saved.ok) {
        if (isLost) noteUnsure(message, true);
        return outcomeOf(saved.error, true);
      }
      const { State, ErrorCode } = saved.data;
      noteUnsure(message, State === "Unknown");
      if (State === "Failed") return textRefused(ErrorCode);
      if (State === "Unknown") return { is: "doubt", why: "The provider didn't answer.", isOpen: false };
      outcome = { is: "sent" };
    } else {
      const from = fromFor(draft.from, visit.ClinicNum ?? message.who.ClinicNum, lists);
      if (!from) return { is: "waiting", stops: "There is no address to send it from." };
      outcome = await email(
        message.AptNums.join(),
        {
          ...from,
          PatNum: message.PatNum,
          ToAddress: message.to,
          Subject: draft.texts[0]?.subject ?? "",
          BodyText: words,
          HtmlType: "Regular",
          MsgType: "Confirmation",
          Purpose: "Confirmation",
        },
        isSure,
      );
    }
    return outcome.is === "sent" ? await markOf(way, message) : outcome;
  };
  const unsureOf = async (way: Way, messages: readonly Message[]): Promise<ReadonlySet<string>> => {
    const texts = way === "text" ? await textsInDoubt(timeAt(today, 0)) : new Set<string>();
    return new Set(messages.filter((one) => isUnsure(one) || texts.has(addressKey(one.to))).map(keyOf));
  };

  const panelFor = (way: Way, rows: readonly Row[]) => {
    const { messages, left } = messagesFor(way, rows, whoOf, isGrouped, nameOf, lists.Prefs);
    const byKey = new Map(messages.map((message) => [keyOf(message), message]));
    const hasFamilies = messages.some((message) => message.isFamily);
    const at = (key: string) => byKey.get(key) as Message;
    const { noun } = wayWords[way];
    return (
      <ReachPanel
        noun={noun}
        receivers={messages.map((message) => ({
          key: keyOf(message),
          name: message.name,
          about: [
            message.to,
            `${dayWords(message.visit.AptDateTime?.slice(0, 10) ?? today, today)}, ${timeText(minutesOf(message.visit.AptDateTime))}`,
            message.isFamily && `${message.rows.length} visits of the family`,
          ]
            .filter(Boolean)
            .join(" · "),
        }))}
        left={left.map((one, index) => ({ ...one, key: `left ${index}` }))}
        draft={{ texts: textsOf(way, hasFamilies, lists.Prefs), from: 0, isLateOk: false }}
        {...(way === "email" && { fromChoices: addressChoices(session.User.UserNum, lists) })}
        becomes={lists.Defs.find((one) => one.DefNum === statusOf(way))?.ItemName ?? ""}
        check={() => checkOf(way, messages)}
        preview={(key, draft) => bodyOf(way, at(key), draft.texts, whoOf, lists)}
        unsure={() => unsureOf(way, messages)}
        send={(key, draft, isSure) => sendOf(way, at(key), draft, isSure)}
        mark={(key) => markOf(way, at(key))}
        onEnd={(sent) => {
          void memory.invalidateQueries({ queryKey: ["listConfirmations"] });
          if (way === "email" && sent > 0)
            void logging.save({ Body: { Lines: [{ Kind: "EmailsSent", List: "Confirmation", Count: sent }] } });
        }}
        onClose={close}
      />
    );
  };

  const reach = async (way: Way, marked: readonly Row[], all: readonly Row[]) => {
    const rows = marked.length > 0 ? marked : usualFor(way, all, whoOf, isGrouped, lists.Prefs);
    if (rows.length === 0) {
      tell({
        kind: "info",
        text:
          way === "text"
            ? "All patients of text message type have been sent confirmations."
            : "Confirmations have been sent to all patients of email type who also have an email address entered.",
      });
      return;
    }
    await open(panelFor(way, rows), { name: `reach ${way} ${rows.map((row) => row.AptNum).join()}` });
  };
  return { reach, panelFor, whyNot };
}

const keyOf = ({ AptNums }: Message) => AptNums.join();
