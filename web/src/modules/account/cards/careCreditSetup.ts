// SPDX-License-Identifier: AGPL-3.0-or-later
// What CareCredit's setup says of a purchase: the payment type at a clinic, and by whose merchant number it goes (FormPayment:455 and :1123).
import { isPrefOn, type Lists as Rows } from "../../../app/lists";

type Setup = Rows<"Programs" | "ProgramProperties" | "Prefs">;
const settingOf = ({ Programs, ProgramProperties }: Setup, name: string, ClinicNum: number): string => {
  const program = Programs.find(({ ProgName }) => ProgName === "CareCredit")?.ProgramNum;
  return (
    ProgramProperties.find(
      (one) => one.ProgramNum === program && one.PropertyDesc === name && (one.ClinicNum ?? 0) === ClinicNum,
    )?.PropertyValue ?? ""
  );
};

/** Providers have merchant numbers of their own. Only with clinics, as their numbers are kept by clinic. */
export const isByProvider = (setup: Setup): boolean =>
  !isPrefOn(setup.Prefs, "EasyNoClinics") && settingOf(setup, "CareCreditIsMerchantNumberByProv", 0) === "1";

/** 0 where none is chosen for the clinic. */
export const careCreditType = (setup: Setup, ClinicNum: number): number =>
  Number(settingOf(setup, "CareCreditPaymentType", ClinicNum)) || 0;

/** Those of the splits; without one the patient's, or any at the clinic where the practice wants payments split strictly. */
export const providersToAsk = (
  splits: readonly { ProvNum?: number | null | undefined }[],
  { own, atClinic, isStrict }: { own: number; atClinic: readonly number[]; isStrict: boolean },
): readonly number[] => {
  const all = [...new Set(splits.map(({ ProvNum }) => ProvNum ?? 0).filter((one) => one > 0))];
  if (all.length > 0) return all;
  return isStrict || !own ? atClinic : [own];
};
