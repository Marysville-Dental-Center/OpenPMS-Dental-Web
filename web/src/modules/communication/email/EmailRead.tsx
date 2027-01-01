// SPDX-License-Identifier: AGPL-3.0-or-later
// A message as it was sent or received, to read only. Of a formatted one only the text shows: what came from outside never becomes a part of
// the page, and the web server's policy lets no page of somebody else's show in a frame either.
import { useState } from "react";
import { useInPractice } from "../../../app/clock";
import type { Lists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, timeText } from "../../../ui/dates";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Panel } from "../../../ui/Panel";
import { Attached } from "./Attached";
import { behind } from "./address";
import { sendAgain } from "./EmailForm";
import styles from "./email.module.css";
import { useLeaving } from "./leaving";
import { asksToDelete, type Draft, draftOf, isReceived, isWebMail, replyTo, stateOf } from "./message";
import type { Stored } from "./outbox";
import { readable } from "./text";
import { later, wordsOf } from "./words";

export function EmailRead({
  stored,
  lists,
  onWrite,
  onClose,
}: {
  stored: Stored;
  lists: Lists<"Userods" | "EmailAddresses">;
  /** An answer, or the same once more as a new message. */
  onWrite: (start: Draft, MsgType: "Reply" | "Manual") => void;
  onClose: () => void;
}) {
  const { message, etag, files } = stored;
  const { EmailMessageNum = 0, IsSendInDoubt, SentOrReceived = "Neither", HtmlType = "Regular", FailReason } = message;
  const { missing } = useRights();
  const zone = useInPractice();
  const ask = useAsk();
  const tell = useTell();
  const { save: send, isSaving: isSending } = useSave("sendEmailMessage");
  const { save: remove, isSaving: isDeleting } = useSave("deleteEmailMessage");
  const { close } = useLeaving(onClose);
  const [wrong, setWrong] = useState<string | null>(null);

  const at = message.MsgDateTime ? zone(message.MsgDateTime) : null;
  const when = at ? `${shortDate(at.day)} ${timeText(at.minutes)}` : "";
  const state = stateOf(message);
  const { text, isFormatted } = readable(message);
  const isDraft = SentOrReceived === "Neither" || (SentOrReceived === "SendFailed" && !IsSendInDoubt);
  const maySend = missing("EmailSend");
  const mayDelete =
    maySend.needs || maySend.why || !asksToDelete(message) ? maySend : missing("EmailMessageDelete", { day: at?.day });
  const from = behind(lists.EmailAddresses, message.FromAddress ?? "");
  const userName = lists.Userods.find(({ UserNum }) => message.UserNum && UserNum === message.UserNum)?.UserName;

  const again = async () => {
    if (!from || isSending || !(await ask(sendAgain))) return;
    setWrong(null);
    const sent = await send({
      Body: { EmailMessageNum, EmailAddressNum: from.EmailAddressNum, Confirm: ["send_in_doubt"] },
    });
    if (!sent.ok) return setWrong(`Not known to be sent. ${wordsOf(sent.error)}`);
    const { SentOrReceived: now, IsSendInDoubt: isStill, FailReason: reason } = sent.data;
    if (isStill) return setWrong("Again nobody knows whether it was sent. Look whether it arrived.");
    if (now === "SendFailed") return setWrong(`Not sent this time. ${reason ?? ""}`);
    close();
    tell({ kind: "done", text: "E-mail sent" });
  };
  const drop = async () => {
    if (!(await ask({ title: "Delete this email?", text: "It can't be undone.", yes: "Delete", isDanger: true })))
      return;
    setWrong(null);
    const gone = await remove({ Path: { EmailMessageNum } }, { etag });
    if (!gone.ok) return setWrong(`Not deleted. ${wordsOf(gone.error)}`);
    close();
    tell({ kind: "done", text: "E-mail deleted" });
  };
  // From the address to which it came.
  const answer = () => {
    const to = behind(lists.EmailAddresses, message.RecipientAddress ?? "");
    onWrite({ ...replyTo(message, when), from: to?.EmailAddressNum ?? null }, "Reply");
  };
  const copy = draftOf(message, files, from?.EmailAddressNum ?? null);

  const messages = [
    wrong && (
      <Bar key="wrong" kind="danger" onClose={() => setWrong(null)}>
        {wrong}
      </Bar>
    ),
    IsSendInDoubt && (
      <Bar key="doubt" kind="warning">
        {`This message may have been sent. Look whether it arrived before you send it again. ${FailReason ?? ""}`}
      </Bar>
    ),
    SentOrReceived === "SendFailed" && !IsSendInDoubt && FailReason && (
      <Bar key="failed" kind="danger">
        {FailReason}
      </Bar>
    ),
    isDraft && isFormatted && (
      <Bar key="draft" kind="info">
        This message is formatted, so it can only be changed and sent in the Windows app.
      </Bar>
    ),
    SentOrReceived === "ReceivedEncrypted" && (
      <Bar key="encrypted" kind="info">
        This message is encrypted. It can be read in the Windows app.
      </Bar>
    ),
  ].filter(Boolean);

  return (
    <Panel
      title={message.Subject || "E-mail without a subject"}
      about={when}
      isWide
      onClose={close}
      message={messages.length > 0 ? <div className={styles.part}>{messages}</div> : undefined}
      buttons={
        <>
          {isReceived(message) && !isWebMail(message) && (
            <Button kind="primary" icon="mail" {...maySend} onPress={answer}>
              Reply
            </Button>
          )}
          {IsSendInDoubt && (
            <>
              <Button
                busy={isSending}
                {...maySend}
                {...(HtmlType !== "Regular" && { why: "It is formatted: send it again in the Windows app." })}
                {...(!from && { why: "The address it went out from isn't set up any more." })}
                onPress={() => void again()}
              >
                Send Again
              </Button>
              <Button
                {...maySend}
                {...(isFormatted && { why: "It is formatted: copy it in the Windows app." })}
                onPress={() => onWrite(copy, "Manual")}
              >
                New Message
              </Button>
            </>
          )}
          <span className={styles.space} />
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              { text: "Reply All", onSelect: () => {}, why: later },
              { text: "Forward", onSelect: () => {}, why: later },
              { text: "Show as it came", onSelect: () => {}, why: later },
            ]}
          >
            More for this e-mail
          </MenuButton>
          <Button kind="danger" busy={isDeleting} {...mayDelete} onPress={() => void drop()}>
            Delete
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <Status kind={state.kind}>{state.text}</Status>
        <Facts
          facts={[
            { name: "From", value: message.FromAddress },
            { name: "To", value: message.ToAddress },
            ...(message.CcAddress ? [{ name: "CC", value: message.CcAddress }] : []),
            ...(message.BccAddress ? [{ name: "BCC", value: message.BccAddress }] : []),
            ...(userName ? [{ name: "User", value: userName }] : []),
          ]}
        />
        {isFormatted && (
          <p className={styles.quiet}>
            This message is formatted. Only its text is shown here, without pictures. The Windows app shows it as it is.
          </p>
        )}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled and marked with the keyboard */}
        <section className={styles.text} aria-label="Text of the e-mail" tabIndex={0}>
          {text || "Without text"}
        </section>
        <Attached files={files} />
      </div>
    </Panel>
  );
}
