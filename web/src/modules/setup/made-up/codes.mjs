// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up procedure codes with their fees, and the notes of a schedule.

const code = (CodeNum, ProcCode, Descript, AbbrDesc, ProcCat, more = {}) => ({
  CodeNum,
  ProcCode,
  Descript,
  AbbrDesc,
  ProcCat,
  ProcTime: "/X/",
  TreatArea: "None",
  PaintType: "None",
  GraphicColor: 0,
  LaymanTerm: "",
  AlternateCode1: "",
  MedicalCode: "",
  SubstitutionCode: "",
  SubstOnlyIf: "Always",
  DrugNDC: "",
  RevenueCodeDefault: "",
  ProvNumDefault: null,
  BaseUnits: 0,
  CanadaTimeUnits: 0,
  GTypeNum: 0,
  NoBillIns: false,
  IsProsth: false,
  IsHygiene: false,
  IsTaxed: false,
  IsCanadianLab: false,
  PreExisting: false,
  IsMultiVisit: false,
  IsRadiology: false,
  AreaAlsoToothRange: false,
  BypassGlobalLock: "NeverBypass",
  TaxCode: "",
  PaintText: "",
  DiagnosticCodes: "",
  DefaultNote: "",
  DefaultTPNote: "",
  DefaultClaimNote: "",
  ...more,
});

export function makeCodes({ lists, refuse, table }) {
  lists.ProcedureCodes = [
    code(5501, "EX501", "Made-up check", "MCheck", 3601),
    code(5502, "EX502", "Made-up picture", "MPic", 3601, { IsRadiology: true }),
    code(5503, "EX503", "Made-up filling", "MFill", 3602, {
      TreatArea: "Surf",
      PaintType: "FillingLight",
      DefaultNote: "Filled. Bite checked.",
      SubstitutionCode: "EX504",
      SubstOnlyIf: "Posterior",
      DiagnosticCodes: "X00.1",
    }),
    code(5504, "EX504", "Made-up filling, small", "MFillS", 3602, { TreatArea: "Surf", PaintType: "FillingDark" }),
    code(5505, "EX505", "Made-up cure of old", "MOld", 3603),
  ];
  lists.ProcCodeNotes = [
    {
      ProcCodeNoteNum: 1,
      CodeNum: 5503,
      ProvNum: 1,
      Note: "Filled in one visit.",
      ProcTime: "/XX/",
      ProcStatus: "C",
    },
  ];
  const fee = (FeeNum, CodeNum, FeeSched, Amount, more = {}) => ({
    FeeNum,
    CodeNum,
    FeeSched,
    Amount,
    ClinicNum: null,
    ProvNum: null,
    DateEffective: null,
    SecDateTEdit: "2027-01-02T08:00:00Z",
    ...more,
  });
  let fees = [
    fee(1, 5501, 51, 62),
    fee(2, 5502, 51, 32),
    fee(3, 5503, 51, 180),
    fee(4, 5503, 51, 190, { ProvNum: 1 }),
    fee(5, 5504, 51, 150),
    fee(6, 5501, 52, 48),
    fee(7, 5503, 52, 168),
    fee(8, 5503, 52, 175, { DateEffective: "2027-07-01" }),
  ];
  const dayOf = (one) => one.DateEffective ?? "0001-01-01";
  const inEffect = (rows, day) =>
    rows.filter(
      (one) =>
        dayOf(one) <= day &&
        !rows.some(
          (other) =>
            ["CodeNum", "FeeSched", "ClinicNum", "ProvNum"].every((name) => other[name] === one[name]) &&
            dayOf(other) <= day &&
            dayOf(other) > dayOf(one),
        ),
    );
  let edits = 0;
  return {
    ...table("procedurecodes", "ProcedureCodes", "CodeNum", code(0, "", "", "", 0)),
    ...table("proccodenotes", "ProcCodeNotes", "ProcCodeNoteNum"),
    "GET /api/v1/fees": (_user, { FeeSched, CodeNum, EffectiveOn }) => {
      const some = fees.filter(
        (one) => (!FeeSched || one.FeeSched === Number(FeeSched)) && (!CodeNum || one.CodeNum === Number(CodeNum)),
      );
      return { Items: EffectiveOn ? inEffect(some, EffectiveOn) : some, Next: null };
    },
    "POST /api/v1/fees/Save": (_user, { Fees }) => {
      const FeeNums = Fees.map(({ FeeNum, SecDateTEdit, Amount, ...place }) => {
        edits += 1;
        const now = `2027-01-12T12:00:${String(edits % 60).padStart(2, "0")}Z`;
        if (!FeeNum) {
          const key = Math.max(...fees.map((one) => one.FeeNum)) + 1;
          const own = { ClinicNum: place.ClinicNum || null, ProvNum: place.ProvNum || null };
          fees.push(fee(key, place.CodeNum, place.FeeSched, Amount, { ...place, ...own, SecDateTEdit: now }));
          return key;
        }
        const row = fees.find((one) => one.FeeNum === FeeNum);
        if (!row || row.SecDateTEdit !== SecDateTEdit) throw refuse(409, "list_changed", "Changed by somebody else");
        if (Amount === null) fees = fees.filter((one) => one !== row);
        else Object.assign(row, { Amount, SecDateTEdit: now });
        return Amount === null ? null : FeeNum;
      });
      return { FeeNums, Inserted: 0, Updated: FeeNums.length, Deleted: 0 };
    },
    "GET /api/v1/feeschedgroups": () => ({ Items: [], Next: null }),
    "GET /api/v1/feeschednotes": (_user, { FeeSchedNum }) => ({
      Items:
        Number(FeeSchedNum) === 51
          ? [
              {
                FeeSchedNoteNum: 1,
                FeeSchedNum: 51,
                ClinicNums: "",
                Note: "Made-up note: looked through for the new year.",
                DateEntry: "2027-01-02",
                SecUserNumEntry: 1,
              },
            ]
          : [],
      Next: null,
    }),
    "GET /api/v1/icd10s": (_user, { Search = "", Icd10Codes = "" }) => ({
      Items: [
        { Icd10Num: 1, Icd10Code: "X00.1", Description: "Made-up finding", IsCode: "1" },
        { Icd10Num: 2, Icd10Code: "X00.2", Description: "Another made-up finding", IsCode: "1" },
      ].filter(({ Icd10Code, Description }) =>
        Icd10Codes
          ? String(Icd10Codes).split(",").includes(Icd10Code)
          : `${Icd10Code} ${Description}`.toLowerCase().includes(Search.toLowerCase()),
      ),
      Next: null,
    }),
    "POST /api/v1/procedurecodes/ApplyImport": (_user, { Adds }) => {
      const fresh = Adds.filter(({ Code }) => !lists.ProcedureCodes.some(({ ProcCode }) => ProcCode === Code.ProcCode));
      for (const { CategoryName, Code } of fresh)
        lists.ProcedureCodes.push({
          ...code(5600 + lists.ProcedureCodes.length, "", "", "", 0),
          ...Code,
          ProcCat: lists.Defs.find(({ ItemName }) => ItemName === CategoryName)?.DefNum ?? 3601,
        });
      return { CountAdded: fresh.length, CountSkipped: Adds.length - fresh.length, CategoriesCreated: [] };
    },
  };
}
