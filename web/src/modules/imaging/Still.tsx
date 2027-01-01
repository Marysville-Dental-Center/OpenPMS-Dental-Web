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

/** How large a picture is once it is turned and cropped. */
export const shownSize = (picture: MountPicture, document: MountedDocument): Size =>
  cropOf(document, picture) ?? turnedSize(picture, document.DegreesRotated ?? 0);

/** A picture turned, flipped and cropped as it is stored, in a space as large as `shownSize`. */
export function Placed({ picture, document }: { picture: MountPicture; document: MountedDocument }) {
  const address = useAddress(picture.file);
  return (
    address && (
      <image
        href={address}
        width={picture.width}
        height={picture.height}
        preserveAspectRatio="none"
        transform={`matrix(${placeInSlot(shownSize(picture, document), picture, document).join(" ")})`}
      />
    )
  );
}

/** The same, as large as there is room. What is cropped away shows with `isWhole`. */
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
  const shown = isWhole ? { ...document, CropW: 0, CropH: 0 } : document;
  const { width, height } = shownSize(picture, shown);
  return (
    <svg className={styles.still} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <Placed picture={picture} document={shown} />
    </svg>
  );
}
