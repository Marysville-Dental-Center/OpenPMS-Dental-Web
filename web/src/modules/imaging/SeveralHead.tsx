// SPDX-License-Identifier: AGPL-3.0-or-later
// Above the image, when several are chosen in the list: how many, and what can be done with all of them.
import { Button } from "../../ui/Button";
import { useKeys } from "../../ui/keys";
import type { MenuEntry } from "../../ui/Menu";
import type { ImageRow } from "./answers";
import styles from "./Item.module.css";
import { useEntryKeys } from "./useEntries";
import { fitsInSlot } from "./useListDrag";

/** "4 images"; with a mount or another file among them "4 items". */
export const countOf = (rows: readonly ImageRow[]): string =>
  `${rows.length} ${rows.every(fitsInSlot) ? "image" : "item"}${rows.length === 1 ? "" : "s"}`;

export function SeveralHead({
  rows,
  group,
  remove,
  more = [],
  progress,
  onOne,
}: {
  rows: readonly ImageRow[];
  group: MenuEntry;
  remove: MenuEntry;
  more?: readonly MenuEntry[];
  progress: string;
  /** Back to the one that shows. */
  onOne: () => void;
}) {
  const inPanel = () => Boolean(document.activeElement?.closest("[data-panel]"));
  useKeys([...useEntryKeys([remove]), { keys: "Esc", does: "Choose only one", run: () => !inPanel() && onOne() }]);
  return (
    <header className={styles.head}>
      <h2>{`${countOf(rows)} chosen`}</h2>
      <p className={styles.about} role="status">
        {progress || "The last one shows below"}
      </p>
      <div className={styles.actions}>
        <Button {...pressOf(group)}>Group into Mount...</Button>
        {more.map((one) => (
          <Button key={one.text} {...pressOf(one)}>
            {one.text}
          </Button>
        ))}
        <Button {...pressOf(remove)}>Delete</Button>
        <Button kind="subtle" onPress={onOne}>
          Choose only one
        </Button>
      </div>
    </header>
  );
}

const pressOf = ({ onSelect, needs, why }: MenuEntry) => ({
  onPress: onSelect,
  ...(needs && { needs }),
  ...(why && { why }),
});
