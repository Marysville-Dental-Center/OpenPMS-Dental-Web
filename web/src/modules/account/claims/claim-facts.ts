// SPDX-License-Identifier: AGPL-3.0-or-later
// What the cards of a claim say: names with their values, the states that somebody has noted, and what is still expected.
import type { Schemas } from "../../../api/types";
import { timeText } from "../../../ui/dates";
import { type Cents, showMoney } from "../../../ui/money";
import { timeFrom } from "../../../ui/times";
import type { Lists } from "../lists";
import { cents, date } from "../words";
import { attachedKinds, flagsOf, prosthesisOf, wayOf } from "./claim-more";
import type { Data } from "./claim-rows";
import { typeText } from "./claim-state";

export type Fact = { name: string; value: string };
type Claim = Data["Claim"];

/** As Open PMS writes them. */
const relations: Readonly<Record<Schemas["Relat"], string>> = {
  Self: "Self",
  Spouse: "Spouse",
  Child: "Child",
  Employee: "Employee",
  HandicapDep: "Handicapped Dependent",
  SignifOther: "Significant Other",
  InjuredPlaintiff: "Injured Plaintiff",
  LifePartner: "Life Partner",
  Dependent: "Dependent",
};
export const relationChoices = (Object.keys(relations) as Schemas["Relat"][]).map((value) => ({
  value,
  text: relations[value],
}));

const places: Readonly<Record<Schemas["PlaceOfService"], string>> = {
  Office: "Office",
  PatientsHome: "Patient's Home",
  InpatHospital: "Inpatient Hospital",
  OutpatHospital: "Outpatient Hospital",
  SkilledNursFac: "Skilled Nursing Facility",
  CustodialCareFacility: "Custodial Care Facility",
  OtherLocation: "Other Location",
  MobileUnit: "Mobile Unit",
  School: "School",
  MilitaryTreatFac: "Military Treatment Facility",
  FederalHealthCenter: "Federal Health Center",
  PublicHealthClinic: "Public Health Clinic",
  RuralHealthClinic: "Rural Health Clinic",
  EmergencyRoomHospital: "Emergency Room, Hospital",
  AmbulatorySurgicalCenter: "Ambulatory Surgical Center",
  TelehealthOutsideHome: "Telehealth Outside Home",
  TelehealthInHome: "Telehealth In Home",
  OutreachSiteOrStreet: "Outreach Site or Street",
};
export const placeChoices = (Object.keys(places) as Schemas["PlaceOfService"][]).map((value) => ({
  value,
  text: places[value],
}));

/** In the claim one letter stands for it. */
export const accidentChoices = [
  { value: "", text: "No" },
  { value: "A", text: "Auto" },
  { value: "E", text: "Employment" },
  { value: "O", text: "Other" },
] as const;
export const prosthesisChoices = [
  { value: "N", text: "No" },
  { value: "I", text: "Initial" },
  { value: "R", text: "Replacement" },
] as const;
const textOf = (choices: readonly { value: string; text: string }[], value: string | undefined): string =>
  choices.find((one) => one.value === (value ?? ""))?.text ?? value ?? "";

/** "Sample Insurance, Sample PPO" */
export function planName({ InsPlans }: Pick<Data, "InsPlans">, PlanNum: number | null | undefined, lists: Lists) {
  const plan = PlanNum ? InsPlans.find((one) => one.PlanNum === PlanNum) : undefined;
  return plan ? [lists.carrier(plan.CarrierNum), plan.GroupName].filter(Boolean).join(", ") : "";
}

/** "Spouse of Jay Demo", and "Self" for somebody's own plan. */
function relationOf(
  { InsSubs, People }: Data,
  InsSubNum: number | null | undefined,
  relation: Claim["PatRelat"],
): string {
  const text = relations[relation ?? "Self"];
  const Subscriber = InsSubs.find((one) => one.InsSubNum === InsSubNum)?.Subscriber;
  const person = People.find((one) => one.PatNum === Subscriber);
  return !person || relation === "Self" || !relation ? text : `${text} of ${person.FName} ${person.LName}`;
}

/** The first card: who pays, and the days. */
export function claimFacts(data: Data, lists: Lists): readonly Fact[] {
  const { Claim } = data;
  const other = planName(data, Claim.PlanNum2, lists);
  return [
    { name: "Insurance Plan", value: data.IsPlanGone ? "The plan is gone" : planName(data, Claim.PlanNum, lists) },
    { name: "Relationship", value: relationOf(data, Claim.InsSubNum, Claim.PatRelat) },
    { name: "Claim Type", value: typeText(Claim.ClaimType) },
    {
      name: "ClaimForm",
      value: lists.find("ClaimForms", "ClaimFormNum", Claim.ClaimForm)?.Description ?? "",
    },
    { name: "Other Coverage", value: other || "None" },
    { name: "Date of Service", value: date(Claim.DateService) },
    { name: "Date Orig Sent", value: date(Claim.DateSentOrig) },
    { name: "Date Sent", value: date(Claim.DateSent) },
    { name: "Billing Provider", value: lists.provider(Claim.ProvBill) },
    { name: "Treating Provider", value: lists.provider(Claim.ProvTreat) },
    ...(lists.hasClinics ? [{ name: "Clinic", value: lists.clinic(Claim.ClinicNum)?.Abbr ?? "Unassigned" }] : []),
  ];
}

/** What the insurance is told beside the procedures. */
export function generalFacts(data: Data, lists: Lists, referral = ""): readonly Fact[] {
  const { Claim } = data;
  const prosthesis = prosthesisOf(data, lists);
  const yesOrNo = (isSo: boolean) => (isSo ? "Yes" : "No");
  return [
    { name: "Place of Service", value: places[Claim.PlaceService ?? "Office"] },
    { name: "Employment Related", value: Claim.EmployRelated ?? "Unknown" },
    { name: "Accident Related", value: textOf(accidentChoices, Claim.AccidentRelated) },
    { name: "Crown, Bridge, or Denture", value: textOf(prosthesisChoices, prosthesis.code) || "Not chosen" },
    ...(prosthesis.prior ? [{ name: "Prior Date of Placement", value: date(prosthesis.prior) }] : []),
    { name: "Is For Ortho", value: yesOrNo(Claim.IsOrtho ?? false) },
    ...(Claim.OrthoDate ? [{ name: "Date of Placement", value: date(Claim.OrthoDate) }] : []),
    ...(Claim.OrthoTotalM || Claim.OrthoRemainM
      ? [{ name: "Months Total, Months Remaining", value: `${Claim.OrthoTotalM ?? 0}, ${Claim.OrthoRemainM ?? 0}` }]
      : []),
    ...(referral ? [{ name: "Referring Provider", value: referral }] : []),
    { name: "Referral Number", value: Claim.RefNumString ?? "" },
    { name: "Predeterm Number", value: Claim.PreAuthString ?? "" },
    { name: "Claim Note (this will show on the claim when submitted)", value: Claim.ClaimNote ?? "" },
  ];
}

export function miscFacts({ Claim, PreparedClaimIdentifier }: Data): readonly Fact[] {
  return [
    { name: "Correction Type", value: Claim.CorrectionType ?? "Original" },
    { name: "Claim Identifier (CLM01)", value: Claim.ClaimIdentifier || (PreparedClaimIdentifier ?? "") },
    { name: "Prior Authorization", value: Claim.PriorAuthorizationNumber ?? "" },
    { name: "Original Ref. Num", value: Claim.OrigRefNum ?? "" },
    ...(Claim.ShareOfCost ? [{ name: "Share of Cost Amount", value: showMoney(cents(Claim.ShareOfCost)) }] : []),
    ...(Claim.MedType && Claim.MedType !== "Dental" ? [{ name: "Med/Dent", value: Claim.MedType }] : []),
  ];
}

/** What is said to be sent separately: by mail, or as files with a number. */
export function separateFacts(data: Data): readonly Fact[] {
  const { Radiographs, AttachedImages, AttachedModels, AttachedFlags, AttachmentID } = data.Claim;
  const flags = flagsOf(AttachedFlags);
  const counts = [
    { name: "Radiographs", value: String(Radiographs || "") },
    { name: "Oral Images", value: String(AttachedImages || "") },
    { name: "Models", value: String(AttachedModels || "") },
  ].filter((one) => one.value);
  const kinds = attachedKinds.filter((one) => flags.includes(one.flag)).map((one) => one.text);
  const all = [...counts, ...(kinds.length > 0 ? [{ name: "Also", value: kinds.join(", ") }] : [])];
  return [
    ...all,
    ...(all.length > 0
      ? [{ name: "How they are sent", value: wayOf(data, flags) === "Mail" ? "By Mail" : "Electronically" }]
      : []),
    ...(AttachmentID ? [{ name: "Attachment ID Number", value: AttachmentID }] : []),
  ];
}

export interface Tracked {
  key: number;
  when: string;
  /** As the API writes it, to sort by. */
  at: string;
  description: string;
  error: string;
  note: string;
  user: string;
}

/** Status History, in its order in time. */
export const trackedRows = (
  { Trackings }: Data,
  lists: Lists,
  userName: (UserNum: number | null | undefined) => string,
): readonly Tracked[] =>
  Trackings.map((one) => {
    const at = one.DateTimeEntry ?? "";
    const minutes = timeFrom(at.slice(11, 19));
    return {
      key: one.ClaimTrackingNum ?? 0,
      when: [date(at.slice(0, 10)), minutes === null ? "" : timeText(minutes)].filter(Boolean).join(" "),
      at,
      description: lists.defName(one.TrackingDefNum),
      error: lists.defName(one.TrackingErrorDefNum),
      note: one.Note ?? "",
      user: userName(one.UserNum),
    };
  }).toSorted((one, other) => one.at.localeCompare(other.at));

/** Money that insurance paid on this claim and that is on no insurance payment yet. */
export const notFinalized = ({ ClaimProcs }: Pick<Data, "ClaimProcs">): Cents =>
  ClaimProcs.filter((one) => !one.ClaimPaymentNum).reduce((all, one) => all + cents(one.InsPayAmt), 0);

/** What stands where no payment is. */
export function noPaymentText(data: Data): string {
  const expected = cents(data.Totals.InsPayEst);
  const waiting = notFinalized(data);
  if (waiting > 0)
    return `${showMoney(waiting)} was entered and is on no insurance payment yet. Finalize Payment adds the check.`;
  if (data.Claim.ClaimType === "PreAuth") return "A preauthorization brings an estimate, and no payment.";
  return `${showMoney(expected)} is expected. Enter Payment as total or by procedure when it comes.`;
}
