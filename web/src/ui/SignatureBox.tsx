// SPDX-License-Identifier: AGPL-3.0-or-later
// A box to sign in with a finger, a pen or the mouse. It gives the strokes, and whoever uses it keeps them until they are saved: in the
// memory of the page and nowhere else.
import { type PointerEvent, type ReactNode, useId, useRef, useState } from "react";
import { Button } from "./Button";
import styles from "./SignatureBox.module.css";

/** x and y of each point, in a box of `signatureSize`. */
export type Stroke = readonly (readonly [x: number, y: number])[];

/** The box in which the points are counted, however large it is on the screen. */
export const signatureSize = { width: 362, height: 79 } as const;

/** As the API takes a signature, wherever one can sign: the strokes and the size of their box. */
export const signatureOf = (strokes: readonly Stroke[]) => ({
  Strokes: strokes.map((stroke) => stroke.map(([x, y]) => [x, y])),
  BoxWidth: signatureSize.width,
  BoxHeight: signatureSize.height,
});

const line = (stroke: Stroke): string => {
  const [first, ...others] = stroke;
  if (!first) return "";
  // A dot is a line to itself.
  const rest = others.length > 0 ? others : [first];
  return `M${first.join(" ")}${rest.map((point) => `L${point.join(" ")}`).join("")}`;
};

const within = (value: number, most: number) => Math.round(Math.max(0, Math.min(value, most)) * 10) / 10;

export interface SignatureBoxProps {
  /** Who signs here: "Please Sign Here". */
  label: string;
  strokes: readonly Stroke[];
  onChange: (strokes: readonly Stroke[]) => void;
  /** What the box says while nothing is drawn: "Signed on 12/31/2026". */
  about?: string | undefined;
  /** Something is signed that isn't drawn here: a stored signature, or one by a button. **Clear** then says so to whoever uses the box. */
  onClear?: (() => void) | undefined;
  /** Why nobody can sign here now. */
  why?: string | undefined;
  /** Beside **Clear**: "Change User". */
  actions?: ReactNode;
}

export function SignatureBox({ label, strokes, onChange, about, onClear, why, actions }: SignatureBoxProps) {
  const id = useId();
  const box = useRef<SVGSVGElement>(null);
  // One finger signs. The palm that lies on the screen beside it doesn't.
  const pen = useRef<{ pointer: number; points: (readonly [number, number])[] } | null>(null);
  const [drawing, setDrawing] = useState<Stroke>([]);

  const pointAt = ({ clientX, clientY }: { clientX: number; clientY: number }): readonly [number, number] => {
    const place = box.current?.getBoundingClientRect();
    const { width, height } = signatureSize;
    if (!place?.width || !place.height) return [within(clientX, width), within(clientY, height)];
    return [
      within(((clientX - place.left) * width) / place.width, width),
      within(((clientY - place.top) * height) / place.height, height),
    ];
  };
  const begin = (event: PointerEvent) => {
    if (why || pen.current || event.button !== 0) return;
    event.preventDefault();
    // It goes on when the pen leaves the box for a moment.
    box.current?.setPointerCapture?.(event.pointerId);
    pen.current = { pointer: event.pointerId, points: [pointAt(event)] };
    setDrawing([...pen.current.points]);
  };
  const go = (event: PointerEvent) => {
    const now = pen.current;
    if (now?.pointer !== event.pointerId) return;
    // A fast pen has several points for one drawing of the screen.
    const all = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const one of all.length > 0 ? all : [event]) {
      const next = pointAt(one);
      const last = now.points.at(-1);
      if (last?.[0] !== next[0] || last[1] !== next[1]) now.points.push(next);
    }
    setDrawing([...now.points]);
  };
  const end = (event: PointerEvent, isKept: boolean) => {
    const now = pen.current;
    if (now?.pointer !== event.pointerId) return;
    pen.current = null;
    setDrawing([]);
    if (isKept) onChange([...strokes, now.points]);
  };

  const all = drawing.length > 0 ? [...strokes, drawing] : strokes;
  const isDrawn = all.length > 0;
  const said = why ?? (isDrawn ? "Signed here, not saved yet" : (about ?? "Nothing is signed"));
  return (
    <div className={styles.whole}>
      <div className={styles.head}>
        <strong>{label}</strong>
        <span className={styles.actions}>
          {actions}
          <Button
            why={why ?? (strokes.length > 0 || onClear ? undefined : "Nothing is signed.")}
            onPress={() => {
              if (strokes.length > 0) onChange([]);
              onClear?.();
            }}
          >
            Clear
          </Button>
        </span>
      </div>
      <div className={`${styles.box} ${why ? styles.off : ""}`}>
        <svg
          ref={box}
          viewBox={`0 0 ${signatureSize.width} ${signatureSize.height}`}
          role="img"
          aria-label={label}
          aria-describedby={id}
          onPointerDown={begin}
          onPointerMove={go}
          onPointerUp={(event) => end(event, true)}
          onPointerCancel={(event) => end(event, false)}
          // A pen that rests is no right click here.
          onContextMenu={(event) => event.preventDefault()}
        >
          <line x1="12" x2="350" y1="62" y2="62" className={styles.base} />
          {all.map((stroke, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: strokes are only added at the end, or all taken away
            <path key={at} d={line(stroke)} className={styles.stroke} />
          ))}
        </svg>
        <p id={id} className={isDrawn && !why ? "only-read" : styles.said} role="status">
          {said}
        </p>
      </div>
    </div>
  );
}
