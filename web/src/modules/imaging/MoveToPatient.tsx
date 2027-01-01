// SPDX-License-Identifier: AGPL-3.0-or-later
// An image or a whole mount goes to another patient, as when it was taken with the wrong one open. After the Windows app's ControlImages.cs
// (ToolBarMoveToPatient_Click).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTell } from "../../app/notice";
import { PatientField } from "../../app/PatientField";
import { useSidePanel } from "../../app/panel";
import { nameOf, type PatientRow, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { Panel } from "../../ui/Panel";
import type { ImageRow } from "./answers";
import {
  alongWords,
  forgetImages,
  imagesOf,
  listIsOld,
  nameOfRow,
  patientOf,
  readWhole,
  refusedWords,
  seenOf,
  whyNotGone,
  wordOf,
} from "./changes/whole";
import styles from "./MoveToPatient.module.css";

/** Two patients can have one name. The birth date tells them apart, and where there is none the number does. */
const personWords = (row: PatientRow): string =>
  [nameOf(row), row.Birthdate ? `born ${shortDate(row.Birthdate)}` : "no birth date", `#${row.PatNum}`].join(", ");

export function MoveToPatient({
  patNum,
  row,
  onGone,
}: {
  patNum: number;
  row: ImageRow;
  onGone: (rows: readonly ImageRow[]) => void;
}) {
  const memory = useQueryClient();
  const router = useRouter();
  const { close } = useSidePanel();
  const { missing } = useRights();
  const tell = useTell();
  const ask = useAsk();
  const { save } = useSave("moveImagesToPatient");
  const from = usePatients([patNum]).rows?.[0];
  const [to, setTo] = useState<PatientRow | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const word = wordOf(row);

  const move = async () => {
    if (!from || !to) return;
    setTrouble(null);
    const whole = await readWhole(row).catch((error: unknown) => {
      const { title, text } = troubleOf(error);
      setTrouble(`Nothing was moved. ${title}. ${text}`);
      return null;
    });
    if (!whole) return;
    if (patientOf(whole) !== patNum) return setTrouble("It was moved to another patient meanwhile. Nothing was done.");
    const why = blockedText(missing("ImageCreate")) ?? whyNotGone(whole, missing);
    if (why) return setTrouble(why);
    const yes = await ask({
      title: `Move ${word === "mount" ? "the entire mount" : `this ${word}`} to the other patient?`,
      text: (
        <>
          <p>{[nameOfRow(row), alongWords(whole)].filter(Boolean).join(" ")}</p>
          <dl className={styles.both}>
            <dt>From</dt>
            <dd>{personWords(from)}</dd>
            <dt>To</dt>
            <dd>{personWords(to)}</dd>
          </dl>
          <p>Notes, signatures and drawings go along. This can't be taken back here.</p>
        </>
      ),
      yes: "Move to Patient",
      isCareful: true,
    });
    if (!yes) return;
    const Documents = imagesOf(whole).map(seenOf);
    const MountNum = row.MountNum ?? 0;
    const saved = await save({
      Body: {
        PatNum: to.PatNum,
        ...(whole.is === "mount" ? { Mount: { MountNum, ETag: whole.view.ETag, Documents } } : { Documents }),
      },
    });
    if (!saved.ok) {
      setTrouble(refusedWords(saved.error, "moved"));
      // Whether it is still here stands in the list.
      return listIsOld(memory, patNum);
    }
    const { DocNums, FilesLeft } = saved.data;
    onGone([row]);
    forgetImages(memory, patNum, DocNums, row.MountNum ?? null);
    listIsOld(memory, to.PatNum);
    close();
    const later = FilesLeft > 0 ? " The old files are still there. The server removes them later." : "";
    tell({ kind: "done", text: `Moved to ${personWords(to)}.${later}` });
    // As in the Windows app, so that one sees it where it is now. Not for who has gone elsewhere meanwhile.
    if (router.history.location.pathname !== `/patients/${patNum}/images`) return;
    const item = whole.is === "mount" ? `mount=${MountNum}` : `document=${row.DocNum}`;
    router.history.push(`/patients/${to.PatNum}/images?${item}`);
  };
  const press = () => {
    setBusy(true);
    void move().finally(() => setBusy(false));
  };

  const isSame = to?.PatNum === patNum;
  return (
    <Panel
      title="Move to Patient"
      about={nameOfRow(row)}
      onClose={close}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isBusy}
            why={
              !to
                ? "Choose the other patient first."
                : isSame
                  ? "This is the same patient."
                  : from
                    ? undefined
                    : "The patient of this page isn't read yet."
            }
            onPress={press}
          >
            Move...
          </Button>
          <Button onPress={close}>Cancel</Button>
        </>
      }
    >
      <dl className={styles.both}>
        <dt>From</dt>
        <dd>{from ? personWords(from) : `#${patNum}`}</dd>
      </dl>
      <PatientField
        label="To"
        required
        value={to?.PatNum ?? null}
        fault={isSame ? "This is the same patient." : null}
        onChange={(_, next) => {
          setTo(next);
          setTrouble(null);
        }}
      />
      {to && !isSame && (
        <p className={styles.person}>
          <strong>{nameOf(to)}</strong>
          <span>{to.Birthdate ? `Born ${shortDate(to.Birthdate)}` : "No birth date"}</span>
          <span>{`#${to.PatNum}`}</span>
        </p>
      )}
      <p>Before it is moved you are asked once more, with both patients.</p>
    </Panel>
  );
}
