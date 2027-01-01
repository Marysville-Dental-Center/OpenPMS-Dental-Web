// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's picture from the images: small, in a square. Until it has come, and where there is none, nothing stands there, or the letters of the name.
import { type ReactNode, useEffect, useState } from "react";
import { useFile } from "./files";
import styles from "./PatientPicture.module.css";

export function PatientPicture({
  DocNum,
  size = "normal",
  none = null,
}: {
  DocNum: number | null | undefined;
  /** `face` and `smallFace`: round, where else the letters of the name stand. */
  size?: "small" | "normal" | "face" | "smallFace";
  /** What stands there until it has come, and where there is none. */
  none?: ReactNode;
}) {
  const { file } = useFile("getDocumentThumbnail", DocNum ? { Path: { DocNum } } : null);
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const made = URL.createObjectURL(file);
    setAddress(made);
    return () => {
      setAddress(null);
      URL.revokeObjectURL(made);
    };
  }, [file]);
  return address ? <img src={address} alt="" className={`${styles.picture} ${styles[size] ?? ""}`} /> : none;
}
