// SPDX-License-Identifier: AGPL-3.0-or-later
// Medication Reconcile (FormMedicationReconcile): a list that the patient has brought, as an image, beside the medications of the chart, and the
// days on which that was done. It is a card of the page, so that it stays in view while one changes a medication beside it.
import { useEffect, useState } from "react";
import { ask } from "../../api/client";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useFile } from "../../app/files";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { useSure } from "../../app/sure";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { shortDate, timeText } from "../../ui/dates";
import { PdfViewer } from "../../ui/PdfViewer";
import { PickField } from "../../ui/PickField";
import { Failed, Loading } from "../../ui/States";
import { refusalWords } from "./form";
import styles from "./Reconcile.module.css";

const For = "Medications" as const;
const EventType = "MedicationReconcile" as const;
/** A chart letter is among them too, and can't be held beside a list. */
const isPicture = /\.(?:jpe?g|png|gif|bmp|tiff?|webp|pdf)$/i;

export function Reconcile({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const inPractice = useInPractice();
  const images = useApi(
    "getImagesToChoose",
    { Path: { PatNum }, Query: { For } },
    { old: { types: ["document.*"], PatNum } },
  );
  const [DocNum, setDocNum] = useState<number | null>(null);
  const rows = images.data?.data.Images.filter((one) => one.DocNum && isPicture.test(one.FileName ?? "")).toSorted(
    (one, other) => (other.DateCreated ?? "").localeCompare(one.DateCreated ?? ""),
  );
  return (
    <Card title="Medication Reconcile" actions={<Button onPress={onClose}>Close</Button>}>
      <div className={styles.card}>
        <div className={styles.image}>
          {images.error && !rows ? (
            <Failed title={troubleOf(images.error).title} onRetry={() => void images.refetch()} />
          ) : !rows ? (
            <Loading />
          ) : (
            <PickField
              label="Image to Reconcile"
              hint="The list that the patient has brought. Compare it with the medications below"
              none={rows.length === 0 ? "This patient has no images" : "Choose an image"}
              value={DocNum}
              choices={rows.map((one) => ({
                value: one.DocNum ?? 0,
                text:
                  [one.DateCreated && shortDate(inPractice(one.DateCreated).day), one.Description]
                    .filter(Boolean)
                    .join(" - ") || `Image ${one.DocNum}`,
              }))}
              onChange={setDocNum}
            />
          )}
          {DocNum && <Shown key={DocNum} PatNum={PatNum} DocNum={DocNum} />}
        </div>
        <Done PatNum={PatNum} />
      </div>
    </Card>
  );
}

function Shown({ PatNum, DocNum }: { PatNum: number; DocNum: number }) {
  const { file, error, retry } = useFile("getDocumentFile", { Path: { DocNum }, Query: { For, PatNum } });
  const [picture, setPicture] = useState<string | null>(null);
  const [isPdf, setPdf] = useState<boolean | null>(null);
  const [isNone, setNone] = useState(false);
  useEffect(() => {
    if (!file) return;
    let isHere = true;
    let made: string | undefined;
    void file
      .slice(0, 5)
      .text()
      .then((begin) => {
        if (!isHere) return;
        setPdf(begin === "%PDF-");
        if (begin === "%PDF-") return;
        made = URL.createObjectURL(file);
        setPicture(made);
      });
    return () => {
      isHere = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file]);
  if (error) return <Failed title={troubleOf(error).title} onRetry={retry} />;
  if (!file || isPdf === null) return <Loading>Reading the image</Loading>;
  if (isPdf) return <PdfViewer title="Image to Reconcile" file={file} />;
  if (isNone) return <Bar kind="warning">This kind of file can't be shown here. It opens in Imaging.</Bar>;
  return picture && <img className={styles.picture} src={picture} alt="To reconcile" onError={() => setNone(true)} />;
}

/** When the medications were reconciled. */
function Done({ PatNum }: { PatNum: number }) {
  const inPractice = useInPractice();
  const now = useNow();
  const timeAt = useTimeAt();
  const sure = useSure();
  const tell = useTell();
  const { missing } = useRights();
  const answer = useApi(
    "listEhrMeasureEvents",
    { Query: { PatNum, EventType, Limit: 1000 } },
    { old: { types: ["ehrmeasureevent.*"], PatNum } },
  );
  const create = useSave("createEhrMeasureEvent", { record: "the record of today" });
  const erase = useSave("deleteEhrMeasureEvent");
  const [trouble, setTrouble] = useState("");
  const rows = answer.data?.data.Items.toSorted((one, other) =>
    (other.DateTEvent ?? "").localeCompare(one.DateTEvent ?? ""),
  );
  const wordsOf = (at: string | null | undefined) => {
    if (!at) return "No date";
    const { day, minutes } = inPractice(at);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
  const add = async () => {
    setTrouble("");
    const DateTEvent = timeAt(now.day, now.minutes);
    const saved = await create.save({ Body: { PatNum, EventType, DateTEvent, MoreInfo: "" } });
    if (!saved.ok) setTrouble(refusalWords(saved.error));
    await answer.refetch({ cancelRefetch: false });
  };
  const remove = async (EhrMeasureEventNum: number, at: string | null | undefined) => {
    setTrouble("");
    const Path = { EhrMeasureEventNum };
    try {
      const question = { title: "Delete this record?", text: wordsOf(at), yes: "Delete", isDanger: true };
      const is = await sure(
        question,
        () => ask("getEhrMeasureEvent", { Path }),
        ({ DateTEvent }) => DateTEvent === at,
      );
      if (!is) return;
      const gone = await erase.save({ Path }, { etag: is.etag });
      if (gone.ok) tell({ kind: "done", text: "The record is deleted." });
      else setTrouble(refusalWords(gone.error));
    } catch (error) {
      setTrouble(refusalWords(error));
    }
    await answer.refetch({ cancelRefetch: false });
  };
  return (
    <section className={styles.done} aria-label="Reconciled">
      <div className={styles.head}>
        <h3>Reconciled</h3>
        <Button icon="add" busy={create.isSaving} onPress={() => void add()}>
          Add
        </Button>
      </div>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {answer.error && !rows ? (
        <Failed title={troubleOf(answer.error).title} onRetry={() => void answer.refetch()} />
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className={styles.quiet}>It wasn't recorded for this patient yet. Add records it for now.</p>
      ) : (
        <ul>
          {rows.map(({ EhrMeasureEventNum = 0, DateTEvent }) => (
            <li key={EhrMeasureEventNum}>
              {wordsOf(DateTEvent)}
              <Button
                kind="subtle"
                icon="delete"
                iconOnly
                {...missing("EhrMeasureEventEdit")}
                onPress={() => void remove(EhrMeasureEventNum, DateTEvent)}
              >
                {`Delete ${wordsOf(DateTEvent)}`}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
