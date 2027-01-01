// SPDX-License-Identifier: AGPL-3.0-or-later
// Emails to those of the Recall List. Who was written to has the commlog and the status at once, also when the browser is closed in between.
import { useQueryClient } from "@tanstack/react-query";
import { ask as read } from "../../../api/client";
import { wordsFor } from "../../../app/form";
import { type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { addressChoices, fromFor } from "../reach/from";
import { type Outcome, outcomeOf, reasonText } from "../reach/outcomes";
import { type Check, type Draft, ReachPanel } from "../reach/ReachPanel";
import { isUnsure } from "../reach/unsure";
import { useEmail } from "../reach/useEmail";
import {
  changedSince,
  type Mail,
  type MailLists,
  mailBody,
  mailsFor,
  type One,
  oneDue,
  oneLost,
  reminderNote,
} from "./mail";
import type { Due, Lost } from "./rows";

type Needed = MailLists & Lists<"Defs" | "EmailAddresses">;

const perCall = 500;
/** The rows as they are now, with the addresses, in the order in which they were given. One that is gone is left out. */
async function readAgain(isRecall: boolean, keys: readonly number[]): Promise<readonly One[]> {
  const found = new Map<number, One>();
  for (let at = 0; at < keys.length; at += perCall) {
    const some = keys.slice(at, at + perCall);
    const how = { Parts: ["Addresses" as const], Limit: some.length };
    const rows = isRecall
      ? (await read("listRecallList", { Query: { RecallNums: some, ...how } })).data.Items.map((row) =>
          oneDue(row as Due),
        )
      : (await read("listReactivationList", { Query: { PatNums: some, ...how } })).data.Items.map((row) =>
          oneLost(row as Lost),
        );
    for (const row of rows) found.set(row.key, row);
  }
  return keys.flatMap((key) => found.get(key) ?? []);
}

export function useMail(isRecall: boolean, isGrouped: boolean, lists: Needed) {
  const memory = useQueryClient();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { session } = useSession();
  const email = useEmail();
  const commlogs = useSave("createCommlogs");
  const ofRecalls = useSave("setRecallStatuses");
  const ofPatients = useSave("setReactivationStatus");
  const logging = useSave("logAuditLines");
  const status = Number(prefOf(lists.Prefs, isRecall ? "RecallStatusEmailed" : "ReactivationStatusEmailed"));
  const statusName = lists.Defs.find((one) => one.DefNum === status)?.ItemName ?? "";

  const whyNot: string | null =
    lists.EmailAddresses.length === 0
      ? "You need to enter an SMTP server name in e-mail setup before you can send e-mail."
      : !status
        ? `You need to set a status first in the ${isRecall ? "Recall" : "Reactivations"} Setup window.`
        : null;

  const checkOf = async (mails: readonly Mail[]): Promise<Check> => {
    const Recipients = mails.map(({ PatNum, to }) => ({ PatNum, Address: to }));
    const { data } = await read("checkEmailRecipients", { Body: { Purpose: "Recall", Recipients } });
    return {
      isQuiet: false,
      left: data.Items.flatMap((item, at) => {
        const mail = mails[at];
        return item.Allowed || !mail ? [] : [{ key: mail.key, name: mail.name, why: reasonText(item.Reason) }];
      }),
    };
  };
  const textOf = (mail: Mail, { texts }: Draft) => texts.find(({ id }) => id === mail.textId);
  const bodyFor = (mail: Mail, draft: Draft) => {
    const sender = draft.from && isRecall ? (mail.rows[0]?.ClinicNum ?? null) : mail.ClinicNum;
    return mailBody(isRecall, mail, textOf(mail, draft)?.body ?? "", isGrouped, lists, sender);
  };

  /** The commlog and the status. The API makes one commlog a day for each patient, however often this is asked. */
  const markOf = async (mail: Mail): Promise<Outcome> => {
    const logged = await commlogs.save({
      Body: {
        Origin: isRecall ? "RecallList" : "ReactivationList",
        Items: mail.rows.map(({ PatNum, count }) => ({
          PatNum,
          Mode_: "Email" as const,
          SentOrReceived: "Sent" as const,
          Note: reminderNote(isRecall, count, statusName),
        })),
      },
    });
    const keys = mail.rows.map((one) => one.key);
    const marked = isRecall
      ? await ofRecalls.save({ Body: { RecallNums: keys, RecallStatus: status } })
      : await ofPatients.save({ Body: { PatNums: keys, ReactivationStatus: status } });
    const what = [!logged.ok && "the commlog", !marked.ok && "the status"].filter(Boolean).join(" and ");
    return what ? { is: "unmarked", what } : { is: "sent" };
  };
  const sendOf = async (mail: Mail, draft: Draft, isSure: boolean): Promise<Outcome> => {
    try {
      const now = await readAgain(
        isRecall,
        mail.rows.map((one) => one.key),
      );
      const changed = changedSince(isRecall, mail.rows, now);
      if (changed) return { is: "refused", why: changed, isFinal: true };
    } catch (error) {
      return outcomeOf(error, false);
    }
    const from = fromFor(draft.from, mail.ClinicNum, lists);
    if (!from) return { is: "waiting", stops: "There is no address to send it from." };
    const outcome = await email(
      mail.key,
      {
        ...from,
        PatNum: mail.PatNum,
        ToAddress: mail.to,
        Subject: textOf(mail, draft)?.subject ?? "",
        BodyText: bodyFor(mail, draft),
        HtmlType: "Regular",
        MsgType: "Recall",
        Purpose: "Recall",
      },
      isSure,
    );
    return outcome.is === "sent" ? await markOf(mail) : outcome;
  };

  /** `marked`: the recalls, or the patients to win back; `usual`: whom it is for when none are marked. */
  const mail = async (marked: readonly number[], usual: readonly number[]) => {
    const keys = marked.length > 0 ? marked : usual;
    if (keys.length === 0) {
      tell({ kind: "info", text: "No patients of Email type." });
      return;
    }
    let rows: readonly One[];
    try {
      rows = await readAgain(isRecall, keys);
    } catch (error) {
      tell({ kind: "danger", text: wordsFor(error) });
      return;
    }
    const { mails, texts, left } = mailsFor(isRecall, rows, isGrouped, lists);
    const at = (key: string) => mails.find((one) => one.key === key) as Mail;
    const labelOf = (one: Mail) => (texts.length > 1 ? texts.find(({ id }) => id === one.textId)?.label : "");
    await open(
      <ReachPanel
        noun="Email"
        receivers={mails.map((one) => ({
          key: one.key,
          name: one.name,
          about: [one.to, labelOf(one)].filter(Boolean).join(" · "),
        }))}
        left={left}
        draft={{ texts, from: 0, isLateOk: false }}
        fromChoices={addressChoices(session.User.UserNum, lists)}
        becomes={statusName}
        check={() => checkOf(mails)}
        preview={(key, draft) => bodyFor(at(key), draft)}
        unsure={async () => new Set(mails.filter(isUnsure).map(({ key }) => key))}
        send={(key, draft, isSure) => sendOf(at(key), draft, isSure)}
        mark={(key) => markOf(at(key))}
        onEnd={(sent) => {
          for (const name of ["listRecallList", "listReactivationList", "listRecallReminders"])
            void memory.invalidateQueries({ queryKey: [name] });
          const List = isRecall ? "Recall" : "Reactivation";
          if (sent > 0) void logging.save({ Body: { Lines: [{ Kind: "EmailsSent", List, Count: sent }] } });
        }}
        onClose={close}
      />,
      { name: `email ${isRecall} ${keys.join()}` },
    );
  };
  return { mail, whyNot };
}
