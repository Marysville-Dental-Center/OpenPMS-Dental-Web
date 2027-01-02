// SPDX-License-Identifier: AGPL-3.0-or-later
// Images, X-rays and mounts of one's own choice go to the patient's portal, and what is there already is changed or ended
// (docs/pages/before-and-after.md). What shows here is the very picture that the patient gets, drawn by the server.
import { useCallback, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { wordsFor } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { CheckField, NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { type ImageRow, keyOf } from "../answers";
import { nameOfRow } from "../changes/whole";
import { usePicture } from "../picture";
import { shareOf } from "./marks";
import { Looks, mayShare, mayStop, peopleOf } from "./Ready";
import styles from "./SharePanel.module.css";
import { type Item, loadForPatient, type Share, useSaveShares, useShares } from "./server";
import { noticeOf, whoSees } from "./sets";

/** As long as the API takes it. */
const LONGEST_WORDS = 500;
/** The version that shows; null while it is on its way, false when the server can't draw it. */
type Drawn = string | null | false;

export function SharePanel({ patNum, rows }: { patNum: number; rows: readonly ImageRow[] }) {
  const { close } = useSidePanel();
  const rights = useRights();
  const tell = useTell();
  const { shares, data } = useShares(patNum, true);
  const { save, isSaving } = useSaveShares(patNum);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [tells, setTells] = useState(true);
  const [words, setWords] = useState<Readonly<Record<string, string>>>({});
  const [drawn, setDrawn] = useState<Readonly<Record<string, Drawn>>>({});
  /** Another one asks for all pictures anew. */
  const [round, setRound] = useState(0);
  const onDrawn = useCallback((key: string, now: Drawn) => setDrawn((all) => ({ ...all, [key]: now })), []);

  const people = peopleOf(data?.data.Family);
  const name = people.find((who) => who.PatNum === patNum)?.name ?? `patient #${patNum}`;
  const all = rows.map((row) => ({ row, key: keyOf(row), share: shareOf(shares?.Shares ?? [], row) }));
  const fresh = all.filter(({ share }) => !share);
  const notice = noticeOf(shares?.PortalReaders ?? []);
  const canTell = notice !== null && "by" in notice;
  const versionOf = (key: string) => (drawn[key] ? { SourceVersion: drawn[key] } : {});
  const captionOf = (key: string) => words[key]?.trim() || null;

  const send = async (items: readonly Item[], said: string, notify: boolean) => {
    setTrouble(null);
    const saved = await save(items, notify);
    if (saved.ok) {
      tell({ kind: "done", text: said });
      return true;
    }
    if (saved.error instanceof ApiError && saved.error.code === "source_changed") {
      setDrawn({});
      setRound(round + 1);
      setTrouble(
        "Nothing was shared: an image was changed meanwhile. It shows now as it is. Look at it, and share again.",
      );
    } else setTrouble(wordsFor(saved.error));
    return false;
  };
  const share = async () => {
    const items = fresh.map(({ row, key }) => ({
      Do: "Share" as const,
      ...(row.MountNum === undefined ? { DocNum: row.DocNum as number } : { MountNum: row.MountNum }),
      Caption: captionOf(key),
      ...versionOf(key),
    }));
    if (await send(items, `Shared with ${name}.`, canTell && tells)) close();
  };
  const waits = !shares || fresh.some(({ key }) => drawn[key] === undefined || drawn[key] === null);
  const why = waits
    ? "The pictures are still on their way."
    : fresh.some(({ key }) => drawn[key] === false)
      ? "One of them can't be drawn for the patient."
      : undefined;
  const isUnsaved = all.some(
    ({ key, share }) => words[key] !== undefined && captionOf(key) !== (share?.Caption || null),
  );

  return (
    <Panel
      title="Share with patient"
      about={rows.length === 1 && rows[0] ? nameOfRow(rows[0]) : `${rows.length} images`}
      onClose={close}
      isUnsaved={isUnsaved}
      hasCancel
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        fresh.length > 0 && (
          <Button
            kind="primary"
            {...mayShare(rights, shares)}
            {...(why && { why })}
            busy={isSaving}
            onPress={() => void share()}
          >
            {fresh.length > 1 ? `Share all ${fresh.length} with ${name}` : `Share with ${name}`}
          </Button>
        )
      }
    >
      <p>{shares ? whoSees(shares.PortalReaders, people, patNum) : "Who will see it is being read."}</p>
      {all.map(({ row, key, share }) => (
        <section key={`${key} ${round}`} className={styles.one} aria-label={nameOfRow(row)}>
          <Picture row={row} onDrawn={(now) => onDrawn(key, now)} />
          {rows.length > 1 && <strong>{nameOfRow(row)}</strong>}
          {share && <Standing share={share} />}
          <NoteField
            label="Words for the patient"
            rows={2}
            value={words[key] ?? share?.Caption ?? ""}
            onChange={(now) => setWords({ ...words, [key]: now.slice(0, LONGEST_WORDS) })}
          />
          {share && (
            <div className={styles.buttons}>
              {captionOf(key) !== (share.Caption || null) && words[key] !== undefined && (
                <Button
                  {...mayShare(rights, shares)}
                  busy={isSaving}
                  onPress={() =>
                    void send(
                      [{ Do: "ChangeCaption", ShareNum: share.ShareNum, Caption: captionOf(key) }],
                      "The patient reads the new words.",
                      false,
                    )
                  }
                >
                  Change words
                </Button>
              )}
              {share.HasChanged && (
                <Button
                  {...mayShare(rights, shares)}
                  {...(!drawn[key] && { why: "The picture is still on its way." })}
                  busy={isSaving}
                  onPress={() =>
                    void send(
                      [{ Do: "Redraw", ShareNum: share.ShareNum, ...versionOf(key) }],
                      "The patient sees it as it is now.",
                      false,
                    )
                  }
                >
                  Update
                </Button>
              )}
              <Button
                {...mayStop(rights)}
                busy={isSaving}
                onPress={() => void send([{ Do: "Stop", ShareNum: share.ShareNum }], STOPPED, false)}
              >
                Stop sharing
              </Button>
            </div>
          )}
        </section>
      ))}
      {fresh.length > 0 && canTell && (
        <CheckField label={`Tell the patient ${notice.by}`} checked={tells} onChange={setTells} />
      )}
      {fresh.length > 0 && notice && "why" in notice && <p className={styles.small}>{notice.why}</p>}
      <p className={styles.small}>Arrows, texts and findings on an image are not in the patient's picture.</p>
    </Panel>
  );
}

export const STOPPED = "The patient doesn't see it any more. What was saved on a phone stays there.";

/** Since when, whether anybody has looked, and whether the image is another one by now. */
function Standing({ share }: { share: Share }) {
  const inPractice = useInPractice();
  return (
    <p role="status">
      <strong>Shared since {shortDate(inPractice(share.DateTimeShared).day)}.</strong> <Looks all={[share]} />.
      {share.HasChanged &&
        " The image was changed since, and shows here as it is now. The patient sees the earlier picture."}
    </p>
  );
}

function Picture({ row, onDrawn }: { row: ImageRow; onDrawn: (now: Drawn) => void }) {
  const place = useRef<HTMLDivElement>(null);
  const picture = usePicture(
    (signal) =>
      loadForPatient(row, signal).then(
        ({ picture, version }) => {
          // A server that names no version is held against none.
          if (!signal.aborted) onDrawn(version ?? "");
          return picture;
        },
        (error: unknown) => {
          if (!signal.aborted) onDrawn(false);
          throw error;
        },
      ),
    place,
  );
  return (
    <div ref={place} className={styles.picture}>
      {picture.is === "here" ? (
        <img src={picture.address} alt={`As the patient sees it: ${nameOfRow(row)}`} />
      ) : (
        <span>{picture.is === "failed" ? "The server can't draw this picture" : "Loading picture"}</span>
      )}
    </div>
  );
}
