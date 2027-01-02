// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up program links: one of the practice's own, a viewer with a password, and some with a setup of their own.

const setting = (PropertyDesc, Value, more = {}) => ({
  PropertyDesc,
  ClinicNum: 0,
  Value,
  IsSet: Value !== "",
  IsSameAsPractice: null,
  IsMasked: false,
  IsHighSecurity: false,
  ...more,
});
const key = (PropertyDesc, IsSet, more = {}) =>
  setting(PropertyDesc, null, { IsSet, IsMasked: true, IsHighSecurity: true, ...more });
const program = (ProgramNum, ProgName, ProgDesc, Properties = [], more = {}) => ({
  ProgramNum,
  ProgName,
  ProgDesc,
  Enabled: false,
  Path: "",
  CommandLine: "",
  Note: "",
  PluginDllName: "",
  ButtonImage: "",
  FileTemplate: "",
  FilePath: "",
  ButtonText: "",
  ToolBars: [],
  PathOverrides: [],
  Properties,
  ...more,
});

export function makePrograms({ lists, refuse, check, touch }) {
  let links = [
    program(6951, "", "Sample handouts", [], {
      Enabled: true,
      Path: "https://handouts.example/[PatNum]",
      ButtonText: "Handouts",
      ToolBars: ["FamilyModule"],
    }),
    program(6952, "Apteryx", "Made-up viewer", [
      setting("Enter 0 to use PatientNum, or 1 to use ChartNum", "0"),
      key("Viewer Password", true),
    ]),
    program(6953, "DXCPatientCreditScore", "Ended service"),
    program(6954, "XDR", "Made-up X-rays", [
      setting("Location ID", "L1"),
      setting("Location ID", "L1", { ClinicNum: 1 }),
      setting("Location ID", "L9", { ClinicNum: 2 }),
      setting("Enter 0 to use PatientNum, or 1 to use ChartNum", "0"),
      setting("InfoFile path", ""),
    ]),
    program(6955, "USPSAddresses", "Made-up address check", [
      setting("Consumer Key", ""),
      key("Consumer Secret", false),
      setting("Environment", "Testing"),
    ]),
    program(6956, "Podium", "Made-up reviews", [setting("Enter your Location ID (required)", "")]),
    program(6957, "PayConnect", "Made-up card payments"),
    program(6958, "eRx", "Made-up eRx", [
      setting("eRx Option", "2"),
      setting("DoseSpot Clinic ID", ""),
      key("DoseSpot Clinic Key", false),
      setting("NewCrop Account ID", "A-1"),
    ]),
  ];
  const show = () => {
    lists.Programs = [
      ...(lists.Programs ?? []).filter(({ ProgramNum }) => ProgramNum < 6951 || ProgramNum > 7000),
      ...links.map(({ ButtonText: _, ToolBars: __, PathOverrides: ___, Properties: ____, ...one }) => one),
    ];
    lists.ToolButItems = links.flatMap(({ ProgramNum, ButtonText, ToolBars }) =>
      ToolBars.map((ToolBar, at) => ({ ToolButItemNum: ProgramNum * 10 + at, ProgramNum, ToolBar, ButtonText })),
    );
  };
  show();
  lists.ProviderErxs ??= [];
  let next = 6990;
  return {
    "POST /api/v1/programs/Ensure": () => ({ CountAdded: 0 }),
    "GET /api/v1/programs/{}/Whole": (_user, _given, number) =>
      links.find(({ ProgramNum }) => ProgramNum === number) ?? refuse(404, "not_found", "It is no longer there."),
    "POST /api/v1/programs/Save": (
      _user,
      { ProgramNum, Properties = [], Secrets = [], RemoveClinicNums = [], PathOverride, Preferences: _, ...given },
      _number,
      ifMatch,
    ) => {
      if (ProgramNum) check(`programs ${ProgramNum}`, ifMatch);
      else next += 1;
      const old = links.find((one) => one.ProgramNum === ProgramNum) ?? program(next, "", "");
      const named = (one) => (other) =>
        other.PropertyDesc === one.PropertyDesc && other.ClinicNum === (one.ClinicNum ?? 0);
      const changed = [
        ...Properties.map((one) => setting(one.PropertyDesc, one.Value, { ClinicNum: one.ClinicNum ?? 0 })),
        ...Secrets.map((one) => key(one.PropertyDesc, one.Value !== "", { ClinicNum: one.ClinicNum ?? 0 })),
      ];
      const link = {
        ...old,
        ...given,
        PathOverrides: PathOverride ? [PathOverride] : old.PathOverrides,
        Properties: [
          ...old.Properties.filter(
            (one) => !RemoveClinicNums.includes(one.ClinicNum) && !changed.some((other) => named(one)(other)),
          ),
          ...changed,
        ],
      };
      links = [...links.filter((one) => one !== old), link];
      touch(`programs ${link.ProgramNum}`);
      show();
      return link;
    },
    "DELETE /api/v1/programs/{}": (_user, _given, number) => {
      links = links.filter(({ ProgramNum }) => ProgramNum !== number);
      show();
    },
    "POST /api/v1/programs/{}/SetHiddenClinics": (_user, { ClinicNums }) => ({ ClinicNums }),
    "GET /api/v1/programlinks/{}": (_user, _given, ProgramNum) => ({
      ProgramNum,
      ProgName: "Podium",
      Enabled: false,
      Usable: false,
      CredentialNames: [{ Name: "ApiToken", Scope: "Practice" }],
      Credentials: [],
      Tests: [],
    }),
    "POST /api/v1/programlinks/{}/SetCredentials": (_user, _given, ProgramNum) => ({ ProgramNum }),
    "POST /api/v1/programlinks/{}/Test": (_user, { ClinicNum }, ProgramNum) => ({
      ProgramNum,
      ClinicNum,
      Passed: true,
      Message: null,
      DateTimeTested: "2027-01-01T09:00:00-08:00",
      UsedStoredCredentials: true,
    }),
    "POST /api/v1/programs/AddressCheckTest": () => ({ IsAccepted: true, Reason: null }),
    "POST /api/v1/rxpats/ErxClinicTest": () => ({ IsAccepted: false, Reason: "The clinic isn't known there." }),
    "POST /api/v1/providererxs/SetEnabled": (_user, given) => {
      const own = { ...given, ProviderErxNum: 1, IsEnabled: given.IsEnabled ? "Enabled" : "Disabled" };
      lists.ProviderErxs = [
        ...lists.ProviderErxs.filter((one) => one.NationalProviderID !== given.NationalProviderID),
        own,
      ];
      return own;
    },
  };
}
