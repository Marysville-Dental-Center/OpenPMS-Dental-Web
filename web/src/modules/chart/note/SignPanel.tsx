// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign Note: which of the marked notes will be signed, and why the others are left out.
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { type Live, useNow } from "../live";
import { counted } from "../saves";
import { useDrafts } from "./drafts";
import styles from "./Note.module.css";
import { maySignNotes } from "./rights";
import { SignBox, useSigning } from "./Sign";
import { type ToSign, toSign, useSignNotes } from "./signing";

const columns: readonly Column<ToSign>[] = [
  { id: "date", head: "Date", width: 84, text: (one) => shortDate(one.day), sortBy: (one) => one.day },
  { id: "code", head: "Code", width: 62, text: (one) => one.code },
  { id: "note", head: "Note", width: 130, grow: 1, text: (one) => one.note || "–" },
  {
    id: "status",
    head: "Status",
    width: 130,
    grow: 1,
    isWrapped: true,
    text: (one) => one.why ?? "Will be signed",
    show: (one) => one.why ?? <Status kind="good">Will be signed</Status>,
  },
];
const rowKey = (one: ToSign) => one.ProcNum;

export function SignPanel({ live, keys, isAudit }: { live: Live; keys: readonly string[]; isAudit: boolean }) {
  const { close } = useSidePanel();
  const { lines, lists } = useNow(live);
  const { User } = useSession().session;
  const rights = useRights();
  const { drafts } = useDrafts();
  const signing = useSigning();
  const { sign, isSaving } = useSignNotes();
  const rows = toSign(
    keys.flatMap((key) => lines.get(key) ?? []),
    lines,
    {
      isAudit,
      UserNum: User.UserNum,
      rights,
      maySign: maySignNotes(lists, signing.user.UserNum),
      blocksPrompts: lists.isOn("ProcNoteSigsBlockedAutoNoteIncomplete"),
      hasDraft: (ProcNum) => drafts.of(ProcNum) !== undefined,
    },
  );
  const ready = rows.filter(({ why }) => why === null).map(({ ProcNum }) => ProcNum);
  const count = ready.length;
  const none = "None of these notes can be signed.";
  const save = async () => {
    const { signature, change, used } = signing;
    if (!signature || !(await sign(ready, signature, change.signer))) return;
    used();
    close();
  };
  return (
    <Panel
      title="Sign Note"
      onClose={close}
      isUnsaved={signing.isSigned}
      isWide
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving}
            onPress={() => void save()}
            {...(count === 0 ? { why: none } : !signing.isSigned && { why: "Please sign in the box first." })}
          >
            {`Sign ${counted(count, "Note")}`}
          </Button>
          <Button onPress={close}>Cancel</Button>
        </>
      }
    >
      <div className={styles.list}>
        <Grid label="Notes to sign" rows={rows} columns={columns} rowKey={rowKey} startsCompact empty="No notes." />
      </div>
      <p className={styles.quiet}>
        A note is skipped too when a prompt of an auto note is still open, when somebody has a draft of it, or when one
        may not change it.
      </p>
      <SignBox
        signing={signing}
        lists={lists}
        label={`Sign ${counted(count, "note")} as`}
        why={count === 0 && maySignNotes(lists, signing.user.UserNum) ? none : undefined}
      />
      {count > 1 && <p className={styles.quiet}>One signature for all of them.</p>}
    </Panel>
  );
}
