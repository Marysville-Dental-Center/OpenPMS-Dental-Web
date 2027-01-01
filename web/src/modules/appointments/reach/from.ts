// SPDX-License-Identifier: AGPL-3.0-or-later
// From which address an email goes out (EmailAddresses.cs): one that is chosen, or that of the patient's clinic.
import { type ListRows, type Lists, prefOf } from "../../../app/lists";

export type FromLists = Lists<"Prefs" | "Clinics" | "EmailAddresses">;
type Address = ListRows["EmailAddresses"];

const byNumber = ({ EmailAddresses }: FromLists, number: number | null | undefined): Address | undefined =>
  number ? EmailAddresses.find((one) => one.EmailAddressNum === number) : undefined;
const hasClinics = ({ Prefs }: FromLists) => prefOf(Prefs, "EasyNoClinics") === "0";

/** That of the clinic, else of the practice, else the first that belongs to nobody. */
export function usualAddress(ClinicNum: number | null, lists: FromLists): Address | undefined {
  const clinic = hasClinics(lists) ? lists.Clinics.find((one) => one.ClinicNum === ClinicNum) : undefined;
  return (
    byNumber(lists, clinic?.EmailAddressNum) ??
    byNumber(lists, Number(prefOf(lists.Prefs, "EmailDefaultAddressNum"))) ??
    lists.EmailAddresses.find((one) => !one.UserNum)
  );
}

/** What one may choose beside "Practice/Clinic": one's own first. */
export function addressChoices(UserNum: number, lists: FromLists): readonly { value: number; text: string }[] {
  const left = new Set([
    ...["EmailDefaultAddressNum", "EmailNotifyAddressNum"].map((name) => Number(prefOf(lists.Prefs, name))),
    // every clinic: an address of one is nobody's to choose.
    ...(hasClinics(lists) ? lists.Clinics.map((one) => one.EmailAddressNum ?? 0) : []),
  ]);
  const own = (one: Address) => one.UserNum === UserNum;
  return [
    { value: 0, text: "Practice/Clinic" },
    ...lists.EmailAddresses.filter((one) => !left.has(one.EmailAddressNum) && (!one.UserNum || own(one)))
      .toSorted((one, other) => Number(own(other)) - Number(own(one)))
      .map((one) => ({ value: one.EmailAddressNum, text: one.SenderAddress || one.EmailUsername })),
  ];
}

/** Which goes into the message: a clinic can have a name of its own before the address. */
export function fromFor(
  chosen: number,
  ClinicNum: number | null,
  lists: FromLists,
): { EmailAddressNum: number; FromAddress?: string } | null {
  const address = chosen ? byNumber(lists, chosen) : usualAddress(ClinicNum, lists);
  if (!address) return null;
  const { EmailAddressNum, SenderAddress } = address;
  const alias = chosen ? "" : lists.Clinics.find((one) => one.ClinicNum === ClinicNum)?.EmailAliasOverride;
  return {
    EmailAddressNum,
    ...(alias && /^[^<>]+$/.test(SenderAddress) && { FromAddress: `${alias} <${SenderAddress}>` }),
  };
}
