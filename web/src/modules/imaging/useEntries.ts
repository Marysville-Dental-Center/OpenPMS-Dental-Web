// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with an image or a mount of the list: one menu for a right click in the list and in the strip, and at "..." above the image.
// After the Windows app's ImageSelector.xaml.cs (its right-click menu) and the buttons of ControlImages.cs.
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import type { Permission, Rights } from "../../app/rights";
import { useRights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import type { KeyBinding } from "../../ui/keys";
import type { MenuEntries, MenuEntry } from "../../ui/Menu";
import { fileKindOf, type ImageRow } from "./answers";
import { dayOf } from "./categories";
import { toDelete, toDeleteMount, toEdit, toEditMount, toMove, toSign } from "./changes/rights";
import { nameOfRow } from "./changes/whole";
import { useDownload } from "./Download";
import { drawnOnImage, drawnOnMount } from "./drawing/shownHere";
import { layersNow, leftOutOf } from "./drawing/useLayers";
import { useFindTasks } from "./FindTasks";
import { useInfo } from "./Info";
import type { Size } from "./layout";
import { editLayout } from "./layout-edit/wanted";
import { COPY, type Out, useOut, waitingFor } from "./out/useOut";
import { useSign } from "./Sign";
import { fitsInSlot } from "./useListDrag";
import type { WholeActs } from "./useWhole";

/** A mount shows large already, and another file has no page of its own. */
export const hasOwnPage = (row: ImageRow): boolean => row.MountNum === undefined && fileKindOf(row) === "picture";

/** As far as the list knows it, until the image or mount itself is read. */
export function byRow(missing: Rights["missing"], permission: Permission, row: ImageRow): Blocked {
  const first = missing(permission, { day: dayOf(row) || undefined });
  return blockedText(first) || !row.IsSigned ? first : missing("SignedImageEdit");
}

/** The keys of the entries that have one, as `useKeys` takes them; of Ctrl+C `useCopyKey` hears. One that can't be used says why. In a panel they mean nothing. */
export function useEntryKeys(entries: MenuEntries): KeyBinding[] {
  const tell = useTell();
  return entries.flatMap((entry) => {
    if (typeof entry !== "object" || !("onSelect" in entry) || !entry.keys || [COPY, "Enter"].includes(entry.keys))
      return [];
    const why = blockedText(entry);
    const run = () => {
      if (document.activeElement?.closest("[data-panel]")) return;
      if (why) tell({ kind: "warning", text: why });
      else entry.onSelect();
    };
    return [{ keys: entry.keys === "Del" ? "Delete" : entry.keys, does: entry.text, run }];
  });
}

/** Of several, or of the single image that is chosen. After ImageSelector.xaml.cs (its menu of several) and ControlImages.Regroup.cs. */
function groupEntry(missing: Rights["missing"], rows: readonly ImageRow[], acts: WholeActs): MenuEntry {
  const create = missing("ImageCreate");
  const why = rows.every(fitsInSlot)
    ? undefined
    : "Select one or more single images (not mounts) to group them into a mount.";
  const blocked: Blocked = why
    ? { why }
    : blockedText(create)
      ? create
      : (rows.map((row) => byRow(missing, "ImageEdit", row)).find(blockedText) ??
        (acts.isBusy ? { why: "One thing at a time." } : {}));
  return { text: "Group into Mount...", ...blocked, onSelect: () => acts.group(rows) };
}

/** Print, Export and Copy of an image by itself. */
export function outOfView(
  { entriesOf }: Out,
  view: Schemas["DocumentView"],
  mount?: Schemas["MountView"],
): MenuEntry[] {
  const { Document, Place, IsNoteFile } = view;
  if (IsNoteFile) return [];
  // Mostly the one that is open, so it goes out as it shows there.
  const drawn = (size: Size) => drawnOnImage(view, mount, size, layersNow());
  const leftOut = () => leftOutOf(mount ?? view);
  const entries = entriesOf({ is: "image", document: Document, mountNum: Place?.MountNum, drawn, leftOut });
  // What is drawn over its slot is the mount's. Nothing goes out as if there were nothing.
  const isWaiting = Place && Place.ItemOrder > 0 && !mount;
  return isWaiting ? entries.map((entry) => ({ ...entry, why: "Its mount isn't read yet." })) : entries;
}

/** What can be done with several at once. Which of them can't be deleted the question says, each by itself. */
export function useSeveralEntries(rows: readonly ImageRow[], acts: WholeActs): { group: MenuEntry; remove: MenuEntry } {
  const { missing } = useRights();
  const blocked = rows.map((row) => byRow(missing, "ImageDelete", row));
  const deleting = blocked.every(blockedText) ? (blocked[0] ?? {}) : acts.isBusy ? { why: "One thing at a time." } : {};
  return {
    group: groupEntry(missing, rows, acts),
    remove: {
      text: "Delete",
      icon: "delete",
      keys: "Del",
      isDanger: true,
      ...deleting,
      onSelect: () => acts.removeAll(rows),
    },
  };
}

/** Nothing for no row. What the page reads anyway is used; nothing is asked for here. */
export function useEntries({
  row,
  patNum,
  hasTeeth,
  acts,
  onOpen,
  onEnhance,
}: {
  row: ImageRow | undefined;
  patNum: number;
  hasTeeth: boolean;
  acts: WholeActs;
  onOpen: (row: ImageRow) => void;
  /** Large too, at the controls for brightness and filters. */
  onEnhance: (row: ImageRow) => void;
}): MenuEntries {
  const { missing } = useRights();
  const { DocNum = 0, MountNum = 0 } = row ?? {};
  const shown = { shown: { PatNums: [patNum] }, isOn: false };
  const mount = useApi("getMountView", { Path: { MountNum } }, shown).data?.data;
  const read = useApi("getDocumentView", { Path: { DocNum } }, shown).data?.data;
  const view = read?.Document.PatNum === patNum ? read : undefined;
  const download = useDownload(view);
  const openInfo = useInfo(patNum);
  const openSign = useSign(patNum);
  const findTasks = useFindTasks();
  const out = useOut(patNum);
  if (!row) return [];

  const isMount = row.MountNum !== undefined;
  const documents: Schemas["Document"][] = mount?.Documents.map(({ Document }) => Document) ?? [];
  const deleting =
    isMount && mount
      ? toDeleteMount(missing, mount.Mount, documents)
      : view
        ? toDelete(missing, view.Document)
        : byRow(missing, "ImageDelete", row);
  const unlessBusy = (one: Blocked): Blocked =>
    !blockedText(one) && acts.isBusy ? { why: "One thing at a time." } : one;
  const splitting: Blocked = !mount
    ? { why: "The mount isn't read yet." }
    : documents.length === 0
      ? { why: "The mount holds no image." }
      : (documents.map((one) => toEdit(missing, one)).find(blockedText) ?? {});
  const layout: MenuEntry = {
    text: "Edit Layout",
    ...(mount ? toEditMount(missing, mount.Mount, documents) : { why: "The mount isn't read yet." }),
    onSelect: () => editLayout({ mountNum: MountNum }),
  };
  const notRead: MenuEntry = { text: "Download", why: "The file isn't read yet.", onSelect: () => {} };
  const kind = fileKindOf(row);
  const leaving = isMount
    ? mount?.Mount.PatNum === patNum
      ? out.entriesOf({
          is: "mount",
          mount,
          drawn: () => drawnOnMount(mount, layersNow()),
          leftOut: () => leftOutOf(mount),
        })
      : waitingFor(row)
    : kind === "picture"
      ? view
        ? outOfView(out, view)
        : waitingFor(row)
      : kind === "pdf"
        ? [out.printPdf(DocNum, nameOfRow(row))]
        : [];
  return [
    ...(hasOwnPage(row)
      ? [
          { text: "Open large", keys: "Enter", onSelect: () => onOpen(row) },
          { text: "Enhance", keys: "A", onSelect: () => onEnhance(row) },
        ]
      : []),
    {
      text: "Info",
      keys: "Alt+Enter",
      onSelect: () => openInfo(isMount ? { mountNum: MountNum } : { docNum: DocNum }),
    },
    ...(!isMount && hasTeeth
      ? [{ text: "Teeth", keys: "T", onSelect: () => openInfo({ docNum: DocNum }, "teeth") }]
      : []),
    ...(!isMount
      ? [
          {
            text: "Note and Signature",
            ...(view
              ? toSign(missing, view.Document)
              : missing(row.IsSigned ? "SignedImageEdit" : "ImageSignatureCreate")),
            onSelect: () => void openSign(DocNum),
          },
        ]
      : []),
    ...(!isMount ? [{ text: "Find Tasks", onSelect: () => findTasks(DocNum, nameOfRow(row)) }] : []),
    ...(leaving.length > 0 ? (["line"] as const) : []),
    ...leaving,
    ...(download ? [download] : !isMount && !view && row.FileName ? [notRead] : []),
    "line",
    ...(isMount ? [layout, { text: "Split into Single Images", ...splitting, onSelect: () => acts.split(row) }] : []),
    ...(hasOwnPage(row) ? [groupEntry(missing, [row], acts)] : []),
    ...(isMount || hasOwnPage(row) ? (["line"] as const) : []),
    { text: "Move to Patient...", ...unlessBusy(toMove(missing, deleting)), onSelect: () => acts.move(row) },
    {
      text: "Delete",
      icon: "delete",
      keys: "Del",
      isDanger: true,
      ...unlessBusy(deleting),
      onSelect: () => acts.remove(row),
    },
  ];
}
