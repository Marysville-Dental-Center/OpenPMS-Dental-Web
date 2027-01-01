// SPDX-License-Identifier: AGPL-3.0-or-later
import { type CSSProperties, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { fromArgb } from "../../ui/colors";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { Failed } from "../../ui/States";
import { type MountAnswer, type MountedDocument, wordsOf } from "./answers";
import { type Place, partsOf, placeBeyond, placeInSlot, type Size } from "./layout";
import styles from "./MountLayout.module.css";
import { usePicture } from "./picture";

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
  loadPicture: (document: MountedDocument, signal: AbortSignal) => Promise<MountPicture | null>;
  /** "Teeth: 3, 4", in the practice's numbering. */
  teethWords: (stored: string) => string;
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

function Layout({ patNum, mount, chosen, onChoose, onOpen, loadPicture, teethWords }: MountLayoutProps) {
  const { places, texts, beside } = useMemo(() => partsOf(mount), [mount]);
  const { Width = 0, Height = 0, Description, ColorBack = 0, ColorFore = 0, ColorTextBack = 0 } = mount.Mount;
  const back = fromArgb(ColorBack) ?? "#000000";
  const common = { patNum, chosen, onChoose, onOpen, loadPicture, teethWords, mount };
  const choice = [...places, ...beside].find((place) => place.slot.MountItemNum === chosen);
  const full = places.filter((place) => place.hidden > 0).map((place) => `Slot ${place.slot.ItemOrder}`);
  return (
    <div className={`${styles.around} ${onPicture}`}>
      <div className={styles.stage}>
        <div
          className={styles.sheet}
          style={{ aspectRatio: `${Width} / ${Height}`, "--shape": Width / Height, background: back } as CSSProperties}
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
              {wordsOf(text)}
            </p>
          ))}
          {places.length > 0 && (
            <Places {...common} places={places} label={Description || "Mount"} className={styles.slots} />
          )}
        </div>
      </div>
      <p className={styles.note}>
        {[
          choice && nameOf(choice, beside.includes(choice), choice.document?.PatNum === patNum, teethWords),
          "These pictures are small: a double click opens one to read it",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {beside.length > 0 && (
        <section className={styles.beside} aria-label="Unmounted">
          <h3>Unmounted</h3>
          <Places {...common} places={beside} label="Unmounted images" className={styles.row} back={back} />
        </section>
      )}
      {full.length > 0 && (
        <p className={styles.note}>{full.join(", ")}: more than one image is filed here. Only the first shows.</p>
      )}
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

interface PlacesProps extends Omit<MountLayoutProps, "mount"> {
  mount: MountAnswer;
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
}: PlacesProps) {
  const list = useRef<HTMLDivElement>(null);
  const at = places.findIndex((place) => place.slot.MountItemNum === chosen);
  const isBeside = back !== undefined;
  const isOurs = (place: Place) => place.document?.PatNum === patNum;
  const open = (place: Place | undefined) => {
    if (place?.document?.DocNum && isOurs(place)) onOpen(place.document.DocNum);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const now = places[at];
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
    (list.current?.children[places.indexOf(to)] as HTMLElement | undefined)?.focus();
  };

  // The places stay where they are, so the chosen one is brought into view only in the row, which can be longer than the page is wide.
  useEffect(() => {
    if (isBeside && at >= 0) list.current?.children[at]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [isBeside, at]);

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      aria-orientation={isBeside ? "horizontal" : undefined}
      className={className}
      onKeyDown={onKeyDown}
    >
      {places.map((place, index) => {
        const { slot, document } = place;
        const isChosen = index === at;
        const size = isBeside ? BESIDE : { width: slot.Width ?? 0, height: slot.Height ?? 0 };
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are heard by the list
          <div
            key={slot.MountItemNum}
            role="option"
            aria-selected={isChosen}
            tabIndex={isChosen || (at < 0 && index === 0) ? 0 : -1}
            className={styles.slot}
            style={isBeside ? { background: back } : boxOf(slot, mount.Mount)}
            onClick={() => {
              if (!isChosen) onChoose(slot.MountItemNum ?? null);
            }}
            onDoubleClick={() => open(place)}
          >
            <span className="only-read">{nameOf(place, isBeside, isOurs(place), teethWords)}</span>
            {!document ? (
              <BigNumber size={size} order={slot.ItemOrder ?? 0} />
            ) : !isOurs(place) ? (
              <span className={styles.words} aria-hidden="true">
                Not this patient's image
              </span>
            ) : (
              <InSlot
                // An element of its own for each image, each look of it and each slot: see usePicture.
                key={`${document.DocNum} ${versionOf(mount, document)}`}
                size={size}
                // Beside the mount all of the image is to be seen, but the right way around.
                document={isBeside ? { ...document, CropW: 0, CropH: 0 } : document}
                loadPicture={loadPicture}
              />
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
}: {
  size: Size;
  document: MountedDocument;
  loadPicture: MountLayoutProps["loadPicture"];
}) {
  const place = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<Size | null>(null);
  const picture = usePicture(async (signal) => {
    const answer = await loadPicture(document, signal);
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
      {picture.is === "waiting" && <span className={styles.words}>Loading</span>}
      {(picture.is === "failed" || picture.is === "none") && <span className={styles.words}>Can't be shown</span>}
    </span>
  );
}
