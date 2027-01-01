// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's account with the company that sends the statements, and that of a clinic (FormEbillSetup.cs): what a clinic has none of its
// own for is the practice's.
import type { Schemas } from "../../../api/types";

export type Ebill = Required<Schemas["Ebill"]>;
export type Address = Schemas["EbillAddress"];
export interface Draft {
  ClientAcctNumber: string;
  PracticeAddress: Address;
  RemitAddress: Address;
  UserName: string;
  Password: string;
}

export const addresses: readonly { value: Address; text: string }[] = [
  { value: "PracticePhysical", text: "Practice Physical" },
  { value: "PracticeBilling", text: "Practice Billing" },
  { value: "PracticePayTo", text: "Practice Pay To" },
  { value: "ClinicPhysical", text: "Clinic Physical" },
  { value: "ClinicBilling", text: "Clinic Billing" },
  { value: "ClinicPayTo", text: "Clinic Pay To" },
];

/** Without clinics the address of one, from a time when there were some, is that of the practice. */
const ofPractice = (address: Address, hasClinics: boolean): Address =>
  hasClinics ? address : (address.replace("Clinic", "Practice") as Address);

export const draftOf = (own: Ebill | undefined, practice: Ebill, hasClinics: boolean): Draft => ({
  ClientAcctNumber: own?.ClientAcctNumber || practice.ClientAcctNumber,
  PracticeAddress: ofPractice(own?.PracticeAddress ?? "PracticePhysical", hasClinics),
  RemitAddress: ofPractice(own?.RemitAddress ?? "PracticeBilling", hasClinics),
  UserName: "",
  Password: "",
});

/** The row as it is stored. A number that is the practice's is left blank, so that the clinic follows it. */
export const rowOf = ({ ClientAcctNumber, PracticeAddress, RemitAddress }: Draft, clinic: number, practice: Ebill) => ({
  ClientAcctNumber: clinic !== 0 && ClientAcctNumber === practice.ClientAcctNumber ? "" : ClientAcctNumber,
  PracticeAddress,
  RemitAddress,
});
