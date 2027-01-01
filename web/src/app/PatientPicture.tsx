// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's picture from the images: small, in a square. Nothing stands there until it has come, and nothing where there is none.
import { useEffect, useState } from "react";
import { useFile } from "./files";
import styles from "./PatientPicture.module.css";

export function PatientPicture({
  DocNum,
  size = "normal",
}: {
  DocNum: number | null | undefined;
  size?: "small" | "normal";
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
  return (
    address && <img src={address} alt="" className={`${styles.picture} ${size === "small" ? styles.small : ""}`} />
  );
}
