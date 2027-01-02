// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice has written down for whoever opens this patient (FormPopupDisplay.cs). One after the other, until OK, on every page.
import { useEffect, useId, useState } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { nameOf, usePatient } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { useEnd, useMoment } from "../End";
import styles from "../Popups.module.css";
import { PopupsPanel } from "../PopupsPanel";
import { afterOk, comingUp, isOwn, lastEdit, type Row, Silences, silenceFault, titleOf } from "../rules";
import { cameUp, forgetSeen } from "../seen";

const none: readonly number[] = [];

export default function PatientPopups() {
  const { PatNum } = usePatient();
  const [silences] = useState(() => new Silences());
  useEffect(() => forgetSeen, []);
  const answer = useApi("listFamilyPopups", { Query: { PatNum: PatNum ?? 0 } }, { isOn: PatNum !== null });
  const items = answer.data?.data.Items;
  /** What was there when the patient was opened. One that is written meanwhile comes up the next time. */
  const [queue, setQueue] = useState<{ PatNum: number; numbers: readonly number[] } | null>(null);
  if (PatNum === null) {
    if (queue) setQueue(null);
  } else if (items && queue?.PatNum !== PatNum)
    setQueue({ PatNum, numbers: comingUp(items, silences).map(({ PopupNum = 0 }) => PopupNum) });

  const numbers = queue?.PatNum === PatNum ? queue.numbers : none;
  const waiting = items ? comingUp(items, silences).filter(({ PopupNum = 0 }) => numbers.includes(PopupNum)) : [];
  const [first] = waiting;
  if (!first || PatNum === null) return null;
  const end = (minutes: number) => {
    silences.add(first.PopupNum ?? 0, minutes);
    setQueue({ PatNum, numbers: numbers.filter((one) => one !== first.PopupNum) });
  };
  return <Card key={first.PopupNum} row={first} PatNum={PatNum} more={waiting.length - 1} onEnd={end} />;
}

function Card({
  row,
  PatNum,
  more,
  onEnd,
}: {
  row: Row;
  PatNum: number;
  more: number;
  /** It stays away for so many minutes. */
  onEnd: (minutes: number) => void;
}) {
  const id = useId();
  const { PopupNum = 0 } = row;
  const { lists } = useLists("Userods");
  const older = useApi("listPopups", { Query: { PopupNumArchive: PopupNum } }).data?.data.Items;
  const { UserNum } = useSession().session.User;
  const { missing } = useRights();
  const { open, close, panel } = useSidePanel();
  const { save, isSaving } = useSave("updatePopup");
  const endAfter = useEnd();
  const at = useMoment();
  const tell = useTell();
  const ask = useAsk();
  const [minutes, setMinutes] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  // Read out when it comes up: what stands in such a place from the beginning is not.
  const [isRead, setRead] = useState(false);
  useEffect(() => {
    setRead(true);
    cameUp(PopupNum);
  }, [PopupNum]);

  const title = titleOf(row);
  const author = lists?.Userods.find((one) => one.UserNum === row.UserNum)?.UserName ?? "";
  const changed = older && lastEdit(older);
  const store = async (DateTimeDisabled: string | null, etag: string | null | undefined) => {
    const saved = await save(
      { Path: { PopupNum }, Body: { DateTimeDisabled } },
      // newest: nothing is typed for it, the row is what one sees
      { ...(etag && { etag }), screens: [{ name: "listFamilyPopups", inputs: { Query: { PatNum } } }] },
    );
    if (saved.ok) return saved;
    const { title: what, text } = troubleOf(saved.error);
    tell({ kind: "danger", text: `${what}. ${text}` });
    return null;
  };
  // It warns of something, so it never goes by one press.
  const forGood = async () => {
    const isMeant = await ask({
      title: `End the popup of ${nameOf(row)} for good?`,
      text: "It comes up for nobody any more, on no computer.",
      yes: "End it",
      isDanger: true,
    });
    if (!isMeant) return;
    const saved = await store(endAfter(0), row.ETag);
    if (!saved) return;
    onEnd(1);
    tell({
      kind: "done",
      text: "Popup ended.",
      undo: () =>
        void store(row.DateTimeDisabled ?? null, saved.etag).then(
          (isBack) => isBack && tell({ kind: "done", text: "The popup is there again." }),
        ),
    });
  };
  const another = () => {
    const wrong = silenceFault(minutes?.trim() ? Number(minutes) : null);
    setFault(wrong);
    if (!wrong) onEnd(Number(minutes));
  };
  const edit = () =>
    void open(<PopupsPanel PatNum={PatNum} edits={PopupNum} onClose={close} />, { name: `popup ${PopupNum}` });
  return (
    <div role="dialog" aria-labelledby={id} className={`${styles.card} ${panel ? styles.besidePanel : ""}`}>
      <div className={styles.head}>
        <h2 id={id}>{title}</h2>
        {more > 0 && <span className={styles.quiet}>{`${more} more`}</span>}
      </div>
      <p className={styles.text}>{row.Description}</p>
      <div role="status" className="only-read">
        {isRead && `${title}: ${row.Description}`}
      </div>
      <p className={styles.quiet}>
        {[
          [author, row.DateTimeEntry && at(row.DateTimeEntry)].filter(Boolean).join(", "),
          changed && `changed ${at(changed)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {minutes === null ? (
        <div className={styles.line}>
          <Button kind="primary" onPress={() => onEnd(afterOk)}>
            OK
          </Button>
          <MenuButton
            busy={isSaving}
            entries={[
              { text: "10 minutes, on this computer", onSelect: () => onEnd(10) },
              { text: "1 hour, on this computer", onSelect: () => onEnd(60) },
              { text: "Another time, on this computer", onSelect: () => setMinutes("") },
              "line",
              {
                text: "For good, on all computers",
                ...(isOwn(row, UserNum) ? {} : missing("PopupEdit")),
                onSelect: () => void forGood(),
              },
            ]}
          >
            Disable for
          </MenuButton>
          <Button onPress={edit}>Edit</Button>
        </div>
      ) : (
        <>
          <TextField
            label="Minutes"
            letters={5}
            inputMode="numeric"
            value={minutes}
            fault={fault}
            onChange={setMinutes}
          />
          <div className={styles.line}>
            <Button kind="primary" onPress={another}>
              Disable
            </Button>
            <Button onPress={() => setMinutes(null)}>Cancel</Button>
          </div>
        </>
      )}
    </div>
  );
}
