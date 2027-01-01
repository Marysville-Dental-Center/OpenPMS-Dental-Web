// SPDX-License-Identifier: AGPL-3.0-or-later
// What the made-up web server answers when a sheet is imported: what the chart has beside it, and the save, which it remembers.
import { people } from "../../../../dev/people.mjs";
import { refuse } from "../../../../dev/world.mjs";

/** `store` is that of forms.mjs. */
export function importAnswers({ sheets, tell }) {
  const saved = new Map();
  const start = (PatNum) => {
    const person = people.find((one) => one.PatNum === PatNum);
    if (!person) throw refuse(404, "not_found", "There is no such patient");
    const { Guarantor, ...known } = person;
    const isInes = PatNum === 912;
    const family = people.filter((one) => one.Guarantor === Guarantor);
    return {
      PatNum,
      Patient: {
        PatStatus: "Patient",
        MiddleI: "",
        Preferred: "",
        Gender: "Female",
        Position: "Married",
        SSN: isInes ? "xxx-xx-6789" : "",
        WkPhone: "",
        PreferContactMethod: "WirelessPh",
        PreferConfirmMethod: "None",
        PreferRecallMethod: "None",
        StudentStatus: "",
        Address: "",
        Address2: "",
        HmPhone: "",
        ...known,
        PatNum: undefined,
      },
      Note: { ICEName: isInes ? "Jon Demo" : "", ICEPhone: isInes ? "(503)555-0140" : "" },
      IsAddressSameForFamily: true,
      Members: family.map(({ PatNum: number, LName, FName }) => ({
        PatNum: number,
        LName,
        FName,
        MiddleI: "",
        Preferred: "",
        PatStatus: "Patient",
      })),
      OtherPatients: [],
      Coverages: [],
      InsPendings: [],
      InsuranceCards: [],
      Allergies: isInes
        ? [{ AllergyNum: 1, AllergyDefNum: 1, Description: "Made-up pills", Reaction: "Rash", IsActive: true }]
        : [],
      Problems: isInes
        ? [
            {
              DiseaseNum: 1,
              DiseaseDefNum: 53,
              Description: "Made-up asthma",
              PatNote: "",
              ProbStatus: "Active",
              IsActive: true,
            },
          ]
        : [],
      Medications: isInes
        ? [
            {
              MedicationPatNum: 1,
              MedicationNum: 51,
              MedName: "Samplium",
              GenericName: null,
              PatNote: "one a day",
              DateStart: null,
              DateStop: null,
              RxCui: null,
              IsActive: true,
            },
          ]
        : [],
      ReferredFrom: null,
      PatFields: [],
      Vitalsign: null,
      Covers: { PatNums: [PatNum] },
    };
  };
  const chartOf = (PatNum) => {
    if (!saved.has(PatNum)) saved.set(PatNum, start(PatNum));
    return saved.get(PatNum);
  };
  const sheetOf = (PatNum, SheetNum) => {
    const one = sheets.get(Number(SheetNum));
    if (!one || one.Sheet.IsDeleted || one.Sheet.PatNum !== PatNum)
      throw refuse(404, "not_found", "There is no such sheet");
    return one;
  };
  const said = (one, name) =>
    one.Fields.find((field) => field.FieldName === name && field.FieldType === "InputField")?.FieldValue;

  return {
    "GET /patients/{}/FormImport": ({ nums: [PatNum], query }) => {
      const one = sheetOf(PatNum, query.get("SheetNum"));
      const chart = chartOf(PatNum);
      const number = said(one, "SSN");
      return { ...chart, ...(number && { SSNDiffers: number.slice(-4) !== chart.Patient.SSN.slice(-4) }) };
    },
    "POST /patients/{}/ImportForm": ({ nums: [PatNum], given }) => {
      const one = sheetOf(PatNum, given.SheetNum);
      const chart = chartOf(PatNum);
      const { Patient = {}, Note = {}, Health } = given;
      if (people.some((other) => other.PatNum !== PatNum && Patient.Email && other.Email === Patient.Email))
        throw refuse(409, "email_taken", "Another patient has this e-mail address");
      const SSN = Patient.SSN === undefined ? chart.Patient.SSN : Patient.SSN && `xxx-xx-${Patient.SSN.slice(-4)}`;
      const set = (rows, key, sent = []) =>
        rows.map((row) => {
          const change = sent.find((item) => item[key] === row[key]);
          return change ? { ...row, IsActive: change.Do === "Reactivate" } : row;
        });
      saved.set(PatNum, {
        ...chart,
        Patient: { ...chart.Patient, ...Patient, SSN },
        Note: { ...chart.Note, ...Note },
        Allergies: set(chart.Allergies, "AllergyNum", Health?.Allergies),
        Problems: set(chart.Problems, "DiseaseNum", Health?.Problems),
        Medications: set(chart.Medications, "MedicationPatNum", Health?.Medications),
      });
      if (given.IsImported) one.isImported = true;
      tell("sheet.updated", one.Sheet);
      return {
        PatNum,
        Changed: [...Object.keys(Patient), ...Object.keys(Note)],
        IsEmailLeftOut: false,
        IsReferralAttached: Boolean(given.ReferralNum),
        MembersChanged: [],
        ...(Health && {
          Health: {
            Allergies: [],
            Problems: [],
            Medications: [],
            Changes: [],
            NotImported: [],
            VitalsAlreadyThere: false,
          },
        }),
      };
    },
  };
}
