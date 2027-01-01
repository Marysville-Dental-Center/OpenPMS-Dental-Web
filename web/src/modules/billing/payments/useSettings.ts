// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice has set up for insurance payments.
import { useMemo } from "react";
import { useLists } from "../../../app/lists";
import { useToday } from "../../../ui/dates";
import type { Words } from "../lists";
import type { Settings } from "./edit";

export function useSettings(words: Words): Settings {
  const today = useToday();
  const { lists } = useLists("RequiredFields", "RequiredFieldConditions");
  return useMemo(
    () => ({
      today,
      hasClinics: words.hasClinics,
      // FormClaimPayList:113. That one works at the headquarters is an answer too: no clinic.
      clinic: words.hasClinics ? words.here : null,
      types: words
        .defs("InsurancePaymentType")
        .map(({ num, value }) => ({ num, isLeftOut: value.trim().toLowerCase() === "n" })),
      groups: words.defs("ClaimPaymentGroups").map(({ num }) => num),
      isTypeLeftOpen: words.isOn("ClaimPaymentPickStatementType"),
      isAutoDeposit: words.isOn("ShowAutoDeposit"),
      allowFutureInsPayments: words.isOn("AllowFutureInsPayments"),
      futureTransDatesAllowed: words.isOn("FutureTransDatesAllowed"),
      required: (lists?.RequiredFields ?? [])
        .filter(({ FieldType }) => FieldType === "InsPayEdit")
        .map(({ RequiredFieldNum, FieldName }) => ({
          name: FieldName,
          conditions: (lists?.RequiredFieldConditions ?? [])
            .filter((one) => one.RequiredFieldNum === RequiredFieldNum)
            .map(({ ConditionType }) => ConditionType),
        })),
    }),
    [today, words, lists],
  );
}
