// SPDX-License-Identifier: AGPL-3.0-or-later
// Writing an e-mail: a new one, an answer, a draft, or one that didn't go. It goes out once, and only when somebody presses Send.
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { type ListRows, type Lists, prefOf } from "../../../app/lists";
import { masterOf, plainOf, toHtml, toHtmlValue, toPlainMarkup } from "../../../app/markup/translate";
import { markupFault, missingPicture, picturesOf } from "../../../app/markup/validate";
import { useTell } from "../../../app/notice";
import { sendThisToo } from "../../../app/open";
import { useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Panel } from "../../../ui/Panel";
import { PdfViewer } from "../../../ui/PdfViewer";
import { AddressField, type Person } from "./AddressField";
import { autographOf, fromText, isFormatted, offered, simple, split, withAutograph } from "./address";
import { directOf, useSigner } from "./direct";
import styles from "./email.module.css";
import { type FillLists, filler, hasFields } from "./fill";
import { useHiding } from "./hiding";
import { useFolder } from "./html/folder";
import { HtmlField, type HtmlHandle } from "./html/HtmlField";
import { ImageChooser } from "./ImageChooser";
import { attachForm } from "./images";
import { useLeaving } from "./leaving";
import {
  asksToDelete,
  asStored,
  type Draft,
  faultsOf,
  isFailedDirect,
  isSame,
  type Message,
  type Source,
  sourcesOf,
} from "./message";
import { type About, Outbox, type Stored, type Went, type Wire } from "./outbox";
import { type PaperAttach, usePapers } from "./papers";
import { inDoubt, openSave, takenWords, wordsOf } from "./words";

export type WriteLists = FillLists &
  Lists<"EmailAddresses" | "EmailAutographs" | "EmailTemplates" | "Referrals" | "ClinicPrefs">;
type Template = ListRows["EmailTemplates"];

export interface Written {
  start: Draft;
  stored: { message: Message; etag: string | null } | null;
  PatNum: number | null;
  AptNum?: number | null | undefined;
  MsgType: Schemas["EmailMessageSource"];
  /** It is about the patient and goes to somebody else: a laboratory, a referral. */
  isToAnother?: boolean;
  /** It goes on with one that was to go as a Direct message. */
  isMeantAsDirect?: boolean | undefined;
  /** What is to be made and attached. */
  papers?: readonly PaperAttach[];
  onSent?: (() => void) | undefined;
}
const isSameFile = (one: Source) => (other: Source) =>
  one.ActualFileName ? one.ActualFileName === other.ActualFileName : one.DocNum === other.DocNum;

/** How the page talks to the API about one message. */
function useWire(): Wire {
  const { save: create } = useSave("createEmailMessage", { record: "the draft" });
  const { save: update } = useSave("updateEmailMessage");
  const { save: attach } = useSave("setEmailMessageAttachments", { record: "the draft" });
  const { save: send } = useSave("sendEmailMessage", { hasOwnRule: true });
  return {
    create: (Body) => create({ Body }),
    update: (EmailMessageNum, Body, etag) => update({ Path: { EmailMessageNum }, Body }, { etag }),
    attach: (EmailMessageNum, Attachments) => attach({ Path: { EmailMessageNum }, Body: { Attachments } }),
    send: (Body) => send({ Body }),
    read: readStored,
  };
}

export async function readStored(EmailMessageNum: number): Promise<Stored> {
  const [{ data: message, etag }, files] = await Promise.all([
    askApi("getEmailMessage", { Path: { EmailMessageNum }, Query: { WithRaw: false } }),
    askApi("listEmailAttaches", { Query: { EmailMessageNum } }),
  ]);
  return { message, etag, files: files.data.Items };
}

export function EmailForm({
  written,
  lists,
  patient,
  me,
  onDoubtful,
  onNew,
  onClose,
}: {
  written: Written;
  lists: WriteLists;
  /** Null: nobody, or somebody whom one may not open. */
  patient: Schemas["Patient"] | null;
  me: number | undefined;
  /** It is stored, and may have gone. */
  onDoubtful: (EmailMessageNum: number) => void;
  /** What stands here goes on as a message of its own. */
  onNew: (draft: Draft, isMeantAsDirect: boolean) => void;
  onClose: () => void;
}) {
  /** What it began with. What is read anew meanwhile changes nothing under one's hands. */
  const [begun] = useState(written);
  const { PatNum, MsgType } = begun;
  const rights = useRights();
  const openPanel = useOpenPanel();
  const ask = useAsk();
  const tell = useTell();
  const zone = useInPractice();
  const today = useToday();
  const wire = useWire();
  const [outbox] = useState(() => new Outbox(wire, begun.stored ? { ...begun.stored, draft: begun.start } : null));
  const [base, setBase] = useState(begun.start);
  const [draft, setDraft] = useState(begun.start);
  const [stored, setStored] = useState(begun.stored);
  const [message, setMessage] = useState<string | null>(null);
  /** The message that the address in From brought about: the way to its setup stands beside it, and beside no other one. */
  const [ofAddress, setOfAddress] = useState<string | null>(null);
  /** No answer came. What is here may have been sent or saved. */
  const [isOpen, setOpen] = useState<"send" | "save" | null>(null);
  const [taken, setTaken] = useState<"changed" | "sent" | "deleted" | null>(null);
  const [isMeantAsDirect, setMeantAsDirect] = useState(
    begun.isMeantAsDirect || (begun.stored !== null && isFailedDirect(begun.stored.message)),
  );
  const [failure, setFailure] = useState<string | null>(
    begun.stored?.message.SentOrReceived === "SendFailed" ? (begun.stored.message.FailReason ?? "") : null,
  );
  const [busy, setBusy] = useState<"sending" | "saving" | "deleting" | "filling" | null>(null);
  const [wasTried, setTried] = useState(false);
  const [hasCopies, setCopies] = useState(begun.start.cc.length + begun.start.bcc.length > 0);
  const [isChoosing, setChoosing] = useState(false);
  const [renamed, setRenamed] = useState<number | null>(null);
  const [formatted, setFormatted] = useState<number | null>(null);
  const [hasTable, setTable] = useState(false);
  const html = useRef<HtmlHandle>(null);
  const folder = useFolder();
  const file = useRef<HTMLInputElement>(null);
  const { save: upload, isSaving: isUploading } = useSave("uploadEmailAttach");
  const { save: removeIt } = useSave("deleteEmailMessage");

  /** The paper that one looks at, by its file's name. */
  const [looksAt, setLooksAt] = useState<string | null>(null);
  const papers = usePapers({
    attach: begun.papers ?? [],
    upload,
    onMade: (made) => {
      // Nobody has written it: closing asks nothing about it.
      const withIt = (now: Draft): Draft => ({ ...now, files: [...now.files, made] });
      setDraft(withIt);
      setBase(withIt);
    },
  });
  const notAttached = papers.all.filter((one) => one.is === "failed").map(({ attach }) => attach.name);
  const madeOf = (ActualFileName: string | null | undefined) =>
    papers.all.find((one) => one.is === "made" && one.ActualFileName === ActualFileName);

  const isUnsaved = !isSame(draft, base) || isOpen !== null || hasTable;
  useUnsaved(isUnsaved);
  const change = (next: Partial<Draft>) => setDraft((before) => ({ ...before, ...next }));

  // ---- From --------------------------------------------------------------------------------------------------------------------------

  const clinic = lists.Clinics.find((one) => patient?.ClinicNum && one.ClinicNum === patient.ClinicNum);
  const addresses = offered(lists.EmailAddresses, me, clinic, Number(prefOf(lists.Prefs, "EmailDefaultAddressNum")));
  const from = lists.EmailAddresses.find((one) => one.EmailAddressNum === draft.from);
  const choices = from && !addresses.includes(from) ? [...addresses, from] : addresses;
  const isReady = !from || (from.CredentialState ?? "Stored") === "Stored";
  /** Whoever gets a signed message sees the address of the certificate, also where another sender is set up. */
  const signing = useSigner(from);
  const direct = directOf(lists, patient?.ClinicNum);

  // ---- To ----------------------------------------------------------------------------------------------------------------------------

  const family = useApi(
    "getPatientFamily",
    { Path: { PatNum: PatNum ?? 0 } },
    { isOn: PatNum !== null && rights.isKnown && rights.may("FamilyModule"), old: { types: ["patient.*"] } },
  );
  const referrals = useApi(
    "getPatientReferrals",
    { Path: { PatNum: PatNum ?? 0 } },
    { isOn: PatNum !== null && patient !== null },
  );
  const people = useMemo((): readonly Person[] => {
    const members = family.data?.data.Members ?? (patient ? [patient] : []);
    const sources = (referrals.data?.data.RefAttaches ?? []).map(({ ReferralNum }) =>
      lists.Referrals.find((one) => one.ReferralNum === ReferralNum),
    );
    const all = [
      ...members.flatMap(({ FName = "", LName = "", Email = "" }) =>
        split(Email).map((address) => ({ address, name: `${FName} ${LName}`.trim(), about: "Family" })),
      ),
      ...sources.flatMap((one) =>
        one
          ? split(one.EMail).map((address) => ({
              address,
              name: `${one.FName} ${one.LName}`.trim(),
              about: "Referral",
            }))
          : [],
      ),
    ];
    return all.filter((one, index) => all.findIndex(({ address }) => address === one.address) === index);
  }, [family.data, referrals.data, patient, lists.Referrals]);
  const asksMailbox = prefOf(lists.Prefs, "EnableEmailAddressAutoComplete") !== "0" && draft.from !== null;
  const search = useCallback(
    async (Text: string, signal: AbortSignal) => {
      const Body = { EmailAddressNum: draft.from ?? 0, Text, Limit: 8 };
      const { data } = await askApi("listEmailContacts", { Body }, { signal });
      return data.Items.map(({ Address }) => Address);
    },
    [draft.from],
  );
  const addOf = (about: string): MenuEntries =>
    people
      .filter((one) => one.about === about)
      .map(({ address, name }) => ({
        text: `${name}, ${address}`,
        ...(draft.to.includes(address) && { why: "It is there already." }),
        onSelect: () => {
          change({
            to: [...draft.to, address],
            // As the Windows app begins a message to a referral.
            ...(about === "Referral" &&
              !draft.subject &&
              patient && { subject: `RE: ${patient.FName} ${patient.LName}` }),
          });
        },
      }));
  const groups = (["Family", "Referral"] as const).flatMap((about): MenuEntries => {
    const entries = addOf(about);
    return entries.length > 0 ? [{ heading: about }, ...entries] : [];
  });

  // ---- Text --------------------------------------------------------------------------------------------------------------------------

  const maySee = { Birthdate: rights.may("PatientDOBView"), SSN: rights.may("PatientSSNView") };
  const faults = faultsOf(draft, maySee);
  const shown = wasTried ? faults : {};

  const insert = async ({ EmailTemplateNum, Subject, BodyText, TemplateType: kind = "Regular" }: Template) => {
    if (busy) return;
    const isEmpty = !draft.text && !draft.subject && draft.files.length === 0;
    const isSure =
      isEmpty ||
      (await ask({
        title: "Use this template?",
        text: "Replace existing e-mail text with text from the template? Existing attachments will not be deleted.",
        yes: "Replace",
      }));
    if (!isSure) return;
    setMessage(null);
    setBusy("filling");
    try {
      if (kind === "Html") {
        // The one that isn't there is missed now, and not when the message goes.
        if (/\[\[img:(?![\s\S]*\]\])/.test(BodyText))
          return setMessage("One or more image tags do not close within this template.");
        const gone = await missingPicture(BodyText, folder.has);
        if (gone) return setMessage(`${gone} could not be found.`);
      }
      const files = await askApi("listEmailAttaches", { Query: { EmailTemplateNum } });
      let fill = (text: string, _kind?: Schemas["EmailType"]) => text.replace(/\r\n?/g, "\n");
      if (PatNum !== null && hasFields(Subject, BodyText)) {
        const Query = { Parts: ["MessageFacts" as const] };
        const { data } = await askApi("getPatient", { Path: { PatNum }, Query });
        const { MessageFacts: facts } = data;
        // Without the facts a visit that there is would be left out in silence.
        if (!facts)
          throw new ApiError(
            {
              type: "",
              title: "Not here yet",
              detail: "The server is older than this page.",
              status: 0,
              code: "no_facts",
            },
            null,
          );
        fill = filler({ patient: data, facts, lists, UserNum: me, today, zone, maySee });
      }
      const more = sourcesOf(files.data.Items);
      setDraft((now) => ({
        ...now,
        subject: fill(Subject),
        kind,
        text: fill(BodyText, kind),
        // Used twice, it has its files once.
        files: [...now.files, ...more.filter((one) => !now.files.some(isSameFile(one)))],
      }));
    } catch (error) {
      setMessage(`The template wasn't inserted. ${wordsOf(error)}`);
    } finally {
      setBusy(null);
    }
  };
  const templates: MenuEntries = lists.EmailTemplates.toSorted((one, other) =>
    one.Description.localeCompare(other.Description),
  ).map((one) => ({
    text: one.Description || one.Subject || "Without a name",
    onSelect: () => void insert(one),
  }));

  // One with pictures or HTML can't stand in a plain text. The one of the address goes along by itself, as in the Windows app. In a formatted
  // text one puts it where it shall stand.
  const isPlain = draft.kind === "Regular";
  const usual = autographOf(lists.EmailAutographs, from);
  const added = isPlain
    ? (lists.EmailAutographs.find((one) => one.EmailAutographNum === formatted) ??
      (usual && isFormatted(usual) ? usual : undefined))
    : undefined;
  const insertAutograph = (one: ListRows["EmailAutographs"]) => {
    const text = one.AutographText.replace(/\r\n?/g, "\n");
    if (draft.kind === "Regular") change({ text: withAutograph(draft.text, one) });
    else if (isFormatted(one)) html.current?.insert(text);
    else
      html.current?.insert(draft.kind === "Html" ? toPlainMarkup(text) : toHtmlValue(text).replaceAll("\n", "<br>\n"));
  };
  const editHtml = () => {
    const end = added ? `\n\n${added.AutographText.replace(/\r\n?/g, "\n")}` : "";
    setFormatted(null);
    change({ kind: "Html", text: toPlainMarkup(draft.text) + end });
  };
  const plain = draft.kind === "Html" ? plainOf(draft.text) : null;
  const noPlain = hasTable
    ? "A table is open. Save it first, or cancel it."
    : draft.kind === "RawHtml"
      ? "It is whole HTML."
      : plain === null
        ? "The text has formatting. Take its marks out first."
        : undefined;
  const autographs: MenuEntries = lists.EmailAutographs.map((one) => ({
    text: one.Description || "Without a name",
    isChecked: one === added,
    onSelect: () => {
      if (isPlain && isFormatted(one)) setFormatted(one.EmailAutographNum);
      else insertAutograph(one);
    },
  }));

  // ---- Attachments -------------------------------------------------------------------------------------------------------------------

  const addFile = async (given: File | undefined) => {
    if (!given) return;
    setMessage(null);
    const kept = await upload({ Body: await attachForm(given) });
    if (!kept.ok) return setMessage(`"${given.name}" isn't attached. ${wordsOf(kept.error)}`);
    const { ActualFileName } = kept.data;
    setDraft((now) => ({
      ...now,
      files: [...now.files, { DisplayedFileName: given.name.slice(-255), ActualFileName }],
    }));
  };
  const pick = (DocNum: number, DisplayedFileName: string) =>
    setDraft((now) => ({
      ...now,
      files: now.files.some((one) => one.DocNum === DocNum)
        ? now.files.filter((one) => one.DocNum !== DocNum)
        : [...now.files, { DisplayedFileName, DocNum }],
    }));
  const atFile = (index: number, next: Source | null) => {
    setRenamed(null);
    change({ files: draft.files.flatMap((one, at) => (at === index ? (next ?? []) : one)) });
  };

  // ---- Send, Save, Delete ------------------------------------------------------------------------------------------------------------

  const { close, isHere } = useLeaving(onClose);
  const about: About = {
    PatNum,
    AptNum: begun.AptNum,
    MsgType,
    isMeantAsDirect,
    EmailAutographNum: added?.EmailAutographNum ?? null,
  };
  const master = masterOf(prefOf(lists.Prefs, "EmailMasterTemplate"));
  /** What keeps a formatted text from being saved, as the Windows app keeps it. */
  const isWritable = async (did: "sent" | "saved"): Promise<boolean> => {
    setMessage(null);
    const wrong = markupFault(draft.text);
    if (wrong) {
      setMessage(`Not ${did}. ${wrong}`);
      return false;
    }
    setBusy(did === "sent" ? "sending" : "saving");
    try {
      const gone = await missingPicture(draft.text, folder.has);
      if (!gone) return true;
      setMessage(`Not ${did}. Not allowed to save because image does not exist: ${gone}`);
    } catch (error) {
      setMessage(`Not ${did}. An image could not be looked up. ${wordsOf(error)}`);
    } finally {
      setBusy(null);
    }
    return false;
  };

  /** Pictures that a tag of one's own names (`<img src="logo.png">`). Whoever gets the message wouldn't see one that isn't there. */
  const hasItsPictures = async (sent: string): Promise<boolean> => {
    const { names, elsewhere } = picturesOf(sent);
    if (elsewhere) {
      setMessage(
        `Not sent. A picture in this message is not in the e-mail pictures: ${elsewhere}. Insert it with the picture button.`,
      );
      return false;
    }
    setBusy("sending");
    const gone: string[] = [];
    try {
      for (const name of names) if (!(await folder.has(name))) gone.push(name);
    } catch (error) {
      setMessage(`Not sent. An image could not be looked up. ${wordsOf(error)}`);
      return false;
    } finally {
      setBusy(null);
    }
    return (
      gone.length === 0 ||
      (await ask({
        title: "Send the message anyway?",
        text: `Not in the e-mail pictures, so the reader will not see it: ${gone.join(", ")}`,
        yes: "Send anyway",
        no: "Don't send",
        isCareful: true,
      }))
    );
  };

  /** What became of it. What one wrote stays in every case but the good one. */
  const sayOf = (went: Went, did: "sent" | "saved") => {
    if (went.is === "sent") {
      papers.sent(draft.files);
      begun.onSent?.();
    }
    if (!isHere() && went.is !== "sent" && went.is !== "saved") {
      // Somebody has left meanwhile, and would take it for done.
      const words =
        went.is === "open" || went.is === "doubtful"
          ? `It isn't known whether the e-mail was ${did}.`
          : `The e-mail wasn't ${did}.`;
      return tell({ kind: "danger", text: `${words} Look at the patient's Communication.` });
    }
    setOpen(went.is === "open" ? went.of : null);
    if (went.is === "sent" || went.is === "saved") {
      close();
      tell({ kind: "done", text: went.is === "sent" ? "E-mail sent" : "Draft saved" });
    } else if (went.is === "doubtful") {
      if (went.message.EmailMessageNum) onDoubtful(went.message.EmailMessageNum);
    } else if (went.is === "failed") {
      setFailure(went.reason);
      setStored(went.stored);
      if (went.stored) {
        const now = asStored(draft, went.stored);
        setDraft(now);
        setBase(now);
      }
    } else if (went.is === "taken") setTaken(went.how);
    else if (went.is === "refused") {
      const words = `Not ${did}. ${wordsOf(went.error)}`;
      setMessage(words);
      setOfAddress(went.error instanceof ApiError && went.error.code === "address_not_ready" ? words : null);
    }
  };

  const send = async (isDirect: boolean) => {
    setTried(true);
    if (busy || isUploading || papers.isMaking || hasTable || taken || Object.keys(faults).length > 0) return;
    if (isDirect && draft.to.length + draft.cc.length + draft.bcc.length > 1)
      return setMessage("Not sent. Multiple recipient addresses not allowed for direct messaging.");
    if (draft.kind === "Html" && !(await isWritable("sent"))) return;
    setBusy("sending");
    const signer = isDirect ? null : await signing.find();
    setBusy(null);
    const ready: About = {
      ...about,
      ...(draft.kind === "Html" && { HtmlText: toHtml(draft.text, master) }),
      ...(isDirect ? { isDirect } : { isSigned: signer !== null }),
      ...(from && (isDirect || signer !== null) && { fromAs: simple(from.EmailUsername) }),
    };
    if (draft.kind !== "Regular" && !(await hasItsPictures(ready.HtmlText ?? draft.text))) return;
    if (isMeantAsDirect && !isDirect && !(await ask(sendUnencrypted))) return;
    if (
      notAttached.length > 0 &&
      !(await ask({
        title: `Send it without ${notAttached.join(", ")}?`,
        text: "It isn't attached, and whoever gets the message may look for it.",
        yes: "Send without it",
        no: "Don't send",
        isCareful: true,
      }))
    )
      return;
    if (outbox.isAnother(draft, ready) && !(await ask(sendThisToo))) return;
    setMessage(null);
    setFailure(null);
    setBusy("sending");
    let went = await outbox.send(draft, ready);
    if (went.is === "refused" && went.error instanceof ApiError && went.error.code === "confirm_required") {
      const isSure = await ask(sendAgain);
      if (isSure) went = await outbox.send(draft, ready, true);
      else {
        setBusy(null);
        return;
      }
    }
    setBusy(null);
    // How it was tried is how it goes on, also as a draft.
    if (went.is === "failed") setMeantAsDirect(isDirect);
    sayOf(went, "sent");
  };
  const save = async () => {
    if (busy || isUploading || papers.isMaking || hasTable || taken) return;
    if (draft.kind === "Html" && !(await isWritable("saved"))) return;
    if (!stored && outbox.mayHaveGone && !(await ask(draftBeside))) return;
    setMessage(null);
    setBusy("saving");
    const went = await outbox.save(draft, about);
    setBusy(null);
    sayOf(went, "saved");
  };
  const hiding = useHiding(stored?.message);
  const remove = async () => {
    const EmailMessageNum = stored?.message.EmailMessageNum;
    if (busy || !EmailMessageNum) return;
    if (hiding.isOnlyHidden) {
      const hidden = await hiding.hide(stored.etag, isUnsaved);
      if (!hidden) return;
      if (!hidden.ok) return setMessage(`Not hidden. ${wordsOf(hidden.error)}`);
      close();
      return tell({ kind: "done", text: "E-mail hidden" });
    }
    if (!(await ask({ title: "Delete this email?", text: "It can't be undone.", yes: "Delete", isDanger: true })))
      return;
    setBusy("deleting");
    const gone = await removeIt({ Path: { EmailMessageNum } }, { etag: stored?.etag });
    setBusy(null);
    if (!gone.ok) return setMessage(`Not deleted. ${wordsOf(gone.error)}`);
    close();
    tell({ kind: "done", text: "E-mail deleted" });
  };

  const mayDelete =
    stored && !hiding.isOnlyHidden && asksToDelete(stored.message)
      ? rights.missing("EmailMessageDelete", {
          day: stored.message.MsgDateTime ? zone(stored.message.MsgDateTime).day : undefined,
        })
      : {};

  useKeys([{ keys: "Ctrl+S", does: "Save the e-mail as a draft", run: () => void save() }]);
  const form = useRef<HTMLDivElement>(null);
  // One begins where something is missing: to whom, about what, or in the text.
  useEffect(() => {
    const { to, subject } = begun.start;
    const field = to.length === 0 ? "[role=combobox]" : subject ? "textarea" : "[data-subject] input";
    const first = form.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(field);
    first?.focus();
    first?.setSelectionRange(0, 0);
  }, [begun]);

  // ---- What one sees -----------------------------------------------------------------------------------------------------------------

  const why = busy ? "One moment." : undefined;
  const making = papers.isMaking
    ? "One moment: what is attached is still being made."
    : hasTable
      ? "A table is open. Save it first, or cancel it."
      : undefined;
  const shownPaper = madeOf(looksAt);
  /** One's own address needs no right (FormEmailMessageEdit.OpenAddressSetup). */
  const isMine = lists.EmailAddresses.some(
    (one) => one.EmailAddressNum === draft.from && one.UserNum && one.UserNum === me,
  );
  const messages = [
    taken && (
      <Bar
        key="taken"
        kind="danger"
        actions={
          taken !== "sent" || isUnsaved ? (
            <Button onPress={() => onNew(draft, isMeantAsDirect)}>New Message</Button>
          ) : undefined
        }
      >
        {takenWords(taken)} New Message goes on with what stands here.
      </Bar>
    ),
    failure !== null && (
      <Bar key="failure" kind="danger" onClose={() => setFailure(null)}>
        {`Not sent. ${failure || "The mail service didn't take it."}`}
      </Bar>
    ),
    message && (
      <Bar
        key="message"
        kind="danger"
        onClose={() => setMessage(null)}
        actions={
          message === ofAddress && (
            // Over this panel: what one wrote stays below it, and Send tries again.
            <Button
              {...(!isMine && rights.missing("Setup"))}
              onPress={() => {
                if (draft.from !== null)
                  void openPanel("email-address", { EmailAddressNum: draft.from }, { comesBack: true });
              }}
            >
              Edit Email Address
            </Button>
          )
        }
      >
        {message}
      </Bar>
    ),
    isOpen && (
      <Bar key="open" kind="warning">
        {isOpen === "send" ? inDoubt : openSave}
      </Bar>
    ),
    ...papers.all.map(
      (one) =>
        one.is === "failed" && (
          <Bar
            key={one.attach.name}
            kind="warning"
            actions={<Button onPress={() => papers.retry(one.attach)}>Retry</Button>}
          >
            {`${one.attach.name} isn't attached. ${one.why}`}
          </Bar>
        ),
    ),
  ].filter(Boolean);
  const name = patient ? `${patient.FName} ${patient.LName}` : "";
  const title = stored
    ? ["E-mail, not sent yet", name].filter(Boolean).join(": ")
    : // It goes to somebody else than the patient.
      MsgType === "Forward"
      ? "Forward"
      : [MsgType === "Reply" ? "Reply" : "New e-mail", name]
          .filter(Boolean)
          .join(begun.isToAnother ? " about " : " to ");

  return (
    <Panel
      title={title}
      isWide
      isUnsaved={isUnsaved}
      onClose={close}
      message={messages.length > 0 ? <div className={styles.part}>{messages}</div> : undefined}
      buttons={
        <>
          <Button
            kind="primary"
            icon="mail"
            busy={busy === "sending"}
            why={making}
            onPress={() => void send(direct.isUsual)}
          >
            {busy === "sending" ? "Sending" : direct.isUsual ? "Direct Message" : "Send"}
          </Button>
          <Button busy={busy === "saving"} why={making} onPress={() => void save()}>
            Save
          </Button>
          <span className={styles.space} />
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              direct.isUsual
                ? { text: "Send", onSelect: () => void send(false), ...(making && { why: making }) }
                : {
                    text: "Direct Message",
                    onSelect: () => void send(true),
                    ...((making || !direct.isOn) && { why: making ?? noDirect }),
                  },
            ]}
          >
            More for this e-mail
          </MenuButton>
          {stored && (
            <Button
              kind="danger"
              busy={busy === "deleting" || hiding.isHiding}
              {...mayDelete}
              onPress={() => void remove()}
            >
              Delete
            </Button>
          )}
        </>
      }
    >
      <div ref={form} className={styles.form} inert={busy !== null && busy !== "filling"}>
        <Line label="From">
          <ChoiceField
            label="From"
            labelHidden
            required
            value={draft.from}
            none={choices.length > 0 ? "Choose an address" : "No address is set up"}
            choices={choices.map((one) => ({ value: one.EmailAddressNum, text: fromText(one, clinic) }))}
            fault={shown.from}
            hint={isReady ? undefined : "It can't send yet: its password or sign-in is missing in Setup."}
            onChange={(number) => {
              const one = lists.EmailAddresses.find(({ EmailAddressNum }) => EmailAddressNum === number);
              if (one) change({ from: number, fromText: fromText(one, clinic) });
            }}
          />
        </Line>
        {signing.signer !== null && <p className={styles.quiet}>{`Signed by ${signing.signer}`}</p>}
        {signing.error && (
          <p className={styles.quiet}>
            {`Whether it can be signed isn't known, so it goes unsigned. ${wordsOf(signing.error)}`}
          </p>
        )}
        <Line label="To">
          <AddressField
            label="To"
            required
            value={draft.to}
            people={people}
            search={asksMailbox ? search : null}
            fault={shown.to}
            onChange={(to) => change({ to })}
            actions={
              <>
                <MenuButton
                  kind="subtle"
                  icon="person"
                  iconOnly
                  entries={groups}
                  {...(groups.length === 0 && { why: "No address is known." })}
                >
                  Add from family or referrals
                </MenuButton>
                {!hasCopies && (
                  <Button kind="subtle" onPress={() => setCopies(true)}>
                    CC, BCC
                  </Button>
                )}
              </>
            }
          />
        </Line>
        {hasCopies && (
          <>
            <Line label="CC">
              <AddressField
                label="CC"
                value={draft.cc}
                people={people}
                search={asksMailbox ? search : null}
                onChange={(cc) => change({ cc })}
              />
            </Line>
            <Line label="BCC">
              <AddressField
                label="BCC"
                value={draft.bcc}
                people={people}
                search={asksMailbox ? search : null}
                onChange={(bcc) => change({ bcc })}
              />
            </Line>
          </>
        )}
        <Line label="Subject">
          <div data-subject="">
            <TextField label="Subject" labelHidden value={draft.subject} onChange={(subject) => change({ subject })} />
          </div>
        </Line>
        <div className={styles.row}>
          <MenuButton
            entries={templates}
            {...(templates.length === 0 && { why: "There is no template yet." })}
            {...(why && { why })}
          >
            Template
          </MenuButton>
          <MenuButton entries={autographs} {...(autographs.length === 0 && { why: "There is no autograph yet." })}>
            Autograph
          </MenuButton>
          <Button
            why={why ?? (isPlain ? undefined : noPlain)}
            onPress={() => {
              if (isPlain) editHtml();
              else if (plain !== null) change({ kind: "Regular", text: plain });
            }}
          >
            {isPlain ? "Edit HTML" : "Edit Text"}
          </Button>
          {!isPlain && (
            <Button
              kind="subtle"
              {...rights.missing("Setup")}
              onPress={() => window.open("/setup/manage/e-mail", "_blank", "noopener")}
            >
              Master Template
            </Button>
          )}
        </div>
        {isPlain ? (
          <NoteField
            kind="Email"
            label="Text"
            labelHidden
            rows={11}
            value={draft.text}
            fault={shown.text}
            readOnly={busy !== null}
            onChange={(text) => change({ text })}
          />
        ) : (
          <HtmlField
            ref={html}
            value={draft.text}
            onChange={(text) => change({ text })}
            isRaw={draft.kind === "RawHtml"}
            onRaw={(isRaw) => change({ kind: isRaw ? "RawHtml" : "Html" })}
            master={master}
            folder={folder}
            fault={shown.text}
            readOnly={busy !== null}
            onTable={setTable}
          />
        )}
        {added && (
          <p className={styles.quiet}>
            {`The autograph "${added.Description}" has pictures or HTML. It is added when the message is sent, which then goes out formatted.`}
          </p>
        )}
        <div className={styles.row}>
          {draft.files.length > 0 && (
            <ul className={styles.files} aria-label="Attachments">
              {draft.files.map((one, index) => (
                <li key={one.DocNum ?? one.ActualFileName}>
                  <MenuButton
                    icon="attach"
                    entries={[
                      ...(madeOf(one.ActualFileName)
                        ? [{ text: "Show", onSelect: () => setLooksAt(one.ActualFileName ?? null) }]
                        : []),
                      { text: "Rename", onSelect: () => setRenamed(index) },
                      { text: "Remove", onSelect: () => atFile(index, null), isDanger: true },
                    ]}
                  >
                    {one.DisplayedFileName || "Attachment"}
                  </MenuButton>
                </li>
              ))}
            </ul>
          )}
          {papers.isMaking && <span role="status">Making the paper</span>}
          <Button icon="add" busy={isUploading} onPress={() => file.current?.click()}>
            {isUploading ? "Adding" : "Add file"}
          </Button>
          <input
            ref={file}
            type="file"
            hidden
            aria-label="File to attach"
            onChange={(event) => {
              void addFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button
            icon="imaging"
            aria={{ "aria-expanded": isChoosing }}
            {...(PatNum === null && { why: "The message belongs to no patient." })}
            onPress={() => setChoosing(!isChoosing)}
          >
            Add image
          </Button>
        </div>
        {renamed !== null && draft.files[renamed] && (
          <Rename
            key={renamed}
            name={draft.files[renamed].DisplayedFileName}
            onDone={(next) => {
              const one = draft.files[renamed];
              if (one) atFile(renamed, { ...one, DisplayedFileName: next });
            }}
            onCancel={() => setRenamed(null)}
          />
        )}
        {shownPaper?.is === "made" && draft.files.some((one) => one.ActualFileName === looksAt) && (
          <PdfViewer
            title={shownPaper.attach.name}
            file={shownPaper.file}
            actions={<Button onPress={() => setLooksAt(null)}>Close</Button>}
          />
        )}
        {isChoosing && PatNum !== null && (
          <ImageChooser PatNum={PatNum} chosen={draft.files} onPick={pick} onClose={() => setChoosing(false)} />
        )}
      </div>
    </Panel>
  );
}

const draftBeside = {
  title: "Save it as a draft too?",
  text: "No answer came when you sent it, so it may have gone. The draft would be a second message. Send, without a change, finds out whether it went.",
  yes: "Save a draft",
  no: "Don't save",
  isCareful: true,
} as const;
export const sendAgain = {
  title: "Send it again?",
  text: "This message may have been sent already. Look first whether it arrived. Sent again, it may arrive twice.",
  yes: "Send again",
  no: "Don't send",
  isCareful: true,
} as const;

const noDirect = "Direct messages belong to EHR, which is turned off in Show Features.";

const sendUnencrypted = {
  title: "Send it unencrypted?",
  text: "This message was to go as a Direct message, which is encrypted, and that failed. Send would send it as ordinary e-mail, which is not encrypted. To send it encrypted, use Direct Message.",
  yes: "Send unencrypted",
  no: "Don't send",
  isCareful: true,
} as const;

/** The name of a field before it, as the heads of letters have it. The field says it itself to those who hear the page. */
const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className={styles.line}>
    <span className={styles.label} aria-hidden="true">
      {label}
    </span>
    {children}
  </div>
);

function Rename({ name, onDone, onCancel }: { name: string; onDone: (name: string) => void; onCancel: () => void }) {
  const [typed, setTyped] = useState(name);
  const [, end = ""] = /(\.[^.]+)$/.exec(name) ?? [];
  const next = typed.trim();
  // Without its ending nobody could open it.
  const done = () =>
    onDone(!next ? name : end && !next.toLowerCase().endsWith(end.toLowerCase()) ? `${next}${end}` : next);
  return (
    <div className={styles.part}>
      <TextField
        label="Name of the attachment"
        value={typed}
        maxLength={240}
        onChange={setTyped}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.ctrlKey) done();
        }}
      />
      <div className={styles.row}>
        <Button onPress={done}>Rename</Button>
        <Button kind="subtle" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
