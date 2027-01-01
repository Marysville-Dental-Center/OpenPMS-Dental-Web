// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of income transfers. None charges anybody: money that is there goes to another provider, procedure or patient of the family.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ApiError } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useClinicHere } from "../../../app/clinicHere";
import { useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";

/** The clinic one works in couldn't be read. A transfer is a payment, and its clinic isn't guessed. */
const unknownClinic = () =>
  new ApiError(
    {
      type: "about:blank",
      title: "The clinic that you work in isn't known",
      status: 409,
      code: "clinic_unknown",
      detail: "Choose it in the header, then look at Income Transfer.",
    },
    null,
  );

export function useTransferSaves() {
  const memory = useQueryClient();
  const here = useClinicHere();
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
      /** After a claim was received: between its procedures and Unearned, where the practice wants it. The API goes from `here` by the practice's setting. */
      afterClaim: async (PatNum: number, ClaimNum: number) => {
        if (here === undefined) return { ok: false as const, error: unknownClinic() };
        const Body = { PatNum, ClaimNum, Logic: "ClaimReceived" as const, ClinicNum: here };
        return then(await transfer({ Body }, options()));
      },
    };
  }, [memory, transfer, fix, here]);
}
