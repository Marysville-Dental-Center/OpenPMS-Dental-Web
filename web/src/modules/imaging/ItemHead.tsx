// SPDX-License-Identifier: AGPL-3.0-or-later
// Above the strip and the image: what is chosen, and what can be done with it.
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { MenuButton } from "../../ui/Menu";
import { fileKindOf, type ImageRow, kindOf } from "./answers";
import { dayOf } from "./categories";
import { useDownload } from "./Download";
import styles from "./Item.module.css";

/** A mount shows large already, and another file has no page of its own. */
export const hasOwnPage = (row: ImageRow): boolean => row.MountNum === undefined && fileKindOf(row) === "picture";

export function ItemHead({ row, patNum, onOpen }: { row: ImageRow; patNum: number; onOpen: (row: ImageRow) => void }) {
  const { DocNum = 0, MountNum = 0 } = row;
  const shown = { shown: { PatNums: [patNum] }, isOn: false };
  // What the page below reads anyway. Nothing is asked for here.
  const mount = useApi("getMountView", { Path: { MountNum } }, shown).data?.data;
  const view = useApi("getDocumentView", { Path: { DocNum } }, shown).data?.data;
  const providers = useLists("Providers").lists?.Providers;
  const provNum = mount?.Mount.ProvNum ?? view?.Document.ProvNum;
  const about = [
    shortDate(dayOf(row)),
    provNum ? providers?.find((one) => one.ProvNum === provNum)?.Abbr : "",
    mount && countWords(mount),
  ];
  return (
    <header className={styles.head}>
      <h2>{row.Description || kindOf(row)}</h2>
      <p className={styles.about}>{about.filter(Boolean).join(" · ")}</p>
      <div className={styles.actions}>
        {hasOwnPage(row) && <Button onPress={() => onOpen(row)}>Open large</Button>}
        {view?.Document.PatNum === patNum && <MoreOf view={view} />}
      </div>
    </header>
  );
}

const countWords = ({ Documents }: Schemas["MountView"]) =>
  Documents.length === 1 ? "1 image" : `${Documents.length} images`;

/** The menu of an image. */
export function MoreOf({ view }: { view: Schemas["DocumentView"] }) {
  const download = useDownload(view);
  return (
    download && (
      <MenuButton icon="more" iconOnly entries={[download]}>
        More for this image
      </MenuButton>
    )
  );
}
