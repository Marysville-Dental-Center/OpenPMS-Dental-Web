// SPDX-License-Identifier: AGPL-3.0-or-later
// Which providers work in a clinic, as Providers.GetProvsForClinic has it.
import { isPrefOn, type Lists } from "./lists";

export type ClinicLists = Lists<"Prefs" | "ProviderClinicLinks" | "Userods" | "UserClinics">;

/** Neither the provider nor the provider's user is kept to other clinics. Without clinics everybody works in all. `0`: no clinic. */
export function worksIn(ClinicNum: number, ProvNum: number, lists: ClinicLists): boolean {
  if (isPrefOn(lists.Prefs, "EasyNoClinics")) return true;
  const links = lists.ProviderClinicLinks.filter((one) => one.ProvNum === ProvNum);
  if (links.length > 0 && !links.some((one) => one.ClinicNum === ClinicNum)) return false;
  const users = lists.Userods.filter((one) => one.ProvNum === ProvNum);
  return (
    users.length === 0 ||
    users.some(({ UserNum }) => {
      const own = lists.UserClinics.filter((one) => one.UserNum === UserNum);
      return own.length === 0 || own.some((one) => one.ClinicNum === ClinicNum);
    })
  );
}
