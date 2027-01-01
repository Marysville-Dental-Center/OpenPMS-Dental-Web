// SPDX-License-Identifier: AGPL-3.0-or-later
// A plan on the practice's own layout, as the web server draws it: to look at, to print, and in Sign TP in the place of what is signed.
import type { ReactNode } from "react";
import { ApiError } from "../../api/client";
import { usePaper } from "../../app/files";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Panel } from "../../ui/Panel";
import { PdfViewer } from "../../ui/PdfViewer";
import { Failed, Loading } from "../../ui/States";
import type { paperBody } from "./paper";

type Body = ReturnType<typeof paperBody>;

export function DrawnPaper({
  body,
  otherwise,
}: {
  body: Body;
  /** In its place where the API can't fill this paper yet. */
  otherwise?: ReactNode;
}) {
  const { file, error, isReading, retry } = usePaper({ Sheet: body });
  const { save } = useSave("logPrinting");
  const { missing } = useRights();
  if (isReading) return <Loading>Drawing the treatment plan</Loading>;
  if (!file) {
    if (otherwise && error instanceof ApiError && error.code === "not_filled_here") return otherwise;
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title={title} request={request} onRetry={retry}>
        <p>{text}</p>
      </Failed>
    );
  }
  const log = () => void save({ Body: { Kind: "TreatPlan", TreatPlanNum: body.TreatPlanNum, Action: "Printed" } });
  return (
    <>
      <Bar kind="info">This paper has no tooth chart yet. The one of the Windows app has it.</Bar>
      <PdfViewer title="Treatment plan" file={file} print={{ ...missing("TPModule"), onPrint: log }} />
    </>
  );
}

export function PrintPanel({ body, heading, onClose }: { body: Body; heading: string; onClose: () => void }) {
  return (
    <Panel title="Print TP" about={heading} isWide onClose={onClose}>
      <DrawnPaper body={body} />
    </Panel>
  );
}
