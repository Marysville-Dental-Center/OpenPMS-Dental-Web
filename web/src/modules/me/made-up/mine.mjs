// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for My settings and About.
export const updates = [
  { UpdateHistoryNum: 1, DateTimeUpdated: "2026-11-02T18:20:00-08:00", ProgramVersion: "1.3.0" },
  { UpdateHistoryNum: 2, DateTimeUpdated: "2026-12-28T18:05:00-08:00", ProgramVersion: "1.4.0" },
];

/** `UserNum`: whose settings. `today`: the practice's. */
export function makeMine({ UserNum, today }) {
  let next = 900;
  let prefs = [
    { UserOdPrefNum: 1, UserNum, Fkey: 0, FkeyType: "CommlogPersistClearNote", ValueString: "0", ClinicNum: null },
    { UserOdPrefNum: 2, UserNum, Fkey: 33, FkeyType: "TaskListBlock", ValueString: "1", ClinicNum: null },
  ];
  let fork = [{ SettingKey: `DictationShowFirst${UserNum}`, SettingValue: "Summary" }];
  let pin = { HasPin: true, DateTimeSet: "2026-10-12T16:30:00Z" };
  return {
    prefs: () => prefs,
    settings: () => fork,
    routes: {
      "POST /userodprefs/Set": ({ body }) => {
        for (const { FkeyType, Fkey = 0, ValueString } of body.Items) {
          prefs = prefs.filter((one) => one.FkeyType !== FkeyType || one.Fkey !== Fkey);
          next += 1;
          if (ValueString !== null)
            prefs = [...prefs, { UserOdPrefNum: next, UserNum, Fkey, FkeyType, ValueString, ClinicNum: null }];
        }
        return undefined;
      },
      "POST /preferences/UpdateUserProgramSetting": ({ body: { Setting, SettingValue } }) => {
        const SettingKey = `${Setting}${UserNum}`;
        fork = [...fork.filter((one) => one.SettingKey !== SettingKey), { SettingKey, SettingValue }];
        return { Changed: [Setting] };
      },
      "GET /alertsubs": () => ({
        Items: [
          { AlertSubNum: 1, UserNum, ClinicNum: 1, AlertCategoryNum: 72 },
          { AlertSubNum: 2, UserNum, ClinicNum: 2, AlertCategoryNum: 72 },
        ],
        Next: null,
        ServerDateTime: `${today}T09:00:00-08:00`,
      }),
      "GET /tasksubscriptions": () => ({
        Items: [31, 32, 33, 34].map((TaskListNum) => ({
          TaskSubscriptionNum: TaskListNum,
          UserNum,
          TaskListNum,
          TaskNum: null,
        })),
        Next: null,
        ServerDateTime: `${today}T09:00:00-08:00`,
      }),
      "GET /frontdesk/pins/Me": () => pin,
      "POST /frontdesk/pins/Me/New": () => {
        pin = { HasPin: true, DateTimeSet: `${today}T09:00:00-08:00` };
        return { PinNum: 1, Kind: "Staff", UserNum, IsActive: true, DateTimeSet: pin.DateTimeSet, Pin: "481736" };
      },
      "GET /emailaddresses": () => ({
        Items: [
          {
            EmailAddressNum: 7,
            UserNum,
            SenderAddress: "fran@example.com",
            EmailUsername: "fran@example.com",
            AuthenticationType: "Microsoft",
            CredentialState: "NeedsSignIn",
            SignedInAs: "fran@example.com",
            CanReceive: true,
            LastReceivedAt: `${today}T08:55:00-08:00`,
          },
        ],
        Next: null,
        ServerDateTime: `${today}T09:00:00-08:00`,
      }),
      "GET /health": () => ({
        Status: "Degraded",
        Dependencies: [
          { Name: "database", Status: "Ok" },
          { Name: "fileStore", Status: "Down" },
          { Name: "phoneSystem", Status: "Disabled" },
        ],
        ServerDateTime: `${today}T09:00:00-08:00`,
      }),
    },
  };
}
