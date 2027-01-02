// SPDX-License-Identifier: AGPL-3.0-or-later
// The mount that is open, and what can be done with the images in its slots (docs/pages/mount.md): each change is saved by itself and can be
// taken back. After the Windows app (ControlImageDisplay.cs, UnmountedBar.xaml.cs).
import { useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Blocked, Button, blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { DrawButton, PillBar, PillButton, TurnButtons } from "../../ui/image-viewer/Controls";
import type { Point } from "../../ui/image-viewer/geometry";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { AidButtons } from "../../ui/image-viewer/PointerAids";
import { useKeys } from "../../ui/keys";
import { Menu, MenuButton, type MenuEntries, type MenuEntry } from "../../ui/Menu";
import { adjustBegun, isAdjustWanted } from "./adjustFirst";
import { fileKindOf, type ImageRow, type MountedDocument } from "./answers";
import { BrightnessOfSlot } from "./Brightness";
import { CLEAR, FIRST_COLOR } from "./changes/drawings";
import { adjust, flip, type Lie, lieOf, rotate } from "./changes/lie";
import * as mounts from "./changes/mounts";
import { toDelete, toEdit, toEditMount, toRetake } from "./changes/rights";
import { useChanges } from "./changes/useChanges";
import { readWhole } from "./changes/whole";
import { AnalysisWords, LayersButton } from "./drawing/Layers";
import { scaleOnMount } from "./drawing/scale";
import { drawnOnMount } from "./drawing/shownHere";
import { useDrawing } from "./drawing/useDrawing";
import { useHidden } from "./drawing/useHidden";
import { leftOutOf, useLayers } from "./drawing/useLayers";
import { useFindTasks } from "./FindTasks";
import { useInfo } from "./Info";
import { NotHere } from "./Item";
import { cropOf, type Place, partsOf, type Size } from "./layout";
import { editLayout } from "./layout-edit/wanted";
import styles from "./Mounted.module.css";
import { type Changing, MountLayout } from "./MountLayout";
import { useOriginal } from "./original";
import type { Item } from "./out/asShown";
import { useCopyKey } from "./out/copyKey";
import { useOut } from "./out/useOut";
import { PutInSlot } from "./PutInSlot";
import { loadSmaller } from "./pictures";
import { Query } from "./Query";
import { SizeRotation } from "./SizeRotation";
import { type InMount, useSharingEntries } from "./sharing/useSharingEntries";
import { isPhotoMount } from "./taking/slots";
import { teethWords } from "./teeth";
import { useAids } from "./useAids";
import type { Target } from "./useDragging";
import { byRow, useEntryKeys } from "./useEntries";
import type { Receiver } from "./useListDrag";

interface ChosenMountProps {
  patNum: number;
  mountNum: number;
  toothNumbers: number;
  onOpen: (docNum: number) => void;
  /** Large too, at the controls for brightness and filters. */
  onEnhance: (docNum: number) => void;
  /** Where its menu stands. */
  head: HTMLElement | null;
  /** What can be done with the mount as a whole (`useEntries`). */
  entries: MenuEntries;
  hasTeeth: boolean;
  /** Gets what the mount does with an image that comes from the list. */
  receiver: RefObject<Receiver | null>;
  /** Somebody drags one, or files from outside, and where that is now. */
  incoming: { over: Target | undefined; isFiles?: boolean } | null;
  /** Several are chosen in the list: the keys are for all of them, and not for the chosen slot. */
  isIdle?: boolean;
}

/** With a `key` for each mount. */
export function ChosenMount(props: ChosenMountProps) {
  const { patNum, mountNum } = props;
  return (
    <Query name="getMountView" inputs={{ Path: { MountNum: mountNum } }} patNum={patNum}>
      {(mount) =>
        mount.Mount.PatNum !== patNum || mount.Mount.MountNum !== mountNum ? (
          <NotHere />
        ) : (
          <OpenMount mount={mount} {...props} />
        )
      }
    </Query>
  );
}

type Documents = Schemas["Document"][];
/** On the longer side, in pixels: a slot that fills the view. */
const LARGE = 2048;

function OpenMount({
  mount: stored,
  patNum,
  mountNum,
  toothNumbers,
  onOpen,
  onEnhance,
  head,
  entries,
  hasTeeth,
  receiver,
  incoming,
  isIdle = false,
}: ChosenMountProps & { mount: Schemas["MountView"] }) {
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const changes = useChanges({ patNum, mountNum });
  const box = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [isOne, setOne] = useState(false);
  const [isAdjusting, setAdjusting] = useState(
    () => isAdjustWanted(mountNum) && !blockedText(toEditMount(missing, stored.Mount, [])),
  );
  useEffect(adjustBegun, []);
  const [isSizing, setSizing] = useState(false);
  /** Of the next drawing. At first it is the mount's. */
  const [colors, setColors] = useState<{ color?: number; ground?: number }>({});
  const [menu, setMenu] = useState<{ place: Place; at: Point; isMoving: boolean } | null>(null);
  /** Why the button that somebody has just pressed can't be used. */
  const [said, say] = useState<{ why: string; of: number | null } | null>(null);
  /** The last move. Not told in a notice: that would lie over the unmounted images, where the next one may go. */
  const [done, setDone] = useState<{ words: string; docNum: number; to: number | null } | null>(null);
  const sizing = useRef<HTMLFormElement>(null);
  /** How many pixels each image has, as it was taken: its picture says it. */
  const [sizes, setSizes] = useState<ReadonlyMap<number, Size>>(new Map());

  const { tried, adjustBy, adjusted } = useAdjust(stored, sizes, changes.lie);
  const mount = useMemo(() => withLie(stored, tried), [stored, tried]);
  const { places, beside } = useMemo(() => partsOf(mount), [mount]);
  const masks = useHidden();
  const layers = useLayers();
  const drawings = useMemo(() => drawnOnMount(stored, layers), [stored, layers]);
  const choice = [...places, ...beside].find(({ slot }) => slot.MountItemNum === chosen);
  const inSlot = choice && places.includes(choice) ? choice : undefined;
  const image = choice?.document?.PatNum === patNum ? choice.document : undefined;
  const size = image && sizes.get(image.DocNum ?? 0);

  const mayMove = (documents: Documents) => blockedText(toEditMount(missing, mount.Mount, documents));
  const documentOf = (docNum: number) => mounts.imageIn(mount, docNum)?.Document;
  const whyNot = (docNum: number) => {
    const document = documentOf(docNum);
    if (isAdjusting && !sizes.has(docNum)) return "The image isn't here yet.";
    return mayMove(document ? [document] : []);
  };

  /** Chooses a place, and the keyboard goes along. */
  const goTo = (slot: number | null) => {
    flushSync(() => setChosen(slot));
    const option = box.current?.querySelector<HTMLElement>("[role=option][tabindex='0']");
    option?.focus({ preventScroll: true });
  };

  // ---- Moving --------------------------------------------------------------------------------------------------------------------------

  const gestureOf = (docNum: number, to: number | null): mounts.Gesture =>
    to === null ? { does: "unmount", docNum } : { does: "move", docNum, slot: to };
  const willDo: Changing["willDo"] = (docNum, to) => {
    const words = mounts.willDo(mount, gestureOf(docNum, to));
    if (words === null) return null;
    const there = to === null ? undefined : mounts.imageAt(mount, to)?.Document;
    const why = mayMove([documentOf(docNum), there].filter((one) => one !== undefined));
    return { words: why ?? words, isBlocked: why !== undefined };
  };
  const moveTo = async (docNum: number, to: number | null) => {
    const will = willDo(docNum, to);
    if (!will) return;
    if (will.isBlocked) return tell({ kind: "warning", text: will.words });
    const gesture = gestureOf(docNum, to);
    const from = documentOf(docNum)?.MountItemNum ?? null;
    const words = mounts.wasDone(mount, gesture);
    if (!(await changes.move(gesture))) return;
    setDone({ words, docNum, to });
    goTo(to ?? from);
  };

  // ---- From the list ------------------------------------------------------------------------------------------------------------------

  const openInfo = useInfo(patNum);
  const findTasks = useFindTasks();
  const { open: openPanel } = useSidePanel();
  const willPut: Receiver["willDo"] = (row, to) => {
    if (to !== null && !places.some(({ slot }) => slot.MountItemNum === to)) return null;
    const there = to === null ? undefined : mounts.imageAt(mount, to)?.Document;
    // By the day of each image, and not by that of the mount.
    const why = blockedText(byRow(missing, "ImageEdit", row)) ?? (there && blockedText(toEdit(missing, there)));
    const words = `To ${mounts.placeWords(mount, to)}${there ? "; the image there goes to the unmounted images" : ""}`;
    return { words: why ?? words, isBlocked: why !== undefined };
  };
  const put: Receiver["put"] = async (row, to) => {
    const will = willPut(row, to);
    if (!will) return;
    if (will.isBlocked) return tell({ kind: "warning", text: will.words });
    setDone(null);
    const docNum = row.DocNum ?? 0;
    const whole = await readWhole(row).catch((error: unknown) => {
      const { title, text } = troubleOf(error);
      tell({ kind: "danger", text: `Nothing was moved. ${title}. ${text}`.trim() });
      return null;
    });
    if (whole?.is !== "image") return;
    if (whole.view.Document.PatNum !== patNum || whole.view.Place)
      return tell({ kind: "warning", text: "It was moved elsewhere meanwhile. Nothing was done." });
    if (!(await changes.drop(whole.view, to))) return;
    const where = mounts.placeWords(mount, to);
    const isTaken = to !== null && mounts.imageAt(mount, to) !== undefined;
    const words = `Moved from the list to ${where}.${isTaken ? " The image that was there is unmounted" : ""}`;
    setDone({ words, docNum, to });
    goTo(to);
  };
  const free: Receiver["free"] = (from = inSlot?.slot.MountItemNum ?? null) => {
    const slots = mounts.freeSlots(mount, from);
    return {
      mountNum,
      name: mount.Mount.Description || "Mount",
      category: mount.Mount.DocCategory ?? 0,
      slots,
      isChosen: from !== null && slots[0]?.mountItemNum === from,
    };
  };
  useImperativeHandle(receiver, () => ({
    willDo: willPut,
    put: (row, to) => void put(row, to),
    free,
    choose: goTo,
  }));
  const choosePut = (slot: number) => {
    const isTaken = mounts.imageAt(mount, slot) !== undefined;
    const onPut = (row: ImageRow) => receiver.current?.put(row, slot);
    void openPanel(
      <PutInSlot patNum={patNum} place={mounts.placeWords(mount, slot)} isTaken={isTaken} onPut={onPut} />,
      { name: `put into ${mountNum} ${slot}` },
    );
  };

  // ---- Out of the mount ----------------------------------------------------------------------------------------------------------------

  const nameOf = ({ Description }: MountedDocument) => (Description ? `"${Description}"` : "This image");
  const takeOut = async (document: MountedDocument) => {
    const yes = "Save as Single Image";
    const isIn = places.some(({ slot }) => slot.MountItemNum === document.MountItemNum);
    const text = `${nameOf(document)} will stand in the list by itself. ${isIn ? "The mount keeps an empty slot. " : ""}This can't be taken back here.`;
    if (!(await ask({ title: "Save this image as a single image?", text, yes }))) return;
    if (!(await changes.takeOut(document.DocNum ?? 0))) return;
    tell({ kind: "done", text: "Saved as a single image. It stands in the list." });
    goTo(isIn ? (document.MountItemNum ?? null) : null);
  };
  const remove = async (document: MountedDocument) => {
    const hasPair = Boolean(mounts.imageIn(stored, document.DocNum ?? 0)?.Pair);
    const at = places.find(({ slot }) => slot.MountItemNum === document.MountItemNum)?.slot;
    const text = `${nameOf(document)} and its file will be gone for good.${hasPair ? " The other image of its pair goes with it." : ""}${at ? ` Slot ${at.ItemOrder} stays, and is empty then.` : ""}`;
    const title = at ? "Delete this image from within the mount?" : "Permanently delete this image?";
    if (!(await ask({ title, text, yes: "Delete", isDanger: true }))) return;
    if ((await changes.remove(document.DocNum ?? 0)) === null) return;
    tell({ kind: "done", text: "Deleted" });
    goTo(at?.MountItemNum ?? null);
  };

  // ---- The chosen one ------------------------------------------------------------------------------------------------------------------

  const whyNoImage = !choice
    ? "Choose an image in the mount first."
    : !choice.document
      ? "This slot is empty."
      : !image
        ? "This isn't this patient's image."
        : !inSlot
          ? "This image is in no slot of its mount."
          : !size
            ? "The image isn't here yet."
            : undefined;
  const mayLie = image ? toEdit(missing, image) : {};
  const turn = (how: "Flip" | "RotateLeft" | "RotateRight" | "Rotate180") => {
    if (!image?.DocNum || !size) return;
    say(null);
    const words = { Flip: "Flip", RotateLeft: "-90", RotateRight: "+90", Rotate180: "180" }[how];
    void changes.lie(image.DocNum, (from) => (how === "Flip" ? flip(from) : rotate(from, how, true)), words, size);
  };
  const beginAdjust = () => {
    draw.onClose();
    say(null);
    setDone(null);
    flushSync(() => setAdjusting(true));
    goTo(chosen);
  };
  const endAdjust = () => {
    adjusted();
    setAdjusting(false);
  };
  const toSize = () => {
    flushSync(() => setSizing(true));
    sizing.current?.querySelector("input")?.focus();
  };
  const fitOne = () => {
    say(null);
    setOne(!isOne);
    // So that the arrow keys go to the next slot.
    if (!isOne) goTo(chosen);
  };
  const onAsk = (why: string) => say({ why, of: chosen });
  const aids = useAids();
  const sheet = { width: mount.Mount.Width ?? 0, height: mount.Mount.Height ?? 0 };
  const {
    draw,
    drawn,
    words: drawnWords,
    hidden,
    onPoint,
    atPointer,
  } = useDrawing({
    stored: stored.Drawings,
    shown: drawings,
    size: sheet,
    on: { MountNum: mountNum },
    scale: scaleOnMount(stored.Drawings),
    colors: {
      color: mount.Mount.ColorFore || FIRST_COLOR,
      ground: mount.Mount.ColorTextBack || CLEAR,
      ...colors,
    },
    onColors: (change) => setColors((old) => ({ ...old, ...change })),
    // The day of the mount counts, and a signed image in it, as the drawing lies over all of them.
    blocked: toEditMount(
      missing,
      mount.Mount,
      mount.Documents.map(({ Document }) => Document),
    ),
    save: changes.draw,
    layersButton: (
      <LayersButton
        drawings={stored.Drawings}
        of={image?.DocNum ? { docNum: image.DocNum, what: "mount item", blocked: toEdit(missing, image) } : null}
        onDelete={changes.deleteFindings}
      />
    ),
  });
  useKeys(isAdjusting ? [{ keys: "Esc", does: "End Adjust", run: endAdjust }] : []);

  const router = useRouter();
  const { original, toggle: toggleOriginal } = useOriginal(chosen, LARGE);
  const out = useOut(patNum);
  const sharing = useSharingEntries(patNum, []);
  /** Those in the slots that are this patient's pictures: what lies beside a mount is never for the patient. */
  const inSlots: readonly (InMount & { slot: number })[] = places.flatMap(({ slot, document }) =>
    document?.PatNum === patNum && fileKindOf(document) === "picture"
      ? [{ document, place: `Slot ${slot.ItemOrder}`, slot: slot.MountItemNum ?? 0 }]
      : [],
  );
  const entriesOf = ({ slot, document }: Place): MenuEntries => {
    const isIn = (slot.ItemOrder ?? 0) > 0;
    const one = { text: "Fit 1", isChecked: isOne, onSelect: fitOne };
    const putting = {
      text: document ? "Put another image here..." : "Put an image here...",
      onSelect: () => choosePut(slot.MountItemNum ?? 0),
    };
    if (!document?.DocNum) return isIn ? [putting, one] : [];
    if (document.PatNum !== patNum) return isIn ? [one] : [];
    const { DocNum } = document;
    // One beside the mount is shown by itself when it is opened, and leaves the program so too.
    const item: Item = isIn
      ? { is: "slot", document, slot, mount }
      : { is: "image", document, mountNum: mount.Mount.MountNum };
    const leaving = [
      "line",
      ...out.entriesOf({ ...item, drawn: () => drawings, leftOut: () => leftOutOf(stored) }),
    ] as const;
    const moving: Blocked = toEditMount(missing, mount.Mount, [document]);
    const retaking = toRetake(missing, mount.Mount, document);
    const open = { text: "Open", keys: "Enter", onSelect: () => onOpen(DocNum) };
    const enhance = { text: "Enhance", keys: "A", onSelect: () => onEnhance(DocNum) };
    const info: MenuEntry[] = [
      { text: "Info", keys: "Alt+Enter", onSelect: () => openInfo({ docNum: DocNum }) },
      ...(hasTeeth ? [{ text: "Teeth", keys: "T", onSelect: () => openInfo({ docNum: DocNum }, "teeth") }] : []),
      { text: "Find Tasks", onSelect: () => findTasks(DocNum, nameOf(document)) },
    ];
    const deleting: MenuEntry = {
      text: "Delete",
      icon: "delete",
      keys: "Del",
      isDanger: true,
      ...toDelete(missing, document),
      onSelect: () => void remove(document),
    };
    const toSlot = {
      text: "Move to slot...",
      ...moving,
      onSelect: () => menu && setMenu({ ...menu, isMoving: true }),
    };
    const single = {
      text: "Save as Single Image",
      ...toEdit(missing, document),
      onSelect: () => void takeOut(document),
    };
    if (!isIn) {
      const free = mounts.firstFree(mount);
      const why = free === null ? 'No slot is free. "Move to slot..." puts it in place of another.' : undefined;
      return [
        open,
        enhance,
        ...info,
        ...leaving,
        "line",
        {
          text: free === null ? "Remount" : `Remount into ${mounts.placeWords(mount, free)}`,
          ...(blockedText(moving) ? moving : { why }),
          onSelect: () => void moveTo(DocNum, free),
        },
        toSlot,
        single,
        "line",
        deleting,
      ];
    }
    const own = inSlots.find((each) => each.slot === slot.MountItemNum);
    const there = mounts.imageIn(stored, DocNum);
    const asTaken: MenuEntry = {
      text: "Original",
      keys: "O",
      isChecked: original?.docNum === DocNum,
      onSelect: () => there && toggleOriginal(there, `Slot ${slot.ItemOrder}`),
    };
    return [
      open,
      enhance,
      asTaken,
      ...info,
      ...leaving,
      ...(own
        ? sharing.ofSlot(
            own,
            inSlots.filter((each) => each !== own),
          )
        : []),
      "line",
      toSlot,
      putting,
      { text: "Adjust", ...moving, isChecked: isAdjusting, onSelect: isAdjusting ? endAdjust : beginAdjust },
      one,
      { text: "Size/Rotation", why: sizes.has(DocNum) ? undefined : "The image isn't here yet.", onSelect: toSize },
      { text: "Unmount", ...moving, onSelect: () => void moveTo(DocNum, null) },
      {
        text: "Retake X-ray...",
        ...(isPhotoMount(mount) ? { why: "This is a mount for photos. Retake a photo with the camera." } : retaking),
        onSelect: () =>
          router.history.push(`/patients/${patNum}/capture?mount=${mount.Mount.MountNum}&slot=${slot.MountItemNum}`),
      },
      single,
      "line",
      deleting,
    ];
  };
  const slotsFor = ({ DocNum = 0 }: MountedDocument): MenuEntries =>
    places.flatMap(({ slot }) => {
      const will = willDo(DocNum, slot.MountItemNum ?? 0);
      if (!will) return [];
      const teeth = slot.ToothNumbers && teethWords(slot.ToothNumbers, toothNumbers);
      const isTaken = mounts.imageAt(mount, slot.MountItemNum ?? 0) !== undefined;
      return {
        text: [`Slot ${slot.ItemOrder}`, teeth, isTaken ? "" : "empty"].filter(Boolean).join(", "),
        why: will.isBlocked ? will.words : undefined,
        onSelect: () => void moveTo(DocNum, slot.MountItemNum ?? 0),
      };
    });

  // Of the chosen image, as in the Windows app. Without one they are those of the whole mount (ItemHead).
  const ofChosen = choice && image && !isIdle ? entriesOf(choice) : [];
  // Who has chosen a slot means the image in it, and not all the others.
  const isOnNothing = choice !== undefined && !image && !isIdle && mount.Documents.length > 0;
  const nothingToDelete: MenuEntry = {
    text: "Delete",
    keys: "Del",
    why: `${choice?.document ? "This isn't this patient's image" : "This slot is empty"}, so nothing was deleted. For the whole mount press Delete in the menu above it.`,
    onSelect: () => {},
  };
  useKeys(useEntryKeys(isOnNothing ? [nothingToDelete] : ofChosen));
  useCopyKey(ofChosen);
  const { canUndo, canRedo } = changes;
  const fit = (
    <PillButton
      pressed={isOne}
      why={inSlot || isOne ? undefined : "Choose a slot of the mount first."}
      onPress={fitOne}
      onAsk={onAsk}
    >
      Fit 1
    </PillButton>
  );

  const chosenImage = image && mounts.imageIn(mount, image.DocNum ?? 0);

  return (
    <div className={styles.item}>
      {head &&
        createPortal(
          <>
            <Button icon="undo" iconOnly onPress={changes.undo} why={canUndo ? undefined : "Nothing to take back."}>
              Undo
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Redo",
                  keys: "Ctrl+Y",
                  onSelect: changes.redo,
                  why: canRedo ? undefined : "Nothing was taken back.",
                },
                "line",
                ...entries,
              ]}
            >
              More for this mount
            </MenuButton>
          </>,
          head,
        )}
      <div className={styles.parts}>
        <div ref={box} className={`${styles.mount} ${onPicture}`}>
          {draw.isOpen ? (
            draw.bar(fit, said && said.of === chosen ? said.why : undefined)
          ) : (
            <PillBar words={said && said.of === chosen ? said.why : undefined}>
              <PillButton pressed={!isAdjusting} onPress={endAdjust}>
                Pan
              </PillButton>
              <PillButton pressed={isAdjusting} why={mayMove([])} onPress={beginAdjust} onAsk={onAsk}>
                Adjust
              </PillButton>
              {fit}
              <hr />
              <TurnButtons onTurn={turn} why={whyNoImage ?? blockedText(mayLie)} onAsk={onAsk} />
              {chosenImage && (
                <BrightnessOfSlot key={chosenImage.Document.DocNum} shown={chosenImage} changes={changes} />
              )}
              <hr />
              <MoreOfSlot
                why={choice ? undefined : "Choose a slot of the mount first."}
                onAsk={onAsk}
                onMenu={(at) => choice && setMenu({ place: choice, at, isMoving: false })}
              />
              <hr />
              <DrawButton draw={draw} onOpen={() => isAdjusting && endAdjust()} />
              <hr />
              <AidButtons aids={aids} />
            </PillBar>
          )}
          <div className={styles.layout} aria-busy={changes.isSaving}>
            <MountLayout
              patNum={patNum}
              mount={mount}
              chosen={chosen}
              onChoose={(slot) => {
                setChosen(slot);
                setDone(null);
              }}
              original={original}
              // Until another place is chosen, or the image isn't there any more: taken back, or moved by a colleague.
              done={
                original
                  ? original.words
                  : done && mounts.placesOf(mount, [done.docNum]).get(done.docNum) === done.to
                    ? done.words
                    : ""
              }
              onOpen={onOpen}
              loadPicture={async (document, signal, isLarge) => {
                const docNum = document.DocNum ?? 0;
                const asking = { signal, background: true };
                const picture = await loadSmaller(docNum, asking, isLarge ? { longest: LARGE } : {});
                const { width, height } = picture;
                setSizes((old) => (old.has(docNum) ? old : new Map(old).set(docNum, { width, height })));
                return picture;
              }}
              teethWords={(numbers) => teethWords(numbers, toothNumbers)}
              isOne={isOne}
              onLeaveOne={() => setOne(false)}
              aids={aids}
              hidden={masks}
              incoming={incoming}
              drawn={drawn}
              hand={draw.hand}
              onPoint={isAdjusting ? undefined : onPoint}
              onText={(slot) => {
                const why = mayMove(mount.Documents.map(({ Document }) => Document));
                if (why) tell({ kind: "warning", text: why });
                else editLayout({ mountNum, slot });
              }}
              changing={{
                isAdjusting,
                whyNot,
                willDo,
                onBlocked: (why) => tell({ kind: "warning", text: why }),
                onDrop: (docNum, to) => void moveTo(docNum, to),
                onAdjust: (docNum, by) => {
                  setChosen(documentOf(docNum)?.MountItemNum ?? null);
                  adjustBy(docNum, by);
                },
                onAdjusted: adjusted,
                onMenu: (place, at) => setMenu({ place, at, isMoving: false }),
              }}
            />
            <p className="only-read">{drawnWords}</p>
          </div>
          {hidden}
          <AnalysisWords status={chosenImage?.Analysis?.Status} />
          {atPointer}
        </div>
        {isSizing && inSlot && image && size && (
          <div className={styles.side}>
            <SizeRotation
              key={image.DocNum}
              document={image}
              image={size}
              slot={{ width: inSlot.slot.Width ?? 0, height: inSlot.slot.Height ?? 0 }}
              enhancing={{ lie: changes.lie, blocked: mayLie }}
              onClose={() => setSizing(false)}
              box={sizing}
            />
          </div>
        )}
      </div>
      {menu && (
        <Menu
          key={String(menu.isMoving)}
          label={menu.isMoving ? "Move to slot" : "What to do with it"}
          head={menu.isMoving ? movingTo(menu.place) : titleOf(menu.place)}
          entries={menu.isMoving && menu.place.document ? slotsFor(menu.place.document) : entriesOf(menu.place)}
          at={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

const titleOf = ({ slot, document }: Place) =>
  (slot.ItemOrder ?? 0) > 0 ? `Slot ${slot.ItemOrder}` : document?.Description || "Unmounted image";

const movingTo = (place: Place) =>
  (place.slot.ItemOrder ?? 0) > 0
    ? `${titleOf(place)} to another slot: two images change places`
    : `${titleOf(place)} into a slot: an image that is there is unmounted`;

/** The menu of the chosen slot, for a finger, which has no right button. */
function MoreOfSlot({
  onMenu,
  ...blocked
}: {
  why: string | undefined;
  onAsk: (why: string) => void;
  onMenu: (at: Point) => void;
}) {
  const place = useRef<HTMLSpanElement>(null);
  return (
    <span ref={place} className={styles.more}>
      <PillButton
        name="More for the chosen slot"
        {...blocked}
        onPress={() => {
          const at = place.current?.getBoundingClientRect();
          onMenu({ x: at?.left ?? 0, y: at?.bottom ?? 0 });
        }}
      >
        …
      </PillButton>
    </span>
  );
}

// ---- Adjust ----------------------------------------------------------------------------------------------------------------------------

type Tried = { docNum: number; lie: Lie } | null;
const withLie = (mount: Schemas["MountView"], tried: Tried): Schemas["MountView"] =>
  tried
    ? {
        ...mount,
        Documents: mount.Documents.map((one) =>
          one.Document.DocNum === tried.docNum
            ? { ...one, Document: { ...one.Document, ...tried.lie, IsCropOld: false } }
            : one,
        ),
      }
    : mount;

/** An image moves in its slot while somebody drags it or holds an arrow key. Then it is saved, once, and shows there until the answer came. */
function useAdjust(
  mount: Schemas["MountView"],
  sizes: ReadonlyMap<number, Size>,
  save: ReturnType<typeof useChanges>["lie"],
) {
  const [tried, setTried] = useState<Tried>(null);
  const now = useRef<{ docNum: number; from: Lie; by: Point; slot: Size; size: Size } | null>(null);
  /** Counts the saves, so that the answer to an older one doesn't take a newer place away. */
  const count = useRef(0);

  const adjusted = () => {
    const one = now.current;
    now.current = null;
    if (!one) return;
    count.current += 1;
    const own = count.current;
    void save(one.docNum, (from) => adjust(from, one.by, one.slot, one.size), "Adjust", one.size).then(() => {
      if (count.current === own && !now.current) setTried(null);
    });
  };
  const adjustBy = (docNum: number, by: Point) => {
    if (now.current && now.current.docNum !== docNum) adjusted();
    if (!now.current) {
      const document = mounts.imageIn(mount, docNum)?.Document;
      const slot = mount.Items.find((item) => item.MountItemNum === document?.MountItemNum);
      const size = sizes.get(docNum);
      if (!document || !slot || !size) return;
      const crop = cropOf(document, size);
      const old = crop && { CropX: crop.x, CropY: crop.y, CropW: crop.width, CropH: crop.height };
      const from = tried?.docNum === docNum ? tried.lie : { ...lieOf(document), ...old };
      now.current = {
        docNum,
        from,
        by: { x: 0, y: 0 },
        slot: { width: slot.Width ?? 0, height: slot.Height ?? 0 },
        size,
      };
    }
    const one = now.current;
    one.by = { x: one.by.x + by.x, y: one.by.y + by.y };
    const made = adjust(one.from, one.by, one.slot, one.size);
    if ("to" in made) setTried({ docNum, lie: made.to });
  };
  return { tried, adjustBy, adjusted };
}
