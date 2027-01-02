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
    | { id: "commlog"; CommlogNum: number }
    | { id: "email-compose"; EmailMessageNum: number }
    | { id: "questionnaire"; FormPatNum: number };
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

export function openingOfCommunication({ Type, Number: number, PatNum }: CommRow): Opening {
  switch (Type) {
    case "Commlog":
      return { name: Type, panel: { id: "commlog", CommlogNum: number } };
    case "Email":
      return { name: Type, panel: { id: "email-compose", EmailMessageNum: number } };
    case "Sheet":
      return { name: Type, address: `/forms/${number}?PatNum=${PatNum}` };
    case "Questionnaire":
      return { name: Type, panel: { id: "questionnaire", FormPatNum: number } };
  }
}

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
      else if (panel.id === "email-compose")
        void openPanel("email-compose", { EmailMessageNum: panel.EmailMessageNum });
      else if (panel.id === "questionnaire") void openPanel("questionnaire", { FormPatNum: panel.FormPatNum });
      else void openPanel("commlog", { CommlogNum: panel.CommlogNum });
    },
    [tell, openPanel, router, missing],
  );
}
