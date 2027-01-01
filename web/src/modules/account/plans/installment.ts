// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of an installment plan: how they are shown, checked and sent.
import type { Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import { cents } from "../words";

type Plan = Schemas["InstallmentPlan"];

export interface InstallmentFields {
  DateAgreement: Day | null;
  DateFirstPayment: Day | null;
  MonthlyPayment: Cents | null;
  /** As it is typed. */
  APR: string;
  Note: string;
}

const noteLength = 255;
const aprOf = (text: string): number => (text.trim() === "" ? 0 : Number(text));

export const installmentFields = (plan: Plan): InstallmentFields => ({
  DateAgreement: (plan.DateAgreement ?? null) as Day | null,
  DateFirstPayment: (plan.DateFirstPayment ?? null) as Day | null,
  MonthlyPayment: cents(plan.MonthlyPayment),
  APR: String(plan.APR ?? 0),
  Note: plan.Note ?? "",
});

export function installmentFaults(mine: InstallmentFields): Faults<InstallmentFields> {
  const apr = aprOf(mine.APR);
  return {
    APR:
      Number.isFinite(apr) && Math.abs(apr) <= 100_000_000
        ? null
        : "Please enter a valid annual percentage rate (APR).",
    Note: mine.Note.length > noteLength ? `At most ${noteLength} characters. Now ${mine.Note.length}.` : null,
  };
}

/** Of all fields, or of those that somebody changed. */
export const installmentBody = (fields: Partial<InstallmentFields>) => ({
  ...("DateAgreement" in fields && { DateAgreement: fields.DateAgreement ?? null }),
  ...("DateFirstPayment" in fields && { DateFirstPayment: fields.DateFirstPayment ?? null }),
  ...("MonthlyPayment" in fields && { MonthlyPayment: (fields.MonthlyPayment ?? 0) / 100 }),
  ...(fields.APR !== undefined && { APR: aprOf(fields.APR) }),
  ...(fields.Note !== undefined && { Note: fields.Note }),
});
