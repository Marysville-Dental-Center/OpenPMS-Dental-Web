// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up settings of a practice that nobody has, for `npm run pretend` and for the tests. It keeps what one changes as long as it runs.

import { makeAccount } from "./account.mjs";
import { makeAdvanced } from "./advanced.mjs";
import { makeCards } from "./cards.mjs";
import { makeChart } from "./chart.mjs";
import { makeClinicLists } from "./clinic-lists.mjs";
import { makeClinical } from "./clinical.mjs";
import { makeClinics } from "./clinics.mjs";
import { makeCodes } from "./codes.mjs";
import { makeDevices } from "./devices.mjs";
import { makeDictation } from "./dictation.mjs";
import { makeDisplay } from "./display.mjs";
import { makeEForms } from "./eforms.mjs";
import { makeFees } from "./fees.mjs";
import { makeHl7 } from "./hl7.mjs";
import { makeImaging } from "./imaging.mjs";
import { makeInsurance } from "./insurance.mjs";
import { makeManage } from "./manage.mjs";
import { devices, makeNetwork } from "./network.mjs";
import { makeNotes } from "./notes.mjs";
import { makePatients } from "./patients.mjs";
import { preferences } from "./preferences.mjs";
import { makePrograms } from "./programs.mjs";
import { makeProviders } from "./providers.mjs";
import { makeScheduling } from "./scheduling.mjs";
import { makeSecurity } from "./security.mjs";
import { makeServerSettings } from "./server-settings.mjs";
import { makeSheets } from "./sheets.mjs";
import { makeSmall } from "./small.mjs";
import { makeTranslation } from "./translation.mjs";
import { makeViews } from "./views.mjs";

const def = (DefNum, Category, ItemName, ItemValue = "", color = 0, more = {}) => ({
  DefNum,
  Category,
  ItemOrder: DefNum,
  ItemName,
  ItemValue,
  // As the Windows app writes a color: dense, so below zero. 0 is none.
  ItemColor: color && color - 0x1000000,
  IsHidden: false,
  Supp: "",
  ...more,
});

const type = (AppointmentTypeNum, AppointmentTypeName, color, Pattern, CodeStr, more) => ({
  AppointmentTypeNum,
  AppointmentTypeName,
  AppointmentTypeColor: color && color - 0x1000000,
  ItemOrder: AppointmentTypeNum - 81,
  IsHidden: false,
  Pattern,
  CodeStr,
  CodeStrRequired: "",
  RequiredProcCodesNeeded: "None",
  BlockoutTypes: "",
  ...more,
});

const recallType = (RecallTypeNum, Description, interval, TimePattern, Procedures) => ({
  RecallTypeNum,
  Description,
  DefaultInterval: { Years: 0, Months: 0, Weeks: 0, Days: 0, ...interval },
  TimePattern,
  Procedures,
  AppendToSpecial: false,
});

const person = (PatNum, LName, FName) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "", Times: 1 });
const useOf = { Carrier: "Subscribers", Referral: "ReferredTo", Medication: "Patients" };
const usesOf = (kind) => [
  {
    Use: useOf[kind],
    Count: 4,
    Items: [
      person(901, "Demo", "Ines"),
      person(902, "Model", "Carla"),
      person(903, "Test", "Gina"),
      person(904, "Trial", "Noa"),
    ],
    HasMore: false,
  },
];

const patientSched = 53;
/** Who uses a fee schedule: two patients the one that is named here, plans every one. */
const usesOfSched = (sched) => {
  const Items = sched === patientSched ? [person(901, "Demo", "Ines"), person(902, "Model", "Carla")] : [];
  return [
    { Use: "Patients", Count: Items.length, Items, HasMore: false },
    { Use: "Plans", Count: 2, Items: [], HasMore: false },
  ];
};

export function makeSetup() {
  const lists = {
    Defs: [
      def(3001, "ApptConfirmed", "Unconfirmed", "Unconf", 0xc0262d),
      def(3002, "ApptConfirmed", "Left message", "LM", 0xe0a100),
      def(3003, "ApptConfirmed", "Texted", "Text", 0xe0a100),
      def(3004, "ApptConfirmed", "Confirmed", "Conf", 0x1d5bdb),
      def(3005, "ApptConfirmed", "Arrived", "Here", 0x1a7a45),
      def(3006, "ApptConfirmed", "Ready for the doctor", "Ready", 0x7a4fc4),
      def(3007, "ApptConfirmed", "Wrong number", "Wrong", 0xc0262d, { IsHidden: true }),
      def(3101, "AdjTypes", "Made-up discount", "-", 0, { Supp: "10" }),
      def(3102, "AdjTypes", "Made-up charge", "+"),
      def(3201, "ImageCats", "Pictures of patients", "XP"),
      def(3202, "ImageCats", "Statements", "S"),
      def(3203, "ImageCats", "Letters", "X"),
      def(3301, "AutoNoteCats", "Fillings"),
      def(3302, "AutoNoteCats", "Large ones", "3301"),
      def(3401, "MiscColors", "Coverage of the family", "", 0xe6eefc),
      def(3501, "OperatoryTypes", "Hygiene"),
      def(3601, "ProcCodeCats", "Made-up exams"),
      def(3602, "ProcCodeCats", "Made-up fillings"),
      def(3603, "ProcCodeCats", "Made-up old codes", "", 0, { IsHidden: true }),
      def(3901, "BillingTypes", "Made-up usual"),
      def(3801, "RecallUnschedStatus", "Card sent"),
      def(3802, "RecallUnschedStatus", "Message sent"),
      def(3701, "FeeColors", "Default", "", 0x5b6475),
      def(3702, "FeeColors", "Provider", "", 0x1a7a45),
      def(3703, "FeeColors", "Provider and Clinic", "", 0xb06a00),
      def(3704, "FeeColors", "Clinic", "", 0x1d5bdb),
    ],
    Prefs: Object.entries({
      ...preferences,
      AppointmentTimeIncrement: "10",
      RecallTypeSpecialProphy: "91",
      RecallTypeSpecialChildProphy: "92",
      RecallTypeSpecialPerio: "0",
      RecallAgeAdult: "13",
      RigorousAccounting: "1",
      AllowedFeeSchedsAutomate: "2",
      PerioDefaultProbeDepths: "434434".concat("323".repeat(62)),
      PerioRecessionInsteadOfGM: "0",
      PerioColorCAL: "-2056960",
      PerioColorFurcations: "-8088918",
      PerioColorFurcationsRed: "-4184531",
      PerioColorGM: "-8893255",
      PerioColorMGJ: "-3839464",
      PerioColorProbing: "-14853157",
      PerioColorProbingRed: "-4184531",
      RxHasProc: "0",
      InsBlueBookUcrFeePercent: "80",
      InsBlueBookUsePlanNumOverride: "1",
      InsBlueBookAllowedFeeMethod: "0",
      DefaultClaimForm: "5601",
      InsVerifyBenefitEligibilityDays: "90",
      InsVerifyPatientEnrollmentDays: "30",
      InsVerifyAppointmentScheduledDays: "7",
      InsVerifyDaysFromPastDueAppt: "1",
      InsVerifyBenefitEligibilityDaysMedicaid: "30",
      InsVerifyPatientEnrollmentDaysMedicaid: "30",
      InsVerifyAppointmentScheduledDaysMedicaid: "7",
      InsVerifyDaysFromPastDueApptMedicaid: "1",
      InsVerifyMedicaidFilingCodes: "5502",
      RigorousAdjustments: "1",
      PrePayAllowedForTpProcs: "0",
      TpPrePayIsNonRefundable: "0",
      TpUnearnedType: "4272",
      PrepaymentUnearnedType: "4271",
      ShowIncomeTransferManager: "1",
      ClaimPayByTotalSplitsAuto: "1",
      AdjustmentsOffsetEachOther: "1",
      IncomeTransfersMadeUponClaimReceived: "0",
      DefaultCCProcs: "EX501,EX502",
      BillingUseElectronic: "1",
      BillingElectVendorId: "EX-01",
      BillingElectVendorPMSCode: "EX-02",
      BillingElectCreditCardChoices: "MC,V",
      BillingElectStmtUploadURL: "https://example.com/upload",
    }).map(([PrefName, ValueString], at) => ({
      PrefNum: 8800 + at,
      PrefName,
      ValueString,
      Comments: "",
    })),
    RecallTypes: [
      recallType(91, "Prophy", { Months: 6, Days: 1 }, "/XXX", "EX012,EX004"),
      recallType(92, "Child Prophy", {}, "/XX", "EX004"),
      recallType(93, "Night guard check", { Years: 1 }, "", ""),
    ],
    LanguagePats: [
      {
        LanguagePatNum: 1,
        PrefName: "RecallEmailSubject",
        Language: "spa",
        Translation: "Made-up translation",
        EFormFieldDefNum: null,
      },
    ],
    RecallTriggers: [{ RecallTriggerNum: 1, RecallTypeNum: 91, CodeNum: 4 }],
    ProcApptColors: [
      { ProcApptColorNum: 7801, CodeRange: "EX110,EX160-EX169", ColorText: -4_776_932, ShowPreviousDate: true },
      { ProcApptColorNum: 7802, CodeRange: "EX700-EX799", ColorText: -14_776_091, ShowPreviousDate: false },
    ],
    AppointmentRules: [
      { AppointmentRuleNum: 51, RuleDesc: "One laser", CodeStart: "EX001", CodeEnd: "EX002", IsEnabled: true },
      { AppointmentRuleNum: 52, RuleDesc: "One scanner", CodeStart: "EX008", CodeEnd: "EX008", IsEnabled: false },
    ],
    ApptFieldDefs: [
      { ApptFieldDefNum: 61, FieldName: "Needs a ride", FieldType: "PickList", PickList: "Yes\r\nNo", ItemOrder: 0 },
      { ApptFieldDefNum: 62, FieldName: "Interpreter", FieldType: "Text", PickList: "", ItemOrder: 1 },
    ],
    ForkSettings: [{ SettingKey: "ClaimAttachImageCats", SettingValue: "3203" }],
    Operatories: [
      [1, "Op 1", "OP1", 1, 4, false],
      [2, "Op 2", "OP2", 1, 4, false],
      [3, "Op 3", "OP3", 2, null, false],
      [4, "Hygiene 1", "HYG1", 1, 4, true],
      [5, "Overflow", "OVER", null, null, false],
      [6, "Old lab room", "LAB", null, null, false, { IsHidden: true }],
    ].map(([OperatoryNum, OpName, Abbrev, ProvDentist, ProvHygienist, IsHygiene, more]) => ({
      OperatoryNum,
      OpName,
      Abbrev,
      ItemOrder: OperatoryNum - 1,
      IsHidden: false,
      ProvDentist,
      ProvHygienist,
      IsHygiene,
      ClinicNum: null,
      SetProspective: false,
      DateTStamp: null,
      IsWebSched: false,
      OperatoryType: null,
      ...more,
    })),
  };
  const types = {
    Items: [
      type(81, "New patient", 0x1d5bdb, "/XXXXXXXXXX/", "EX012"),
      type(82, "Cleaning", 0x1a7a45, "", "EX004", { CodeStrRequired: "EX004", RequiredProcCodesNeeded: "All" }),
      type(83, "Long session (old)", 0, "", "", { IsHidden: true }),
    ],
    AppointmentTypeShowPrompt: false,
    AppointmentTypeShowWarning: true,
  };
  let links = [];
  let bank = "Sample Bank, account ending 0000";
  let network = JSON.stringify(devices);
  let sync = {
    State: "None",
    PatientsTotal: 0,
    PatientsDone: 0,
    RecallsAdded: 0,
    RecallsChanged: 0,
    PatientsFailed: 0,
  };
  const settings = { "Recalls.SwitchProphyPerio": false };
  let next = 9000;
  let version = 1;
  const versions = new Map();
  const etagAt = (key) => {
    if (!versions.has(key)) versions.set(key, `"${version}"`);
    return versions.get(key);
  };
  const touch = (key) => {
    version += 1;
    versions.set(key, `"${version}"`);
  };
  const refuse = (status, code, title, more) => Object.assign(new Error(title), { status, code, more });
  const check = (key, ifMatch) => {
    if (ifMatch && ![etagAt(key), etagAt(key).replace(/^"(.*)"$/, '"$1.$1"')].includes(ifMatch))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
  };

  const providers = makeProviders({ lists, refuse, check, touch });
  const security = makeSecurity({ lists, refuse, check, touch });

  /** The five plain operations of a table. */
  const table = (path, name, key, start = {}) => {
    const one = (number) => {
      const row = lists[name].find((each) => each[key] === number);
      if (!row) throw refuse(404, "not_found", "There is no such row");
      return row;
    };
    return {
      [`GET /api/v1/${path}/{}`]: (_user, _given, number) => ({ ...one(number) }),
      [`POST /api/v1/${path}`]: (_user, given) => {
        // Past whatever is in the list already: no two rows have one number.
        next = Math.max(next, ...lists[name].map((each) => each[key])) + 1;
        const row = { ...start, ItemOrder: next, ...given, [key]: next };
        lists[name].push(row);
        return { ...row };
      },
      [`PUT /api/v1/${path}/{}`]: (_user, given, number, ifMatch) => {
        check(`${path} ${number}`, ifMatch);
        const row = one(number);
        const { Confirm: _, ...fields } = given;
        Object.assign(row, fields);
        touch(`${path} ${number}`);
        return { ...row };
      },
      [`DELETE /api/v1/${path}/{}`]: (_user, _given, number, ifMatch) => {
        check(`${path} ${number}`, ifMatch);
        lists[name].splice(lists[name].indexOf(one(number)), 1);
      },
    };
  };
  const defs = table("definitions", "Defs", "DefNum", { ItemValue: "", ItemColor: 0, IsHidden: false, Supp: "" });
  const putDef = defs["PUT /api/v1/definitions/{}"];
  const wholeOperatories = () => ({
    Items: lists.Operatories.map((one) => ({ ...one })).sort((one, other) => one.ItemOrder - other.ItemOrder),
  });
  const ofRecalls = {
    "GET /api/v1/settings/values": () => ({ Part: "Recalls", Values: { ...settings } }),
    "PUT /api/v1/settings/values": (_user, { Values }) => {
      Object.assign(settings, Values);
      return { Part: "Recalls", Values: { ...settings } };
    },
  };
  const programs = makePrograms({ lists, refuse, check, touch });
  const routes = {
    ...defs,
    /** "Confirmed" is in use, so hiding it is asked about. */
    "PUT /api/v1/definitions/{}": (user, given, number, ifMatch, query) => {
      if (given.IsHidden && number === 3004 && !String(query?.Confirm ?? "").includes("definition_in_use"))
        throw refuse(409, "confirm_required", "In use", { Reason: "definition_in_use" });
      return putDef(user, given, number, ifMatch);
    },
    "POST /api/v1/definitions/SetOrder": (_user, { DefNums }) => {
      for (const one of lists.Defs) if (DefNums.includes(one.DefNum)) one.ItemOrder = DefNums.indexOf(one.DefNum);
    },
    "POST /api/v1/definitions/{}/ShowForClaimAttach": (_user, { IsShown }, number) => {
      const [setting] = lists.ForkSettings;
      const others = setting.SettingValue.split(",").filter((one) => one && Number(one) !== number);
      setting.SettingValue = [...others, ...(IsShown ? [number] : [])].join(",");
    },
    ...table("operatories", "Operatories", "OperatoryNum", lists.Operatories[4]),
    "GET /api/v1/operatories/All": wholeOperatories,
    "PUT /api/v1/operatories": (_user, { Items }, _number, ifMatch) => {
      check("operatories all", ifMatch);
      lists.Operatories = Items.map((one, ItemOrder) => ({ ...one, ItemOrder }));
      touch("operatories all");
      return wholeOperatories();
    },
    ...table("recalltypes", "RecallTypes", "RecallTypeNum"),
    "POST /api/v1/recalltypes/{}/Triggers": (_user, { CodeNums }, number) => {
      const others = lists.RecallTriggers.filter((one) => one.RecallTypeNum !== number);
      const own = CodeNums.map((CodeNum, at) => ({
        RecallTriggerNum: number * 100 + at,
        RecallTypeNum: number,
        CodeNum,
      }));
      lists.RecallTriggers = [...others, ...own];
      return { Items: own };
    },
    "POST /api/v1/recalltypes/{}/ApplyInterval": () => ({ RecallsChanged: 12 }),
    "POST /api/v1/recalltypes/{}/DeleteRecalls": () => ({ RecallsDeleted: 3 }),
    "GET /api/v1/patients/RecordUses": (_user, { Kind, Num, FieldName }) => ({
      ...(Kind === "OrthoChartField" &&
        !FieldName && {
          FieldNames: [
            { FieldName: "Wire up", Count: 12 },
            { FieldName: "Elastics", Count: 2 },
          ],
        }),
      Uses:
        Kind === "OrthoChartField"
          ? [{ Use: "Entries", Count: FieldName === "Wire up" ? 12 : 0, Items: [], HasMore: false }]
          : Kind !== "RecallType"
            ? Kind === "FeeSched"
              ? usesOfSched(Number(Num))
              : usesOf(Kind)
            : [
                {
                  Use: "Recalls",
                  Count: Number(Num) === 93 ? 3 : Number(Num) > 92 ? 0 : 214,
                  Items: [],
                  HasMore: false,
                },
              ],
    }),
    "GET /api/v1/deflinks": (_user, { FKey }) => ({
      Items: links.filter((one) => one.FKey === Number(FKey)),
      Next: null,
    }),
    "POST /api/v1/deflinks/Set": (_user, { LinkType, FKey, DefNums }) => {
      links = DefNums.map((DefNum) => ({ DefLinkNum: DefNum, DefNum, FKey, LinkType }));
      return { Items: links };
    },
    "GET /api/v1/recalls/SynchAll": () => ({ ...sync }),
    "POST /api/v1/languagepats/Set": (_user, { PrefName, Language, Translation }) => {
      const one = lists.LanguagePats.find((row) => row.PrefName === PrefName && row.Language === Language);
      if (one) one.Translation = Translation;
      else lists.LanguagePats.push({ LanguagePatNum: lists.LanguagePats.length + 1, PrefName, Language, Translation });
    },
    "POST /api/v1/recalls/SynchAll": () => {
      sync = {
        ...sync,
        State: "Succeeded",
        PatientsTotal: 1200,
        PatientsDone: 1200,
        RecallsAdded: 4,
        RecallsChanged: 31,
      };
      return { ...sync, State: "Queued" };
    },
    /** The bank's number isn't among the lists. */
    "GET /api/v1/preferences": (_user, { PrefName }) => {
      const ValueString = { PracticeBankNumber: bank, NetworkScannersAndPrinters: network }[PrefName] ?? null;
      return { Items: ValueString === null ? [] : [{ PrefNum: 1, PrefName, ValueString, Comments: "" }], Next: null };
    },
    "POST /api/v1/printers/UseSimple": (_user, { IsSimple }) => {
      const ValueString = IsSimple ? "1" : "0";
      const one = lists.Prefs.find(({ PrefName }) => PrefName === "EasyHidePrinters");
      if (one) one.ValueString = ValueString;
      else lists.Prefs.push({ PrefNum: 8899, PrefName: "EasyHidePrinters", ValueString, Comments: "" });
    },
    ...makeNetwork({ refuse }),
    ...makeTranslation({ lists, table }),
    ...makeServerSettings({ refuse, check, touch }, ofRecalls),
    "POST /api/v1/preferences/Save": (_user, { Items = [], ProgramSettings = [], EbillSignIns }) => {
      // Another server for the statements takes the stored sign-ins only when they are typed once more.
      const hasSignIn = lists.EbillRows.some(({ HasCredentials }) => HasCredentials);
      if (Items.some(({ PrefName }) => PrefName === "BillingElectStmtUploadURL") && hasSignIn && !EbillSignIns)
        throw refuse(409, "secret_needed_again", "The server was changed: enter the password again");
      const isOld = ({ PrefName, ValueString, ValueOld }) => {
        if (PrefName === "PracticeBankNumber") return bank !== ValueOld;
        if (PrefName === "NetworkScannersAndPrinters") return network !== ValueOld;
        const now = lists.Prefs.find((row) => row.PrefName === PrefName)?.ValueString ?? null;
        return now !== ValueOld && now !== ValueString;
      };
      if (Items.some(isOld)) throw refuse(409, "changed_elsewhere", "Changed by another computer");
      for (const { SettingKey, SettingValue } of ProgramSettings) {
        const one = lists.ForkSettings.find((row) => row.SettingKey === SettingKey);
        if (one) one.SettingValue = SettingValue;
        else lists.ForkSettings.push({ SettingKey, SettingValue });
      }
      for (const { PrefName, ValueString } of Items) {
        if (PrefName === "PracticeBankNumber") {
          bank = ValueString;
          continue;
        }
        if (PrefName === "NetworkScannersAndPrinters") {
          network = ValueString;
          continue;
        }
        const one = lists.Prefs.find((row) => row.PrefName === PrefName);
        if (one) one.ValueString = ValueString;
        else lists.Prefs.push({ PrefNum: 8900 + lists.Prefs.length, PrefName, ValueString, Comments: "" });
      }
      return { Changed: Items, ProgramSettingsChanged: ProgramSettings.map(({ SettingKey }) => SettingKey) };
    },
    ...table("usergroups", "UserGroups", "UserGroupNum"),
    ...security,
    ...providers,
    ...makeClinics({ refuse, check, touch }, providers),
    ...makeCodes({ lists, refuse, table }),
    ...makeNotes({ lists, refuse, check, touch, table }),
    ...makeViews({ lists, refuse, check, touch }),
    ...programs,
    ...makeScheduling({ refuse, check, touch }),
    ...makeDisplay({ lists, refuse, check, touch }),
    ...makeImaging({ lists, table, refuse, check, touch }),
    ...makeClinicLists({ lists, table, refuse, check, touch }),
    ...makeClinical({ lists, refuse, check, touch, table }),
    ...makePatients({ lists, table, check, touch }),
    ...makeInsurance({ lists, table, refuse, check, touch, etagAt }),
    ...makeAccount({ lists, table }),
    ...makeSmall({ lists, refuse, check, touch, table, etagAt }),
    ...makeChart({ lists, refuse, check, touch, table }),
    ...makeSheets({ lists, refuse, check, touch }),
    ...makeEForms({ lists, refuse, check, touch }),
    ...makeFees({ lists, refuse, check, touch, table }),
    ...makeCards({ lists, check, touch, table, programs }),
    ...makeDictation({ lists, check, touch }),
    ...makeHl7({ lists, refuse, check, touch }),
    ...makeDevices({ lists, check, touch }),
    ...makeAdvanced({ lists, check, touch, table }),
    ...makeManage({ lists, check, touch, table }),
    "POST /api/v1/appointments/LockTimes": () => ({ Count: 41 }),
    "POST /api/v1/insplans/SetAll": () => ({ Count: 87 }),
    "POST /api/v1/inssubs/SetAllAssignBen": () => ({ Count: 412 }),
    "POST /api/v1/treatplans/ReplaceNotes": () => ({ Count: 6 }),
    "POST /api/v1/patients/RebuildPhoneIndex": () => undefined,
    ...table("procapptcolors", "ProcApptColors", "ProcApptColorNum"),
    ...table("appointmentrules", "AppointmentRules", "AppointmentRuleNum"),
    ...table("apptfielddefs", "ApptFieldDefs", "ApptFieldDefNum", { PickList: "" }),
    "POST /api/v1/apptfielddefs/Reorder": (_user, { Items }) => {
      for (const { ApptFieldDefNum, ItemOrder } of Items)
        lists.ApptFieldDefs.find((one) => one.ApptFieldDefNum === ApptFieldDefNum).ItemOrder = ItemOrder;
    },
    "GET /api/v1/appointmenttypes/All": () => ({ ...types }),
    "PUT /api/v1/appointmenttypes": (_user, { Items, ...prompts }, _number, ifMatch) => {
      check("appointmenttypes all", ifMatch);
      types.Items = Items.map(({ UpdateFutureAppointmentColor: _, ...one }, ItemOrder) => {
        next += 1;
        return { ...one, ItemOrder, AppointmentTypeNum: one.AppointmentTypeNum ?? next };
      });
      Object.assign(types, prompts);
      touch("appointmenttypes all");
      return { ...types };
    },
    "POST /api/v1/operatories/{}/UpdateProviders": () => ({ AptNumsChanged: [71, 72], AptNumsSkipped: [] }),
    "POST /api/v1/operatories/Merge": (_user, { OperatoryNumInto, OperatoryNums }) => {
      if (OperatoryNums.includes(OperatoryNumInto)) throw refuse(400, "validation_failed", "The request is not valid");
      // Op 3 is full at the same times.
      if (OperatoryNums.includes(3) || OperatoryNumInto === 3)
        throw refuse(409, "appointment_conflicts", "Appointments would overlap", { AptNums: [71, 72], count: 2 });
      for (const one of lists.Operatories)
        if (OperatoryNums.includes(one.OperatoryNum) && one.OperatoryNum !== OperatoryNumInto) one.IsHidden = true;
      return {};
    },
  };
  // As the real server has it: a read writes the version twice, a save once.
  const twice = (etag) => etag.replace(/^"(.*)"$/, '"$1.$1"');
  const etagOf = (name, number) => {
    if (name.includes("/sheetdefs/") && name.endsWith("/Whole")) return twice(etagAt(`sheetdefs ${number}`));
    if (name.endsWith("/sheetdefs/Save")) return etagAt(lists.lastSheetSaved);
    if (name.endsWith("/eformdefs/Save")) return etagAt(lists.lastEFormSaved);
    if (name.endsWith("/hl7defs/Save")) return etagAt(lists.lastHl7Saved);
    const path = /\/api\/v1\/([^/]+)/.exec(name)?.[1];
    if (name.endsWith("/claims/Owner")) return etagAt("claims owner");
    const category = /\/displayfields\/Categories\/(\w+)$/.exec(name)?.[1];
    if (category) return twice(etagAt(`displayfields ${category}`));
    if (name.endsWith("/settings/values")) return etagAt("settings all");
    if (name.includes("/speech/")) return etagAt("speech all");
    if (name.endsWith("/All")) return etagAt(`${path} all`);
    if (name.endsWith("/grouppermissions")) return etagAt("grouppermissions");
    return number ? etagAt(`${path} ${number}`) : undefined;
  };
  return { lists, routes, etagOf };
}
