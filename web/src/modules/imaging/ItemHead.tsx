// SPDX-License-Identifier: AGPL-3.0-or-later
// Above the strip and the image: what is chosen, and what can be done with it.
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { useKeys } from "../../ui/keys";
import { MenuButton, type MenuEntries, type MenuEntry } from "../../ui/Menu";
import { fileKindOf, type ImageRow, kindOf } from "./answers";
import { dayOf } from "./categories";
import { toSign } from "./changes/rights";
import { useDownload } from "./Download";
import { useMountOf } from "./drawing/useMountOf";
import { useInfo } from "./Info";
import styles from "./Item.module.css";
import { useCopyKey } from "./out/copyKey";
import { useOut } from "./out/useOut";
import { useSign } from "./Sign";
import { SHARE } from "./sharing/useSharingEntries";
import { teethWords } from "./teeth";
import { hasOwnPage, outOfView, useEntryKeys } from "./useEntries";

export function ItemHead({
  row,
  patNum,
  toothNumbers,
  entries,
  onOpen,
  actions,
}: {
  row: ImageRow;
  patNum: number;
  /** The practice's numbering. */
  toothNumbers: number;
  /** `useEntries`. Those of a mount stand in its own menu, below what was done in it. */
  entries: MenuEntries;
  onOpen: (row: ImageRow) => void;
  /** Gets the place where the item below puts buttons of its own. */
  actions: (place: HTMLElement | null) => void;
}) {
  const { DocNum = 0, MountNum = 0 } = row;
  const shown = { shown: { PatNums: [patNum] }, isOn: false };
  // What the page below reads anyway. Nothing is asked for here.
  const mount = useApi("getMountView", { Path: { MountNum } }, shown).data?.data;
  const view = useApi("getDocumentView", { Path: { DocNum } }, shown).data?.data;
  const openInfo = useInfo(patNum);
  // Before the mount below: the keys of its chosen slot go first.
  useKeys(useEntryKeys(entries));
  useCopyKey(entries);
  const share = entries.find((one): one is MenuEntry => typeof one === "object" && "text" in one && one.text === SHARE);
  const providers = useLists("Providers").lists?.Providers;
  const provNum = mount?.Mount.ProvNum ?? view?.Document.ProvNum;
  const about = [
    shortDate(dayOf(row)),
    teethWords(view?.Document.ToothNumbers, toothNumbers),
    provNum ? providers?.find((one) => one.ProvNum === provNum)?.Abbr : "",
    mount && countWords(mount),
    mount?.Mount.Note,
  ];
  return (
    <header className={styles.head}>
      <h2>{row.Description || kindOf(row)}</h2>
      <p className={styles.about}>{about.filter(Boolean).join(" · ")}</p>
      <div className={styles.actions}>
        {hasOwnPage(row) && <Button onPress={() => onOpen(row)}>Open large</Button>}
        <Button onPress={() => openInfo(row.MountNum === undefined ? { docNum: DocNum } : { mountNum: MountNum })}>
          Info
        </Button>
        {share && (
          <Button {...share} onPress={share.onSelect}>
            {SHARE}
          </Button>
        )}
        <span ref={actions} className={styles.own} />
        {row.MountNum === undefined && (
          <MenuButton icon="more" iconOnly entries={entries}>
            More for this image
          </MenuButton>
        )}
      </div>
    </header>
  );
}

const countWords = ({ Documents }: Schemas["MountView"]) =>
  Documents.length === 1 ? "1 image" : `${Documents.length} images`;

/** What can be done with an image that has a page of its own: in its menu "..." and by a right click on it. */
export function useMoreOf({
  view,
  patNum,
  hasTeeth,
  first,
}: {
  view: Schemas["DocumentView"];
  patNum: number;
  hasTeeth: boolean;
  first: readonly MenuEntry[];
}): MenuEntries {
  const download = useDownload(view);
  const openInfo = useInfo(patNum);
  const out = useOut(patNum);
  const openSign = useSign(patNum);
  const { missing } = useRights();
  const { mount } = useMountOf(view);
  const { DocNum: docNum = 0 } = view.Document;
  const own: MenuEntry[] = [
    { text: "Info", keys: "Alt+Enter", onSelect: () => openInfo({ docNum }) },
    ...(hasTeeth ? [{ text: "Teeth", keys: "T", onSelect: () => openInfo({ docNum }, "teeth") }] : []),
    { text: "Note and Signature", ...toSign(missing, view.Document), onSelect: () => void openSign(docNum) },
  ];
  useKeys(useEntryKeys(own));
  const kind = fileKindOf(view.Document);
  const leaving =
    kind === "picture"
      ? outOfView(out, view, mount)
      : kind === "pdf"
        ? [out.printPdf(docNum, view.Document.Description || "PDF")]
        : [];
  useCopyKey(leaving);
  return [
    ...first,
    ...(first.length > 0 ? (["line"] as const) : []),
    ...own,
    "line",
    ...leaving,
    ...(download ? [download] : []),
  ];
}
