// SPDX-License-Identifier: AGPL-3.0-or-later
// Money that was paid ahead and shows neither in the account nor in reports (docs/pages/account.md, 1.6).
import type { Schemas } from "../../api/types";
import type { Column } from "../../ui/grid/arrange";
import { type Cents, toCents } from "../../ui/money";
import type { Lists } from "./lists";
import { cents, date, type People, plain } from "./words";

type Split = NonNullable<Schemas["AccountModule"]["HiddenSplits"]>[number];
/** `total`: of this one and all above it. */
export type HiddenSplit = Split & { total: Cents };

export function hiddenSplits(splits: readonly Split[] = []): readonly HiddenSplit[] {
  let total = 0;
  return splits.map((split) => {
    total += toCents(split.SplitAmt);
    return { ...split, total };
  });
}

function descriptionOf({ PayType, UnearnedType, PayPlanNum, CodeNum }: Split, lists: Lists): string {
  const isOfPlan = Boolean(PayPlanNum) && UnearnedType === Number(lists.text("DynamicPayPlanPrepaymentUnearnedType"));
  const code = lists.code(CodeNum);
  return `${lists.defName(PayType)}${isOfPlan ? " (Attached to Payment Plan)" : ""}${code ? `, ${code.Descript}` : ""}`;
}

export function hiddenColumns(lists: Lists, people: People): readonly Column<HiddenSplit>[] {
  const patient = ({ PatNum }: Split) => {
    const one = people.get(PatNum);
    return one ? `${one.LName}, ${one.FName}` : "";
  };
  const clinic: Column<HiddenSplit> = {
    id: "Clinic",
    head: "Clinic",
    width: 60,
    text: (row) => lists.clinic(row.ClinicNum)?.Abbr ?? "",
  };
  return [
    { id: "Date", head: "Date", width: 84, text: (row) => date(row.DatePay) },
    { id: "Patient", head: "Patient", width: 110, isWrapped: true, text: patient },
    { id: "Provider", head: "Provider", width: 70, text: (row) => lists.provider(row.ProvNum) },
    ...(lists.hasClinics ? [clinic] : []),
    { id: "Code", head: "Code", width: 60, text: (row) => lists.code(row.CodeNum)?.ProcCode ?? "" },
    {
      id: "Description",
      head: "Description",
      width: 175,
      grow: 1,
      isWrapped: true,
      text: (row) => descriptionOf(row, lists),
    },
    { id: "Amount", head: "Amount", width: 60, align: "right", text: (row) => plain(cents(row.SplitAmt)) },
    { id: "Total", head: "Total", width: 60, align: "right", text: (row) => plain(row.total) },
  ];
}
