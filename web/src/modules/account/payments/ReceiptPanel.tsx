// SPDX-License-Identifier: AGPL-3.0-or-later
// Print Receipt: what the card company has given for the payment, as it is stored with it.
import { useState } from "react";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Panel } from "../../../ui/Panel";
import { PdfViewer } from "../../../ui/PdfViewer";
import { wordsOf } from "../claims/FinalizePayment";
import { receiptPdf } from "./receipt";

export function Receipt({ receipt, PatNum, onClose }: { receipt: string; PatNum: number; onClose: () => void }) {
  const [file] = useState(() => receiptPdf(receipt));
  const { save: log } = useSave("logPrinting");
  const [trouble, setTrouble] = useState("");
  const note = async () => {
    const noted = await log({ Body: { Kind: "Receipt", PatNum, Action: "Printed" } }, { act: crypto.randomUUID() });
    setTrouble(noted.ok ? "" : `The audit trail doesn't say that it was printed. ${wordsOf(noted.error)}`);
  };
  return (
    <Panel title="Receipt" onClose={onClose} message={trouble && <Bar kind="warning">{trouble}</Bar>}>
      <PdfViewer title="Receipt" file={file} print={{ onPrint: () => void note() }} />
    </Panel>
  );
}
