// SPDX-License-Identifier: AGPL-3.0-or-later
// The eight sections of Edit patient, what of them the practice shows, and which fields can't be changed and why.
import type { Schemas } from "../../../api/types";
import { prefOf } from "../../../app/lists";
import { elsewhere, mayChooseFees } from "../../../app/otherProgram";
import type { Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { type Draft, type Field, isBirthdateHidden } from "./draft";
import { type EditLists, hasDoseSpot, hasProgram, isOn, isShownOnly, regionOf } from "./lists";

type Window = Schemas["PatientEditWindow"];

export const sectionNames = [
  "Name",
  "Address and phone",
  "Billing and providers",
  "Relationships",
  "Emergency",
  "Public health",
  "Hospitals",
  "Other",
] as const;
export type SectionName = (typeof sectionNames)[number];

export interface FieldShown {
  field: Field;
  label: string;
}
const shown = (field: Field, label: string, isThere = true): readonly FieldShown[] =>
  isThere ? [{ field, label }] : [];

/** With the labels of the window. A section that the practice has hidden isn't there; one without an entry here isn't made of fields. */
export function sectionsOf(answer: Window, lists: EditLists): Partial<Record<SectionName, readonly FieldShown[]>> {
  const region = regionOf(lists);
  const isCanada = region === "CA";
  const hasEhr = isOn(lists, "ShowFeatureEhr");
  const { PatNum, SuperFamily, Guarantor } = answer.Patient;
  const isGuarantor = Guarantor === PatNum;
  return {
    Name: [
      ...shown("LName", "Last Name"),
      ...shown("FName", "First Name"),
      ...shown("Preferred", "Preferred Name"),
      ...shown("MiddleI", "Middle Initial"),
      ...shown("Title", "Title (Mr., Ms.)"),
      ...shown("Salutation", "Salutation (Dear __)"),
      ...shown("Pronoun", "Preferred Pronoun", isOn(lists, "ShowPreferredPronounsForPats")),
      ...shown("MotherMaidenFname", "Mother's Maiden First Name", hasEhr),
      ...shown("MotherMaidenLname", "Mother's Maiden Last Name", hasEhr),
      ...shown("PatStatus", "Status"),
      ...shown("Gender", "Gender"),
      ...shown("Position", "Position"),
      ...shown("Birthdate", "Birthdate"),
      ...shown("DateTimeDeceased", "Date-Time Deceased", hasEhr),
      ...shown("SSN", isCanada ? "SIN" : "SS#"),
    ],
    "Address and phone": [
      ...shown("Address", "Address"),
      ...shown("Address2", "Address2"),
      ...shown("Zip", isCanada ? "Postal Code" : region === "GB" ? "Postcode" : "Zip"),
      ...shown("City", "City"),
      ...shown("State", isCanada ? "Province" : "ST", region !== "GB"),
      ...shown("HmPhone", "Home Phone"),
      ...shown("WirelessPhone", "Wireless Phone"),
      ...shown("TxtMsgOk", "Text OK"),
      ...shown("WkPhone", "Work Phone"),
      ...shown("PreferContactMethod", "Prefer Contact Method"),
      ...shown("Email", "E-mail Addresses"),
      ...shown("PreferConfirmMethod", "Prefer Confirm Method"),
      ...shown("PreferRecallMethod", "Prefer Recall Method"),
      ...shown("IsOutOfTexts", "Exclude from automated texts"),
      ...shown("IsOutOfEmail", "Exclude from automated e-mail"),
      ...shown("AddrNote", "Address and Phone Notes"),
    ],
    "Billing and providers": [
      ...shown("CreditType", "Credit Type (a,b,c)"),
      ...shown("BillingType", "Billing Type"),
      ...shown("PriProv", "Primary Provider"),
      ...shown("SecProv", "Secondary Provider"),
      ...shown("FeeSched", "Fee Schedule (rarely used)"),
      ...shown(
        "HasSuperBilling",
        "Included in super family billing",
        isOn(lists, "ShowFeatureSuperfamilies") && Boolean(SuperFamily) && isGuarantor,
      ),
      ...shown("HasSignedTil", "Signed Truth in Lending"),
      ...shown("IsApptScheduleRestricted", "Appointment scheduling is restricted"),
    ],
    Relationships: shown("Guardians", "Family relationships"),
    Emergency: [...shown("ICEName", "Emergency Name"), ...shown("ICEPhone", "Emergency Phone")],
    ...(!isOn(lists, "EasyHidePublicHealth") && {
      "Public health": [
        ...shown("Races", "Race and ethnicity"),
        ...shown("County", "County"),
        ...shown("Site", "Site (or Grade School)"),
        ...shown("GradeLevel", "Grade Level"),
        ...shown("Urgency", "Treatment Urgency"),
        ...shown("ResponsParty", "Responsible Party"),
        ...shown("SexualOrientation", "Sexual Orientation"),
        ...shown("GenderIdentity", "Gender Identity"),
      ],
    }),
    ...(!isOn(lists, "EasyHideHospitals") && {
      Hospitals: [
        ...shown("Ward", "Ward"),
        ...shown("AdmitDate", "Admit Date"),
        ...shown("DischargeDate", "Discharge Date"),
      ],
    }),
    Other: [
      ...shown("DateFirstVisit", "Date of First Visit"),
      ...shown("AskToArriveEarly", "Ask To Arrive Early"),
      ...shown("Language", "Language"),
      ...shown("ChartNumber", "ChartNumber"),
      ...shown("ClinicNum", "Clinic", !isOn(lists, "EasyNoClinics")),
      ...shown("SpecialtyDefNum", "Specialty"),
      ...shown("MedicaidID", "Medicaid ID", !isOn(lists, "EasyHideMedicaid")),
      ...shown("MedicaidState", "Medicaid State", !isOn(lists, "EasyHideMedicaid")),
      ...shown("StudentStatus", "Student Status", !isCanada),
      ...shown("CanadianEligibilityCode", "Eligibility Exception Code", isCanada),
      ...shown("SchoolName", isCanada ? "Name of School" : "College Name"),
      ...shown("EmployerName", "Employer"),
      ...shown("Country", "Country"),
      ...shown("TrophyFolder", "Trophy Folder", hasProgram(lists, "TrophyEnhanced")),
      ...shown("SharesHistory", "DoseSpot Access Medication History Consent", hasDoseSpot(lists)),
    ],
  };
}

/** The label of every field that is there. */
export const labelsOf = (answer: Window, lists: EditLists): Partial<Record<Field, string>> =>
  Object.fromEntries(
    Object.values(sectionsOf(answer, lists)).flatMap((fields) => fields.map(({ field, label }) => [field, label])),
  );

/** A field that can only be read says why: a permission, a value that is masked, or what can't be taken back. */
export function locksOf(
  answer: Window,
  before: Draft,
  lists: EditLists,
  missing: Rights["missing"],
): Partial<Record<Field, Blocked>> {
  const { PriProv } = answer.Patient;
  const locks: Partial<Record<Field, Blocked>> = {
    BillingType: missing("PatientBillingEdit"),
    HasSuperBilling: missing("PatientBillingEdit"),
    FeeSched: mayChooseFees(lists) ? {} : { why: elsewhere },
    IsApptScheduleRestricted: missing("PatientApptRestrict"),
    // Somebody without one yet may be given one.
    PriProv: PriProv ? missing("PatPriProvEdit") : {},
    SSN: isSsnHidden(before) ? { why: "Use View first.", ...missing("PatientSSNView") } : {},
    Birthdate:
      isBirthdateHidden(answer) && !before.Birthdate ? { why: "Use View first.", ...missing("PatientDOBView") } : {},
    SharesHistory: before.SharesHistory ? { why: "The consent can't be taken back here." } : missing("RxCreate"),
  };
  return Object.fromEntries(Object.entries(locks).filter(([, { needs, why }]) => needs || why));
}

export const isSsnHidden = ({ SSN }: Draft): boolean => /^x/i.test(SSN);

/** Why Save is off as a whole. */
export function saveLock(answer: Window, lists: EditLists, missing: Rights["missing"]): Blocked {
  if (isShownOnly(lists)) return { why: "Patients are changed in the other program." };
  return answer.Patient.PatStatus === "Archived" ? missing("ArchivedPatientEdit") : {};
}

/** Referred From has a save of its own. */
export const referredFromLock = (answer: Window, missing: Rights["missing"]): Blocked => ({
  ...missing("RefAttachAdd"),
  ...(answer.Patient.PatStatus === "Archived" && missing("ArchivedPatientEdit")),
});

/** The box that copies billing and providers would change another member's primary provider, or their fee schedule where none is chosen here. */
export function billingSameLock(
  { Patient: patient, Family }: Window,
  now: Draft,
  lists: EditLists,
  missing: Rights["missing"],
): Blocked {
  const others = Family.Members.filter((one) => one.PatNum !== patient.PatNum);
  if (!mayChooseFees(lists) && others.some((one) => (one.FeeSched ?? 0) !== now.FeeSched)) return { why: elsewhere };
  return others.some((one) => (one.PriProv ?? 0) !== now.PriProv) ? missing("PatPriProvEdit") : {};
}

/** Another clinic for a new patient: its usual billing type is offered when the patient has another one. */
export function clinicBillingType(now: Draft, lists: EditLists): { text: string; BillingType: number } | undefined {
  const own = lists.ClinicPrefs.find(
    (one) => one.ClinicNum === now.ClinicNum && one.PrefName === "PracticeDefaultBillType",
  )?.ValueString;
  const BillingType = Number(own || prefOf(lists.Prefs, "PracticeDefaultBillType"));
  const nameOf = (DefNum: number) => lists.Defs.find((one) => one.DefNum === DefNum)?.ItemName;
  const name = nameOf(BillingType);
  if (BillingType === now.BillingType || !name) return undefined;
  const text = `The selected billing type does not match the selected clinic's default billing type. Would you like to change this patient's billing type from ${nameOf(now.BillingType) ?? ""} to ${name}?`;
  return { text, BillingType };
}
