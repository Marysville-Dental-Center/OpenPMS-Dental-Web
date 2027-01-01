// SPDX-License-Identifier: AGPL-3.0-or-later
// What the image analysis has found: the button Layers with its switches, how far the analysis is, and what a finding says at the pointer.
// After the Windows app (FrmPearlLayers; ControlImages.cs, pearl_DeleteDocumentAnnotations; ControlImageDisplay.cs, HitTestHover and
// panelMain_MouseMove).
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Schemas } from "../../../api/types";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { PillButton } from "../../../ui/image-viewer/Controls";
import type { Point } from "../../../ui/image-viewer/geometry";
import { onPicture } from "../../../ui/image-viewer/onPicture";
import { usePopover } from "../../../ui/popover";
import popover from "../../../ui/popover.module.css";
import { type Drawing, isInside, pointsOf } from "../changes/drawings";
import {
  isFound,
  isOn,
  kindsOf,
  type Layer,
  NON_PATHOLOGY,
  PATHOLOGY,
  switched,
  TOOTH_PART_COLORS,
  TOOTH_PARTS,
} from "../changes/layers";
import { inkOf } from "./ink";
import styles from "./Layers.module.css";
import type { ShownDrawing } from "./shownHere";
import { setLayers, useLayers } from "./useLayers";

type Status = Schemas["ImageAnalysisStatus"];
/** Of one that has its result there is nothing to say. */
const HOW_FAR: Partial<Record<Status, string>> = {
  Polling: "Polling...",
  Uploading: "Uploading...",
  TimedOut: "Timed out. Can be sent again.",
  ErrorUploading: "Upload failed. Can be sent again.",
  ErrorProcessing: "Processing failed. Can be sent again.",
  NoResults: "No results for this image.",
  Error: "The service has rejected this image.",
};

/** Below the picture. `status`: null when it was never sent. */
export function AnalysisWords({ status }: { status: Status | null | undefined }) {
  const { off } = useLayers();
  const words = status && off.length === 0 ? HOW_FAR[status] : undefined;
  return (
    words && (
      <p role="status" className={styles.status}>
        Image analysis: {words}
      </p>
    )
  );
}

export interface LayersProps {
  /** What is stored on the image or the mount. */
  drawings: readonly Drawing[];
  /** From which image "Delete annotations" takes them. Null: none is chosen. */
  of: { docNum: number; what: "document" | "mount item"; blocked: Blocked } | null;
  onDelete: (docNum: number) => Promise<unknown>;
}

/** Above the picture, as soon as there is something that it can show or hide. */
export function LayersButton(props: LayersProps) {
  const layers = useLayers();
  const [isOpen, setOpen] = useState(false);
  const place = useRef<HTMLSpanElement>(null);
  if (!isOpen && !props.drawings.some((one) => isFound(one, layers))) return null;
  const close = () => {
    setOpen(false);
    place.current?.querySelector("button")?.focus();
  };
  return (
    <span ref={place}>
      <PillButton opens={isOpen} onPress={() => setOpen(!isOpen)}>
        Layers
      </PillButton>
      {/* Not within the picture, whose colors it would take. */}
      {isOpen &&
        createPortal(<Panel {...props} at={place} onLeave={() => setOpen(false)} onClose={close} />, document.body)}
    </span>
  );
}

function Panel({
  drawings,
  of,
  onDelete,
  at,
  onLeave,
  onClose,
}: LayersProps & { at: RefObject<HTMLElement | null>; onLeave: () => void; onClose: () => void }) {
  const layers = useLayers();
  const ask = useAsk();
  const box = usePopover(at, onLeave);
  useEffect(() => box.current?.querySelector("input")?.focus(), [box]);
  const found = drawings.filter((one) => isFound(one, layers));
  const saying = layers.hasFindings
    ? found.filter((one) => hasWords(one) && !layers.hidden.has(one.Finding?.Layer ?? 0))
    : [];
  const switchOf = (layer: Layer) => {
    const count = found.filter((one) => layer.numbers.includes(one.Finding?.Layer ?? -1)).length;
    return (
      <li key={layer.name}>
        <CheckField
          label={count > 0 ? `${layer.name} (${count})` : layer.name}
          checked={isOn(layers, layer)}
          onChange={(isNow) => setLayers(switched(layers, layer, isNow))}
          readOnly={!layers.hasFindings}
        />
        {layer.color && <Swatch color={layer.color} />}
      </li>
    );
  };
  const remove = async () => {
    if (!of) return;
    onLeave();
    const isSure = await ask({
      title: "Delete annotations?",
      text: `Delete annotations for the currently selected ${of.what}? All that the image analysis has found on it goes, and it can't be taken back. What people drew stays.`,
      yes: "Delete",
      isDanger: true,
    });
    if (isSure) await onDelete(of.docNum);
  };
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label="Layers"
      className={`${popover.box} ${styles.layers}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
    >
      <CheckField
        label="Show annotations"
        checked={layers.hasFindings}
        onChange={(hasFindings) => setLayers({ hasFindings })}
      />
      <div className={styles.groups}>
        <Group name="Pathology">{PATHOLOGY.map(switchOf)}</Group>
        <Group name="Non-Pathology">{NON_PATHOLOGY.map(switchOf)}</Group>
        <Group name="Parts of the teeth">
          {switchOf(TOOTH_PARTS)}
          {TOOTH_PART_COLORS.map(({ name, color }) => (
            <li key={name} className={styles.part}>
              {name}
              <Swatch color={color} />
            </li>
          ))}
        </Group>
      </div>
      {saying.length > 0 && (
        <Group name="Found here">
          {saying.map((one) => (
            <li key={one.ImageDrawNum}>{`${kindsOf([one]).replace(/^1 /, "")}: ${one.Finding?.Details}`}</li>
          ))}
        </Group>
      )}
      <Button kind="danger" {...(of ? of.blocked : { why: "No image selected." })} onPress={() => void remove()}>
        Delete annotations...
      </Button>
    </div>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{name}</h2>
      <ul>{children}</ul>
    </section>
  );
}
const Swatch = ({ color }: { color: string }) => (
  <span className={styles.swatch} style={{ background: color }} aria-hidden="true" />
);

// ---- At the pointer -----------------------------------------------------------------------------------------------------------------------

/** What is measured says it itself. */
const hasWords = ({ DrawType, Finding }: Drawing): boolean =>
  (DrawType === "Polygon" || DrawType === "Line") && Boolean(Finding?.Details) && Finding?.Layer !== MEASURED;
const MEASURED = 11;

/** The first with something to say whose area is at this place. A line counts as the edge of one. */
export const findingAt = (shown: readonly ShownDrawing[], at: Point): Drawing | undefined =>
  shown.find(({ drawing, slot, matrix }) => {
    if (!hasWords(drawing)) return false;
    if (slot && (at.x < slot.x || at.y < slot.y || at.x > slot.x + slot.width || at.y > slot.y + slot.height))
      return false;
    const points = pointsOf(drawing);
    if (!matrix) return isInside(points, at);
    const [a, b, c, d, e, f] = matrix;
    return isInside(
      points.map(({ x, y }) => ({ x: a * x + c * y + e, y: b * x + d * y + f })),
      at,
    );
  })?.drawing;

/** A finding, and where the pointer is in the window. */
export type Pointed = { finding: Drawing; x: number; y: number } | null;

/** By itself, so that the picture isn't made anew with each movement. Who has no pointer reads it under Layers. */
export function FindingWords({ tell }: { tell: RefObject<((now: Pointed) => void) | null> }) {
  const [now, setNow] = useState<Pointed>(null);
  useEffect(() => {
    tell.current = setNow;
    return () => {
      tell.current = null;
    };
  }, [tell]);
  if (!now) return null;
  const argb = now.finding.ColorDraw ?? 0;
  const isDark = ((argb >> 16) & 255) * 2 + ((argb >> 8) & 255) * 7 + (argb & 255) < 500;
  return createPortal(
    <div
      className={`${onPicture} ${styles.words}`}
      aria-hidden="true"
      data-dark={isDark}
      style={{
        background: inkOf(argb).color,
        left: `min(${now.x + 15}px, 100vw - 19rem)`,
        top: `min(${now.y + 5}px, 100vh - 6rem)`,
      }}
    >
      {now.finding.Finding?.Details}
    </div>,
    document.body,
  );
}
