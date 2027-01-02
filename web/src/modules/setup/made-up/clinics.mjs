// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up clinics with their specialties and patients, for the page Clinics. The made-up practice itself has none.

const empty = (names) => Object.fromEntries(names.map((name) => [name, ""]));
const address = ["Address", "Address2", "City", "State", "Zip"];

export const madeClinics = [
  ["MAIN", "Example Dental, Main Street", 1, {}],
  ["NORTH", "Example Dental North", 2, { InsBillingProv: -1 }],
  ["OLD", "Example Dental, closed", 3, { IsHidden: true }],
].map(([Abbr, Description, ClinicNum, more]) => ({
  ClinicNum,
  Abbr,
  Description,
  ...empty(address),
  ...empty(address.map((name) => `Billing${name}`)),
  ...empty(address.map((name) => `PayTo${name}`)),
  ...empty(["Fax", "BankNumber", "SchedNote", "EmailAliasOverride"]),
  Address: `${ClinicNum} Main Street`,
  City: "Exampletown",
  State: "EX",
  Zip: "00001",
  Phone: "5555550140",
  TimeZone: "Pacific Standard Time",
  DefaultPlaceService: "Office",
  InsBillingProv: null,
  DefaultProv: null,
  EmailAddressNum: null,
  Region: null,
  ExternalID: 0,
  IsMedicalOnly: false,
  UseBillAddrOnClaims: false,
  IsInsVerifyExcluded: false,
  HasProcOnRx: false,
  IsConfirmEnabled: false,
  IsHidden: false,
  ItemOrder: ClinicNum,
  ...more,
}));

/** `ofProviders`: what counts their patients stands at the same address. */
export function makeClinics({ refuse, check, touch }, ofProviders) {
  let clinics = madeClinics.map((one) => ({ ...one }));
  const count = (Num, PatStatus, Count) => ({ By: "Clinic", Num, PatStatus, Count });
  return {
    "GET /api/v1/clinics/{}/Whole": (_user, _given, number) => ({
      Clinic: clinics.find((one) => one.ClinicNum === number),
      MedLabAccountNum: null,
      SpecialtyDefNums: [],
      DefaultBillingType: null,
      IsBenefitToPatient: false,
      AutoReceiveNoAssign: null,
    }),
    "POST /api/v1/clinics/Save": (_user, { ClinicNum, Clinic = {} }, _number, ifMatch) => {
      if (!ClinicNum) return { ClinicNum: 4 };
      check(`clinics ${ClinicNum}`, ifMatch);
      if (Clinic.IsHidden) throw refuse(409, "in_use", "This clinic has 1,204 patients and cannot be hidden");
      clinics = clinics.map((one) => (one.ClinicNum === ClinicNum ? { ...one, ...Clinic } : one));
      touch(`clinics ${ClinicNum}`);
      return { ClinicNum };
    },
    "POST /api/v1/clinics/Reorder": () => undefined,
    "POST /api/v1/patients/MoveToClinic": () => ({ PatNums: [901, 902, 903] }),
    "GET /api/v1/patients/Counts": (user, given, ...more) => {
      if (given.By !== "Clinic") return ofProviders["GET /api/v1/patients/Counts"](user, given, ...more);
      return {
        Items: [
          count(0, "Patient", 25),
          count(1, "Patient", 1200),
          count(1, "Inactive", 4),
          count(1, "Archived", 30),
          count(2, "Patient", 310),
          count(2, "Deleted", 2),
        ],
      };
    },
  };
}
