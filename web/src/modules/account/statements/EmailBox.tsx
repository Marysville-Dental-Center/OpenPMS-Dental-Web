// SPDX-License-Identifier: AGPL-3.0-or-later
// A statement by e-mail: the message as the API would send it, to look at and to change before it goes. The statement goes along as a PDF.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Fields, NoteField, TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import { NoFolder } from "./csv";
import { emailBody, emailFault } from "./options";
import styles from "./Statements.module.css";
import { type Boxes, useStatementSaves } from "./saves";

export function EmailBox({
  statement: { StatementNum = 0 },
  why,
  boxes,
  fileCsv,
  fileIt,
  markSent,
  onKept,
  onSent,
  onClose,
}: {
  statement: Schemas["Statement"];
  why: string | undefined;
  boxes: Boxes;
  /** Its entries go along as a file too, whose document this makes. */
  fileCsv?: (() => Promise<number>) | undefined;
  /** Files its PDF. The answer says whether that worked. */
  fileIt: () => Promise<boolean>;
  /** After it went. A refusal is said there. */
  markSent: () => Promise<boolean>;
  /** Nobody knows whether it went: the statement stays, as it may have been sent. */
  onKept: () => void;
  onSent: () => void;
  onClose: () => void;
}) {
  const { data, error } = useApi("previewStatementEmail", {
    Path: { StatementNum },
    Query: { ExcludeTransfers: boxes.ExcludeTransfers === true },
  });
  const preview = data?.data;
  const trouble = error && !preview ? troubleOf(error) : null;
  return (
    <Card title="E-mail" level={3} actions={<Button onPress={onClose}>Close E-mail</Button>}>
      {trouble ? (
        <Bar kind="danger">{`The e-mail could not be made: ${[trouble.title, trouble.text].filter(Boolean).join(". ")}`}</Bar>
      ) : preview ? (
        <Message preview={preview} {...{ why, fileCsv, fileIt, markSent, onKept, onSent }} />
      ) : (
        <Loading />
      )}
    </Card>
  );
}

function Message({
  preview: first,
  why,
  fileCsv,
  fileIt,
  markSent,
  onKept,
  onSent,
}: {
  preview: Schemas["StatementEmailPreview"];
  why: string | undefined;
  fileCsv?: (() => Promise<number>) | undefined;
  fileIt: () => Promise<boolean>;
  markSent: () => Promise<boolean>;
  /** Nobody knows whether it went: the statement stays, as it may have been sent. */
  onKept: () => void;
  onSent: () => void;
}) {
  const tell = useTell();
  const saves = useStatementSaves();
  // What came first stays while it is read again: somebody may be changing it.
  const [preview] = useState(first);
  const [text, setText] = useState({
    ToAddress: preview.ToAddress,
    Subject: preview.Subject,
    BodyText: preview.BodyText,
  });
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSending, setSending] = useState(false);
  const blocked = why ?? emailFault(preview, text);
  const change = (more: Partial<typeof text>) => setText((before) => ({ ...before, ...more }));

  const send = async () => {
    if (isSending) return;
    setMessage(null);
    setSending(true);
    const DocNum = (await fileIt()) ? await saves.documentOf(preview.StatementNum) : null;
    let csv: number | null = null;
    if (DocNum && fileCsv) {
      try {
        csv = await fileCsv();
      } catch (error) {
        setSending(false);
        return setMessage({
          text: `The e-mail was not sent, as the CSV file was not saved: ${error instanceof NoFolder ? error.message : wordsOf(error)}`,
          isDoubt: false,
        });
      }
    }
    const sent = DocNum ? await saves.send(emailBody(preview, text, DocNum, csv)) : null;
    if (sent?.ok) await markSent();
    setSending(false);
    if (!sent) return setMessage({ text: "The e-mail was not sent, as the statement has no PDF.", isDoubt: false });
    if (!sent.ok && isInDoubt(sent.error)) onKept();
    if (!sent.ok) return setMessage({ text: wordsOf(sent.error), isDoubt: isInDoubt(sent.error) });
    tell({ kind: "done", text: "The statement was sent by e-mail." });
    onSent();
  };
  return (
    <div className={styles.options}>
      {message && <Bar kind={message.isDoubt ? "warning" : "danger"}>{message.text}</Bar>}
      <Fields>
        <TextField label="To" value={text.ToAddress} onChange={(ToAddress) => change({ ToAddress })} />
        <TextField label="From" value={preview.FromAddress} readOnly onChange={() => {}} />
      </Fields>
      <TextField label="Subject" value={text.Subject} onChange={(Subject) => change({ Subject })} />
      <NoteField
        kind="Email"
        label="Text"
        rows={5}
        value={text.BodyText}
        readOnly={preview.HtmlType !== "Regular"}
        onChange={(BodyText) => change({ BodyText })}
      />
      <div className={styles.periods}>
        <span className={styles.quiet}>{`Attached: ${preview.AttachmentName}`}</span>
        <Button kind="primary" busy={isSending} {...(blocked && { why: blocked })} onPress={() => void send()}>
          Send
        </Button>
      </div>
    </div>
  );
}
