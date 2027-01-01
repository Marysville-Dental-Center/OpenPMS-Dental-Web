// SPDX-License-Identifier: AGPL-3.0-or-later
// What a double click or Enter opens (docs/pages/account.md, 4.3). Where that isn't built yet, it says so, as its button does.
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useTell } from "../../app/notice";
import { useOpenPanel } from "../../app/panels";
import { type Permission, useRights } from "../../app/rights";
import { later, sentenceOf } from "./actions";
import type { CommRow } from "./comm-log";
import type { Entry } from "./entry-words";
import type { OrthoRow } from "./ortho";

export interface Opening {
  /** What opens, as Open PMS calls it. */
  name: string;
  needs?: Permission;
  why?: string;
  /** These are panels that the app knows already. */
  panel?:
    | { id: "procedure"; ProcNum: number }
    | { id: "adjustment"; AdjNum: number }
    | { id: "statement"; StatementNum: number }
    | { id: "commlog"; CommlogNum: number };
  address?: string;
}

export const openingOfPayment = ({ PayNum }: { PayNum: number }): Opening => ({
  name: "Payment",
  address: `/payments/${PayNum}`,
});

export const openingOfPlan = ({ PayPlanNum }: { PayPlanNum?: number | null | undefined }): Opening => ({
  name: "Payment Plan",
  ...(PayPlanNum && { address: `/payment-plans/${PayPlanNum}` }),
});

export function openingOf({ Procedure, Adjustment, Payment, Claim, InsPayment, PayPlan, Statement }: Entry): Opening {
  if (Procedure) return { name: "Procedure", panel: { id: "procedure", ProcNum: Procedure.ProcNum } };
  if (Adjustment) return { name: "Adjustment", panel: { id: "adjustment", AdjNum: Adjustment.AdjNum } };
  if (Payment) return openingOfPayment(Payment);
  const ClaimNum = Claim?.ClaimNum ?? InsPayment?.ClaimNum;
  if (ClaimNum) return { name: "Claim", needs: "ClaimView", address: `/claims/${ClaimNum}` };
  if (Statement) return { name: "Statement", panel: { id: "statement", StatementNum: Statement.StatementNum } };
  return PayPlan ? openingOfPlan(PayPlan) : { name: "Statement" };
}

const ofCommunication = { Email: "Email", Questionnaire: "Questionnaire", Sheet: "Sheet" };
export const openingOfCommunication = ({ Type, Number: number }: CommRow): Opening =>
  Type === "Commlog"
    ? { name: "Commlog", panel: { id: "commlog", CommlogNum: number } }
    : { name: ofCommunication[Type] };

/** Only the rows of a plan open something. */
export const openingOfOrtho = ({ isPeriodic }: OrthoRow): Opening | null =>
  isPeriodic === undefined
    ? null
    : {
        name: "Auto Ortho",
        ...(!isPeriodic && {
          why: "To view this setup window, the insurance plan must be set to have an Ortho Claim Type of Initial Plus Periodic.",
        }),
      };

export function useOpening(): (opening: Opening | null) => void {
  const tell = useTell();
  const openPanel = useOpenPanel();
  const router = useRouter();
  const { missing } = useRights();
  return useCallback(
    (opening) => {
      if (!opening) return;
      const { name, needs, why, panel, address } = opening;
      const isMissing = needs && missing(needs).needs;
      if (address && !isMissing) router.history.push(address);
      else if (!panel || isMissing)
        tell({
          kind: "info",
          text: sentenceOf({ name, ...(why && { notNow: why }), notYet: later, ...(needs && { needs }) }, missing),
        });
      else if (panel.id === "procedure") void openPanel("procedure", { ProcNum: panel.ProcNum });
      else if (panel.id === "adjustment") void openPanel("adjustment", { AdjNum: panel.AdjNum });
      else if (panel.id === "statement") void openPanel("statement", { StatementNum: panel.StatementNum });
      else void openPanel("commlog", { CommlogNum: panel.CommlogNum });
    },
    [tell, openPanel, router, missing],
  );
}
