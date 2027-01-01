// SPDX-License-Identifier: AGPL-3.0-or-later
// Which paper of a statement is shown, and what stands above it: as it was filed, or drawn now.
import type { Paper } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";

type Statement = Pick<Schemas["Statement"], "DocNum" | "IsSent" | "IsInvoice" | "DateSent">;

export function paperOf(
  num: number,
  { DocNum, IsSent, IsInvoice, DateSent }: Statement,
): { paper: Paper; note: string } {
  // An invoice is always drawn anew, so that it can say that it is a copy.
  if (IsSent && DocNum && !IsInvoice)
    return {
      paper: { Statement: num },
      note: DateSent ? `As it was filed on ${shortDate(DateSent)}.` : "As it was filed.",
    };
  const now = "Drawn now, from the account as it is today and with today's aging.";
  return {
    paper: { Statement: num, Fresh: true },
    note: IsSent && !IsInvoice ? `There was no archived image of this statement. ${now}` : now,
  };
}
