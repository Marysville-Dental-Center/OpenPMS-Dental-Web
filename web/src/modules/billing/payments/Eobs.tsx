// SPDX-License-Identifier: AGPL-3.0-or-later
// The scanned explanations of benefits of one payment or of one preauthorization: looked at, added as a file, and deleted.

import { useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { useSure } from "../../../app/sure";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { momentOf, momentText } from "../moments";
import { FileView } from "../PdfPanel";
import { Trouble, wordsFor } from "../parts";

/** Of the file's bytes, in the letters that the API compares. */
async function sha256(file: Blob): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  return [...digest].map((one) => one.toString(16).padStart(2, "0")).join("");
}

/**
 * The keys of files whose answer was lost, by owner and content. With the same key the server answers with the EOB that was made, so that it
 * isn't there twice; also when the panel was closed meanwhile.
 */
const lost = new Map<string, string>();

/** Whose they are. `day`: that of the check, by which a payment's are deleted. */
export type EobsProps = ({ ClaimPaymentNum: number; day: Day | null | undefined } | { ClaimNumPreAuth: number }) & {
  onChanged: () => void;
};

export function Eobs(props: EobsProps) {
  const { onChanged } = props;
  const isOfPayment = "ClaimPaymentNum" in props;
  const owner = isOfPayment ? { ClaimPaymentNum: props.ClaimPaymentNum } : { ClaimNumPreAuth: props.ClaimNumPreAuth };
  const { close } = useSidePanel();
  const { missing } = useRights();
  const ask = useAsk();
  const sure = useSure();
  const tell = useTell();
  const answer = useApi("listEobAttaches", { Query: owner });
  const attach = useSave("attachEob", { hasOwnRule: true });
  const remove = useSave("deleteEobAttach").save;
  const [shown, setShown] = useState<{ num: number; file: Blob } | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const day = isOfPayment ? props.day : undefined;
  const deleteOff = isOfPayment ? missing("InsPayEdit", day ? { day } : {}) : {};
  const items = answer.data?.data.Items;
  const reread = async () => {
    await answer.refetch();
    onChanged();
  };
  const show = async (num: number) => {
    setWrong(null);
    try {
      setShown({ num, file: (await askApi("getEobFile", { Path: { EobAttachNum: num } })).data });
    } catch (error) {
      setWrong(wordsFor(error));
    }
  };
  const add = async (file: File | undefined) => {
    if (!file) return;
    setWrong(null);
    const Sha256 = await sha256(file);
    const name = `${JSON.stringify(owner)} ${Sha256}`;
    const before = lost.get(name);
    if (before) {
      const isSure = await ask({
        title: "Add this file again?",
        text: "No answer came the last time, so it may be there already. Look at the list first.",
        yes: "Add again",
      });
      if (!isSure) return;
    }
    const Extension = /\.[^.]+$/.exec(file.name)?.[0].toLowerCase() ?? "";
    const FileKey = before ?? crypto.randomUUID();
    const Body = new FormData();
    const Eob = { ...owner, Extension, FileKey, Sha256 };
    Body.append("Eob", new Blob([JSON.stringify(Eob)], { type: "application/json" }));
    Body.append("File", file);
    const saved = await attach.save({ Body });
    await reread();
    if (!saved.ok && isInDoubt(saved.error)) {
      lost.set(name, FileKey);
      return setWrong("No answer came, so the file may be there already. Look at the list before you add it again.");
    }
    // A later no may be for that try alone: the key stays until the file is there.
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    lost.delete(name);
    tell({ kind: "done", text: "The EOB is added." });
  };
  const drop = async (num: number) => {
    try {
      const Path = { EobAttachNum: num };
      const listed = items?.find(({ EobAttachNum }) => EobAttachNum === num);
      const now = await sure(
        { title: "Delete this EOB?", text: "Its file is deleted too.", yes: "Delete", isDanger: true },
        () => askApi("getEobAttach", { Path }),
        ({ FileName }) => FileName === listed?.FileName,
      );
      if (!now) return;
      const saved = await remove({ Path }, { etag: now.etag });
      if (!saved.ok) throw saved.error;
      setShown(null);
    } catch (error) {
      setWrong(wordsFor(error));
    }
    await reread();
  };
  return (
    <Panel
      title="EOB"
      isWide
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        <>
          <Button icon="add" busy={attach.isSaving} onPress={() => input.current?.click()}>
            Add a file
          </Button>
          <input
            ref={input}
            type="file"
            hidden
            aria-label="File of the EOB"
            accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff"
            onChange={(event) => {
              void add(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </>
      }
    >
      {answer.error && !items ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !items ? (
        <Loading />
      ) : (
        <div className={styles.stack}>
          {items.length === 0 && <p>No EOB is scanned yet.</p>}
          <ul className={styles.lines}>
            {items.map(({ EobAttachNum: num = 0, DateTCreated }) => (
              <li key={num} className={styles.row}>
                <Button pressed={shown?.num === num} onPress={() => void show(num)}>
                  {momentText(momentOf(DateTCreated)) || "EOB"}
                </Button>
                <Button kind="subtle" icon="delete" iconOnly onPress={() => void drop(num)} {...deleteOff}>
                  Delete this EOB
                </Button>
              </li>
            ))}
          </ul>
          {shown && <FileView file={shown.file} title="EOB" />}
        </div>
      )}
    </Panel>
  );
}
