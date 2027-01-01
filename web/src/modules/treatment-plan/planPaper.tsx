// SPDX-License-Identifier: AGPL-3.0-or-later
// A plan on the practice's own layout, as the web server draws it: to look at, to print, and in Sign TP in the place of what is signed.
import { type ReactNode, useMemo, useRef } from "react";
import { ApiError } from "../../api/client";
import { type PaperProps, PaperView } from "../../app/paper";
import { type Rights, useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { notKept, type paperBody } from "./paper";
import { type ToothPicture, usePlanPicture } from "./toothPicture";

type Body = ReturnType<typeof paperBody>;

/**
 * For the shared viewer. Somebody may have signed the plan just now: then the server draws it no more, and its kept copy shows. `sheet`: in its place
 * where the API can't fill this paper after all.
 */
export const planPaper = (
  body: Body,
  picture: ToothPicture,
  { missing }: Pick<Rights, "missing">,
  sheet: () => ReactNode = () => undefined,
): PaperProps => ({
  paper: {
    Sheet:
      picture.is === "drawn"
        ? { ...body, ToothChartPicture: picture.png }
        : { ...body, TreatPlanShow: { ...body.TreatPlanShow, ShowToothChart: false } },
  },
  title: "Treatment plan",
  log: [{ Kind: "TreatPlan", TreatPlanNum: body.TreatPlanNum }],
  ...(picture.is === "failed" && { note: `This paper is without its tooth chart. ${picture.why}` }),
  print: missing("TPModule"),
  refused: (error) => {
    if (!(error instanceof ApiError)) return undefined;
    if (error.code === "not_filled_here") return sheet();
    // With a filed copy the viewer shows that by itself.
    return error.code === "treat_plan_signed" ? <Bar kind="info">{`This plan is signed. ${notKept}`}</Bar> : undefined;
  },
});

/** First the tooth chart is drawn, which goes along with the request for the paper. */
export function PlanPaper({ body, sheet }: { body: Body; sheet?: ReactNode }) {
  const picture = usePlanPicture(body);
  const { missing } = useRights();
  const last = useRef(sheet);
  last.current = sheet;
  const text = JSON.stringify(body);
  // The same as long as nothing of it has changed: with its picture it is large, and beside it somebody draws a signature.
  const paper = useMemo(
    () => picture && <PaperView {...planPaper(JSON.parse(text), picture, { missing }, () => last.current)} />,
    [text, picture, missing],
  );
  return paper ?? <Loading>Drawing the paper</Loading>;
}

export function PlanPaperPanel({ body, onClose }: { body: Body; onClose: () => void }) {
  return (
    <Panel title="Treatment plan" isWide onClose={onClose}>
      <PlanPaper body={body} />
    </Panel>
  );
}
