// SPDX-License-Identifier: AGPL-3.0-or-later
// The small picture of a procedure button. It is stored as text; the page's rules allow no picture out of a text, so it becomes a file first.
import { useEffect, useState } from "react";
import styles from "./Chart.module.css";

const side = 20;

const bytesOf = (base64: string): Uint8Array<ArrayBuffer> | null => {
  try {
    return Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));
  } catch {
    return null;
  }
};

export function Picture({ image, size = side }: { image: string; size?: number }) {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    const bytes = image ? bytesOf(image) : null;
    if (!bytes) return setAddress(null);
    const next = URL.createObjectURL(new Blob([bytes]));
    setAddress(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);
  // One that can't be drawn is none.
  return address ? (
    <img src={address} alt="" width={size} height={size} onError={() => setAddress(null)} />
  ) : (
    <span className={styles.noPicture} />
  );
}

/** A file as it is stored, or what is wrong with it. */
export async function pictureFrom(file: File, wanted = side): Promise<{ image: string } | { fault: string }> {
  let size: { width: number; height: number };
  try {
    const bitmap = await createImageBitmap(file);
    size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
  } catch {
    return { fault: "Error loading file." };
  }
  if (size.width !== wanted || size.height !== wanted)
    return { fault: `Image should be ${wanted}x${wanted}. Image selected was: ${size.width}x${size.height}` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { image: btoa(String.fromCharCode(...bytes)) };
}
