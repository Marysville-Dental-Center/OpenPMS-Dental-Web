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
import { later } from "../Later";
import { type Live, useNow } from "../live";
import { counted } from "../saves";
import { useDrafts } from "./drafts";
import styles from "./Note.module.css";
import { maySignNotes } from "./rights";
import { type ToSign, toSign } from "./signing";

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
  const rows = toSign(
    keys.flatMap((key) => lines.get(key) ?? []),
    lines,
    {
      isAudit,
      UserNum: User.UserNum,
      rights,
      maySign: maySignNotes(lists, User.UserNum),
      blocksPrompts: lists.isOn("ProcNoteSigsBlockedAutoNoteIncomplete"),
      hasDraft: (ProcNum) => drafts.of(ProcNum) !== undefined,
    },
  );
  const count = rows.filter(({ why }) => why === null).length;
  return (
    <Panel
      title="Sign Note"
      onClose={close}
      isWide
      buttons={
        <>
          <Button
            kind="primary"
            why={count === 0 ? "None of these notes can be signed." : `The box to sign in isn't there. ${later}`}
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
      <p>
        <strong>{`Sign ${counted(count, "note")} as: ${User.UserName}`}</strong>
      </p>
    </Panel>
  );
}
