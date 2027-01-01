// SPDX-License-Identifier: AGPL-3.0-or-later
// A plan on the practice's own layout, as the web server draws it: to look at, to print, and in Sign TP in the place of what is signed.
import type { ReactNode } from "react";
import { ApiError } from "../../api/client";
import type { PaperProps } from "../../app/paper";
import type { Rights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { KeptCopy } from "./KeptCopy";
import { notKept, type paperBody } from "./paper";

/**
 * For `useOpenPaper` and `PaperView`. Somebody may have signed the plan just now: then the server draws it no more, and its kept copy shows.
 * `sheet`: in its place where the API can't fill this paper after all.
 */
export const planPaper = (
  body: ReturnType<typeof paperBody>,
  { missing }: Pick<Rights, "missing">,
  sheet?: ReactNode,
): PaperProps => ({
  paper: { Sheet: body },
  title: "Treatment plan",
  log: [{ Kind: "TreatPlan", TreatPlanNum: body.TreatPlanNum }],
  note: "This paper has no tooth chart yet. The one of the Windows app has it.",
  print: missing("TPModule"),
  refused: (error) => {
    if (!(error instanceof ApiError)) return undefined;
    if (error.code === "not_filled_here") return sheet;
    if (error.code !== "treat_plan_signed") return undefined;
    const { DocNum } = error.problem;
    const isKept = typeof DocNum === "number" && DocNum > 0;
    return (
      <>
        <Bar kind="info">{`This plan is signed. ${isKept ? "This is the copy that was kept." : notKept}`}</Bar>
        {isKept && <KeptCopy DocNum={DocNum} TreatPlanNum={body.TreatPlanNum} />}
      </>
    );
  },
});
