// SPDX-License-Identifier: AGPL-3.0-or-later
// One e-mail beside whatever page one is on (docs/pages/email-compose.md): a new one to a patient, a draft, or one that was sent or received.
import { useMemo, useRef, useState } from "react";
import { ApiError, currentSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import type { EmailAttach, PanelProps } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Locked } from "../../../ui/States";
import { autographOf, behind, fromText, isFormatted, ofClinic, split, usual, withAutograph } from "../email/address";
import { EmailForm, type WriteLists, type Written } from "../email/EmailForm";
import { type Answering, EmailRead } from "../email/EmailRead";
import { type Draft, draftOf, emptyDraft, isUnsent } from "../email/message";
import type { Stored } from "../email/outbox";
import { papersIn } from "../email/papers";

/** What the panel shows now. An answer, or a message that went on as another one, takes the place of the one before. */
export type View =
  | {
      is: "stored";
      EmailMessageNum: number;
      /** Goes on to its answer as soon as it is read. */
      answering?: Answering | undefined;
    }
  | {
      is: "new";
      PatNum: number | null;
      /** What it begins with, when that isn't an empty message to the patient. */
      start?: Draft;
      attach?: readonly EmailAttach[];
      subject?: string | undefined;
      /** In place of the patient's address. */
      to?: string | undefined;
      /** From the clinic's address, not from one's own. */
      isFromClinic?: boolean;
      MsgType: Schemas["EmailMessageSource"];
      isMeantAsDirect?: boolean | undefined;
      text?: string | undefined;
      onSent?: (() => void) | undefined;
    };

export default function EmailPanel({ inputs, onClose }: PanelProps<"email-compose">) {
  const [first] = useState<View>(() =>
    "EmailMessageNum" in inputs
      ? { is: "stored", EmailMessageNum: inputs.EmailMessageNum }
      : {
          is: "new",
          PatNum: inputs.PatNum,
          attach: inputs.Attach ?? [],
          subject: inputs.Subject,
          to: inputs.To,
          isFromClinic: inputs.From === "Clinic",
          MsgType: inputs.MsgType ?? "Manual",
          text: inputs.Text,
          onSent: inputs.onSent,
        },
  );
  return <EmailViews first={first} onClose={onClose} />;
}

/** The inbox begins with more than other modules may: a message to nobody yet, or the answer to one. */
export function EmailViews({ first, onClose }: { first: View; onClose: () => void }) {
  const [view, setView] = useState(first);
  const [count, setCount] = useState(0);
  const show = (next: View) => {
    setCount(count + 1);
    setView(next);
  };
  return view.is === "stored" ? (
    <Existing
      key={count}
      EmailMessageNum={view.EmailMessageNum}
      answering={view.answering}
      show={show}
      onClose={onClose}
    />
  ) : (
    <New key={count} view={view} show={show} onClose={onClose} />
  );
}

interface Around {
  show: (view: View) => void;
  onClose: () => void;
}

function Existing({
  EmailMessageNum,
  answering,
  show,
  onClose,
}: Around & { EmailMessageNum: number; answering: Answering | undefined }) {
  const { isKnown, missingAny } = useRights();
  const blocked = missingAny(["EmailSend", "ChartModule"]);
  const isOn = isKnown && !blocked.needs && !blocked.why;
  const { lists, error, refetch } = useLists("Userods", "EmailAddresses", "Prefs");
  // Without the message as it came: that can be many megabytes, and nothing of it shows here.
  const answer = useApi(
    "getEmailMessage",
    { Path: { EmailMessageNum }, Query: { WithRaw: false } },
    { isOn, old: { types: ["emailmessage.*"] } },
  );
  const files = useApi(
    "listEmailAttaches",
    { Query: { EmailMessageNum } },
    { isOn, old: { types: ["emailmessage.*"] } },
  );
  if (!isOn && isKnown)
    return (
      <Panel title="E-mail" onClose={onClose}>
        <Locked {...blocked} />
      </Panel>
    );
  const { data, error: trouble } = answer;
  if (trouble instanceof ApiError && trouble.status === 404 && !data)
    return (
      <Panel title="E-mail" onClose={onClose}>
        <p>This e-mail has been deleted by another user.</p>
      </Panel>
    );
  if (!lists || !data || !files.data)
    return (
      <Waiting
        error={(data ? null : trouble) ?? (files.data ? null : files.error) ?? error}
        retry={() => {
          refetch();
          if (answer.error) void answer.refetch();
          if (files.error) void files.refetch();
        }}
        onClose={onClose}
      />
    );
  const stored = { message: data.data, etag: data.etag, files: files.data.data.Items };
  return <Settled stored={stored} lists={lists} answering={answering} show={show} onClose={onClose} />;
}

/** Whether one writes or reads is settled as the message opens: what a colleague does then takes nobody's words away. */
function Settled({
  stored,
  lists,
  answering,
  show,
  onClose,
}: Around & {
  stored: Stored;
  lists: Parameters<typeof EmailRead>[0]["lists"];
  answering: Answering | undefined;
}) {
  const { may } = useRights();
  const { message } = stored;
  const [first] = useState(stored);
  const [writes] = useState(() => isUnsent(message) && may("EmailSend"));
  const PatNum = message.PatNum || null;
  if (writes)
    return (
      <Writing
        stored={first}
        PatNum={PatNum}
        MsgType={first.message.MsgType ?? "Manual"}
        show={show}
        onClose={onClose}
      />
    );
  return (
    <EmailRead
      stored={stored}
      lists={lists}
      answering={answering}
      onWrite={(start, MsgType, isMeantAsDirect) => show({ is: "new", PatNum, start, MsgType, isMeantAsDirect })}
      onClose={onClose}
    />
  );
}

function New({ view, show, onClose }: Around & { view: Extract<View, { is: "new" }> }) {
  const { missing, isKnown } = useRights();
  const blocked = missing("EmailSend");
  if (isKnown && (blocked.needs || blocked.why))
    return (
      <Panel title="New e-mail" onClose={onClose}>
        <Locked {...blocked} />
      </Panel>
    );
  return <Writing {...view} show={show} onClose={onClose} />;
}

const nothing: readonly EmailAttach[] = [];

/** Reads what one needs to write, and then lets one write. */
function Writing({
  PatNum,
  stored,
  start,
  attach = nothing,
  subject = "",
  to,
  isFromClinic = false,
  MsgType,
  isMeantAsDirect,
  text = "",
  onSent,
  show,
  onClose,
}: Around & {
  PatNum: number | null;
  stored?: Stored;
  start?: Draft;
  attach?: readonly EmailAttach[];
  subject?: string | undefined;
  to?: string | undefined;
  isFromClinic?: boolean;
  MsgType: Schemas["EmailMessageSource"];
  isMeantAsDirect?: boolean | undefined;
  text?: string | undefined;
  onSent?: (() => void) | undefined;
}) {
  const { isKnown } = useRights();
  const me = currentSession()?.User.UserNum;
  const { lists, error, refetch } = useLists(
    "EmailAddresses",
    "EmailAutographs",
    "EmailTemplates",
    "Referrals",
    "Clinics",
    "ClinicPrefs",
    "Prefs",
    "Providers",
    "Employees",
    "Userods",
  );
  const answer = useApi(
    "getPatient",
    { Path: { PatNum: PatNum ?? 0 } },
    { isOn: PatNum !== null, old: { types: ["patient.*"], PatNum: PatNum ?? 0 } },
  );
  // Who may send and not open a patient types the address. A server that doesn't answer is something else.
  const isForbidden = answer.error instanceof ApiError && answer.error.status === 403;
  const patient = answer.data?.data ?? null;
  // A message about nobody goes out from where one worked as it was begun; another clinic in the header changes nothing of it.
  const here = useClinicHere();
  const began = useRef(here);
  began.current ??= here;
  const worksIn = began.current;
  const isThere =
    lists && isKnown && (PatNum === null ? stored || worksIn !== undefined : patient !== null || isForbidden);
  const written = useMemo((): Written | null => {
    if (!isThere) return null;
    const first = stored
      ? draftOf(
          stored.message,
          stored.files,
          behind(lists.EmailAddresses, stored.message.FromAddress ?? "")?.EmailAddressNum ?? null,
        )
      : beginning({
          lists,
          patient,
          worksIn: PatNum === null ? worksIn : 0,
          me,
          isFromClinic,
          start,
          attach,
          subject,
          to,
          text,
        });
    return {
      start: first,
      stored: stored ?? null,
      PatNum,
      AptNum: stored?.message.AptNum,
      MsgType,
      isToAnother: to !== undefined,
      isMeantAsDirect,
      papers: papersIn(attach),
      onSent,
    };
  }, [
    isThere,
    lists,
    patient,
    worksIn,
    me,
    isFromClinic,
    stored,
    start,
    attach,
    subject,
    to,
    text,
    onSent,
    PatNum,
    MsgType,
    isMeantAsDirect,
  ]);
  if (!lists || !written)
    return (
      <Waiting
        error={error ?? (patient || isForbidden ? null : answer.error)}
        retry={() => {
          refetch();
          if (answer.error) void answer.refetch();
        }}
        onClose={onClose}
      />
    );
  return (
    <EmailForm
      written={written}
      lists={lists}
      patient={patient}
      me={me}
      onDoubtful={(EmailMessageNum) => show({ is: "stored", EmailMessageNum })}
      onNew={(start, isDirect) => show({ is: "new", PatNum, start, MsgType, isMeantAsDirect: isDirect })}
      onClose={onClose}
    />
  );
}

/** What a new message begins with: to the patient, from the address that is meant for it, with its autograph. */
function beginning({
  lists,
  patient,
  worksIn,
  me,
  isFromClinic,
  start,
  attach,
  subject,
  to,
  text,
}: {
  lists: WriteLists;
  patient: Schemas["Patient"] | null;
  /** For a message about nobody. */
  worksIn: number | undefined;
  me: number | undefined;
  isFromClinic: boolean;
  start: Draft | undefined;
  attach: readonly EmailAttach[];
  subject: string;
  to: string | undefined;
  text: string;
}): Draft {
  const clinic = lists.Clinics.find((one) => patient?.ClinicNum && one.ClinicNum === patient.ClinicNum);
  const sender = clinic ?? lists.Clinics.find((one) => worksIn && one.ClinicNum === worksIn);
  const practice = Number(prefOf(lists.Prefs, "EmailDefaultAddressNum"));
  const own = isFromClinic
    ? ofClinic(lists.EmailAddresses, sender, practice)
    : usual(lists.EmailAddresses, me, sender, practice);
  // A message that goes on as another one is as it was; an answer, and one to somebody, gets an autograph.
  if (start?.fromText) return start;
  const from = lists.EmailAddresses.find((one) => one.EmailAddressNum === start?.from) ?? own;
  const files = attach.flatMap((one): Draft["files"] => {
    if ("DocNum" in one) return [{ DisplayedFileName: one.name, DocNum: one.DocNum }];
    return "ActualFileName" in one ? [{ DisplayedFileName: one.name, ActualFileName: one.ActualFileName }] : [];
  });
  const draft = start ?? { ...emptyDraft, to: split(to ?? patient?.Email ?? ""), subject, files, text };
  const autograph = autographOf(lists.EmailAutographs, from);
  return {
    ...draft,
    from: from?.EmailAddressNum ?? null,
    fromText: from ? fromText(from, clinic) : "",
    text: autograph && !isFormatted(autograph) ? withAutograph(draft.text, autograph) : draft.text,
  };
}

function Waiting({ error, retry, onClose }: { error: unknown; retry: () => void; onClose: () => void }) {
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="E-mail" isWide onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
