// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields that a claim form can have (FormClaimFormItemEdit.cs, FillFieldNames), and what kind of thing each shows
// (FormClaimFormEdit.cs, FillDisplayStrings).
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => from + at);

const single =
  "FixedText IsPreAuth IsStandardClaim ShowPreauthorizationIfPreauth IsMedicaidClaim IsGroupHealthPlan PreAuthString PriorAuthString PriInsCarrierName PriInsAddress PriInsAddress2 PriInsAddressComplete PriInsCity PriInsElectID PriInsST PriInsZip OtherInsExists OtherInsNotExists OtherInsExistsDent OtherInsExistsMed OtherInsSubscrLastFirst OtherInsSubscrDOB OtherInsSubscrIsMale OtherInsSubscrIsFemale OtherInsSubscrIsGenderUnknown OtherInsSubscrGender OtherInsSubscrID OtherInsGroupNum OtherInsRelatIsSelf OtherInsRelatIsSpouse OtherInsRelatIsChild OtherInsRelatIsOther OtherInsCarrierName OtherInsAddress OtherInsCity OtherInsElectID OtherInsST OtherInsZip SubscrLastFirst SubscrLastName SubscrFirstName SubscrAddress SubscrAddress2 SubscrAddressComplete SubscrCity SubscrST SubscrZip SubscrPhone SubscrDOB SubscrIsMale SubscrIsFemale SubscrIsGenderUnknown SubscrIsMarried SubscrIsSingle SubscrID SubscrIDStrict SubscrIsFTStudent SubscrIsPTStudent SubscrGender GroupNum GroupName DivisionNo EmployerName RelatIsSelf RelatIsSpouse RelatIsChild RelatIsOther Relationship IsFTStudent IsPTStudent IsStudent CollegeName PatientLastFirst PatientLastFirstMiCommas PatientFirstMiddleLast PatientFirstName PatientMiddleName PatientLastName PatientAddress PatientAddress2 PatientAddressComplete PatientCity PatientST PatientZip PatientPhone PatientDOB PatientIsMale PatientIsFemale PatientIsGenderUnknown PatientGender PatientGenderLetter PatientIsMarried PatientIsSingle PatIDFromPatPlan PatientSSN PatientMedicaidID PatientID-MedicaidOrSSN PatientPatNum PatientChartNum TotalFee Remarks PatientRelease PatientReleaseDate PatientAssignment PatientAssignmentDate PlaceIsOffice PlaceIsHospADA2002 PlaceIsExtCareFacilityADA2002 PlaceIsOtherADA2002 PlaceIsInpatHosp PlaceIsOutpatHosp PlaceIsAdultLivCareFac PlaceIsSkilledNursFac PlaceIsPatientsHome PlaceIsOtherLocation PlaceNumericCode IsRadiographsAttached RadiographsNumAttached RadiographsNotAttached IsEnclosuresAttached AttachedImagesNum AttachedModelsNum IsNotOrtho IsOrtho DateOrthoPlaced MonthsOrthoRemaining MonthsOrthoTotal IsNotProsth IsInitialProsth IsNotReplacementProsth IsReplacementProsth DatePriorProsthPlaced IsOccupational IsNotOccupational IsAutoAccident IsNotAutoAccident IsOtherAccident IsNotOtherAccident IsNotAccident IsAccident AccidentDate AccidentST BillingDentist BillingDentistMedicaidID BillingDentistProviderID BillingDentistNPI BillingDentistLicenseNum BillingDentistSSNorTIN BillingDentistNumIsSSN BillingDentistNumIsTIN BillingDentistPh123 BillingDentistPh456 BillingDentistPh78910 BillingDentistPhoneFormatted BillingDentistPhoneRaw PayToDentistAddress PayToDentistAddress2 PayToDentistCity PayToDentistST PayToDentistZip PayToDentistPh123 PayToDentistPh456 PayToDentistPh78910 PayToDentistPhoneFormatted PayToDentistPhoneRaw TreatingDentist TreatingDentistFName TreatingDentistLName TreatingDentistSignature TreatingDentistSigDate TreatingDentistMedicaidID TreatingDentistProviderID TreatingDentistNPI TreatingDentistLicense TreatingDentistAddress TreatingDentistAddress2 TreatingDentistCity TreatingDentistST TreatingDentistZip TreatingDentistPh123 TreatingDentistPh456 TreatingDentistPh78910 TreatingDentistPhoneRaw TreatingProviderSpecialty ReferringProvNPI ReferringProvNameFL DateService TotalPages MedInsCrossoverIndicator MedInsAName MedInsAPlanID MedInsARelInfo MedInsAAssignBen MedInsAPriorPmt MedInsAAmtDue MedInsAOtherProvID MedInsAInsuredName MedInsARelation MedInsAInsuredID MedInsAGroupName MedInsAGroupNum MedInsAAuthCode MedInsAEmployer MedInsBName MedInsBPlanID MedInsBRelInfo MedInsBAssignBen MedInsBPriorPmt MedInsBAmtDue MedInsBOtherProvID MedInsBInsuredName MedInsBRelation MedInsBInsuredID MedInsBGroupName MedInsBGroupNum MedInsBAuthCode MedInsBEmployer MedInsCName MedInsCPlanID MedInsCRelInfo MedInsCAssignBen MedInsCPriorPmt MedInsCAmtDue MedInsCOtherProvID MedInsCInsuredName MedInsCRelation MedInsCInsuredID MedInsCGroupName MedInsCGroupNum MedInsCAuthCode MedInsCEmployer MedUniformBillType MedAdmissionTypeCode MedAdmissionSourceCode MedPatientStatusCode MedAccidentCode ICDindicator AcceptAssignmentY AcceptAssignmentN ClaimIdentifier OrigRefNum CorrectionType DateIllnessInjuryPreg DateIllnessInjuryPregQualifier DateLastSRP DateOther DateOtherQualifier HospitalizationDateFrom HospitalizationDateTo IsOutsideLab IsNotOutsideLab OutsideLabFee".split(
    " ",
  );
/** Of each of the 15 procedures: P1Code. */
const ofProcedure =
  "Area Code CodeAndMods CodeMod1 CodeMod2 CodeMod3 CodeMod4 Date Description Diagnosis DiagnosisPoint eClaimNote Fee FeeMinusLab IsEmergency Lab Minutes PlaceNumericCode RevCode SupplementalInfo Surface System SystemAndTeeth ToothNumber ToothNumOrArea TreatDentMedicaidID TreatProvNPI TreatProvSpecialty UnitQty UnitQtyOrCount".split(
    " ",
  );
const values = range(39, 41).flatMap((number) => ["a", "b", "c", "d"].map((letter) => `${number}${letter}`));
const diagnoses = [1, 2, 3, 4, ..."ABCDEFGHIJKL"];

export const fieldNames: readonly string[] = [
  ...[
    ...single,
    ...range(1, 32).map((number) => `Miss${number}`),
    ...range(18, 28).map((number) => `MedConditionCode${number}`),
    ...values.flatMap((value) => [`MedValCode${value}`, `MedValAmount${value}`]),
    ...diagnoses.map((one) => `Diagnosis${one}`),
  ].toSorted((one, other) => one.localeCompare(other)),
  ...range(1, 15).flatMap((number) => ofProcedure.map((name) => `P${number}${name}`)),
];

/** An X where it is so. */
export const marks: readonly string[] =
  "IsPreAuth IsStandardClaim IsMedicaidClaim IsGroupHealthPlan OtherInsExists OtherInsNotExists OtherInsExistsDent OtherInsExistsMed OtherInsSubscrIsMale OtherInsSubscrIsFemale OtherInsSubscrIsGenderUnknown OtherInsRelatIsSelf OtherInsRelatIsSpouse OtherInsRelatIsChild OtherInsRelatIsOther SubscrIsMale SubscrIsFemale SubscrIsGenderUnknown SubscrIsMarried SubscrIsSingle SubscrIsFTStudent SubscrIsPTStudent RelatIsSelf RelatIsSpouse RelatIsChild RelatIsOther IsFTStudent IsPTStudent IsStudent PatientIsMale PatientIsFemale PatientIsGenderUnknown PatientIsMarried PatientIsSingle PlaceIsOffice PlaceIsHospADA2002 PlaceIsExtCareFacilityADA2002 PlaceIsOtherADA2002 PlaceIsInpatHosp PlaceIsOutpatHosp PlaceIsAdultLivCareFac PlaceIsSkilledNursFac PlaceIsPatientsHome PlaceIsOtherLocation IsRadiographsAttached RadiographsNotAttached IsEnclosuresAttached IsNotOrtho IsOrtho IsNotProsth IsInitialProsth IsNotReplacementProsth IsReplacementProsth IsOccupational IsNotOccupational IsAutoAccident IsNotAutoAccident IsOtherAccident IsNotOtherAccident IsNotAccident IsAccident BillingDentistNumIsSSN BillingDentistNumIsTIN AcceptAssignmentY AcceptAssignmentN IsOutsideLab IsNotOutsideLab".split(
    " ",
  );
/** With a format of their own. */
export const dates: readonly string[] =
  "PatientDOB SubscrDOB OtherInsSubscrDOB PatientReleaseDate PatientAssignmentDate DateOrthoPlaced DatePriorProsthPlaced AccidentDate TreatingDentistSigDate DateIllnessInjuryPreg DateOther HospitalizationDateFrom HospitalizationDateTo".split(
    " ",
  );
/** Amounts stand with their right end at the place of the field. */
export const amounts: readonly string[] =
  "MedInsAAmtDue MedInsBAmtDue MedInsCAmtDue MedInsAPriorPmt MedInsBPriorPmt MedInsCPriorPmt TotalFee OutsideLabFee".split(
    " ",
  );
