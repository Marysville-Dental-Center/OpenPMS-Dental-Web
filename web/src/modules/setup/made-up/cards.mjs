// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up settings of the card processors, and a terminal. Their programs are beside those of Program Links, whose routes answer for all
// others.

export function makeCards({ lists, check, touch, table, programs }) {
  /** That of PayConnect is among the program links already. */
  const payConnect = 6957;
  const ids = ["MeetInTheCloud", "EdgeExpress", "PaySimple"];
  lists.Programs = [
    ...(lists.Programs ?? []),
    ...ids.map((ProgName, at) => ({
      ProgramNum: 7001 + at,
      ProgName,
      ProgDesc: ProgName,
      Enabled: at === 0,
      Path: "",
      CommandLine: "",
      Note: "",
    })),
  ];
  lists.Defs.push({
    DefNum: 3961,
    Category: "PaymentTypes",
    ItemOrder: 1,
    ItemName: "Made-up card",
    ItemValue: "",
    ItemColor: 0,
    IsHidden: false,
    Supp: "",
  });
  const setting = (PropertyDesc, Value, IsMasked = false) => ({
    PropertyDesc,
    ClinicNum: 0,
    Value: IsMasked ? null : Value,
    IsSet: Value !== "",
    IsMasked,
    IsHighSecurity: IsMasked,
  });
  const settings = new Map([
    [
      7001,
      [
        setting("GlobalPaymentsV2AppId", "sample-app"),
        setting("GlobalPaymentsV2AppKey", "x", true),
        setting("PaymentType", "3961"),
      ],
    ],
    [7002, [setting("EdgeExpressIsOnlinePaymentsEnabled", "1")]],
    [7003, [setting("PaySimple API User Name", "sample-user"), setting("PaySimple API Key", "x", true)]],
    [payConnect, [setting("API Key", "", true), setting("IsOnlinePaymentsEnabled", "0")]],
  ]);
  lists.PayTerminals = [
    {
      PayTerminalNum: 7101,
      Name: "Front desk left",
      ClinicNum: null,
      TerminalID: "T-000-001",
      CCIntegration: "MeetInTheCloud",
    },
  ];
  const hooks = [
    { Id: "h-1", Url: "https://old.example.com/payments", EventTypes: ["payment_created"], IsActive: true },
  ];
  const wholeOf = (number) => ({
    ...lists.Programs.find(({ ProgramNum }) => ProgramNum === number),
    Properties: (settings.get(number) ?? []).map((one) => ({ ...one })),
  });
  return {
    "GET /api/v1/programs/{}/Whole": (user, given, number) =>
      settings.has(number) ? wholeOf(number) : programs["GET /api/v1/programs/{}/Whole"](user, given, number),
    "POST /api/v1/programs/Save": (user, given, number, ifMatch) => {
      const { ProgramNum, Enabled, Properties = [], Secrets = [] } = given;
      if (!settings.has(ProgramNum)) return programs["POST /api/v1/programs/Save"](user, given, number, ifMatch);
      check(`programs ${ProgramNum}`, ifMatch);
      if (Enabled !== undefined) lists.Programs.find((one) => one.ProgramNum === ProgramNum).Enabled = Enabled;
      const rows = settings.get(ProgramNum) ?? [];
      for (const [list, isSecret] of [
        [Properties, false],
        [Secrets, true],
      ])
        for (const { PropertyDesc, ClinicNum, Value } of list) {
          const old = rows.findIndex((one) => one.PropertyDesc === PropertyDesc && one.ClinicNum === ClinicNum);
          const row = { ...setting(PropertyDesc, Value, isSecret), ClinicNum };
          if (old < 0) rows.push(row);
          else rows[old] = row;
        }
      settings.set(ProgramNum, rows);
      touch(`programs ${ProgramNum}`);
      return wholeOf(ProgramNum);
    },
    "POST /api/v1/programlinks/{}/Test": (user, given, ProgramNum) =>
      settings.has(ProgramNum)
        ? {
            ProgramNum,
            ClinicNum: given.ClinicNum,
            Passed: true,
            DateTimeTested: "2027-01-12T11:59:00-08:00",
            Accounts: { Names: ["example_main"], NameForCharges: "example_main" },
          }
        : programs["POST /api/v1/programlinks/{}/Test"](user, given, ProgramNum),
    "POST /api/v1/paysimple/achpayments/Check": () => ({ JobNum: 30, RunNum: 41 }),
    "GET /api/v1/paysimple/webhooks": () => ({ Items: hooks.map((one) => ({ ...one })) }),
    "POST /api/v1/paysimple/webhooks/Delete": (_user, { Id }) => {
      hooks.splice(
        hooks.findIndex((one) => one.Id === Id),
        1,
      );
    },
    ...table("payterminals", "PayTerminals", "PayTerminalNum"),
    "GET /api/v1/payterminals": () => ({ Items: lists.PayTerminals.map((one) => ({ ...one })), Next: null }),
    "POST /api/v1/cardtransactions/CheckTerminal": () => ({ Status: "ONLINE" }),
    "POST /api/v1/cardtransactions/Terminals": () => ({
      Items: [{ TerminalID: "T-000-009", Name: "Checkout" }],
    }),
  };
}
