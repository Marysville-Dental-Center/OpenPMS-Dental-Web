// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up rows for the pages of Setup > Advanced Setup.

export function makeAdvanced({ lists, check, touch, table }) {
  lists.ScheduledProcesses = [
    ["RecallSync", "01:00:00"],
    ["InsVerifyBatch", "02:30:00"],
  ].map(([ScheduledAction, time], at) => ({
    ScheduledProcessNum: 9701 + at,
    ScheduledAction,
    TimeToRun: `2026-06-01T${time}-07:00`,
    FrequencyToRun: "Daily",
    LastRanDateTime: null,
  }));
  lists.SshHostKeys = [
    ["files.example.com", "ssh-ed25519", "eXaMpLe0fAkEyS1nVeNtEd", "", ""],
    ["labs.example.com", "ssh-rsa", "sAmPlE1nVeNtEdkEyFaKe", "ssh-ed25519", "nEwExAmPlEkEy"],
  ].map(([Host, KeyType, FingerprintSha256, RefusedKeyType, RefusedFingerprintSha256], at) => ({
    SshHostKeyNum: 9801 + at,
    Host,
    Port: 22,
    KeyType,
    FingerprintSha256,
    UserNum: null,
    DateTStored: "2026-06-14T09:00:00-07:00",
    IsAccepted: false,
    RefusedKeyType,
    RefusedFingerprintSha256,
    DateTRefused: RefusedKeyType ? "2026-12-29T09:00:00-08:00" : null,
  }));
  let hies = [
    {
      HieClinicNum: 9901,
      ClinicNum: null,
      SupportedCarrierFlags: ["AllCarriers"],
      PathExportCCD: "\\\\files.example.com\\hie",
      TimeOfDayExportCCD: "21:00:00",
      IsEnabled: true,
    },
  ];
  return {
    ...table("scheduledprocesses", "ScheduledProcesses", "ScheduledProcessNum"),
    "GET /api/v1/scheduledprocesses": () => ({
      Items: lists.ScheduledProcesses.map((one) => ({ ...one })),
      Next: null,
    }),
    ...table("sshhostkeys", "SshHostKeys", "SshHostKeyNum"),
    "GET /api/v1/sshhostkeys": () => ({ Items: lists.SshHostKeys.map((one) => ({ ...one })), Next: null }),
    "POST /api/v1/sshhostkeys/{}/Accept": (_user, { RefusedKeyType, RefusedFingerprintSha256 }, number) => {
      const row = lists.SshHostKeys.find(({ SshHostKeyNum }) => SshHostKeyNum === number);
      return Object.assign(row, {
        KeyType: RefusedKeyType,
        FingerprintSha256: RefusedFingerprintSha256,
        IsAccepted: true,
        RefusedKeyType: "",
        RefusedFingerprintSha256: "",
        DateTRefused: null,
      });
    },
    "GET /api/v1/hieclinics/All": () => ({ Items: hies.map((one) => ({ ...one })) }),
    "PUT /api/v1/hieclinics": (_user, { Items }, _number, ifMatch) => {
      check("hieclinics all", ifMatch);
      hies = Items.map((one, at) => ({ ...one, HieClinicNum: one.HieClinicNum ?? 9950 + at }));
      touch("hieclinics all");
      return { Items: hies };
    },
    "POST /api/v1/workflow/hieexport/CheckFolder": (_user, { PathExportCCD }) =>
      PathExportCCD.startsWith("\\\\")
        ? { Usable: true, Reason: "None" }
        : { Usable: false, Reason: "NotShared", Message: "It is a folder of one computer." },
    "GET /api/v1/documents/Store": () => ({
      Kind: "Folder",
      AcceptsFiles: true,
      IsAvailable: true,
      CheckedAt: "2027-01-12T11:50:00-08:00",
      Roots: ["\\\\files.example.com\\images"],
    }),
  };
}
