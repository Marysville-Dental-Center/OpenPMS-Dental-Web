// SPDX-License-Identifier: AGPL-3.0-or-later
// What a letter of Letter Merge can say (FormLetterMergeEdit: FillPatSelect, FillListReferral, FillListOther), by the names that stand in its template.
import { nameInTemplate } from "./values";

const words = (text: string) => text.trim().split(/\s+/);
export const groups = [
  {
    title: "Patient Fields",
    prefix: "",
    names:
      words(`PatNum LName FName MiddleI Preferred Title Salutation Address Address2 City State Zip HmPhone WkPhone WirelessPhone Birthdate Email SSN
      Gender PatStatus Position CreditType BillingType ChartNumber PriProv SecProv FeeSched ApptModNote AddrNote EstBalance FamFinUrgNote Guarantor
      ImageFolder MedUrgNote NextAptNum SchoolName StudentStatus MedicaidID Bal_0_30 Bal_31_60 Bal_61_90 BalOver90 InsEst BalTotal EmployerNum Race
      County GradeSchool GradeLevel Urgency DateFirstVisit`),
  },
  {
    title: "Referred From",
    prefix: "referral.",
    names:
      words(`LName FName MName Title Address Address2 City ST Zip Telephone Phone2 Email IsHidden NotPerson PatNum ReferralNum Specialty SSN UsingTIN
      Note`),
  },
  {
    title: "Other",
    prefix: "",
    names:
      words(`TPResponsPartyNameFL TPResponsPartyAddress TPResponsPartyCityStZip SiteDescription DateOfLastSavedTP DateRecallDue CarrierName
      CarrierAddress CarrierAddress2 CarrierCityStZip SubscriberNameFL SubscriberID NextSchedAppt Age`),
  },
] as const;

const known: ReadonlySet<string> = new Set(groups.flatMap(({ prefix, names }) => names.map((name) => prefix + name)));
/** Of another version or an import. They stay until somebody takes them out. */
export const othersIn = (fields: readonly string[]): string[] => fields.filter((name) => !known.has(name));

/** In the order of the lists, whatever was ticked first: so a new template has them as one reads them here. */
export const inOrder = (fields: readonly string[]): string[] => [
  ...[...known].filter((name) => fields.includes(name)),
  ...othersIn(fields),
];
export const inTemplate = (fields: readonly string[]): string[] => inOrder(fields).map(nameInTemplate);

/** One of the patient or of the referral has to be among them, as the API wants it. */
export const isEnough = (fields: readonly string[]): boolean =>
  fields.some((name) => !(groups[2].names as readonly string[]).includes(name));
