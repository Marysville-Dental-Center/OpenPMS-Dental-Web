// SPDX-License-Identifier: AGPL-3.0-or-later
// The files of a received message go among a patient's images. What may come in, and how, are the rules of Import (docs/pages/image-import.md).
import { useEffect, useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Inside, type InsideInputs } from "../../../app/Inside";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { CheckField } from "../../../ui/Field";
import { Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import styles from "./email.module.css";

type Files = InsideInputs["image-bring"]["files"];
type Attach = Schemas["EmailAttach"];

export function SaveToImages({
  attaches,
  date,
  PatNum,
  onFile,
}: {
  /** Without the signature. */
  attaches: readonly Attach[];
  /** When the message came. */
  date: string;
  PatNum: number | null;
  /** Files the message under a patient; whether that is done. */
  onFile: (PatNum: number) => Promise<boolean>;
}) {
  const mayCreate = useRights().missing("ImageCreate");
  const tell = useTell();
  const [isOpen, setOpen] = useState(false);
  /** Who it was when it began stays, also when the message moves meanwhile. */
  const [into, setInto] = useState<number | null>(null);
  const begin = () => {
    setInto(PatNum);
    setOpen(true);
  };
  const end = () => setOpen(false);
  if (!isOpen)
    return (
      <div>
        <Button icon="imaging" {...mayCreate} onPress={begin}>
          Save to Images
        </Button>
      </div>
    );
  return (
    <Section title="Save to Images">
      {into === null ? (
        <WhoseFiles onFile={onFile} onChosen={setInto} onCancel={end} />
      ) : (
        <Fetched attaches={attaches} date={date} onCancel={end}>
          {(files) => (
            <Inside
              id="image-bring"
              PatNum={into}
              files={files}
              onCancel={end}
              onDone={(there) => {
                end();
                tell({ kind: "done", text: `Saved to Images: ${there.length}` });
              }}
            />
          )}
        </Fetched>
      )}
    </Section>
  );
}

/** A message that belongs to nobody yet. */
function WhoseFiles({
  onFile,
  onChosen,
  onCancel,
}: {
  onFile: (PatNum: number) => Promise<boolean>;
  onChosen: (PatNum: number) => void;
  onCancel: () => void;
}) {
  const [PatNum, setPatNum] = useState<number | null>(null);
  const [isFiled, setFiled] = useState(true);
  const [isBusy, setBusy] = useState(false);
  const go = async () => {
    if (PatNum === null || isBusy) return;
    setBusy(true);
    const isReady = !isFiled || (await onFile(PatNum));
    setBusy(false);
    if (isReady) onChosen(PatNum);
  };
  return (
    <div className={styles.part}>
      <PatientField label="Patient" value={PatNum} onChange={(next) => setPatNum(next)} />
      <CheckField label="File the e-mail under this patient too" checked={isFiled} onChange={setFiled} />
      <div className={styles.row}>
        <Button
          kind="primary"
          busy={isBusy}
          {...(PatNum === null && { why: "Choose a patient first." })}
          onPress={() => void go()}
        >
          Continue
        </Button>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** All of them, one after the other, before the first can go. They stay in no memory beside this part. */
function Fetched({
  attaches,
  date,
  onCancel,
  children,
}: {
  attaches: readonly Attach[];
  date: string;
  onCancel: () => void;
  children: (files: Files) => React.ReactNode;
}) {
  const [files, setFiles] = useState<Files | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the files of the moment when it opens, and again when somebody asks
  useEffect(() => {
    const stop = new AbortController();
    const read = async () => {
      const all: Files[number][] = [];
      for (const { EmailAttachNum = 0, DisplayedFileName } of attaches) {
        const { data } = await ask("getEmailAttachFile", { Path: { EmailAttachNum } }, { signal: stop.signal });
        const name = DisplayedFileName || "Attachment";
        all.push({ file: new File([data], name), name, date });
      }
      if (!stop.signal.aborted) setFiles(all);
    };
    setError(null);
    read().catch((trouble: unknown) => {
      if (!stop.signal.aborted) setError(trouble);
    });
    return () => stop.abort();
  }, [attempt]);
  if (files) return children(files);
  if (!error) return <Loading>Reading the attachments</Loading>;
  const { title, text, request } = troubleOf(error);
  return (
    <div className={styles.part}>
      <Failed title={title} request={request} onRetry={() => setAttempt((before) => before + 1)}>
        <p>Nothing was saved. {text}</p>
      </Failed>
      <div className={styles.row}>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
