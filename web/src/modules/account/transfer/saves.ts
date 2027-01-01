// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of income transfers. None charges anybody: money that is there goes to another provider, procedure or patient of the family.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Operations } from "../../../api/types";
import { useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";

export function useTransferSaves() {
  const memory = useQueryClient();
  const { save: transfer } = useSave("createIncomeTransfer", { record: "the transfer" });
  const { save: fix } = useSave("transferClaimsPayAsTotal");
  return useMemo(() => {
    const options = () => ({ screens: screensOf(memory, "getAccountModule") });
    /** The balances and the list of the transfers are others now. */
    const then = <Saved>(saved: Saved): Saved => {
      for (const name of ["getAccountCharges", "listPayments"]) void memory.invalidateQueries({ queryKey: [name] });
      return saved;
    };
    return {
      preview: (Body: Operations["createIncomeTransfer"]["Body"]) => transfer({ Body }),
      transfer: async (Body: Operations["createIncomeTransfer"]["Body"]) => then(await transfer({ Body }, options())),
      /** What insurance paid by total goes onto the procedures of its claims. */
      fixClaims: async (PatNum: number) =>
        then(
          await fix(
            { Body: { PatNum, LogText: "Automatic transfer of claims pay as total from income transfer." } },
            options(),
          ),
        ),
      /** After a claim was received: between its procedures and Unearned, where the practice wants it. */
      afterClaim: async (PatNum: number, ClaimNum: number) =>
        then(await transfer({ Body: { PatNum, ClaimNum, Logic: "ClaimReceived" } }, options())),
    };
  }, [memory, transfer, fix]);
}
