// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { fromArgb } from "../../ui/colors";
import { type AidsInUse, paintOf } from "../../ui/image-viewer/aids";
import { ZoomPill } from "../../ui/image-viewer/Controls";
import { type Point, ZOOM_STEP } from "../../ui/image-viewer/geometry";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { ARROWS, watchSize } from "../../ui/image-viewer/onScreen";
import { Aids } from "../../ui/image-viewer/PointerAids";
import { type Hand, useHand } from "../../ui/image-viewer/useHand";
import type { OnPoint } from "../../ui/image-viewer/useStage";
import { Failed } from "../../ui/States";
import type { MountAnswer, MountedDocument } from "./answers";
import { hasFilters } from "./changes/look";
import { type Hidden, shownSlotText } from "./drawing/masks";
import { type Place, partsOf, placeBeyond, placeInSlot, type Size } from "./layout";
import styles from "./MountLayout.module.css";
import { menuPlace } from "./menuPlace";
import { usePicture } from "./picture";
import { SharedMark } from "./sharing/marks";
import { type Drag, type Dragging, dropAt, type Target, useDragging } from "./useDragging";
import { useSheetZoom } from "./useSheetZoom";

/**
 * The picture of one image as the mount needs it: the whole image as it was taken, with its brightness, contrast and filters, but not turned,
 * flipped or cropped, as the mount does that. It may be smaller than the image; `width` and `height` are those of the image itself, in whose
 * pixels its crop is measured.
 */
export type MountPicture = Size & { file: Blob };

export interface MountLayoutProps {
  /** Whose images are shown. A mount or an image of anybody else isn't drawn. */
  patNum: number;
  mount: MountAnswer;
  /** The `MountItemNum` of the chosen slot, or of the one of an image beside the mount. */
  chosen: number | null;
  onChoose: (slot: number | null) => void;
  /** Double click or Enter on an image. */
  onOpen: (docNum: number) => void;
  /** `isLarge`: it fills the view. */
  loadPicture: (document: MountedDocument, signal: AbortSignal, isLarge?: boolean) => Promise<MountPicture | null>;
  /** "Teeth: 3, 4", in the practice's numbering. */
  teethWords: (stored: string) => string;
  /** Only the chosen slot shows, as large as there is room. */
  isOne?: boolean;
  /** Somebody makes it larger or smaller while one slot shows alone. */
  onLeaveOne?: () => void;
  /** The magnifying glass and the spotlight. */
  aids?: AidsInUse;
  /** This image as it was taken, in place of its picture. Without `picture` the one that is there shows. */
  original?: { docNum: number; picture: MountPicture | null; isHere: boolean } | null;
  /** What was just done. */
  done?: string;
  /** Somebody drags an image of the list, and where it is now: `useListDrag`. Files from outside go only into slots. */
  incoming?: { over: Target | undefined; isFiles?: boolean } | null;
  /** What can be done with the images. Without it they are only looked at. */
  changing?: Changing;
  /** What is drawn on the mount, as SVG in its pixels. `zoom`: so many points of the screen are one of them. */
  drawn?: ((zoom: number) => ReactNode) | undefined;
  /** What the person may not see in the texts. */
  hidden: Hidden;
  /** A tool that draws on the mount. As long as there is one, the slots aren't used. */
  hand?: Hand | undefined;
  /** Where the pointer is on the mount while it does nothing. */
  onPoint?: OnPoint | undefined;
  /** Double click on a text, by its `MountItemNum`. */
  onText?: ((slot: number) => void) | undefined;
}

export interface Changing extends Dragging {
  /** What happens to an image that is dropped there, or why it can't be dropped. Null: nothing. */
  willDo: (docNum: number, to: Target) => { words: string; isBlocked: boolean } | null;
  /** Right click, or the menu key. */
  onMenu: (place: Place, at: Point) => void;
}

/** A mount with its slots, its texts, and beside it the images that are in none of its slots. */
export function MountLayout(props: MountLayoutProps) {
  const { Mount } = props.mount;
  if (Mount.PatNum !== props.patNum) {
    return (
      <Failed title="This mount isn't this patient's">
        <p>It isn't shown here. Open it from its own patient's images.</p>
      </Failed>
    );
  }
  return <Layout key={`${props.patNum} ${Mount.MountNum}`} {...props} />;
}

/** So long the pointer rests on a slot before its picture comes larger. */
const REST = 250;

/** With the magnifying glass the small pictures of a mount show too little. Those that it was over come larger, one after the other. */
function useCloser(isOn: boolean) {
  const [slots, setSlots] = useState<readonly number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef<number | null>(null);
  const add = (slot: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSlots((old) => (old.includes(slot) ? old : [...old, slot])), REST);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it is turned on or off
  useEffect(() => {
    if (!isOn) setSlots([]);
    else if (last.current !== null) add(last.current);
    return () => clearTimeout(timer.current);
  }, [isOn]);
  const onPointer = (slot: number) => {
    last.current = slot;
    if (isOn) add(slot);
  };
  return { slots, onPointer };
}

/** Longest side of the small pictures, in points (pictures.ts). */
const SMALL = 640;

/** So much of the view a slot takes when it shows alone (ControlImageDisplay.cs, ToolBarZoomOne_Click). */
const ONE = 0.95;

function Layout({
  patNum,
  mount,
  chosen,
  onChoose,
  onOpen,
  loadPicture,
  teethWords,
  isOne = false,
  onLeaveOne = () => {},
  aids,
  original = null,
  done = "",
  incoming = null,
  changing,
  drawn,
  hidden,
  hand,
  onPoint,
  onText,
}: MountLayoutProps) {
  const around = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const close = useCloser(aids !== undefined && aids.magnifier > 0);
  const { drag, eventsOf, isClick } = useDragging(around, changing);
  const { places, texts, beside } = useMemo(() => partsOf(mount), [mount]);
  const { Width = 0, Height = 0, Description, ColorBack = 0, ColorFore = 0, ColorTextBack = 0 } = mount.Mount;
  const back = fromArgb(ColorBack) ?? "#000000";
  const common = {
    patNum,
    chosen,
    onChoose,
    onOpen,
    loadPicture,
    teethWords,
    mount,
    changing,
    drag,
    over: incoming?.over,
    eventsOf,
    isClick,
    onZoom: (factor: number) => zooming.forPill.zoomBy(factor),
  };
  const choice = [...places, ...beside].find((place) => place.slot.MountItemNum === chosen);
  const one = isOne && choice && places.includes(choice) ? choice.slot : null;
  const zooming = useSheetZoom({
    view,
    sheet,
    size: { width: Width, height: Height },
    alone: one && ((room) => timesAlone(one, { width: Width, height: Height }, room)),
    onLeaveOne,
    isBusy: hand !== undefined,
    isAdjusting: changing?.isAdjusting === true,
    isClick,
  });
  // Made larger, the small pictures show too little. Only those near the view are asked for.
  const closer = zooming.isLarger
    ? places
        .filter(({ slot }) => zooming.onScreen(Math.max(slot.Width ?? 0, slot.Height ?? 0)) > SMALL)
        .map(({ slot }) => slot.MountItemNum ?? 0)
    : close.slots;
  const isFromSlot = drag !== null && places.some((place) => place.document?.DocNum === drag.docNum);
  const isOverOut = isFromSlot ? drag.over === null : incoming?.over === null;
  const full = places.filter((place) => place.hidden > 0).map((place) => `Slot ${place.slot.ItemOrder}`);
  return (
    <div ref={around} className={`${styles.around} ${onPicture}`}>
      <div ref={stage} className={styles.stage}>
        <div
          ref={view}
          className={styles.view}
          data-one={one !== null}
          data-larger={zooming.isLarger}
          data-pan={zooming.canPan}
          {...zooming.events}
        >
          {/* biome-ignore lint/a11y/noStaticElementInteractions: with the keys one comes to a text by Edit Layout in the mount's menu */}
          <div
            ref={sheet}
            className={styles.sheet}
            onPointerMove={(event) => {
              if (!onPoint || hand || drag || event.buttons !== 0) return;
              const { clientX, clientY } = event;
              const box = event.currentTarget.getBoundingClientRect();
              const x = ((clientX - box.left) * Width) / (box.width || Width);
              const y = ((clientY - box.top) * Height) / (box.height || Height);
              onPoint({ x, y, clientX, clientY });
            }}
            // The texts lie below the slots, which hear the pointer: so by the place.
            onDoubleClick={(event) => {
              if (!onText || hand || (event.target as Element).closest("[role=option]")) return;
              const box = event.currentTarget.getBoundingClientRect();
              const x = ((event.clientX - box.left) * Width) / (box.width || Width);
              const y = ((event.clientY - box.top) * Height) / (box.height || Height);
              const text = texts.findLast(
                ({ Xpos = 0, Ypos = 0, Width: wide = 0, Height: high = 0 }) =>
                  x >= Xpos && y >= Ypos && x < Xpos + wide && y < Ypos + high,
              );
              if (text?.MountItemNum) onText(text.MountItemNum);
            }}
            onPointerDown={() => onPoint?.(null)}
            onPointerLeave={() => onPoint?.(null)}
            style={
              {
                aspectRatio: `${Width} / ${Height}`,
                "--shape": Width / Height,
                "--zoom": zooming.zoom,
                background: back,
                ...(one && aloneOf(one, mount.Mount)),
              } as CSSProperties
            }
          >
            {texts.map((text) => (
              <p
                key={text.MountItemNum}
                className={styles.text}
                style={{
                  ...boxOf(text, mount.Mount),
                  color: fromArgb(ColorFore) ?? "#ffffff",
                  background: isClear(ColorTextBack) ? "transparent" : fromArgb(ColorTextBack),
                  // Points of 96 to the inch, measured in the mount's pixels and not in those of the screen.
                  fontSize: inSheet(((text.FontSize ?? 0) * 96) / 72, Width),
                }}
              >
                {shownSlotText(text, hidden)}
              </p>
            ))}
            {places.length > 0 && (
              <Places
                {...common}
                places={places}
                label={Description || "Mount"}
                className={styles.slots}
                large={one?.MountItemNum == null ? closer : [...closer, one.MountItemNum]}
                onPointer={close.onPointer}
                original={original}
                canDrag={!zooming.canPan}
                isLarger={zooming.isLarger}
              />
            )}
            {(drawn || hand) && (
              <OnSheet size={{ width: Width, height: Height }} hand={hand} label={Description || "Mount"}>
                {drawn ?? (() => null)}
              </OnSheet>
            )}
          </div>
        </div>
        {aids && (
          <Aids
            host={stage}
            aids={aids}
            paint={(...given) =>
              stage.current && paintOf(stage.current, devicePixelRatio, allOf(stage.current))(...given)
            }
          />
        )}
      </div>
      <div className={styles.foot}>
        <p className={styles.note}>
          {choice && `${nameOf(choice, beside.includes(choice), choice.document?.PatNum === patNum, teethWords)} · `}
          {/* Always there, so that what comes into it is read out. */}
          <strong role="status">{done}</strong>
          {!done &&
            (changing?.isAdjusting
              ? "Adjust: drag a picture within its slot, or move the chosen one with the arrow keys. Esc ends it"
              : zooming.canPan
                ? "Drag to move the mount. To move an image to another slot, press Fit first, or use its menu"
                : "These pictures are small: a double click opens one to read it")}
        </p>
        <ZoomPill zoom={zooming.forPill} />
      </div>
      {beside.length > 0 && (
        <section className={styles.beside} aria-label="Unmounted" data-over={isOverOut} {...dropAt(null)}>
          <h3>Unmounted</h3>
          <Places {...common} places={beside} label="Unmounted images" className={styles.row} back={back} />
          {changing && (
            <p className={styles.about}>
              Images of this mount that are in no slot. Drag one onto a slot, or use its menu.
            </p>
          )}
        </section>
      )}
      {beside.length === 0 && (isFromSlot || (incoming && !incoming.isFiles)) && (
        <p className={styles.out} data-over={isOverOut} {...dropAt(null)}>
          {isFromSlot
            ? "Unmounted: drop it here to take it out of its slot"
            : "Unmounted: drop it here to have it in this mount and in no slot"}
        </p>
      )}
      {full.length > 0 && (
        <p className={styles.note}>{full.join(", ")}: more than one image is filed here. Only the first shows.</p>
      )}
      {drag && <Ghost drag={drag} words={drag.over === undefined ? null : changing?.willDo(drag.docNum, drag.over)} />}
    </div>
  );
}

/** Over the whole mount, in its pixels. With a tool it gets the pointer and the keys in place of the slots. */
function OnSheet({
  size,
  hand,
  label,
  children,
}: {
  size: Size;
  hand: Hand | undefined;
  label: string;
  children: (zoom: number) => ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [said, say] = useState("");
  const { width, height } = size;
  useEffect(
    () => (sheet.current ? watchSize(sheet.current, (now) => setZoom(now.width / now.ratio / width || 1)) : undefined),
    [width],
  );
  const held = useHand(hand, size, zoom, sheet);
  const fingers = useRef(new Set<number>());
  const pointIn = (event: PointerEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * width) / (box.width || width),
      y: ((event.clientY - box.top) * height) / (box.height || height),
    };
  };
  const { cross } = held;
  const arm = 12 / zoom;
  const lines = cross && `M${cross.x - arm} ${cross.y}h${2 * arm}M${cross.x} ${cross.y - arm}v${2 * arm}`;
  const events = hand && {
    role: "application",
    tabIndex: 0,
    "aria-label": `Draw on ${label}`,
    "aria-roledescription": "Mount",
    onPointerDown: (event: PointerEvent) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      fingers.current.add(event.pointerId);
      if (fingers.current.size > 1) held.cancel();
      else if (event.button === 0) held.down(event, pointIn(event));
    },
    onPointerMove: (event: PointerEvent) => held.move(event, pointIn(event)),
    onPointerUp: (event: PointerEvent) => {
      fingers.current.delete(event.pointerId);
      held.up(event, pointIn(event));
    },
    onPointerCancel: (event: PointerEvent) => {
      fingers.current.delete(event.pointerId);
      held.up(event, pointIn(event));
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const words = held.key(event, { x: width / 2, y: height / 2 }, ({ x, y }) => ({ x: x / zoom, y: y / zoom }));
      if (words === null) return;
      say(words);
      event.preventDefault();
      event.stopPropagation();
    },
    // "Save image as" would put the picture on this computer's disk, and nobody would know.
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  };
  return (
    <div ref={sheet} className={styles.drawn} data-hand={hand !== undefined} {...events}>
      <svg className={styles.fill} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {children(zoom)}
        {lines && <path className={styles.crossEdge} d={lines} />}
        {lines && <path className={styles.cross} d={lines} />}
      </svg>
      {hand && (
        <p role="status" className="only-read">
          {said}
        </p>
      )}
    </div>
  );
}

/** What goes along with the pointer, and what will happen where it is now. */
function Ghost({
  drag: { at, picture, size },
  words,
}: {
  drag: Drag;
  words: ReturnType<Changing["willDo"]> | undefined;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picture) box.current?.replaceChildren(picture);
  }, [picture]);
  const scale = Math.min(1, 140 / Math.max(size.width, size.height, 1));
  return (
    <div className={styles.ghost} style={{ left: at.x, top: at.y }}>
      <div
        ref={box}
        className={styles.carried}
        style={{ width: size.width * scale, height: size.height * scale }}
        aria-hidden="true"
      />
      {words && <span data-blocked={words.isBlocked}>{words.words}</span>}
    </div>
  );
}

const isClear = (argb: number) => argb >>> 24 === 0;
/** A length of the mount as a part of the sheet's width, however large the sheet is on the screen. */
const inSheet = (length: number, width: number) => `${(100 * length) / width}cqw`;

function boxOf(
  { Xpos = 0, Ypos = 0, Width = 0, Height = 0 }: Place["slot"],
  mount: MountAnswer["Mount"],
): CSSProperties {
  const ofWidth = (length: number) => `${(100 * length) / (mount.Width ?? 1)}%`;
  const ofHeight = (length: number) => `${(100 * length) / (mount.Height ?? 1)}%`;
  return { left: ofWidth(Xpos), top: ofHeight(Ypos), width: ofWidth(Width), height: ofHeight(Height) };
}

/** Nothing that lies beyond the view shows in the magnifying glass. */
const allOf = ({ clientWidth, clientHeight }: Element) => ({
  x: 0,
  y: 0,
  width: clientWidth * devicePixelRatio,
  height: clientHeight * devicePixelRatio,
});

/** So many times as large as the mount fits is it in `aloneOf`. */
function timesAlone({ Width = 0, Height = 0 }: Place["slot"], mount: Size, view: Size): number {
  const fit = Math.min(view.width / mount.width, view.height / mount.height);
  return (ONE * Math.min(view.width / Width, view.height / Height)) / fit || 1;
}

/** The sheet so large and so placed that one slot fills the view; all in parts of the view, so that nothing is measured. */
function aloneOf({ Xpos = 0, Ypos = 0, Width = 0, Height = 0 }: Place["slot"], mount: MountAnswer["Mount"]) {
  const [width, height] = [mount.Width ?? 1, mount.Height ?? 1];
  const middle = [(Xpos + Width / 2) / width, (Ypos + Height / 2) / height].map((part) => `${-100 * part}%`);
  return {
    "--alone": `calc(${ONE} * min(${(100 * width) / Width}cqw, ${(100 * width) / Height}cqh))`,
    transform: `translate(${middle.join(", ")})`,
  };
}

interface PlacesProps
  extends Omit<
      MountLayoutProps,
      | "mount"
      | "changing"
      | "isOne"
      | "onLeaveOne"
      | "aids"
      | "done"
      | "incoming"
      | "drawn"
      | "hidden"
      | "hand"
      | "onPoint"
    >,
    Omit<ReturnType<typeof useDragging>, "drag"> {
  mount: MountAnswer;
  changing: Changing | undefined;
  drag: Drag | null;
  /** Where an image of the list is now. */
  over: Target | undefined;
  /** The slots that show larger than the mount needs them: the one that shows alone, and those below the magnifying glass. */
  large?: readonly number[];
  /** Else a drag moves the whole mount. */
  canDrag?: boolean;
  /** Not all of the mount is to be seen. */
  isLarger?: boolean;
  /** The keys + and -: the mount so many times as large. */
  onZoom: (factor: number) => void;
  /** The pointer came onto a slot. */
  onPointer?: (slot: number) => void;
  places: readonly Place[];
  label: string;
  className: string | undefined;
  /** Given for images beside the mount, each of which stands on a ground of its own. */
  back?: string;
}

/** Slots from which one chooses. Left and Right go by their numbers, Up and Down by where they are. */
function Places({
  patNum,
  mount,
  places,
  label,
  className,
  back,
  chosen,
  onChoose,
  onOpen,
  loadPicture,
  teethWords,
  large = [],
  original = null,
  canDrag = true,
  isLarger = false,
  onPointer,
  changing,
  drag,
  over,
  eventsOf,
  isClick,
  onZoom,
}: PlacesProps) {
  const list = useRef<HTMLDivElement>(null);
  const at = places.findIndex((place) => place.slot.MountItemNum === chosen);
  const isBeside = back !== undefined;
  const isOurs = (place: Place) => place.document?.PatNum === patNum;
  const open = (place: Place | undefined) => {
    if (place?.document?.DocNum && isOurs(place)) onOpen(place.document.DocNum);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    // On many keyboards "+" is Shift with another key.
    const factor = event.key === "+" || event.key === "=" ? ZOOM_STEP : event.key === "-" ? 1 / ZOOM_STEP : null;
    if (factor !== null) {
      event.preventDefault();
      return onZoom(factor);
    }
    if (event.shiftKey) return;
    const now = places[at];
    const arrow = ARROWS[event.key];
    if (arrow && changing?.isAdjusting && !isBeside && now?.document?.DocNum && isOurs(now)) {
      event.preventDefault();
      const why = changing.whyNot(now.document.DocNum);
      if (why !== undefined) return changing.onBlocked(why);
      // By a fiftieth of the slot, which is some pixels on the screen, however large the mount is.
      const by = Math.max(1, Math.round((now.slot.Width ?? 0) / 50));
      changing.onAdjust(now.document.DocNum, { x: arrow.x * by, y: arrow.y * by });
      return;
    }
    let to: Place | undefined;
    if (event.key === "ArrowRight") to = places[at + 1];
    else if (event.key === "ArrowLeft") to = places[Math.max(at - 1, 0)];
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (isBeside) return;
      to = now ? placeBeyond(places, now, event.key === "ArrowDown" ? "down" : "up") : places[0];
    } else if (event.key === "Home") to = places[0];
    else if (event.key === "End") to = places.at(-1);
    else if (event.key === "Enter" && now) open(now);
    else return;
    event.preventDefault();
    if (!to) return;
    if (to !== now) onChoose(to.slot.MountItemNum ?? null);
    (list.current?.children[places.indexOf(to)] as HTMLElement | undefined)?.focus({
      preventScroll: !isBeside && !isLarger,
    });
  };
  /** Once for a key that was held. */
  const onKeyUp = (event: KeyboardEvent) => {
    if (ARROWS[event.key]) changing?.onAdjusted();
  };
  const openMenu = (place: Place, event: MouseEvent<HTMLElement>) => {
    // "Save image as" would put the picture on this computer's disk, and nobody would know.
    event.preventDefault();
    if (!changing) return;
    if (place.slot.MountItemNum !== chosen) onChoose(place.slot.MountItemNum ?? null);
    changing.onMenu(place, menuPlace(event, event.currentTarget));
  };

  // The places stay where they are, so the chosen one is brought into view only in the row, which can be longer than the page is wide.
  useEffect(() => {
    if (isBeside && at >= 0) list.current?.children[at]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [isBeside, at]);

  const isAdjusted = ({ document }: Place) =>
    hasFilters(mount.Documents.find(({ Document }) => document && Document.DocNum === document.DocNum)?.Adjustments);

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      aria-orientation={isBeside ? "horizontal" : undefined}
      className={className}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => changing?.onAdjusted()}
    >
      {places.map((place, index) => {
        const { slot, document } = place;
        const docNum = document?.DocNum && isOurs(place) ? document.DocNum : null;
        const isChosen = index === at;
        const size = isBeside ? BESIDE : { width: slot.Width ?? 0, height: slot.Height ?? 0 };
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are heard by the list
          <div
            key={slot.MountItemNum}
            role="option"
            aria-selected={isChosen}
            tabIndex={isChosen || (at < 0 && index === 0) ? 0 : -1}
            className={isBeside ? styles.unmounted : styles.slot}
            style={isBeside ? undefined : boxOf(slot, mount.Mount)}
            data-over={
              !isBeside && (drag === null ? over : drag.docNum === docNum ? undefined : drag.over) === slot.MountItemNum
            }
            data-carried={drag !== null && drag.docNum === docNum}
            data-hand={
              changing && docNum && canDrag ? (changing.isAdjusting && !isBeside ? "adjust" : "move") : undefined
            }
            {...(isBeside ? {} : dropAt(slot.MountItemNum ?? null))}
            {...(docNum && changing && canDrag && eventsOf(docNum, isBeside ? null : (slot.Width ?? 0)))}
            onClick={() => {
              if (isClick.current && !isChosen) onChoose(slot.MountItemNum ?? null);
              isClick.current = true;
            }}
            onDoubleClick={() => open(place)}
            onPointerEnter={() => onPointer?.(slot.MountItemNum ?? 0)}
            onContextMenu={(event) => openMenu(place, event)}
          >
            <span className="only-read">
              {nameOf(place, isBeside, isOurs(place), teethWords)}
              {isOurs(place) && isAdjusted(place) && ", adjusted"}
            </span>
            <span className={styles.frame} style={isBeside ? { background: back } : undefined}>
              {!document ? (
                <BigNumber size={size} order={slot.ItemOrder ?? 0} />
              ) : !isOurs(place) ? (
                <span className={styles.words} aria-hidden="true">
                  Not this patient's image
                </span>
              ) : (
                [false, ...(!isBeside && large.includes(slot.MountItemNum ?? 0) ? [true] : [])].map((isLarge) => (
                  <InSlot
                    // An element of its own for each image, each look of it and each slot: see usePicture.
                    key={`${document.DocNum} ${versionOf(mount, document)} ${isLarge}`}
                    size={size}
                    // Beside the mount all of the image is to be seen, but the right way around.
                    document={isBeside ? { ...document, CropW: 0, CropH: 0 } : document}
                    loadPicture={loadPicture}
                    isLarge={isLarge}
                  />
                ))
              )}
              {original?.picture && original.docNum === docNum && document && (
                <InSlot size={size} document={document} loadPicture={async () => original.picture} isLarge />
              )}
              {document && !isBeside && (
                <span className={styles.order} aria-hidden="true">
                  {slot.ItemOrder}
                </span>
              )}
              {docNum !== null && !isBeside && (
                <span className={styles.shared}>
                  <SharedMark row={{ DocNum: docNum }} />
                </span>
              )}
              {/* ControlImageDisplay.cs, DrawAdjustedTags. On the screen only, not on paper or in a file */}
              {!isBeside &&
                isOurs(place) &&
                (isAdjusted(place) || (original?.isHere && original.docNum === docNum)) && (
                  <span className={styles.adjusted} aria-hidden="true">
                    {original?.isHere && original.docNum === docNum ? "Original" : "Adjusted"}
                  </span>
                )}
            </span>
            {isBeside && (
              <span className={styles.name} aria-hidden="true">
                {isOurs(place) ? document?.Description || "Unmounted image" : ""}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Of an image beside the mount; its old slot says nothing any more. */
const BESIDE: Size = { width: 84, height: 56 };

/** Changes when the image looks different. Its filters are a row of their own, of which the image's `ETag` knows nothing. */
function versionOf(mount: MountAnswer, document: MountedDocument): string {
  const shown = mount.Documents.find((one) => one.Document.DocNum === document.DocNum);
  return `${shown?.ETag} ${JSON.stringify(shown?.Adjustments)}`;
}

function nameOf(
  { slot, document, hidden, guide }: Place,
  isBeside: boolean,
  isOurs: boolean,
  teethWords: MountLayoutProps["teethWords"],
): string {
  const teeth = document?.ToothNumbers || slot.ToothNumbers;
  const parts = [
    isBeside ? document?.Description || "Unmounted image" : `Slot ${slot.ItemOrder}`,
    !document ? "empty" : isOurs ? "" : "not this patient's image",
    guide,
    document && !isBeside && isOurs ? document.Description : "",
    teeth && (isOurs || !document) ? teethWords(teeth) : "",
    hidden > 0 ? `${hidden} more here` : "",
  ];
  return parts.filter(Boolean).join(", ");
}

/** Of an empty slot, as large as in the Windows app (ControlImageDisplay.cs, DrawMountOneBigNumber). */
function BigNumber({ size, order }: { size: Size; order: number }) {
  if (order < 1) return null;
  const points = (Math.min(size.width, size.height) / 15) * (96 / 72);
  return (
    <svg className={styles.fill} viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
      <text
        x={size.width / 2}
        y={size.height / 2}
        fontSize={(points * 96) / 72}
        textAnchor="middle"
        dominantBaseline="central"
        className={styles.number}
      >
        {order}
      </text>
    </svg>
  );
}

function InSlot({
  size,
  document,
  loadPicture,
  isLarge,
}: {
  size: Size;
  document: MountedDocument;
  loadPicture: MountLayoutProps["loadPicture"];
  /** It comes over the small one, which shows meanwhile and says what is wrong. */
  isLarge: boolean;
}) {
  const place = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<Size | null>(null);
  const picture = usePicture(async (signal) => {
    const answer = await loadPicture(document, signal, isLarge);
    if (answer && !signal.aborted) setImage({ width: answer.width, height: answer.height });
    return answer && answer.width > 0 && answer.height > 0 ? answer.file : null;
  }, place);
  return (
    <span ref={place} className={styles.fill}>
      {picture.is === "here" && image && (
        <svg className={styles.fill} viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
          <image
            href={picture.address}
            width={image.width}
            height={image.height}
            preserveAspectRatio="none"
            transform={`matrix(${placeInSlot(size, image, document).join(" ")})`}
          />
        </svg>
      )}
      {!isLarge && picture.is === "waiting" && <span className={styles.words}>Loading</span>}
      {!isLarge && (picture.is === "failed" || picture.is === "none") && (
        <span className={styles.words}>Can't be shown</span>
      )}
    </span>
  );
}
