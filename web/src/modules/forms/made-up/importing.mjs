// SPDX-License-Identifier: AGPL-3.0-or-later
// What the made-up web server answers when a sheet is imported: what the chart has beside it, and the save, which it remembers.
import { people } from "../../../../dev/people.mjs";
import { refuse } from "../../../../dev/world.mjs";

/** What an import by itself comes to, with some of the reasons why an answer waits. */
const byItself = {
  PatNum: 912,
  Filled: ["ICEName"],
  Added: [{ Kind: "Allergy", Name: "Made-up latex" }],
  Waits: [
    { EFormFieldNum: null, Reason: "not_on_form", Name: "Made-up pills", AllergyNum: 1 },
    { EFormFieldNum: null, Reason: "medication", Name: "Samplium", MedicationPatNum: 1 },
    { EFormFieldNum: null, Reason: "by_hand" },
  ],
  IsImported: false,
  IsRepeated: false,
};
/** An entry that an import adds. */
const added = (key, { Name, Text = "" }, at) => ({
  [key]: 900 + at,
  ...(key === "MedicationPatNum" ? { MedName: Name, GenericName: null } : { Description: Name }),
  PatNote: Text,
  Reaction: "",
  IsActive: true,
});

/** `store` is that of forms.mjs. */
export function importAnswers({ sheets, tell, markEForm }) {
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
      // Two photos of the made-up images stand for the sides of a card.
      InsuranceCards: isInes
        ? ["PrimaryInsFront", "PrimaryInsBack"].map((ImageCaptureType, at) => ({
            DocNum: 912003 + at,
            ImageCaptureType,
            DateCreated: "2026-12-30T09:15:00-08:00",
            Read: null,
          }))
        : [],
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
      const chart = chartOf(PatNum);
      if (query.get("EFormNum")) return chart;
      const one = sheetOf(PatNum, query.get("SheetNum"));
      const number = said(one, "SSN");
      return { ...chart, ...(number && { SSNDiffers: number.slice(-4) !== chart.Patient.SSN.slice(-4) }) };
    },
    "POST /inspendings": ({ given: { EFormNum: _, ...entry } }) => {
      const chart = chartOf(entry.PatNum);
      const isSame = (one) => one.SubscriberID === entry.SubscriberID && one.CarrierName === entry.CarrierName;
      if (chart.InsPendings.some(isSame)) throw refuse(409, "already_there", "The patient has the same one already");
      const made = { InsPendingNum: 7700 + chart.InsPendings.length, ...entry };
      saved.set(entry.PatNum, { ...chart, InsPendings: [...chart.InsPendings, made] });
      return made;
    },
    "POST /patients/{}/ImportForm": ({ nums: [PatNum], given }) => {
      if (given.FromForm) {
        const { IsImportDue } = markEForm(given.EFormNum, { IsImportDue: false });
        if (!IsImportDue) throw refuse(409, "import_not_due", "Nothing of this form is to be imported by itself");
        return byItself;
      }
      const one = given.SheetNum ? sheetOf(PatNum, given.SheetNum) : null;
      const chart = chartOf(PatNum);
      const { Patient = {}, Note = {}, Health } = given;
      if (people.some((other) => other.PatNum !== PatNum && Patient.Email && other.Email === Patient.Email))
        throw refuse(409, "email_taken", "Another patient has this e-mail address");
      const SSN = Patient.SSN === undefined ? chart.Patient.SSN : Patient.SSN && `xxx-xx-${Patient.SSN.slice(-4)}`;
      const set = (rows, key, sent = []) =>
        rows
          .map((row) => {
            const change = sent.find((item) => item[key] === row[key]);
            if (change?.Do === "SetNote") return { ...row, PatNote: change.Text };
            return change ? { ...row, IsActive: change.Do === "Reactivate" } : row;
          })
          .concat(sent.filter((item) => item.Name).map((item, at) => added(key, item, rows.length + at)));
      saved.set(PatNum, {
        ...chart,
        Patient: { ...chart.Patient, ...Patient, SSN },
        Note: { ...chart.Note, ...Note },
        Allergies: set(chart.Allergies, "AllergyNum", Health?.Allergies),
        Problems: set(chart.Problems, "DiseaseNum", Health?.Problems),
        Medications: set(chart.Medications, "MedicationPatNum", Health?.Medications),
      });
      if (!one) markEForm(given.EFormNum, { ...(given.IsImported && { IsImported: true }) });
      else {
        if (given.IsImported) one.isImported = true;
        tell("sheet.updated", one.Sheet);
      }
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
