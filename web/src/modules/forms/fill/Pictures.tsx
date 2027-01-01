// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures on a sheet: one that the layout has for everybody, and one of the patient. Each is read for this sheet and kept nowhere.
import { useEffect, useState } from "react";
import { ApiError, type Named } from "../../../api/client";
import { useFile } from "../../../app/files";
import type { Opened, PicturesOf } from "./draft";
import styles from "./Fill.module.css";
import type { Field } from "./paper";
import { useSay } from "./seen";

const ofLayout = (Name: string, ClinicNum: number | null | undefined) => ({
  Query: { Folder: "SheetImages" as const, Name, ...(ClinicNum && { ClinicNum }) },
});
/** `value` as the field has it: the number of a document, or "MountNum:" and that of a mount, which can't be shown yet. */
const ofPatient = (value: string, of: PicturesOf | null) =>
  /^[1-9]\d*$/.test(value) && of ? { Path: { DocNum: Number(value) }, Query: of } : null;

/** With which question the picture of one field is read: an image that was chosen just now isn't on the stored sheet yet. */
export function picturesOf(
  { SheetNum, head, stored, pictures }: Opened,
  { key, FieldValue }: Field,
): PicturesOf | null {
  if (stored.get(key) === FieldValue || head.PatNum === null) return pictures;
  return { For: "Sheet", PatNum: head.PatNum, ...(SheetNum !== null && { SheetNum }) };
}

/** What the pictures of a sheet are read with, each once: a patient who has the sheet may read these and nothing else. */
export function readsOf({ sheet, pictures }: Opened, fields: readonly Field[]): readonly Named[] {
  const all = fields.flatMap(({ FieldType, FieldName, FieldValue }): Named[] => {
    if (FieldType === "Image" && FieldName)
      return [{ Operation: "getPracticeFile", ...ofLayout(FieldName, sheet.ClinicNum) }];
    const inputs = FieldType === "PatImage" ? ofPatient(FieldValue, pictures) : null;
    return inputs ? [{ Operation: "getDocumentFile", ...inputs }] : [];
  });
  return [...new Map(all.map((one) => [JSON.stringify(one), one])).values()];
}

/** An address for a file, as long as it shows. The browser keeps the file until it is given back. */
export function useAddressOf(file: Blob | null): string | null {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const own = URL.createObjectURL(file);
    setAddress(own);
    return () => {
      URL.revokeObjectURL(own);
      setAddress(null);
    };
  }, [file]);
  return address;
}

/** The file is not among the practice's any more. Anything else that goes wrong hides a picture that is there. */
const isGone = (error: unknown): boolean =>
  error instanceof ApiError && ["file_missing", "not_found"].includes(error.code);

/** What this page can't draw at all, in its place. */
export function NotDrawn({ of, children }: { of: string; children: string }) {
  useSay(of, "unseen");
  return <span className={styles.missing}>{children}</span>;
}

function Shown({
  of,
  file,
  error,
  isReading,
  name,
  isWhole,
}: {
  /** The key of its field. */
  of: string;
  file: Blob | null;
  error: unknown;
  isReading: boolean;
  name: string;
  /** With its own proportions; the picture of a layout fills its place. */
  isWhole: boolean;
}) {
  const address = useAddressOf(file);
  const [isBroken, setBroken] = useState(false);
  useSay(of, isBroken || (error && !isGone(error)) ? "unseen" : isReading ? "reading" : null);
  if (address && !isBroken)
    return (
      <img
        src={address}
        alt={isWhole ? name : ""}
        data-whole={isWhole || undefined}
        className={styles.picture}
        onError={() => setBroken(true)}
      />
    );
  return isReading ? null : <span className={styles.missing}>{`${name} can't be shown here`}</span>;
}

/** Its name is that of a file of the practice. */
export function LayoutPicture({
  of,
  name,
  ClinicNum,
}: {
  of: string;
  name: string;
  ClinicNum: number | null | undefined;
}) {
  const { file, error, isReading } = useFile("getPracticeFile", ofLayout(name, ClinicNum));
  return (
    <Shown of={of} file={file} error={error} isReading={isReading} name="A picture of the layout" isWhole={false} />
  );
}

export function PatientPicture({ of, value, pictures }: { of: string; value: string; pictures: PicturesOf | null }) {
  const inputs = ofPatient(value, pictures);
  const { file, error, isReading } = useFile("getDocumentFile", inputs);
  if (!value) return <span className={styles.missing}>No image</span>;
  const name = /^\d/.test(value) ? "The patient's image" : "A mount";
  if (!inputs) return <NotDrawn of={of}>{`${name} can't be shown here`}</NotDrawn>;
  return <Shown of={of} file={file} error={error} isReading={isReading} name={name} isWhole />;
}
