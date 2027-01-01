// SPDX-License-Identifier: AGPL-3.0-or-later
// The copy of a signed plan that the practice keeps: what was signed, as it was signed. The shared viewer (app/paper.tsx) shows what the web
// server draws, and no stored document yet.
import { useEffect, useRef } from "react";
import { useFile } from "../../app/files";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { PdfViewer } from "../../ui/PdfViewer";
import { Failed, Loading } from "../../ui/States";

export function KeptCopy({ DocNum, TreatPlanNum }: { DocNum: number; TreatPlanNum: number }) {
  const { file, error, isReading, retry } = useFile("getDocumentFile", { Path: { DocNum } });
  const { save } = useSave("logPrinting");
  const { missing } = useRights();
  const noted = useRef<Blob | null>(null);
  useEffect(() => {
    if (!file || noted.current === file) return;
    noted.current = file;
    // As with every paper: once that it was shown, and each time that somebody presses Print.
    void save({ Body: { Kind: "SignedTreatPlan", TreatPlanNum, Action: "Previewed" } });
  }, [file, save, TreatPlanNum]);
  if (isReading) return <Loading>Reading the signed plan</Loading>;
  if (!file) {
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title={title} request={request} onRetry={retry}>
        <p>{text}</p>
      </Failed>
    );
  }
  const onPrint = () => void save({ Body: { Kind: "SignedTreatPlan", TreatPlanNum, Action: "Printed" } });
  return <PdfViewer title="Signed treatment plan" file={file} print={{ ...missing("TPModule"), onPrint }} />;
}
