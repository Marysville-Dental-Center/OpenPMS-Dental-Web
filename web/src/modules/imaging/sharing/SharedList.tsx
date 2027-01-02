// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything this patient sees in the portal now, and what was shared earlier.
import { useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { wordsFor } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { Panel, Section } from "../../../ui/Panel";
import type { ImageRow } from "../answers";
import { nameOfRow } from "../changes/whole";
import { Looks, mayStop } from "./Ready";
import { STOPPED } from "./SharePanel";
import styles from "./SharePanel.module.css";
import { type Share, type Shares, useSaveShares, useShares } from "./server";

/** What was shared, as staff know it. An image in a mount is in no row of the list. */
function nameOfShare(share: Share, { Comparisons }: Shares, rows: readonly ImageRow[]): string {
  if (share.ComparisonNum !== undefined) {
    const one = Comparisons.find(({ ComparisonNum }) => ComparisonNum === share.ComparisonNum);
    return one ? `Before and after: ${one.Title}` : "Before and after";
  }
  const row = rows.find((one) =>
    share.MountNum === undefined ? one.DocNum === share.DocNum : one.MountNum === share.MountNum,
  );
  if (row) return nameOfRow(row);
  if (share.MountNum !== undefined) return `Mount #${share.MountNum}`;
  // What the patient sees is there, so it is in a slot.
  return share.DateTimeEnded === null ? `Image in a mount, #${share.DocNum}` : `Image #${share.DocNum}`;
}
/** Why it ended without anybody pressing Stop sharing. */
const ended = {
  ImageDeleted: "An image of it was deleted.",
  ImageMoved: "An image of it was moved to another patient.",
  ImageUnmounted: "An image of it has no slot in its mount any more. Share it again to show the new one.",
  ComparisonDeleted: "The before and after was deleted.",
};
export function SharedList({ patNum, rows }: { patNum: number; rows: readonly ImageRow[] }) {
  const { close } = useSidePanel();
  const rights = useRights();
  const tell = useTell();
  const inPractice = useInPractice();
  const day = (at: string | null) => at && shortDate(inPractice(at).day);
  const { shares } = useShares(patNum, true);
  const { save, isSaving } = useSaveShares(patNum);
  const now = shares?.Shares.filter((one) => one.DateTimeEnded === null) ?? [];
  const past = shares?.Shares.filter((one) => one.DateTimeEnded !== null) ?? [];
  const stop = async (share: Share) => {
    const saved = await save([{ Do: "Stop", ShareNum: share.ShareNum }], false);
    tell(saved.ok ? { kind: "done", text: STOPPED } : { kind: "danger", text: wordsFor(saved.error) });
  };
  return (
    <Panel title="Shared with patient" onClose={close}>
      <Section title="The patient sees now">
        {shares && now.length === 0 && <p>Nothing.</p>}
        <ul className={styles.list}>
          {now.map((one) => (
            <li key={one.ShareNum}>
              <p>
                <strong>{nameOfShare(one, shares as Shares, rows)}</strong>
                <br />
                Since {day(one.DateTimeShared)}. <Looks all={[one]} />.
              </p>
              <Button {...mayStop(rights)} busy={isSaving} onPress={() => void stop(one)}>
                Stop sharing
              </Button>
            </li>
          ))}
        </ul>
      </Section>
      {past.length > 0 && (
        <Section title="Earlier">
          <ul className={styles.list}>
            {past.map((one) => (
              <li key={one.ShareNum}>
                <p>
                  <strong>{nameOfShare(one, shares as Shares, rows)}</strong>
                  <br />
                  {day(one.DateTimeShared)} to {day(one.DateTimeEnded)}. <Looks all={[one]} />.
                  {one.EndReason && one.EndReason !== "Stopped" && ` ${ended[one.EndReason]}`}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Panel>
  );
}
