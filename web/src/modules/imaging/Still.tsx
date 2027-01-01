// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import type { MountedDocument } from "./answers";
import { cropOf, placeInSlot, type Size, turnedSize } from "./layout";
import type { MountPicture } from "./MountLayout";
import styles from "./Still.module.css";

/** An address for a file, as long as it shows. The browser keeps the file in memory until the address is given back. */
export function useAddress(file: Blob): string | null {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    const own = URL.createObjectURL(file);
    setAddress(own);
    return () => URL.revokeObjectURL(own);
  }, [file]);
  return address;
}

/** A picture turned, flipped and cropped as it is stored. What is cropped away shows with `isWhole`. */
export function Still({
  picture,
  document,
  isWhole = false,
  label,
}: {
  picture: MountPicture;
  document: MountedDocument;
  isWhole?: boolean;
  label: string;
}) {
  const address = useAddress(picture.file);
  const shown = isWhole ? { ...document, CropW: 0, CropH: 0 } : document;
  const size: Size = cropOf(shown, picture) ?? turnedSize(picture, document.DegreesRotated ?? 0);
  return (
    <svg className={styles.still} viewBox={`0 0 ${size.width} ${size.height}`} role="img" aria-label={label}>
      {address && (
        <image
          href={address}
          width={picture.width}
          height={picture.height}
          preserveAspectRatio="none"
          transform={`matrix(${placeInSlot(size, picture, shown).join(" ")})`}
        />
      )}
    </svg>
  );
}
