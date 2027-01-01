// SPDX-License-Identifier: AGPL-3.0-or-later
// Where one signs with the mouse, a finger or a pen. The strokes go to the API as they were drawn, from the box's top left.
import { type PointerEvent, useRef, useState } from "react";
import { Button } from "../../ui/Button";
import styles from "./commlog.module.css";
import type { Drawn } from "./draft";

export function SignBox({
  drawn,
  onChange,
  isSigned,
  about,
  readOnly,
}: {
  drawn: Drawn | null;
  onChange: (drawn: Drawn | null) => void;
  /** A signature is stored, and still fits what stands in the fields. */
  isSigned: boolean;
  /** One line below the box. */
  about?: string | undefined;
  readOnly: boolean;
}) {
  const box = useRef<SVGSVGElement>(null);
  /** The stroke that is being drawn. */
  const [now, setNow] = useState<[number, number][] | null>(null);
  const strokes = (drawn?.Strokes ?? []) as readonly (readonly number[][])[];
  const pointOf = (event: PointerEvent): [number, number] => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const within = (at: number, most: number) => Math.round(Math.max(0, Math.min(at, most)) * 10) / 10;
    return [within(event.clientX - left, width), within(event.clientY - top, height)];
  };
  const finish = () => {
    if (!now) return;
    setNow(null);
    const { width, height } = box.current?.getBoundingClientRect() ?? { width: 0, height: 0 };
    onChange({
      Strokes: [...(drawn?.Strokes ?? []), now],
      ...(width > 0 && { BoxWidth: width }),
      ...(height > 0 && { BoxHeight: height }),
    });
  };
  const isEmpty = strokes.length === 0 && !now;
  return (
    <div className={styles.sign}>
      <div className={styles.signHead}>
        <span className={styles.label}>Signature</span>
        {!readOnly && (isSigned || strokes.length > 0) && (
          <Button kind="subtle" onPress={() => onChange(null)}>
            Clear signature
          </Button>
        )}
      </div>
      {isSigned && isEmpty ? (
        <p className={styles.signed}>Signed</p>
      ) : (
        <svg
          ref={box}
          className={styles.box}
          role="img"
          aria-label="Signature box"
          onPointerDown={(event) => {
            if (readOnly || event.button !== 0) return;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            setNow([pointOf(event)]);
          }}
          onPointerMove={(event) => now && setNow([...now, pointOf(event)])}
          onPointerUp={finish}
          onPointerCancel={finish}
        >
          {isEmpty && !readOnly && (
            <text x="12" y="24">
              Sign here
            </text>
          )}
          {[...strokes, ...(now ? [now] : [])].map((stroke, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: strokes are only added at the end
            <polyline key={index} points={stroke.map((point) => point.join()).join(" ")} />
          ))}
        </svg>
      )}
      {about && <p className={styles.quiet}>{about}</p>}
    </div>
  );
}
