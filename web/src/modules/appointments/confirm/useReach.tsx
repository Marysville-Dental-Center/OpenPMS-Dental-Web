// SPDX-License-Identifier: AGPL-3.0-or-later
// Texts and emails to those of the Confirmation List. Each message marks only its own appointments, and none when it didn't go out.
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, ask as read } from "../../../api/client";
import { type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { isInDoubt, useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { dayWords, timeText, useToday } from "../../../ui/dates";
import { minutesOf } from "../book/answers";
import { addressChoices, fromFor } from "../reach/from";
import { type Check, type Draft, type Outcome, ReachPanel } from "../reach/ReachPanel";
import {
  bodyOf,
  type Message,
  messagesFor,
  type Row,
  reasonText,
  textsOf,
  usualFor,
  type Way,
  type Who,
  wayWords,
} from "./rows";

export type ReachLists = Lists<"Prefs" | "Defs" | "Clinics" | "Providers" | "EmailAddresses">;

export const wordsOf = (error: unknown): string => {
  const code = error instanceof ApiError ? error.code : "";
  if (code === "opted_out" || code === "do_not_contact" || code === "no_text_consent") return reasonText(code);
  const { title, text } = troubleOf(error);
  return `${title}. ${text}`.replaceAll("..", ".").trim();
};

/** So many questions at once at most. */
async function each<T>(all: readonly T[], run: (one: T) => Promise<void>, most = 4): Promise<void> {
  const left = [...all];
  const work = async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await run(one);
  };
  await Promise.all(Array.from({ length: most }, work));
}

export function useReach(lists: ReachLists, whoOf: (PatNum: number) => Who | undefined, isGrouped: boolean) {
  const memory = useQueryClient();
  const today = useToday();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { session } = useSession();
  const texting = useSave("sendCommText");
  const mailing = useSave("sendEmailMessage");
  const marking = useSave("confirmAppointments");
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
      if (!data.Allowed && !data.NeedsQuietHoursConfirmation)
        left.push({ key: keyOf(message), name: message.name, why: reasonText(data.Code) });
    });
    return { left, isQuiet };
  };

  const sendOf = async (way: Way, message: Message, draft: Draft): Promise<Outcome> => {
    // The list may be older than a change of the time, and one that is deleted gets no message.
    let rows: readonly Row[];
    try {
      const { data } = await read("listConfirmations", { Query: { AptNums: [...message.AptNums] } });
      rows = message.AptNums.flatMap((number) => data.Items.find((one) => one.AptNum === number) ?? []);
    } catch (error) {
      return { is: "refused", why: wordsOf(error) };
    }
    const [visit] = rows;
    if (!visit) return { is: "refused", why: "The appointment was deleted meanwhile" };
    const now = { ...message, rows, visit, isFamily: rows.length > 1, who: whoOf(visit.PatNum) ?? message.who };
    const Body = bodyOf(way, now, draft.texts, whoOf, lists);
    if (way === "text") {
      const saved = await texting.save({
        Body: { PatNum: message.PatNum, Body, ...(draft.isLateOk && { AllowQuietHours: true }) },
      });
      if (!saved.ok) return { is: isInDoubt(saved.error) ? "doubt" : "refused", why: wordsOf(saved.error) };
      const { State, ErrorCode } = saved.data;
      if (State === "Failed")
        return { is: "refused", why: `The provider refused it${ErrorCode ? `: ${ErrorCode}` : ""}` };
      if (State === "Unknown") return { is: "doubt", why: "The provider didn't answer." };
    } else {
      const from = fromFor(draft.from, visit.ClinicNum ?? message.who.ClinicNum, lists);
      if (!from) return { is: "refused", why: "There is no address to send it from" };
      const saved = await mailing.save({
        Body: {
          ...from,
          PatNum: message.PatNum,
          ToAddress: message.to,
          Subject: draft.texts[0]?.subject ?? "",
          BodyText: Body,
          HtmlType: "Regular",
          MsgType: "Confirmation",
          Purpose: "Confirmation",
        },
      });
      if (!saved.ok) return { is: isInDoubt(saved.error) ? "doubt" : "refused", why: wordsOf(saved.error) };
    }
    const marked = await marking.save({
      Body: {
        AptNums: rows.map((row) => row.AptNum),
        Confirmed: statusOf(way),
        Source: "ConfirmationListMessage",
      },
    });
    return marked.ok ? { is: "sent" } : { is: "sent", note: "Sent, but the status wasn't saved" };
  };

  const reach = async (way: Way, marked: readonly Row[], all: readonly Row[]) => {
    const rows = marked.length > 0 ? marked : usualFor(way, all, whoOf, isGrouped, lists.Prefs);
    const { noun } = wayWords[way];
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
    const { messages, left } = messagesFor(way, rows, whoOf, isGrouped, nameOf, lists.Prefs);
    const byKey = new Map(messages.map((message) => [keyOf(message), message]));
    const hasFamilies = messages.some((message) => message.isFamily);
    const at = (key: string) => byKey.get(key) as Message;
    await open(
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
        send={(key, draft) => sendOf(way, at(key), draft)}
        onEnd={(sent) => {
          void memory.invalidateQueries({ queryKey: ["listConfirmations"] });
          if (way === "email" && sent > 0)
            void logging.save({ Body: { Lines: [{ Kind: "EmailsSent", List: "Confirmation", Count: sent }] } });
        }}
        onClose={close}
      />,
      { name: `reach ${way} ${rows.map((row) => row.AptNum).join()}` },
    );
  };
  return { reach, whyNot };
}

const keyOf = ({ AptNums }: Message) => AptNums.join();
