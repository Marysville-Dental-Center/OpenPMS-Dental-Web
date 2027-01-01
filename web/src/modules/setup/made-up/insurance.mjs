// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up insurance categories, filing codes, rules of the blue book, claim forms and payer IDs.
import { madeClinics } from "./clinics.mjs";

export function makeInsurance({ lists, table, refuse, check, touch, etagAt }) {
  lists.Defs.push({
    DefNum: 4281,
    Category: "InsuranceFilingCodeGroup",
    ItemOrder: 0,
    ItemName: "Made-up group",
    ItemValue: "",
    ItemColor: 0,
    IsHidden: false,
    Supp: "",
  });
  Object.assign(lists, {
    CovCats: [
      ["General", "General", -1, false],
      ["Diagnostic", "Diagnostic", 100, false],
      ["Restorative", "Restorative", 80, false],
      ["Old one", "None", -1, true],
    ].map(([Description, EbenefitCat, DefaultPercent, IsHidden], at) => ({
      CovCatNum: 5401 + at,
      Description,
      DefaultPercent,
      CovOrder: at,
      IsHidden,
      EbenefitCat,
    })),
    CovSpans: [
      [5402, "EX001", "EX099"],
      [5403, "EX210", "EX299"],
      [5403, "EX100", "EX199"],
    ].map(([CovCatNum, FromCode, ToCode], at) => ({ CovSpanNum: 5451 + at, CovCatNum, FromCode, ToCode })),
    InsFilingCodes: [
      ["Made-up commercial", "CI", 4281],
      ["Made-up Medicaid", "MC", null],
    ].map(([Descript, EclaimCode, GroupType], at) => ({
      InsFilingCodeNum: 5501 + at,
      Descript,
      EclaimCode,
      ItemOrder: at,
      GroupType,
      ExcludeOtherCoverageOnPriClaims: false,
    })),
    InsFilingCodeSubtypes: [{ InsFilingCodeSubtypeNum: 5551, InsFilingCodeNum: 5501, Descript: "Made-up subtype" }],
    ClaimForms: ["Sample form 2024", "Sample form 2019"].map((Description, at) => ({
      ClaimFormNum: 5601 + at,
      Description,
      IsHidden: at === 1,
      FontName: "Arial",
      FontSize: 9,
      UniqueID: "",
      PrintImages: true,
      OffsetX: 0,
      OffsetY: 0,
      Width: 850,
      Height: 1100,
    })),
    ElectIDs: [
      ["X0001", "Sample Insurance", "ClaimConnect", "0,1,6", "Ask for the group number"],
      ["X0002", "Demo Health", "None", "", ""],
    ].map(([PayorID, CarrierName, CommBridge, Attributes, Comments], at) => ({
      ElectIDNum: 5701 + at,
      PayorID,
      CarrierName,
      IsMedicaid: false,
      ProviderTypes: "",
      Comments,
      Attributes,
      CommBridge,
    })),
  });
  const clearing = (ClearinghouseNum, Description, Eformat, CommBridge, more = {}) => ({
    ClearinghouseNum,
    Description,
    ExportPath: "",
    Payors: "",
    Eformat,
    ISA05: "ZZ",
    SenderTIN: "",
    SenderName: "",
    SenderTelephone: "",
    ISA07: "ZZ",
    ISA08: "SAMPLE",
    ISA15: "P",
    GS03: "SAMPLE",
    SeparatorData: "",
    ISA16: "",
    SeparatorSegment: "",
    ResponsePath: "",
    LoginID: "sample-login",
    ClientProgram: "",
    CommBridge,
    ModemPort: 0,
    ClinicNum: null,
    HqClearinghouseNum: ClearinghouseNum,
    IsClaimExportAllowed: true,
    IsEraDownloadAllowed: "DownloadAndReceive",
    IsAttachmentSendAllowed: true,
    EnableXConnect: false,
    ...more,
  });
  // A clinic with a folder and nothing else of its own.
  const [{ ClinicNum: clinicWithFolder }] = madeClinics;
  const clinicRow = clearing(5903, "", "None", "None", {
    ClinicNum: clinicWithFolder,
    HqClearinghouseNum: 5901,
    ExportPath: "C:\\Own\\",
    LoginID: "",
  });
  lists.Clearinghouses = [
    clearing(5901, "Example Clearing", "x837D_5010_dental", "ClaimConnect", { ExportPath: "C:\\Claims\\" }),
    clearing(5902, "Sample Exchange", "x837_5010_med_inst", "None"),
    clinicRow,
  ];
  lists.Prefs.push(
    ...[
      ["ClearinghouseDefaultDent", "5901"],
      ["ClearinghouseDefaultMed", "5902"],
      ["ClearinghouseDefaultEligibility", "5901"],
      ["ClaimReportReceivedByService", "1"],
      ["ClaimReportReceiveInterval", "30"],
      ["SaveDXCAttachments", "1"],
    ].map(([PrefName, ValueString], at) => ({ PrefNum: 5950 + at, PrefName, ValueString, Comments: "" })),
  );
  let isLegacy = true;
  const address = {
    Name: "Sample",
    Address: "PO Box 1",
    Address2: null,
    City: "Exampletown",
    State: "EX",
    Zip: "00001",
  };
  let payers = [
    {
      PayerNum: 5961,
      Name: "Sample Insurance",
      PayerIds: ["X0001"],
      CarrierNums: [4551],
      ChannelOrder: ["Electronic", "Mail"],
      Channels: [
        { Channel: "Electronic", Transactions: ["Claims837"], State: "Ok", StateDetail: null },
        { Channel: "Mail", Transactions: ["Claims837"], State: "Ok", StateDetail: null, Address: address },
      ],
      AddressInUse: address,
      TaxIdInUse: null,
      TaxId: null,
      ElectronicClaims: "Automatic",
      IsPracticeAdded: false,
      Notes: null,
    },
    {
      PayerNum: 5962,
      Name: "Made-up Union",
      PayerIds: ["MU1"],
      CarrierNums: [],
      ChannelOrder: ["Fax"],
      Channels: [
        { Channel: "Fax", Transactions: ["Claims837"], State: "Ok", StateDetail: null, FaxNumber: "+15555550199" },
      ],
      AddressInUse: null,
      TaxId: null,
      IsPracticeAdded: true,
      Notes: "Faxes only",
    },
  ];
  const job = {
    JobNum: 5971,
    JobType: "PredeterminationFollowUp",
    Name: "Follow-up",
    Enabled: true,
    Trigger: {},
    StartAt: "2026-01-01T00:00:00-08:00",
    State: "Waiting",
    Settings: { PortionRiseTolerance: 25, DaysBeforeAppointment: 3, Task: null, Other: "stays" },
  };
  let rules = [
    ["InsurancePlan", "Years", 2],
    ["GroupNumber", "Years", 2],
    ["InsuranceCarrier", "Months", 18],
    ["InsuranceCarrierGroup", "None", 0],
    ["ManualBlueBookSchedule", "None", 0],
    ["ProviderFee", "None", 0],
  ].map(([RuleType, LimitType, LimitValue], at) => ({
    InsBlueBookRuleNum: 5801 + at,
    ItemOrder: at,
    RuleType,
    LimitType,
    LimitValue,
  }));
  const reorder =
    (name, key, field) =>
    (_user, { Items }) => {
      for (const one of Items) lists[name].find((row) => row[key] === one[key])[field] = one[field];
    };
  const codes = table("insfilingcodes", "InsFilingCodes", "InsFilingCodeNum");
  let next = 5650;
  return {
    ...table("covcats", "CovCats", "CovCatNum"),
    "POST /api/v1/covcats/Reorder": reorder("CovCats", "CovCatNum", "CovOrder"),
    "POST /api/v1/covcats/Reset": () => {
      throw refuse(409, "categories_incomplete", "Missing category: Crowns");
    },
    ...table("covspans", "CovSpans", "CovSpanNum"),
    ...codes,
    "POST /api/v1/insfilingcodes/Reorder": reorder("InsFilingCodes", "InsFilingCodeNum", "ItemOrder"),
    ...table("insfilingcodesubtypes", "InsFilingCodeSubtypes", "InsFilingCodeSubtypeNum"),
    "GET /api/v1/insbluebookrules": () => ({ Items: rules.map((one) => ({ ...one })), Next: null }),
    "POST /api/v1/insbluebookrules/Save": (_user, { Rules, GenerateAllowedFeeScheds }) => {
      rules = Rules.map((one, ItemOrder) => ({
        ...rules.find(({ InsBlueBookRuleNum }) => InsBlueBookRuleNum === one.InsBlueBookRuleNum),
        ...one,
        ItemOrder,
      }));
      return { Rules: rules, ...(GenerateAllowedFeeScheds && { PlanCount: 4 }) };
    },
    ...table("claimforms", "ClaimForms", "ClaimFormNum"),
    "GET /api/v1/claimforms/{}/Whole": (_user, _given, key) => ({
      ...lists.ClaimForms.find(({ ClaimFormNum }) => ClaimFormNum === key),
      Items: claimFormItems(key),
    }),
    "POST /api/v1/claimforms/Save": (_user, { Items = [], ...given }, _number, ifMatch) => {
      if (given.ClaimFormNum) check(`claimforms ${given.ClaimFormNum}`, ifMatch);
      next += 1;
      const row = { ...lists.ClaimForms[0], ...given, ClaimFormNum: given.ClaimFormNum ?? next };
      lists.ClaimForms = [...lists.ClaimForms.filter((one) => one.ClaimFormNum !== row.ClaimFormNum), row];
      itemsOf.set(
        row.ClaimFormNum,
        Items.map((one) => {
          next += 1;
          return { ...one, ClaimFormItemNum: one.ClaimFormItemNum ?? next, ClaimFormNum: row.ClaimFormNum };
        }),
      );
      touch(`claimforms ${row.ClaimFormNum}`);
      etagAt(`claimforms ${row.ClaimFormNum}`);
      return { ...row, Items: itemsOf.get(row.ClaimFormNum) };
    },
    "POST /api/v1/claimforms/{}/Reassign": () => ({ PlanCount: 31 }),
    ...table("clearinghouses", "Clearinghouses", "ClearinghouseNum"),
    "GET /api/v1/clearinghouses/{}/Edit": (_user, _given, key) => ({
      ...lists.Clearinghouses.find(({ ClearinghouseNum }) => ClearinghouseNum === key),
      HasPassword: true,
      HasLocationID: false,
      HasISA02: false,
      HasISA04: false,
      Clinics: key === clinicRow.HqClearinghouseNum ? [{ ...clinicRow, HasPassword: false, HasLocationID: false }] : [],
    }),
    "POST /api/v1/clearinghouses/Save": (_user, { Password: _, Clinics: __, ...given }, _number, ifMatch) => {
      next += 1;
      const key = given.ClearinghouseNum ?? next;
      if (given.ClearinghouseNum) check(`clearinghouses ${key}`, ifMatch);
      const old = lists.Clearinghouses.find(({ ClearinghouseNum }) => ClearinghouseNum === key);
      const row = { ...(old ?? clearing(key, "", "None", "None")), ...given, ClearinghouseNum: key };
      lists.Clearinghouses = [...lists.Clearinghouses.filter((one) => one !== old), row];
      touch(`clearinghouses ${key}`);
      return { ...row, HasPassword: true, Clinics: [] };
    },
    "GET /api/v1/claims/Owner": () => ({
      LegacyProgram: isLegacy,
      PreferenceExists: true,
      InFlight: { ClaimsQueued: 0, DeliveriesOpen: 0, ImportsRunning: false },
    }),
    "PUT /api/v1/claims/Owner": (_user, { LegacyProgram }) => {
      isLegacy = LegacyProgram;
      return { LegacyProgram, PreferenceExists: true, InFlight: {} };
    },
    "GET /api/v1/clearinghouse/payers": () => ({ Items: payers, Next: null }),
    "GET /api/v1/clearinghouse/payers/{}": (_user, _given, key) => payers.find(({ PayerNum }) => PayerNum === key),
    "PUT /api/v1/clearinghouse/payers/{}": (_user, given, key) => {
      payers = payers.map((one) => (one.PayerNum === key ? { ...one, ...given } : one));
      return payers.find(({ PayerNum }) => PayerNum === key);
    },
    "POST /api/v1/clearinghouse/payers": (_user, { Name, PayerIds = [], CarrierNums = [] }) => {
      next += 1;
      const payer = { ...payers[1], PayerNum: next, Name, PayerIds, CarrierNums };
      payers = [...payers, payer];
      return payer;
    },
    "POST /api/v1/electids/MarkMedicaid": () => ({ Created: 0, Updated: 1 }),
    "GET /api/v1/workflow/jobs": () => ({ Items: [job], Next: null }),
    "GET /api/v1/workflow/jobs/{}": () => ({ ...job }),
    "PUT /api/v1/workflow/jobs/{}": (_user, given) => Object.assign(job, given),
    ...table("electids", "ElectIDs", "ElectIDNum", { ...lists.ElectIDs[1] }),
  };
}

// A form that nobody uses: name, place, and for some a width and a text.
const claimFormFields = [
  ["FixedText", 300, 40, 0, "Made-up claim form"],
  ["FixedText", 60, 90, 0, "Carrier"],
  ["PriInsCarrierName", 60, 108, 300],
  ["PriInsAddressComplete", 60, 126, 300],
  ["IsStandardClaim", 470, 108, 14],
  ["FixedText", 490, 108, 0, "Statement of services"],
  ["IsPreAuth", 470, 126, 14],
  ["FixedText", 490, 126, 0, "Predetermination"],
  ["FixedText", 60, 180, 0, "Patient"],
  ["PatientLastFirst", 60, 198, 300],
  ["PatientAddressComplete", 60, 216, 300],
  ["PatientDOB", 60, 234, 100, "MM/dd/yyyy"],
  ["PatientIsMale", 200, 234, 14],
  ["FixedText", 218, 234, 0, "M"],
  ["PatientIsFemale", 250, 234, 14],
  ["FixedText", 268, 234, 0, "F"],
  ["FixedText", 470, 180, 0, "Subscriber"],
  ["SubscrLastFirst", 470, 198, 300],
  ["SubscrID", 470, 216, 140],
  ["GroupNum", 630, 216, 140],
  ["EmployerName", 470, 234, 300],
  ["FixedText", 60, 310, 0, "Date"],
  ["FixedText", 170, 310, 0, "Tooth"],
  ["FixedText", 240, 310, 0, "Surf"],
  ["FixedText", 310, 310, 0, "Code"],
  ["FixedText", 400, 310, 0, "Description"],
  ["FixedText", 745, 310, 0, "Fee"],
  ...[1, 2, 3, 4, 5, 6].flatMap((line) => [
    [`P${line}Date`, 60, 312 + 22 * line, 100, "MM/dd/yyyy"],
    [`P${line}ToothNumber`, 170, 312 + 22 * line, 50],
    [`P${line}Surface`, 240, 312 + 22 * line, 60],
    [`P${line}Code`, 310, 312 + 22 * line, 80],
    [`P${line}Description`, 400, 312 + 22 * line, 270],
    [`P${line}Fee`, 770, 312 + 22 * line, 90],
  ]),
  ["FixedText", 620, 480, 0, "Total"],
  ["TotalFee", 770, 480, 90],
  ["Remarks", 60, 520, 600],
  ["TreatingDentistSignature", 60, 640, 250],
  ["TreatingDentistSigDate", 330, 640, 100, "MM/dd/yyyy"],
  ["TreatingDentistNPI", 470, 640, 140],
  ["BillingDentist", 60, 700, 300],
];
const itemsOf = new Map();
function claimFormItems(ClaimFormNum) {
  const made = claimFormFields.map(([FieldName, XPos, YPos, Width, FormatString = ""], at) => ({
    ClaimFormItemNum: 1 + at,
    ClaimFormNum,
    ImageFileName: "",
    FieldName,
    FormatString,
    XPos,
    YPos,
    Width,
    Height: Width ? 16 : 0,
  }));
  if (!itemsOf.has(ClaimFormNum)) itemsOf.set(ClaimFormNum, made);
  return itemsOf.get(ClaimFormNum);
}
