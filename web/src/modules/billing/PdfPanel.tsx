// SPDX-License-Identifier: AGPL-3.0-or-later
// A file from the API beside the page: a PDF, which one can print, or a picture. It stays in memory and is gone with the panel.
import { useEffect, useState } from "react";
import { useSidePanel } from "../../app/panel";
import { Panel } from "../../ui/Panel";
import { PdfViewer } from "../../ui/PdfViewer";
import styles from "./Billing.module.css";

export const FileView = ({ file, title }: { file: Blob; title: string }) =>
  file.type.startsWith("image/") ? (
    <Picture file={file} title={title} />
  ) : (
    <PdfViewer title={title} file={file} print={{}} />
  );

function Picture({ file, title }: { file: Blob; title: string }) {
  const [address, setAddress] = useState<string | undefined>();
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return address && <img className={styles.picture} src={address} alt={title} />;
}

export function PdfPanel({ title, pdf }: { title: string; pdf: Blob }) {
  const { close } = useSidePanel();
  return (
    <Panel title={title} isWide onClose={close}>
      <FileView file={pdf} title={title} />
    </Panel>
  );
}
