// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { type Matrix, placement, shownSize, WHOLE } from "../../ui/image-viewer/geometry";
import type { MountedDocument } from "./answers";
import { lieInViewer } from "./layout";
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

/** A picture as it was taken, in SVG, each of its pixels 1 long. */
export function Taken({ picture, at }: { picture: MountPicture; at?: Matrix }) {
  const address = useAddress(picture.file);
  return (
    address && (
      <image
        href={address}
        width={picture.width}
        height={picture.height}
        preserveAspectRatio="none"
        transform={at && `matrix(${[at.a, at.b, at.c, at.d, at.e, at.f].join(" ")})`}
      />
    )
  );
}

/** Turned, flipped and cropped as it is stored, as large as there is room. */
export function Still({
  picture,
  document,
  label,
}: {
  picture: MountPicture;
  document: MountedDocument;
  label: string;
}) {
  const lie = lieInViewer(document, picture);
  const size = shownSize(picture, lie);
  return (
    <svg className={styles.still} viewBox={`0 0 ${size.width} ${size.height}`} role="img" aria-label={label}>
      <Taken picture={picture} at={placement(size, picture, lie, WHOLE)} />
    </svg>
  );
}
