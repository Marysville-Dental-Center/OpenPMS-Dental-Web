// SPDX-License-Identifier: AGPL-3.0-or-later
// A PDF from the API beside the page, in the browser's own viewer, which also prints it. It stays in memory and is gone with the panel.
import { useEffect, useState } from "react";
import { useSidePanel } from "../../app/panel";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import styles from "./Billing.module.css";

export function PdfPanel({ title, pdf }: { title: string; pdf: Blob }) {
  const { close } = useSidePanel();
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [pdf]);
  return (
    <Panel title={title} isWide onClose={close}>
      {address ? <iframe className={styles.pdf} src={address} title={title} /> : <Loading />}
    </Panel>
  );
}
