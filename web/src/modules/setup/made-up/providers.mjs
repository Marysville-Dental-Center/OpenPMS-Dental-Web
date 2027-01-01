// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up providers with their numbers.

const none = { StateLicense: "", DEANum: "", StateRxID: "", StateWhereLicensed: "", CareCreditMerchantId: "" };
const provider = (ProvNum, Abbr, FName, LName, color, more = {}) => ({
  ProvNum,
  Abbr,
  FName,
  LName,
  MI: "",
  Suffix: "",
  PreferredName: "",
  ItemOrder: ProvNum,
  FeeSched: 51,
  Specialty: 3601,
  ProvColor: color - 0x1000000,
  OutlineColor: -0x1000000,
  IsSecondary: false,
  IsNotPerson: false,
  IsHidden: false,
  IsHiddenReport: false,
  IsInstructor: false,
  UsingTIN: false,
  SigOnFile: true,
  ProvStatus: "Active",
  NationalProvID: "0000000000",
  CustomID: "",
  TaxonomyCodeOverride: "",
  SchedNote: "",
  AnesthProvType: 0,
  EhrMuStage: 0,
  ProvNumBillingOverride: null,
  ClaimFormNum: null,
  IsErxEnabled: "Disabled",
  DateTerm: null,
  ...more,
});

export function makeProviders({ lists, refuse, check, touch }) {
  lists.Providers = [
    provider(1, "GRAY", "Dana", "Gray", 0xb9d7f2),
    provider(2, "EXAM", "Kim", "Example", 0x1d5bdb),
    provider(3, "HYG1", "Rae", "Muster", 0x1a7a45, { IsSecondary: true }),
    provider(4, "OLD", "Lee", "Mock", 0x8a94a6, { IsHidden: true }),
    provider(5, "OFFICE", "", "Example Practice", 0xe0a100, { IsNotPerson: true }),
    provider(6, "GONE", "Max", "Mock", 0x8a94a6, { ProvStatus: "Deleted", IsHidden: true }),
  ];
  lists.FeeScheds = [
    {
      FeeSchedNum: 51,
      Description: "Standard",
      FeeSchedType: "Normal",
      ItemOrder: 0,
      IsHidden: false,
      IsGlobal: false,
    },
    {
      FeeSchedNum: 52,
      Description: "Made-up PPO",
      FeeSchedType: "Normal",
      ItemOrder: 1,
      IsHidden: false,
      IsGlobal: false,
    },
    {
      FeeSchedNum: 53,
      Description: "Made-up copay",
      FeeSchedType: "CoPay",
      ItemOrder: 2,
      IsHidden: false,
      IsGlobal: true,
    },
    {
      FeeSchedNum: 54,
      Description: "Made-up PPO of old",
      FeeSchedType: "Normal",
      ItemOrder: 3,
      IsHidden: true,
      IsGlobal: true,
    },
  ];
  lists.ClaimForms = [{ ClaimFormNum: 61, Description: "Made-up form", IsHidden: false }];
  lists.Programs = [];
  const idents = new Map([
    [2, [{ ProviderIdentNum: 1, PayorID: "X0001", SuppIDType: "SiteNumber", IDNumber: "EX-1" }]],
  ]);
  const numbers = new Map([[2, { ...none, StateLicense: "EX-LIC-1", StateWhereLicensed: "EX" }]]);
  const find = (number) => {
    const row = lists.Providers.find((one) => one.ProvNum === number);
    if (!row) throw refuse(404, "not_found", "There is no such provider");
    return row;
  };
  const inOrder = () => [...lists.Providers].sort((one, other) => one.ItemOrder - other.ItemOrder);
  const number = (rows) => {
    for (const [at, row] of rows.entries()) row.ItemOrder = at;
  };
  return {
    "GET /api/v1/providers/{}/Whole": (_user, _given, key) => ({
      Provider: { SSN: "", MedicaidID: "", Birthdate: null, HourlyProdGoalAmt: 0, ...find(key) },
      Defaults: numbers.get(key) ?? { ...none },
      ProviderClinics: [],
      IsAllClinics: true,
      IsNoClinic: false,
      ClinicNums: [],
      Idents: idents.get(key) ?? [],
      User: null,
    }),
    "POST /api/v1/providers/Save": (_user, body, _number, ifMatch) => {
      const { ProvNum, Provider = {}, Defaults, Idents, InsertBeforeProvNum, Confirm = [] } = body;
      if (ProvNum) check(`providers ${ProvNum}`, ifMatch);
      const isTaken = lists.Providers.some((one) => one.ProvNum !== ProvNum && one.Abbr === Provider.Abbr);
      if (isTaken && !Confirm.includes("abbr_in_use"))
        throw refuse(409, "confirm_required", "The abbreviation is in use", { Reason: "abbr_in_use" });
      const key = ProvNum ?? Math.max(...lists.Providers.map((one) => one.ProvNum)) + 1;
      if (ProvNum) Object.assign(find(ProvNum), Provider);
      else {
        const rows = inOrder();
        const at = rows.findIndex((one) => one.ProvNum === InsertBeforeProvNum);
        const row = { ...provider(key, "", "", "", 0xffffff), ...Provider };
        lists.Providers.push(row);
        rows.splice(at < 0 ? rows.length : at, 0, row);
        number(rows);
      }
      if (Defaults) numbers.set(key, Defaults);
      if (Idents) idents.set(key, Idents);
      touch(`providers ${key}`);
      return { ProvNum: key, KeptClinicNums: [] };
    },
    "POST /api/v1/providers/Reorder": (_user, { ProvNums, IsAlphabetized }) => {
      if (IsAlphabetized)
        number(
          inOrder().sort(
            (one, other) =>
              Number(one.IsHidden) - Number(other.IsHidden) ||
              Number(!one.IsHidden && one.IsNotPerson) - Number(!other.IsHidden && other.IsNotPerson) ||
              one.Abbr.localeCompare(other.Abbr),
          ),
        );
      else number(ProvNums.map(find));
    },
    "GET /api/v1/providers/{}/OpenClaims": () => ({
      Items: [
        {
          ClaimNum: 1,
          PatNum: 912,
          LName: "Demo",
          FName: "Ines",
          DateService: "2027-01-04",
          ClaimStatus: "W",
          ClaimFee: 120,
          ClinicNum: null,
          CarrierName: "Example Carrier",
        },
      ],
      Count: 1,
      CountElsewhere: 0,
      Next: null,
    }),
    "GET /api/v1/patients/Counts": () => ({
      Items: [
        { By: "PriProv", Num: 1, PatStatus: "Patient", Count: 812 },
        { By: "PriProv", Num: 1, PatStatus: "Inactive", Count: 40 },
        { By: "PriProv", Num: 1, PatStatus: "Deleted", Count: 9 },
        { By: "SecProv", Num: 3, PatStatus: "Patient", Count: 704 },
      ],
    }),
    "POST /api/v1/patients/MoveToProvider": () => ({ PatNums: [912, 440] }),
    "POST /api/v1/patients/ReassignPrimaryProviders": (_user, { Run = false }) => ({
      Run,
      Patients: [{ PatNum: 912, PriProv: 1, SeenMost: 2 }],
    }),
    "POST /api/v1/userods/CreateForProviders": (_user, { Items }) => ({
      Items: Items.map(({ ProvNum }, at) => ({
        ProvNum,
        UserNum: 800 + at,
        UserName: `${find(ProvNum).LName}${find(ProvNum).FName.slice(0, 1)}`,
      })),
    }),
  };
}
