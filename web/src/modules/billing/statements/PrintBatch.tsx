// SPDX-License-Identifier: AGPL-3.0-or-later
// A print batch: its statements as one file, and the word whether they came out. Only then they count as sent.
import { useState } from "react";
import { ask } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import styles from "../Billing.module.css";
import { FileView } from "../PdfPanel";
import { wordsFor } from "../parts";

export function PrintBatch({
  MailingNum,
  count,
  about,
  onPrinted,
}: {
  MailingNum: number;
  count: number;
  about?: string;
  onPrinted: () => void;
}) {
  const tell = useTell();
  const { save, isSaving } = useSave("markStatementMailingPrinted");
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [isReading, setReading] = useState(false);
  const [isPrinted, setPrinted] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const read = async () => {
    setReading(true);
    setWrong(null);
    try {
      setPdf((await ask("getStatementMailingDocument", { Path: { MailingNum } })).data);
    } catch (error) {
      setWrong(wordsFor(error));
    } finally {
      setReading(false);
    }
  };
  const mark = async () => {
    const saved = await save({ Path: { MailingNum } });
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    setPdf(null);
    setPrinted(true);
    tell({ kind: "done", text: "The printed statements are marked as sent." });
    onPrinted();
  };
  if (isPrinted) return <p>{about ? `${about}: printed.` : "Printed."}</p>;
  return (
    <div className={styles.stack}>
      {about && <p>{about}</p>}
      {wrong && <Bar kind="danger">{wrong}</Bar>}
      {pdf ? (
        <>
          <Bar
            kind="info"
            actions={
              <>
                <Button kind="primary" busy={isSaving} onPress={() => void mark()}>
                  Yes, they are printed
                </Button>
                <Button onPress={() => setPdf(null)}>No</Button>
              </>
            }
          >
            Did every statement print? Until then they wait in Print Batches.
          </Bar>
          <FileView file={pdf} title="Statements to print" />
        </>
      ) : (
        <div className={styles.row}>
          <Button kind="primary" icon="print" busy={isReading} onPress={() => void read()}>
            {`Print ${count}`}
          </Button>
        </div>
      )}
    </div>
  );
}
