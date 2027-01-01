// SPDX-License-Identifier: AGPL-3.0-or-later
// What must be chosen before a report can be made. The API would refuse it, and the old windows said it before they closed.
import { isPrefOn, type Lists, prefOf } from "../../app/lists";
import { addDays, type Day } from "../../ui/dates";
import type { Choices, Definition } from "./choices";
import type { RunRequest } from "./run";

type Prefs = Lists<"Prefs">["Prefs"];

/** `body`: what would be asked, with the days of the entry. In words; nothing when it can be asked. */
export function missingFor(
  { Report }: Pick<Definition, "Report">,
  { text, options }: Choices,
  { DateFrom, DateTo }: RunRequest,
  prefs: Prefs,
  today: Day,
): string | undefined {
  const has = (name: string) => ((options[name] as unknown[] | string | undefined)?.length ?? 0) > 0;
  const hasText = (name: string) => typeof options[name] === "string" && options[name].trim() !== "";
  switch (Report) {
    case "PatientNotes":
      return text?.trim() ? undefined : "Enter the words to look for in the patients' notes.";
    case "Capitation":
      return text?.trim() ? undefined : "Enter the carrier, or a part of its name.";
    case "ProcedureCodes":
      return options.FeeSchedNum ? undefined : "Choose a fee schedule.";
    case "RawPopulationData":
      return has("BrokenAdjTypes") ? undefined : "Choose the adjustment types for broken appointments.";
    case "BrokenAppointments": {
      const isByPractice = (options.CountedBy ?? "Practice") === "Practice";
      const isProcedure = !["", "0", "None"].includes(prefOf(prefs, "BrokenApptProcedure"));
      const isByAdjustment = isByPractice
        ? !isProcedure && isPrefOn(prefs, "BrokenApptAdjustment")
        : options.CountedBy === "Adjustments";
      const usual = Number(prefOf(prefs, "BrokenAppointmentAdjustmentType")) > 0;
      return isByAdjustment && !usual && !has("AdjTypes")
        ? "Choose the adjustment types for broken appointments."
        : undefined;
    }
    case "PatientsRaw":
    case "ReferralsRaw":
      return has("Fields") || has("ReferralFields") ? undefined : "Choose at least one column.";
    case "EhrPatientList":
      return has("Where") ? undefined : "Set at least one condition.";
    case "InsuranceAging":
      return (hasText("Carrier") || hasText("GroupName")) && options.OutstandingClaims !== true
        ? "Carrier and group count only with patients with outstanding claims. Choose these, or empty both."
        : undefined;
    case "AgingAR":
      return options.ExcludeIncomeTransfers === true && options.ByFamily === false
        ? "Income transfers can be left out only when the report is grouped by family."
        : undefined;
    case "TreatmentFinder":
      return hasText("ProcCodeTo") && !hasText("ProcCodeFrom") ? "Enter also the code to begin with." : undefined;
    case "Birthdays":
      return DateFrom && DateTo && addDays(DateFrom, 364) < DateTo ? "Date range must not exceed 1 year." : undefined;
    case "NetProductionDetail": {
      const isMore = DateFrom && DateTo && DateFrom !== DateTo && DateFrom <= today && today <= DateTo;
      return isMore && !isPrefOn(prefs, "NetProdDetailUseSnapshotToday")
        ? "This report can't be made for today together with other days. Choose today alone, or an end before today."
        : undefined;
    }
    case "ProviderPayroll":
      return options.IsDetailed === true && DateTo && DateTo >= today && !isPrefOn(prefs, "ProviderPayrollAllowToday")
        ? "The detailed payroll can't have today in it. Choose an end before today."
        : undefined;
    default:
      return undefined;
  }
}
