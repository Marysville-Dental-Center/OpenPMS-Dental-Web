// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up contacts, employees, employers, pharmacies and places.

const named = (key, first, names, rows) =>
  rows.map((row, at) => Object.fromEntries([[key, first + at], ...names.map((name, place) => [name, row[place]])]));

export function makeSmall({ lists, refuse, check, touch, table, etagAt }) {
  lists.Defs.push(
    ...[
      ["ContactCategories", 4101, "Repairs"],
      ["ContactCategories", 4102, "Supplies"],
      ["EmployeeTitles", 4201, "Hygienist"],
      ["EmployeeTitles", 4202, "Front desk"],
      ["ProviderSpecialties", 4221, "Endodontics"],
      ["CommLogReferralTypes", 4241, "Thank-you card"],
    ].map(([Category, DefNum, ItemName]) => ({
      DefNum,
      Category,
      ItemOrder: DefNum,
      ItemName,
      ItemValue: "",
      ItemColor: 0,
      IsHidden: false,
      Supp: "",
    })),
  );
  Object.assign(lists, {
    // Contacts and the links of pharmacies are none of the practice's lists; the page reads them by themselves.
    Contacts: named(
      "ContactNum",
      4301,
      ["Category", "LName", "FName", "WkPhone", "Fax", "Notes"],
      [
        [4101, "Specimen", "Alex", "(555)555-0160", "(555)555-0161", "Chairs and lights. Comes the same day."],
        [4101, "Trial Plumbing", "", "(555)555-0162", "", "Ask for the evening number."],
        [4102, "Demo Supply", "", "(555)555-0180", "(555)555-0181", "Orders until 3 PM"],
      ],
    ),
    Employees: [
      ["Alex", "Specimen", 4202, null, {}],
      ["Robin", "Mock", 4201, 4401, { MiddleI: "B" }],
      ["Sam", "Placeholder", null, 4401, { IsFurloughed: true }],
      ["Jules", "Sample", 4202, 4401, { IsWorkingHome: true }],
      ["Chris", "Model", null, null, { IsHidden: true }],
    ].map(([FName, LName, Title, ReportsTo, more], at) => ({
      EmployeeNum: 4401 + at,
      FName,
      LName,
      MiddleI: "",
      Title,
      ReportsTo,
      IsHidden: false,
      ClockStatus: "",
      PhoneExt: 0,
      PayrollID: "",
      WirelessPhone: `(555)555-010${at}`,
      EmailWork: `${LName.toLowerCase()}@example.com`,
      EmailPersonal: "",
      IsFurloughed: false,
      IsWorkingHome: false,
      ...more,
    })),
    Employers: named(
      "EmployerNum",
      4501,
      ["EmpName"],
      [["Demo Bakery"], ["Mock Brothers"], ["Mock Bros."], ["Sample University"], ["Trial Hotel"]],
    ),
    Pharmacies: named(
      "PharmacyNum",
      4601,
      ["StoreName", "Phone", "Fax", "Address", "Address2", "City", "State", "Zip", "Note"],
      [
        [
          "Example Pharmacy",
          "(555)555-0101",
          "(555)555-0102",
          "20 Sample Street",
          "",
          "Exampletown",
          "EX",
          "00001",
          "Open until 9 PM",
        ],
        ["Mock Mail Pharmacy", "(555)555-0108", "", "PO Box 77", "", "Mocktown", "EX", "00003", "By mail, 3 days"],
      ],
    ),
    Referrals: [
      [
        "Example",
        "Chris",
        { MName: "Q", Title: "DDS", Specialty: 4221, IsDoctor: true, IsPreferred: true, SSN: "000000001" },
      ],
      ["Demo", "Ines", { PatNum: 901, SSN: "***-**-0002" }],
      ["Website", "", { NotPerson: true, Note: "Asked on the first form" }],
      ["Old Practice", "", { IsHidden: true }],
    ].map(([LName, FName, more], at) => ({
      ReferralNum: 4581 + at,
      LName,
      FName,
      MName: "",
      SSN: "",
      UsingTIN: false,
      Specialty: null,
      ST: "EX",
      Telephone: "5555550131",
      Address: "12 Sample Street",
      Address2: "",
      City: "Exampletown",
      Zip: "00001",
      Note: "",
      Phone2: "",
      IsHidden: false,
      NotPerson: false,
      Title: "",
      EMail: "",
      PatNum: null,
      NationalProvID: "",
      Slip: null,
      IsDoctor: false,
      IsTrustedDirect: false,
      IsPreferred: false,
      BusinessName: at === 0 ? "Example Root Care" : "",
      DisplayNote: "",
      ...more,
    })),
    Carriers: [
      ["Sample Insurance", "(555)555-0190", "100 Sample Plaza", "Exampletown", "X0001", {}],
      ["Sample Insurance Co.", "(555)555-0190", "PO Box 10", "Exampletown", "X0001", {}],
      ["Demo Health", "(555)555-0194", "55 Demo Avenue", "Mocktown", "", {}],
      ["Old Example Plan", "", "PO Box 2", "Testville", "", { IsHidden: true }],
    ].map(([CarrierName, Phone, Address, City, ElectID, more], at) => ({
      CarrierNum: 4551 + at,
      CarrierName,
      Address,
      Address2: "",
      City,
      State: "EX",
      Zip: "00001",
      Phone,
      ElectID,
      NoSendElect: "SendElect",
      IsCDA: false,
      CDAnetVersion: "",
      CanadianNetworkNum: null,
      IsHidden: false,
      CanadianEncryptionMethod: 0,
      CanadianSupportedTypes: [],
      TIN: "",
      CarrierGroupName: null,
      ApptTextBackColor: -0x1000000,
      IsCoinsuranceInverted: false,
      TrustedEtransFlags: ["None"],
      CobInsPaidBehaviorOverride: "Default",
      EraAutomationOverride: "UseGlobal",
      OrthoInsPayConsolidate: "Global",
      PreAuthCodes: at === 0 ? "EX502,EX503-EX505" : "",
      ...more,
    })),
    PharmClinics: [{ PharmClinicNum: 4651, PharmacyNum: 4601, ClinicNum: 1 }],
    Counties: named(
      "CountyNum",
      4701,
      ["CountyName", "CountyCode"],
      [
        ["Example County", "003"],
        ["Demo County", "001"],
      ],
    ),
    Sites: [
      ["Sample School", "School", "Mondays"],
      ["Bus 1", "MobileUnit", "Parks at the hall"],
    ].map(([Description, PlaceService, Note], at) => ({
      SiteNum: 4801 + at,
      Description,
      PlaceService,
      Note,
      Address: "",
      Address2: "",
      City: "",
      State: "",
      Zip: "",
      ProvNum: null,
    })),
    ZipCodes: named(
      "ZipCodeNum",
      4901,
      ["ZipCodeDigits", "City", "State", "IsFrequent"],
      [
        ["00001", "Exampletown", "EX", true],
        ["00002", "Testville", "EX", false],
        ["00002", "Demo Springs", "EX", false],
      ],
    ),
    StateAbbrs: named(
      "StateAbbrNum",
      4951,
      ["Description", "Abbr", "MedicaidIDLength"],
      [
        ["Example State", "EX", 9],
        ["Demo State", "DM", 0],
      ],
    ),
  });
  const inUse = (routes, path, keys, title) => {
    const name = `DELETE /api/v1/${path}/{}`;
    const erase = routes[name];
    return {
      ...routes,
      [name]: (user, given, key, ifMatch) => {
        if (keys.includes(key)) throw refuse(409, "in_use", title);
        return erase(user, given, key, ifMatch);
      },
    };
  };
  const pharmacies = table("pharmacies", "Pharmacies", "PharmacyNum");
  const employees = table("employees", "Employees", "EmployeeNum");
  const whole = (key) => ({
    ...lists.Pharmacies.find(({ PharmacyNum }) => PharmacyNum === key),
    Clinics: lists.PharmClinics.filter(({ PharmacyNum }) => PharmacyNum === key),
  });
  let link = 4660;
  const entry = (CommlogNum, day, Note, CommReferralBehavior) => ({
    CommlogNum,
    PatNum: null,
    ReferralNum: 4581,
    CommDateTime: `${day}T09:00:00-08:00`,
    DateTEntry: `${day}T09:00:00-08:00`,
    CommType: 4241,
    Mode_: "Mail",
    SentOrReceived: "Sent",
    UserNum: 1,
    Note,
    CommReferralBehavior,
  });
  Object.defineProperty(lists, "ReferralEntries", {
    writable: true,
    value: [
      entry(1, "2026-10-02", "Card for three patients", "None"),
      entry(2, "2026-05-04", "Sends the pictures by mail only", "TopAnchored"),
      entry(3, "2026-12-18", "Old number", "Hidden"),
    ],
  });
  const plans = { 4551: 42, 4552: 3, 4553: 11 };
  return {
    ...table("contacts", "Contacts", "ContactNum"),
    "GET /api/v1/contacts": () => ({ Items: lists.Contacts, Next: null }),
    ...employees,
    "GET /api/v1/employees": () => ({ Items: lists.Employees, Next: null }),
    "POST /api/v1/employees/DeleteUnused": (_user, { EmployeeNums }) => {
      const Kept = EmployeeNums.filter((one) => one === 4401).map((EmployeeNum) => ({ EmployeeNum, Reason: "User" }));
      const gone = EmployeeNums.filter((one) => one !== 4401);
      lists.Employees = lists.Employees.filter(({ EmployeeNum }) => !gone.includes(EmployeeNum));
      return { EmployeeNums: gone, Kept };
    },
    ...inUse(table("employers", "Employers", "EmployerNum"), "employers", [4501], "Employer Demo Bakery is in use"),
    "POST /api/v1/employers/Combine": (_user, { EmployerNums: [first, ...others] }) => {
      lists.Employers = lists.Employers.filter(({ EmployerNum }) => !others.includes(EmployerNum));
      return lists.Employers.find(({ EmployerNum }) => EmployerNum === first);
    },
    ...inUse(
      table("carriers", "Carriers", "CarrierNum", { ...lists.Carriers[2] }),
      "carriers",
      [4551],
      "Plans use Sample Insurance",
    ),
    ...inUse(table("referrals", "Referrals", "ReferralNum"), "referrals", [4581], "Patients name Chris Example"),
    "POST /api/v1/referrals": (user, { DuplicateOk, ClinicNums: _, ...given }) => {
      const isThere = lists.Referrals.some((one) => one.LName === given.LName && one.FName === (given.FName ?? ""));
      if (isThere && DuplicateOk === false) throw refuse(409, "duplicate_referral", "The same name");
      return table("referrals", "Referrals", "ReferralNum", { ...lists.Referrals[2], Note: "", FName: "" })[
        "POST /api/v1/referrals"
      ](user, given);
    },
    "GET /api/v1/referrals/{}/Whole": (_user, _given, key) => ({
      Referral: {
        ...lists.Referrals.find(({ ReferralNum }) => ReferralNum === key),
        ETag: etagAt(`referrals ${key}`),
      },
      ClinicNums: [],
      Commlogs: lists.ReferralEntries.filter(({ ReferralNum }) => ReferralNum === key),
      Covers: {},
    }),
    "GET /api/v1/referralcliniclinks": () => ({ Items: [], Next: null }),
    "GET /api/v1/commlogs/{}": (_user, _given, key) => lists.ReferralEntries.find((one) => one.CommlogNum === key),
    "PUT /api/v1/commlogs/{}": (_user, given, key) =>
      Object.assign(
        lists.ReferralEntries.find((one) => one.CommlogNum === key),
        given,
      ),
    "POST /api/v1/commlogs/Batch": (_user, { Items }) => {
      link += 1;
      lists.ReferralEntries = [
        ...lists.ReferralEntries,
        ...Items.map((one) => ({ ...entry(link, "2027-01-12", "", "None"), ...one })),
      ];
      return { Items: [{ CommlogNum: link, Created: true }] };
    },
    "GET /api/v1/carriers/Shown": (_user, _given, _number, _ifMatch, query = {}) => {
      const has = (text, word = "") => text.toLowerCase().includes(word.toLowerCase());
      const digits = (text = "") => text.replace(/\D/g, "");
      const Items = lists.Carriers.filter(
        (one) =>
          (query.WithHidden === "true" || !one.IsHidden) &&
          has(one.CarrierName, query.CarrierName) &&
          has(one.ElectID, query.ElectID) &&
          has(digits(one.Phone), digits(query.Phone)),
      ).map((one) => ({ ...one, ETag: etagAt(`carriers ${one.CarrierNum}`), PlanCount: plans[one.CarrierNum] ?? 0 }));
      return { Items, Count: Items.length, Next: null, Covers: {}, ServerDateTime: "2027-01-12T11:59:00-08:00" };
    },
    "POST /api/v1/carriers/{}/Combine": (_user, { CarrierNums }, CarrierNum) => {
      lists.Carriers = lists.Carriers.filter((one) => !CarrierNums.includes(one.CarrierNum));
      return { CarrierNum, DeletedCarrierNums: CarrierNums, PlansMoved: 3, Refused: [] };
    },
    "DELETE /api/v1/pharmacies/{}": pharmacies["DELETE /api/v1/pharmacies/{}"],
    "GET /api/v1/pharmacies/{}/Whole": (_user, _given, key) => whole(key),
    "GET /api/v1/pharmclinics": () => ({ Items: lists.PharmClinics, Next: null }),
    "POST /api/v1/pharmacies/Save": (user, { PharmacyNum, Clinics, ...fields }, _number, ifMatch) => {
      let key = PharmacyNum;
      if (key) {
        check(`pharmacies ${key}`, ifMatch);
        Object.assign(
          lists.Pharmacies.find((one) => one.PharmacyNum === key),
          fields,
        );
        touch(`pharmacies ${key}`);
      } else key = pharmacies["POST /api/v1/pharmacies"](user, fields).PharmacyNum;
      lists.PharmClinics = [
        ...lists.PharmClinics.filter((one) => one.PharmacyNum !== key),
        ...Clinics.map(({ PharmClinicNum, ClinicNum }) => {
          link += 1;
          return { PharmClinicNum: PharmClinicNum ?? link, PharmacyNum: key, ClinicNum };
        }),
      ];
      return whole(key);
    },
    ...table("counties", "Counties", "CountyNum"),
    ...table("sites", "Sites", "SiteNum"),
    ...table("zipcodes", "ZipCodes", "ZipCodeNum"),
    ...table("stateabbrs", "StateAbbrs", "StateAbbrNum", { MedicaidIDLength: 0 }),
  };
}
