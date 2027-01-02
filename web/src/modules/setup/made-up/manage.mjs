// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up rows for the pages of Setup > Manage.

const automation = (AutomationNum, Description, Autotrigger, AutoAction, more = {}) => ({
  AutomationNum,
  Description,
  Autotrigger,
  ProcCodes: "",
  AutoAction,
  SheetDefNum: null,
  CommType: null,
  MessageContent: "",
  AptStatus: "None",
  AppointmentTypeNum: null,
  PatStatus: "Patient",
  ...more,
});

/** `table`: the five plain operations of a list. */
export function makeManage({ lists, check, touch, table }) {
  let next = 8500;
  const people = (lists.Employees ?? []).map(({ EmployeeNum }) => EmployeeNum);
  lists.PayPeriods = [
    ["2026-01-04", "2026-01-17", "2026-01-22"],
    ["2026-12-20", "2027-01-02", "2027-01-07"],
    ["2027-01-03", "2027-01-16", "2027-01-21"],
  ].map(([DateStart, DateStop, DatePaycheck], at) => ({ PayPeriodNum: 8601 + at, DateStart, DateStop, DatePaycheck }));
  const rule = (EmployeeNum, more) => ({
    TimeCardRuleNum: ++next,
    EmployeeNum,
    OverHoursPerDay: "00:00:00",
    AfterTimeOfDay: "00:00:00",
    BeforeTimeOfDay: "00:00:00",
    IsOvertimeExempt: false,
    MinClockInTime: "00:00:00",
    HasWeekendRate3: false,
    ...more,
  });
  lists.TimeCardRules = [
    rule(null, { OverHoursPerDay: "08:00:00", MinClockInTime: "06:45:00" }),
    rule(people[0] ?? 1, { HasWeekendRate3: true }),
  ];
  const report = (DisplayReportNum, InternalName, Description, Category, ItemOrder, more = {}) => ({
    DisplayReportNum,
    InternalName,
    Description,
    Category,
    ItemOrder,
    IsHidden: false,
    IsVisibleInSubMenu: false,
    ...more,
  });
  // Those of Security are there already, without an order.
  lists.DisplayReports = [
    ...lists.DisplayReports.map((one, at) => ({
      ...report(one.DisplayReportNum, one.Description, one.Description, one.Category, 5 + at),
      ...one,
    })),
    report(8701, "ODToday", "Today", "ProdInc", 0, { IsVisibleInSubMenu: true }),
    report(8702, "ODMoreOptions", "Any dates", "ProdInc", 1),
    report(8703, "ODPayments", "Payments of the day", "Daily", 0),
    report(8704, "ODIncompleteProcNotes", "Notes still missing", "Daily", 1, { IsHidden: true }),
  ];
  const taskLists = [
    [8801, "Made-up front desk", null, false],
    [8802, "Made-up billing", null, false],
    [8803, "Inside billing", 8802, false],
    [8804, "Made-up old list", null, true],
  ].map(([TaskListNum, Descript, Parent, IsArchived]) => ({
    TaskListNum,
    Descript,
    Parent,
    DateTL: null,
    DateType: "None",
    IsRepeating: false,
    ObjectType: "None",
    TaskListStatus: IsArchived ? "Archived" : "Active",
    GlobalTaskFilterType: "Default",
    DateTimeEntry: null,
    InboxUserNums: [],
    IsArchived,
    IsSubscribed: false,
    IsBlocked: false,
  }));
  const supplies = [
    { SupplyNum: 8901, CatalogNumber: "EX-100", Descript: "Example gloves", IsHidden: false },
    { SupplyNum: 8902, CatalogNumber: "EX-200", Descript: "Example cement", IsHidden: false },
  ];
  let materials = [
    { SupplyProcCodeNum: 1, CodeNum: lists.ProcedureCodes[0]?.CodeNum, SupplyNum: 8901, Quantity: 2, ItemOrder: 0 },
  ];
  lists.EmailAddresses = [
    ["office@example.com", "Made-up Practice", null, "None", "Stored"],
    ["billing@example.com", "", null, "Google", "None"],
    ["fran@example.com", "", 1, "Microsoft", "NeedsSignIn"],
  ].map(([EmailUsername, SenderAddress, UserNum, AuthenticationType, CredentialState], at) => ({
    EmailAddressNum: 9001 + at,
    SMTPserver: AuthenticationType === "None" ? "mail.example.com" : "",
    EmailUsername,
    ServerPort: AuthenticationType === "None" ? 587 : 0,
    UseSSL: true,
    SenderAddress,
    Pop3ServerIncoming: "",
    ServerPortIncoming: AuthenticationType === "None" ? 110 : 0,
    UserNum,
    DownloadInbox: false,
    QueryString: "",
    AuthenticationType,
    CredentialState,
  }));
  lists.Computers = ["FRONT-1", "OP-1"].map((CompName, at) => ({ ComputerNum: 9401 + at, CompName }));
  lists.SigElementDefs = [
    ["User", "Dr. Example", 0, -1, ""],
    ["Extra", "Please, soon", 0, -1, ""],
    ["Message", "Exam, please", 2, -14853157, "UklGRg=="],
    ["Message", "Help, now", 3, -4184531, ""],
  ].map(([SigElementType, SigText, LightRow, LightColor, Sound], at) => ({
    SigElementDefNum: 9501 + at,
    SigElementType,
    SigText,
    LightRow,
    LightColor,
    Sound,
    ItemOrder: at === 3 ? 1 : 0,
  }));
  const button = (SigButDefNum, ButtonText, ButtonIndex, ComputerName, SigElementDefNumMsg) => ({
    SigButDefNum,
    ButtonText,
    ButtonIndex,
    SynchIcon: 0,
    ComputerName,
    SigElementDefNumUser: 9501,
    SigElementDefNumExtra: null,
    SigElementDefNumMsg,
  });
  lists.SigButDefs = [
    button(9601, "Exam", 0, "", 9503),
    button(9602, "Help", 2, "", 9504),
    button(9603, "Exam here", 0, "OP-1", 9503),
  ];
  const reorder =
    (name, key, place) =>
    (_user, { Items }) => {
      for (const one of Items) lists[name].find((row) => row[key] === one[key])[place] = one[place];
    };
  lists.EmailTemplates = [
    {
      EmailTemplateNum: 9101,
      Subject: "Welcome",
      BodyText: "Hello [FName],",
      Description: "New patient",
      TemplateType: "Regular",
    },
  ];
  lists.EmailAutographs = [
    {
      EmailAutographNum: 9201,
      Description: "Made-up office",
      EmailAddress: "office@example.com",
      AutographText: "The office",
    },
  ];
  const certificate = (mark, year, more) => ({
    Thumbprint: mark.repeat(20),
    Subject: "CN=office@example.com",
    Issuer: "CN=Example Authority",
    NotBefore: `${year}-01-01T00:00:00Z`,
    NotAfter: `${year + 2}-01-01T12:00:00Z`,
    Binding: "Address",
    Purpose: "Both",
    IsValidToday: true,
    ...more,
  });
  const renewed = certificate("B2", 2026);
  const authority = certificate("A1", 2020, {
    Subject: "CN=Example Authority",
    NotAfter: "2040-01-01T12:00:00Z",
    Binding: null,
    Purpose: null,
  });
  let held = [certificate("D4", 2023, { IsValidToday: false })];
  let anchors = [];
  let attached = [
    {
      EmailAttachNum: 9301,
      EmailTemplateNum: 9101,
      DisplayedFileName: "Way to us.pdf",
      ActualFileName: "Out/example.pdf",
    },
  ];
  const addresses = table("emailaddresses", "EmailAddresses", "EmailAddressNum", { CredentialState: "None" });
  const addressAt = (number) => lists.EmailAddresses.find(({ EmailAddressNum }) => EmailAddressNum === number);
  const credential = (number, CredentialState) => {
    Object.assign(addressAt(number), { CredentialState });
    touch(`emailaddresses ${number}`);
    return { ...addressAt(number) };
  };
  const signingIn = (EmailAddressNum, more) => ({
    EmailAddressNum,
    State: "made-up-state",
    Status: "Pending",
    ExpiresAt: "2030-01-01T00:00:00Z",
    ...more,
  });
  const rules = table("timecardrules", "TimeCardRules", "TimeCardRuleNum");
  lists.Automations = [
    automation(8301, "Missed, adults", "ApptBreak", "PatRestrictApptSchedTrue"),
    automation(8302, "Made-up reminder", "PatientOpen", "PopUp", {
      MessageContent: "Made-up: ask for the new address",
    }),
    automation(8303, "After an example", "ProcedureComplete", "CreateCommlog", {
      ProcCodes: "EX001",
      CommType: 3951,
      MessageContent: "Made-up note",
    }),
  ];
  lists.AutomationConditions = [
    {
      AutomationConditionNum: 8401,
      AutomationNum: 8301,
      CompareField: "Age",
      Comparison: "GreaterThan",
      CompareString: "17",
    },
  ];
  lists.Defs.push({
    DefNum: 3951,
    Category: "CommLogTypes",
    ItemOrder: 1,
    ItemName: "Made-up kind",
    ItemValue: "",
    ItemColor: 0,
    IsHidden: false,
    Supp: "",
  });
  const wholeOf = (number) => ({
    ...lists.Automations.find(({ AutomationNum }) => AutomationNum === number),
    Conditions: lists.AutomationConditions.filter(({ AutomationNum }) => AutomationNum === number),
  });
  return {
    ...addresses,
    ...table("sigelementdefs", "SigElementDefs", "SigElementDefNum"),
    "POST /api/v1/sigelementdefs/Reorder": reorder("SigElementDefs", "SigElementDefNum", "ItemOrder"),
    ...table("sigbutdefs", "SigButDefs", "SigButDefNum"),
    "POST /api/v1/sigbutdefs/Reorder": reorder("SigButDefs", "SigButDefNum", "ButtonIndex"),
    "POST /api/v1/emailaddresses/{}/Password": (_user, _given, number) => credential(number, "Stored"),
    "POST /api/v1/emailaddresses/{}/SignIn": (_user, { Method }, number) => {
      if (Method === "DeviceCode")
        return signingIn(number, { UserCode: "EXAMPLE1", VerificationUri: "https://example.com/code" });
      return signingIn(number, { AuthorizeUrl: "https://example.com/sign-in" });
    },
    "GET /api/v1/emailaddresses/{}/SignIn": (_user, _given, number) => signingIn(number),
    "POST /api/v1/emailaddresses/{}/CompleteSignIn": (_user, _given, number) => {
      const { EmailUsername } = credential(number, "Stored");
      return signingIn(number, { Status: "SignedIn", SignedInAs: EmailUsername });
    },
    "POST /api/v1/emailaddresses/{}/SignOut": (_user, _given, number) => credential(number, "None"),
    "GET /api/v1/emailaddresses/{}/Certificates": () => ({ Items: held }),
    "POST /api/v1/emailaddresses/{}/Certificates": (_user, { DryRun }) => {
      const found = {
        Kept: [renewed],
        Replaced: held,
        Skipped: [{ Thumbprint: "C3".repeat(20), Reason: "NoPrivateKey" }],
      };
      if (!DryRun) held = [renewed];
      return found;
    },
    "POST /api/v1/emailaddresses/CheckTrust": (_user, { Addresses }) => ({
      Items: Addresses.map((Address) => ({ Address, Trusted: anchors.length > 0, UntrustedCount: 0 })),
    }),
    "GET /api/v1/emailaddresses/TrustAnchors": () => ({ Items: anchors }),
    "POST /api/v1/emailaddresses/TrustAnchors": (_user, { DryRun }) => {
      if (!DryRun) anchors = [authority];
      return { Kept: [authority], Replaced: [], Skipped: [] };
    },
    ...table("emailtemplates", "EmailTemplates", "EmailTemplateNum"),
    ...table("emailautographs", "EmailAutographs", "EmailAutographNum"),
    "GET /api/v1/emailattaches": () => ({ Items: [...attached], Next: null }),
    "GET /api/v1/emailattaches/{}": (_user, _given, number) =>
      attached.find(({ EmailAttachNum }) => EmailAttachNum === number),
    "POST /api/v1/emailattaches": (_user, given) => {
      attached = [...attached, { EmailAttachNum: ++next, ...given }];
      return attached.at(-1);
    },
    "DELETE /api/v1/emailattaches/{}": (_user, _given, number) => {
      attached = attached.filter(({ EmailAttachNum }) => EmailAttachNum !== number);
    },
    ...table("payperiods", "PayPeriods", "PayPeriodNum"),
    "POST /api/v1/payperiods/CreateMany": (_user, { Items }) => {
      const made = Items.map((one) => ({ ...one, PayPeriodNum: ++next }));
      lists.PayPeriods.push(...made);
      return { Items: made };
    },
    "POST /api/v1/payperiods/DeleteMany": (_user, { PayPeriodNums }) => {
      lists.PayPeriods = lists.PayPeriods.filter(({ PayPeriodNum }) => !PayPeriodNums.includes(PayPeriodNum));
    },
    ...rules,
    "POST /api/v1/timecardrules/CreateMany": (_user, { EmployeeNums, Rule }) => {
      const made = (EmployeeNums.length > 0 ? EmployeeNums : [null]).map((one) => rule(one, Rule));
      lists.TimeCardRules.push(...made);
      return { Items: made };
    },
    "POST /api/v1/timecardrules/DeleteMany": (_user, { TimeCardRuleNums }) => {
      lists.TimeCardRules = lists.TimeCardRules.filter(
        ({ TimeCardRuleNum }) => !TimeCardRuleNums.includes(TimeCardRuleNum),
      );
    },
    "GET /api/v1/tasklists/Tree": () => ({ Items: taskLists, ServerDateTime: "2027-01-12T11:59:00-08:00" }),
    "POST /api/v1/userods/SetInboxes": (_user, { Items }) => {
      for (const { UserNum, TaskListInBox } of Items)
        lists.Userods.find((one) => one.UserNum === UserNum).TaskListInBox = TaskListInBox;
    },
    "GET /api/v1/displayreports/All": () => ({ Items: lists.DisplayReports.map((one) => ({ ...one })) }),
    "PUT /api/v1/displayreports": (_user, { Items }, _number, ifMatch) => {
      check("displayreports all", ifMatch);
      for (const one of Items)
        Object.assign(
          lists.DisplayReports.find(({ DisplayReportNum }) => DisplayReportNum === one.DisplayReportNum),
          one,
        );
      touch("displayreports all");
      return { Items: lists.DisplayReports };
    },
    "GET /api/v1/supplyproccodes": () => ({ Items: [...materials], Next: null }),
    "POST /api/v1/supplyproccodes/ReplaceForCode": (_user, { CodeNum, Items }) => {
      materials = [
        ...materials.filter((one) => one.CodeNum !== CodeNum),
        ...Items.map((one, ItemOrder) => ({ SupplyProcCodeNum: ++next, CodeNum, ItemOrder, ...one })),
      ];
      return { Items };
    },
    "GET /api/v1/supplies": (_user, _given, _number, _ifMatch, { Search = "" }) => ({
      Items: supplies.filter((one) =>
        `${one.CatalogNumber} ${one.Descript}`.toLowerCase().includes(Search.toLowerCase()),
      ),
      Next: null,
    }),
    "GET /api/v1/automations/{}/Whole": (_user, _given, number) => wholeOf(number),
    "POST /api/v1/automations/Save": (_user, { Conditions, AutomationNum, ...row }, _number, ifMatch) => {
      if (AutomationNum) check(`automations ${AutomationNum}`, ifMatch);
      const number = AutomationNum || ++next;
      const at = lists.Automations.findIndex((one) => one.AutomationNum === number);
      const now = { ...lists.Automations[at], ...row, AutomationNum: number };
      if (at < 0) lists.Automations.push(now);
      else lists.Automations[at] = now;
      lists.AutomationConditions = [
        ...lists.AutomationConditions.filter((one) => one.AutomationNum !== number),
        ...Conditions.map((one) => ({ AutomationConditionNum: ++next, ...one, AutomationNum: number })),
      ];
      touch(`automations ${number}`);
      return wholeOf(number);
    },
    "DELETE /api/v1/automations/{}": (_user, _given, number, ifMatch) => {
      check(`automations ${number}`, ifMatch);
      lists.Automations = lists.Automations.filter(({ AutomationNum }) => AutomationNum !== number);
    },
  };
}
