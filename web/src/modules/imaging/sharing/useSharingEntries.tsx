// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page Imaging offers of sharing, at one image and at several. Nothing of it where the server can't.
import { useAddress } from "../../../app/address";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import type { MenuEntries, MenuEntry } from "../../../ui/Menu";
import { fileKindOf, type ImageRow, keyOf } from "../answers";
import { shareOf, useSharing } from "./marks";
import { mayMake, mayShare } from "./Ready";
import { SharedList } from "./SharedList";
import { SharePanel } from "./SharePanel";

const isPicture = (row: ImageRow) => row.MountNum === undefined && fileKindOf(row) === "picture";
const canBeShared = (row: ImageRow) => row.MountNum !== undefined || isPicture(row);

export const SHARE = "Share with patient...";

/** Two single images that could show the same before and after. */
function whyNoPair(rows: readonly ImageRow[]): Blocked {
  const [one, other] = rows;
  if (rows.length !== 2 || !one || !other) return { why: "Choose two images for it." };
  if (!isPicture(one) || !isPicture(other)) return { why: "It takes two single images, and no mount or other file." };
  const isXray = (row: ImageRow) => row.ImgType === "Radiograph";
  return isXray(one) === isXray(other) ? {} : { why: "A photo and an X-ray don't go together." };
}

export function useSharingEntries(patNum: number, rows: readonly ImageRow[]) {
  const sharing = useSharing();
  const rights = useRights();
  const { open } = useSidePanel();
  const [, setAddress] = useAddress();
  const shared = sharing?.shares?.Shares ?? [];

  const shareEntry = (chosen: readonly ImageRow[]): MenuEntry => {
    const isShared = chosen.some((row) => shareOf(shared, row));
    return {
      text: SHARE,
      // Who may not share can still look at what is shared, and end it.
      ...(isShared ? {} : mayShare(rights, sharing?.shares)),
      ...(!chosen.every(canBeShared) && { why: "Only images, X-rays and mounts can be shared." }),
      onSelect: () =>
        void open(<SharePanel {...{ patNum }} rows={chosen} />, { name: `share ${chosen.map(keyOf).join(" ")}` }),
    };
  };
  return {
    /** At the end of what can be done with one, before Move to Patient and Delete. */
    withSharing: (entries: MenuEntries, row: ImageRow | undefined): MenuEntries => {
      if (!sharing || !row) return entries;
      const at = entries.lastIndexOf("line");
      return [...entries.slice(0, at), "line", shareEntry([row]), ...entries.slice(at)];
    },
    ofSeveral: (chosen: readonly ImageRow[]): MenuEntry[] =>
      sharing
        ? [
            {
              text: "Before and after",
              ...mayMake(rights),
              ...whyNoPair(chosen),
              onSelect: () =>
                setAddress({
                  compare: chosen.map((row) => row.DocNum).join(","),
                  document: undefined,
                  mount: undefined,
                }),
            },
            shareEntry(chosen),
          ]
        : [],
    /** Only where there is something to show. */
    list:
      shared.length > 0
        ? () => void open(<SharedList {...{ patNum, rows }} />, { name: `shared of ${patNum}` })
        : undefined,
  };
}
