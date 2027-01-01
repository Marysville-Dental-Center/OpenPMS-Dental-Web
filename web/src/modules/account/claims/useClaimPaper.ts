// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim on its form: to look at, and to print. Printed it counts as sent, once somebody says that it came out.

import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useOpenPaper } from "../../../app/paper";
import { isCancelled } from "../../../app/questions";
import type { Blocked } from "../../../ui/Button";
import { shortDate, useToday } from "../../../ui/dates";
import type { Data } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import type { useClaimSaves } from "./saves";

/** What stands above the form. Nothing for a claim that was never sent and that no payer can have. */
export function noteOf({ Claim, Delivery }: Pick<Data, "Claim" | "Delivery">): string | undefined {
  const isOut = Claim.ClaimStatus === "S" || Claim.ClaimStatus === "R";
  const mayBeThere = Delivery?.State === "Failed" && Delivery.MayBeWithPayer !== false;
  const words = [
    isOut && `Filled in from today's records. It may differ from what was sent on ${shortDate(Claim.DateSent)}.`,
    mayBeThere && "This claim may already be with the payer. Ask the payer before you send it on paper as well.",
  ].filter(Boolean);
  return words.length > 0 ? words.join(" ") : undefined;
}

export function useClaimPaper(data: Data, saves: ReturnType<typeof useClaimSaves>): () => void {
  const openPaper = useOpenPaper();
  const tell = useTell();
  const { ClaimNum } = data;
  return () =>
    openPaper({
      paper: { Claims: [ClaimNum] },
      title: "Claim",
      log: [{ Kind: "Claim", ClaimNum }],
      claimForm: ClaimNum,
      note: noteOf(data),
      asks: {
        question: "Did the claim print? Then it counts as sent today.",
        yes: "Yes, mark as sent",
        onYes: async () => {
          const saved = await saves.printed();
          if (saved.ok) {
            tell({ kind: "done", text: "The claim is marked as sent." });
            return null;
          }
          const why = isCancelled(saved.error) ? "The question was not answered." : wordsOf(saved.error);
          return `The claim was printed, but it is not marked as sent. ${why} Do not send it electronically as well. Press Yes again: nothing is printed again.`;
        },
      },
    });
}

/** The label with the address of the claim's carrier: on the practice's first layout for it, else on the one that every practice has. */
export function useCarrierLabel(CarrierNum: number | null | undefined): { print: () => void } & Blocked {
  const openPaper = useOpenPaper();
  const today = useToday();
  const { lists } = useLists("SheetDefs");
  const own = lists?.SheetDefs.find((one) => one.SheetType === "LabelCarrier");
  return {
    print: () =>
      openPaper({
        paper: { Sheet: { ...(own ? { SheetDefNum: own.SheetDefNum } : { BuiltIn: "LabelCarrier" }), CarrierNum } },
        title: "Label",
        log: [{ Kind: "Sheet", Date: today, ...(own ? { SheetDefNum: own.SheetDefNum } : { Name: "Label Carrier" }) }],
      }),
    ...(!CarrierNum
      ? { why: "The claim's plan has no carrier." }
      : !lists && { why: "One moment: the layouts are read." }),
  };
}
