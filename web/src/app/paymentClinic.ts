// SPDX-License-Identifier: AGPL-3.0-or-later
// The clinic that a new payment, an income transfer or a card's charge is booked to ("Default Clinic for patient payments"; ControlAccount.cs,
// FormIncomeTransferManage.cs, PaymentEdit.cs).
import { isPrefOn, type Lists, prefOf } from "./lists";

/** What the practice has chosen (`PaymentClinicSetting`). */
const patients = "1";
const exceptHeadquarters = "2";

/**
 * `here` is `useClinicHere()`; while that is `undefined`, so is this wherever it goes by it, and nothing may be booked. Without clinics it is
 * always 0, also for a patient who still has one from before. As in the Windows app nobody asks whether the person may work in the patient's clinic.
 */
export function paymentClinicOf(
  lists: Lists<"Prefs">,
  here: number | undefined,
  patient: { ClinicNum?: number | null },
): number | undefined {
  if (isPrefOn(lists.Prefs, "EasyNoClinics")) return 0;
  const own = patient.ClinicNum ?? 0;
  const setting = prefOf(lists.Prefs, "PaymentClinicSetting");
  if (setting === patients) return own;
  return setting === exceptHeadquarters && here === 0 ? own : here;
}
