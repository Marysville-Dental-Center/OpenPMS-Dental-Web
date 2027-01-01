// SPDX-License-Identifier: AGPL-3.0-or-later
// A file that goes along with a claim, as it is: a picture or a PDF.
import { useEffect, useState } from "react";
import { PdfViewer } from "../../../ui/PdfViewer";
import { Loading } from "../../../ui/States";
import { kindOf } from "./attachments";
import styles from "./Claim.module.css";

export function ShownFile({ file, name }: { file: Blob; name: string }) {
  const [shown, setShown] = useState<{ kind: Awaited<ReturnType<typeof kindOf>>; address: string | null } | null>(null);
  useEffect(() => {
    let address: string | null = null;
    let isHere = true;
    void kindOf(file).then((kind) => {
      if (!isHere) return;
      // As the picture that it is and as nothing else.
      if (kind && kind !== "pdf") address = URL.createObjectURL(new Blob([file], { type: kind }));
      setShown({ kind, address });
    });
    return () => {
      isHere = false;
      if (address) URL.revokeObjectURL(address);
    };
  }, [file]);
  if (!shown) return <Loading>Reading the file</Loading>;
  if (shown.kind === "pdf") return <PdfViewer title={name} file={file} />;
  return shown.address ? (
    <img className={styles.picture} src={shown.address} alt={name} />
  ) : (
    <p>This kind of file isn't shown here. The Windows app opens it.</p>
  );
}
