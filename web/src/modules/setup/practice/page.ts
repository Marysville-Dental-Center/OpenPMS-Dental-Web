// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Practice Info (FormPractice.cs) as a page of settings like those of Preferences. The bank's number stands by itself (Practice.tsx).
import { choice, def, onOff, type Page, type Row, words } from "../preferences/rows";

const line = (name: string, text: string): Row => words(name, text, { letters: 28 });
const phone = (name: string, text: string): Row => ({ kind: "phone", name, text });

/** `part`: what the names of the settings have between "Practice" and the field. */
const address = (part: string) => [
  line(`Practice${part}Address`, "Address"),
  line(`Practice${part}Address2`, "Address 2"),
  line(`Practice${part}City`, "City"),
  words(`Practice${part}ST`, "ST", { letters: 5 }),
  words(`Practice${part}Zip`, "Zip", { letters: 11 }),
];

/** In the order of their numbers. */
export const places = [
  "Office",
  "PatientsHome",
  "InpatHospital",
  "OutpatHospital",
  "SkilledNursFac",
  "CustodialCareFacility",
  "OtherLocation",
  "MobileUnit",
  "School",
  "MilitaryTreatFac",
  "FederalHealthCenter",
  "PublicHealthClinic",
  "RuralHealthClinic",
  "EmergencyRoomHospital",
  "AmbulatorySurgicalCenter",
  "TelehealthOutsideHome",
  "TelehealthInHome",
  "OutreachSiteOrStreet",
];

export const practicePage: Page = {
  id: "practice",
  name: "Practice",
  title: "Practice",
  groups: [
    {
      title: "Practice",
      rows: [
        line("PracticeTitle", "Provider Name or Practice Title"),
        phone("PracticePhone", "Phone"),
        phone("PracticeFax", "Fax"),
      ],
    },
    { title: "Physical Treating Address", rows: address("") },
    {
      title: "Billing Address",
      hint: "Optional. Cannot be a PO Box if Use on Claims is checked.",
      rows: [
        ...address("Billing"),
        phone("PracticeBillingPhone", "Phone"),
        onOff("UseBillingAddressOnClaims", "Use on Claims"),
      ],
    },
    {
      title: "Defaults",
      rows: [
        {
          kind: "provider",
          name: "PracticeDefaultProv",
          text: "Default Provider",
          fault: (value, { hasFees }) =>
            Number(value) === 0
              ? "The practice needs a default provider."
              : hasFees(Number(value))
                ? null
                : "The selected provider must have a fee schedule set before they can be the default provider.",
        },
        {
          kind: "provider",
          name: "InsBillingProv",
          text: "Default Insurance Billing Provider",
          none: "Default Practice Provider",
          treating: "Treating Provider",
        },
        def("PracticeDefaultBillType", "Default Billing Type", "BillingTypes"),
        choice("DefaultProcedurePlaceService", "Default Proc Place Service", places, {
          isShown: ({ now }) => now("EasyHidePublicHealth") !== "1",
        }),
        onOff("PracticeIsMedicalOnly", "Practice is Medical", {
          isShown: ({ isProgramOn }) => !isProgramOn("eClinicalWorks"),
        }),
      ],
    },
    {
      title: "Pay To Address",
      hint: "Optional for claims. Can be a PO Box. Sent in addition to the others.",
      rows: [...address("PayTo"), phone("PracticePayToPhone", "Phone")],
    },
  ],
};
