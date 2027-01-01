// SPDX-License-Identifier: AGPL-3.0-or-later
// The live picture with the earlier one faintly over it, or the photo that was just taken.
import { type CSSProperties, type ReactNode, type Ref, useEffect, useState } from "react";
import styles from "./Camera.module.css";
import type { Showing } from "./small";

/** In the middle of its place, whole, and lying as it shows: flipped first, then turned. */
const lying = ({ turn, isFlipped }: Showing): CSSProperties => ({
  transform: `translate(-50%, -50%) rotate(${turn}deg)${isFlipped ? " scaleX(-1)" : ""}`,
  ...(turn % 180 !== 0 && { width: "100cqh", height: "100cqw" }),
});

/** So that a photo of any shape lies whole in the room that there is. */
export function Sheet({ shape, isGood, children }: { shape: number; isGood?: boolean; children: ReactNode }) {
  return (
    <div className={styles.sheet} style={{ "--shape": shape } as CSSProperties} data-good={isGood || undefined}>
      {children}
    </div>
  );
}

export function Live({
  stream,
  showing,
  film,
  onSize,
}: {
  stream: MediaStream;
  showing: Showing;
  film: { current: HTMLVideoElement | null };
  onSize: (width: number, height: number) => void;
}) {
  useEffect(() => {
    const element = film.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play()?.catch(() => {});
    return () => {
      element.srcObject = null;
    };
  }, [stream, film]);
  const size = () => film.current && onSize(film.current.videoWidth, film.current.videoHeight);
  return (
    <video
      ref={film}
      className={styles.picture}
      style={lying(showing)}
      aria-label="Live picture of the camera"
      muted
      playsInline
      autoPlay
      onLoadedMetadata={size}
      onResize={size}
    />
  );
}

/** Over the live picture. What it shows was said above, so nobody hears of it twice. */
export function Faint({ picture, turn, strength }: { picture: HTMLImageElement; turn: number; strength: number }) {
  return (
    <img
      className={styles.picture}
      src={picture.src}
      alt=""
      style={{ ...lying({ turn, isFlipped: false }), opacity: strength / 100 }}
    />
  );
}

/** One look at the photo. */
export function Still({ file, showing, ref }: { file: Blob; showing: Showing; ref?: Ref<HTMLImageElement> }) {
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return <img ref={ref} className={styles.picture} src={address} alt="What was just taken" style={lying(showing)} />;
}
