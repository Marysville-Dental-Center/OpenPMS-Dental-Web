// SPDX-License-Identifier: AGPL-3.0-or-later
// A message as it was sent or received, to read only. A formatted one shows its look in a closed frame (formatted/Formatted.tsx), or its text
// alone for who wants that. What came from outside never becomes a part of the page itself.

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { type Lists, prefOf } from "../../../app/lists";
import { asSent } from "../../../app/markup/translate";
import { useTell } from "../../../app/notice";
import { nameOf, usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { screensNow, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, timeText } from "../../../ui/dates";
import { Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntry } from "../../../ui/Menu";
import { Panel } from "../../../ui/Panel";
import { Attached } from "./Attached";
import { behind } from "./address";
import { ChangePatient } from "./ChangePatient";
import { closedWords, isUntrusted, useSigner, whyClosed } from "./direct";
import { sendAgain } from "./EmailForm";
import styles from "./email.module.css";
import { chooseText, readsText } from "./formatted/choice";
import { Formatted } from "./formatted/Formatted";
import { readCame } from "./formatted/mime";
import { useHiding } from "./hiding";
import { useFolder } from "./html/folder";
import { useLeaving } from "./leaving";
import {
  asksToDelete,
  type Draft,
  draftOf,
  forwardOf,
  isFailedDirect,
  isReceived,
  isSignature,
  isWebMail,
  othersOf,
  replyTo,
  replyToAll,
  stateOf,
} from "./message";
import type { Stored } from "./outbox";
import { hiddenText } from "./places";
import { SaveToImages } from "./SaveToImages";
import { ShowIn } from "./ShowIn";
import { readable } from "./text";
import { wordsOf } from "./words";

/** What the menu of a row in the inbox leads to. */
export type Answering = "Reply" | "Reply All" | "Forward";

export function EmailRead({
  stored,
  lists,
  answering,
  onWrite,
  onClose,
}: {
  stored: Stored;
  lists: Lists<"Userods" | "EmailAddresses" | "Prefs">;
  answering?: Answering | undefined;
  /** An answer, the message sent on, or the same once more as a new one. */
  onWrite: (start: Draft, MsgType: "Reply" | "Forward" | "Manual", isMeantAsDirect?: boolean) => void;
  onClose: () => void;
}) {
  const { etag, files } = stored;
  const {
    EmailMessageNum = 0,
    IsSendInDoubt,
    SentOrReceived = "Neither",
    HtmlType = "Regular",
    FailReason,
  } = stored.message;
  const [look, setLook] = useState<"text" | "came">(readsText() ? "text" : "came");
  /** One has pressed for the look of this one: then it says why there is none. */
  const [wasAsked, setAsked] = useState(false);
  const [isRaw, setRaw] = useState(false);
  const isEncrypted = SentOrReceived === "ReceivedEncrypted";
  const hasRaw = isReceived(stored.message) && !isWebMail(stored.message);
  // What was formatted of a received one stands only in the message as it came. It can be long, so the rest stands there already.
  const isTextless = !stored.message.BodyText?.trim();
  const whole = useApi(
    "getEmailMessage",
    { Path: { EmailMessageNum }, Query: { WithRaw: true } },
    { isOn: hasRaw && !isEncrypted && (isRaw || isTextless || look === "came") },
  );
  const raw = whole.data && (whole.data.data.RawEmailIn ?? "");
  const came = useMemo(() => (raw ? readCame(raw) : null), [raw]);
  // One without a plain part is read, and answered, by the text of its formatted one.
  const message =
    isTextless && came?.html
      ? { ...stored.message, BodyText: came.html, HtmlType: "RawHtml" as const }
      : stored.message;
  const { missing } = useRights();
  const zone = useInPractice();
  const ask = useAsk();
  const tell = useTell();
  const { save: send, isSaving: isSending } = useSave("sendEmailMessage");
  const { save: remove, isSaving: isDeleting } = useSave("deleteEmailMessage");
  const { save: move, isSaving: isMoving } = useSave("setEmailMessagePatient", { record: "the patient of the e-mail" });
  const { save: readRaw, isSaving: isReading } = useSave("reprocessEmailMessage", { record: "the e-mail" });
  const { save: decrypt, isSaving: isDecrypting } = useSave("decryptEmailMessage", { record: "the e-mail" });
  const memory = useQueryClient();
  const { close } = useLeaving(onClose);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isPlacing, setPlacing] = useState(false);
  const [isFiling, setFiling] = useState(false);
  const PatNum = message.PatNum || null;
  const patients = usePatients(PatNum === null ? [] : [PatNum]);
  const patient = patients.rows?.[0];

  const at = message.MsgDateTime ? zone(message.MsgDateTime) : null;
  const when = at ? `${shortDate(at.day)} ${timeText(at.minutes)}` : "";
  const state = stateOf(message);
  const { text, isFormatted } = readable(message);
  const isWaiting = whole.isLoading && (look === "came" || isTextless);
  /** The practice has written it: its markup becomes what was sent, with the pictures of the practice. */
  const isOwn = !isReceived(stored.message);
  const folder = useFolder();
  const written = useMemo(
    () =>
      isOwn && HtmlType === "Html"
        ? asSent(stored.message.BodyText ?? "", prefOf(lists.Prefs, "EmailMasterTemplate"))
        : null,
    [isOwn, HtmlType, stored.message.BodyText, lists.Prefs],
  );
  const html = isWaiting
    ? null
    : (came?.html ?? (HtmlType === "Html" ? written : isFormatted ? (message.BodyText ?? "") : null));
  /** Why it can't be read as it came. */
  const noLook = !hasRaw
    ? undefined
    : whole.error
      ? `It can't be read as it came. ${wordsOf(whole.error)}`
      : raw === ""
        ? "Email message no longer contains original raw message."
        : came?.isEncrypted
          ? "It came encrypted. Its look can only be seen in the Windows app."
          : wasAsked && came && html === null
            ? "Nothing in this message is formatted. Its text is all there is."
            : undefined;
  const show = (next: "text" | "came") => {
    setLook(next);
    setAsked(next === "came");
    chooseText(next === "text");
  };
  const maySend = missing("EmailSend");
  const hiding = useHiding(stored.message);
  const mayDelete =
    maySend.needs || maySend.why || hiding.isOnlyHidden || !asksToDelete(message)
      ? maySend
      : missing("EmailMessageDelete", { day: at?.day });
  const from = behind(lists.EmailAddresses, message.FromAddress ?? "");
  const signing = useSigner(from, !!IsSendInDoubt);
  const userName = lists.Userods.find(({ UserNum }) => message.UserNum && UserNum === message.UserNum)?.UserName;

  const again = async () => {
    if (!from || isSending || !(await ask(sendAgain))) return;
    setWrong(null);
    const signer = await signing.find();
    const sent = await send({
      Body: {
        EmailMessageNum,
        EmailAddressNum: from.EmailAddressNum,
        ...(HtmlType !== "Regular" && { HtmlType, AreImagesDownloaded: true }),
        ...(written !== null && { HtmlText: written }),
        ...(isFailedDirect(message) ? { Direct: true } : signer !== null && { Sign: true }),
        Confirm: ["send_in_doubt"],
      },
    });
    if (!sent.ok) return setWrong(`Not known to be sent. ${wordsOf(sent.error)}`);
    const { SentOrReceived: now, IsSendInDoubt: isStill, FailReason: reason } = sent.data;
    if (isStill) return setWrong("Again nobody knows whether it was sent. Look whether it arrived.");
    if (now === "SendFailed") return setWrong(`Not sent this time. ${reason ?? ""}`);
    close();
    tell({ kind: "done", text: "E-mail sent" });
  };
  const drop = async () => {
    if (hiding.isOnlyHidden) {
      const hidden = await hiding.hide(etag);
      if (!hidden) return;
      if (!hidden.ok) return setWrong(`Not hidden. ${wordsOf(hidden.error)}`);
      close();
      return tell({ kind: "done", text: "E-mail hidden" });
    }
    if (!(await ask({ title: "Delete this email?", text: "It can't be undone.", yes: "Delete", isDanger: true })))
      return;
    setWrong(null);
    const gone = await remove({ Path: { EmailMessageNum } }, { etag });
    if (!gone.ok) return setWrong(`Not deleted. ${wordsOf(gone.error)}`);
    close();
    tell({ kind: "done", text: "E-mail deleted" });
  };
  // An answer, and what is sent on, goes from the address to which it came.
  const mine = behind(lists.EmailAddresses, message.RecipientAddress ?? "");
  const own = [message.RecipientAddress, mine?.EmailUsername, mine?.SenderAddress];
  const write = (start: Draft, MsgType: "Reply" | "Forward") =>
    onWrite({ ...start, from: mine?.EmailAddressNum ?? null }, MsgType);
  const attaches = files.filter((one) => !isSignature(one));
  const noAnswer = !isReceived(message)
    ? "Only for a message that was received."
    : isWebMail(message)
      ? "Web mail is answered in the Windows app."
      : undefined;
  const others = othersOf(message, own);
  const noOthers = others.to.length + others.cc.length === 0 ? "Nobody else had this message." : undefined;
  const entry = (text: string, why: string | undefined, onSelect: () => void): MenuEntry => ({
    text,
    onSelect,
    ...(maySend.needs && { needs: maySend.needs }),
    ...((why || maySend.why) && { why: why ?? maySend.why }),
  });
  /** As the window answers a secure e-mail: always to all. */
  const reply = () =>
    write(SentOrReceived.startsWith("SecureEmail") ? replyToAll(message, when, own) : replyTo(message, when), "Reply");
  const ways: Record<Answering, { why: string | undefined; go: () => void }> = {
    Reply: { why: noAnswer, go: reply },
    "Reply All": { why: noAnswer ?? noOthers, go: () => write(replyToAll(message, when, own), "Reply") },
    Forward: {
      why: noAnswer ?? (isEncrypted ? "Decrypt it first." : undefined),
      go: () => write(forwardOf(message, when, files), "Forward"),
    },
  };
  const hasAnswered = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the message is when it opens
  useEffect(() => {
    if (!answering || hasAnswered.current || maySend.needs || maySend.why) return;
    hasAnswered.current = true;
    const { why, go } = ways[answering];
    if (why) setWrong(why);
    else go();
  }, []);
  const file = async (to: number): Promise<boolean> => {
    setWrong(null);
    const screens = screensNow(memory, ["searchEmailMessages", "getEmailMessage"]);
    const moved = await move({ Path: { EmailMessageNum }, Body: { PatNum: to } }, { screens });
    setFiling(false);
    if (!moved.ok) {
      setWrong(`Not moved. ${wordsOf(moved.error)}`);
      return false;
    }
    tell({ kind: "done", text: "Email messages moved successfully: 1" });
    return true;
  };
  /** Its fields once more from the message as it came. */
  const refresh = async () => {
    if (isReading) return;
    setWrong(null);
    const screens = screensNow(memory, ["searchEmailMessages", "getEmailMessage", "listEmailAttaches"]);
    const now = await readRaw({ Path: { EmailMessageNum } }, { screens });
    if (!now.ok) return setWrong(`Refreshing failed. ${wordsOf(now.error)}`);
    tell({ kind: "done", text: "Refreshed" });
  };
  const openIt = async () => {
    if (isDecrypting) return;
    setWrong(null);
    const screens = screensNow(memory, ["searchEmailMessages", "getEmailMessage", "listEmailAttaches"]);
    const one = (TrustSender: boolean) => decrypt({ Path: { EmailMessageNum }, Body: { TrustSender } }, { screens });
    let now = await one(false);
    if (!now.ok && isUntrusted(whyClosed(now.error))) {
      const isSure = await ask({
        title: `Add ${message.FromAddress} to trusted addresses?`,
        text: "The sender address must be added to your trusted addresses before you can decrypt the email.",
        yes: "Add and decrypt",
        isCareful: true,
      });
      if (!isSure) return setWrong("Cannot decrypt message from untrusted sender.");
      now = await one(true);
    }
    if (now.ok) return tell({ kind: "done", text: "Decrypted" });
    const why = whyClosed(now.error);
    setWrong(why === undefined ? `Decryption failed. ${wordsOf(now.error)}` : closedWords(why));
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
    isEncrypted && (
      <Bar
        key="encrypted"
        kind="info"
        actions={
          <Button busy={isDecrypting} {...maySend} onPress={() => void openIt()}>
            {isDecrypting ? "Decrypting" : "Decrypt"}
          </Button>
        }
      >
        This message is encrypted.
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
          {!noAnswer && (
            <Button kind="primary" icon="mail" {...maySend} onPress={reply}>
              Reply
            </Button>
          )}
          {IsSendInDoubt && (
            <>
              <Button
                busy={isSending}
                {...maySend}
                {...(HtmlType === "Html" &&
                  written === null && { why: "Its formatted text has a fault. New Message shows where." })}
                {...(!from && { why: "The address it went out from isn't set up any more." })}
                onPress={() => void again()}
              >
                Send Again
              </Button>
              <Button {...maySend} onPress={() => onWrite(copy, "Manual", isFailedDirect(message))}>
                New Message
              </Button>
            </>
          )}
          <span className={styles.space} />
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              entry("Reply All", ways["Reply All"].why, ways["Reply All"].go),
              entry("Forward", ways.Forward.why, ways.Forward.go),
              entry("Change Patient", undefined, () => setFiling(true)),
              entry("Show in", undefined, () => setPlacing(true)),
              ...(isReceived(message) && !isEncrypted
                ? [entry("Refresh", isReading ? "It is being read." : undefined, () => void refresh())]
                : []),
              ...(hasRaw ? [{ text: isRaw ? "Hide Raw Message" : "Raw Message", onSelect: () => setRaw(!isRaw) }] : []),
            ]}
          >
            More for this e-mail
          </MenuButton>
          <Button kind="danger" busy={isDeleting || hiding.isHiding} {...mayDelete} onPress={() => void drop()}>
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
            ...(PatNum !== null || isReceived(message)
              ? [{ name: "Patient", value: patient ? nameOf(patient) : PatNum === null ? "None" : `#${PatNum}` }]
              : []),
            ...(userName ? [{ name: "User", value: userName }] : []),
            ...(hiddenText(message) ? [{ name: "Not shown in", value: hiddenText(message) }] : []),
          ]}
        />
        {!isEncrypted && (html !== null || (hasRaw && !came && raw !== "")) && (
          <div>
            {look === "came" && whole.error ? (
              <Button onPress={() => void whole.refetch()}>Retry</Button>
            ) : (
              <Button onPress={() => show(look === "came" ? "text" : "came")}>
                {look === "came" ? "Show the text only" : "Show as it came"}
              </Button>
            )}
          </div>
        )}
        {look === "came" && html === null && noLook && <p className={styles.quiet}>{noLook}</p>}
        {look === "came" && html !== null ? (
          <Formatted
            key={html}
            html={html}
            inside={came?.pictures}
            files={files}
            own={isOwn ? folder.read : undefined}
          />
        ) : (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled and marked with the keyboard
          <section className={styles.text} aria-label="Text of the e-mail" tabIndex={0}>
            {isWaiting ? "Reading the message" : text || "Without text"}
          </section>
        )}
        {isRaw && (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: as above
          <section className={`${styles.text} ${styles.raw}`} aria-label="Raw Message" tabIndex={0}>
            {raw || (whole.isLoading ? "Reading the message" : (noLook ?? ""))}
          </section>
        )}
        <Attached files={files} />
        {isReceived(message) && !isEncrypted && attaches.length > 0 && (
          <SaveToImages attaches={attaches} date={message.MsgDateTime ?? ""} PatNum={PatNum} onFile={file} />
        )}
      </div>
      {isFiling && (
        <ChangePatient
          count={1}
          value={PatNum}
          isSaving={isMoving}
          onDone={(to) => void file(to)}
          onClose={() => setFiling(false)}
        />
      )}
      {isPlacing && (
        <ShowIn
          message={message}
          etag={etag}
          onClose={() => setPlacing(false)}
          onSaved={() => {
            setPlacing(false);
            tell({ kind: "done", text: "Saved" });
          }}
        />
      )}
    </Panel>
  );
}
