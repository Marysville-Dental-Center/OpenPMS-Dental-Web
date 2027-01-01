// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up devices of providers, who may review for whom, and the computer that writes dictations down.

export function makeDictation({ lists, check, touch }) {
  const provider = () => lists.Providers[0]?.ProvNum ?? 1;
  let devices;
  let assistants;
  const all = () => {
    devices ??= [
      { Kind: "Microphone", DeviceKey: "made-up-1", Name: "Collar microphone 1", ProvNum: provider(), Buttons: [] },
      {
        Kind: "Buttons",
        DeviceKey: "made-up-2",
        Name: "Button ring 1",
        ProvNum: provider(),
        Buttons: [
          { Button: "Key.F13", Action: "Note" },
          { Button: "Key.PageUp", Action: "Pause" },
        ],
      },
    ];
    assistants ??= [{ UserNum: lists.Userods[0]?.UserNum, ProvNums: [provider()] }];
    return { devices, assistants };
  };
  const now = "2027-01-12T11:59:00-08:00";
  return {
    "GET /api/v1/speech/devices": () => ({ Items: all().devices }),
    "PUT /api/v1/speech/devices": (_user, { Items }, _number, ifMatch) => {
      check("speech all", ifMatch);
      devices = Items;
      touch("speech all");
      return { Items };
    },
    "GET /api/v1/speech/reviewassistants": () => ({ Items: all().assistants }),
    "PUT /api/v1/speech/reviewassistants": (_user, { Items }, _number, ifMatch) => {
      check("speech all", ifMatch);
      assistants = Items;
      touch("speech all");
      return { Items };
    },
    "GET /api/v1/speech/transcriber": () => ({
      State: "Ready",
      Device: "Gpu",
      DeviceName: "Example card",
      Model: "example-model",
      Version: "1.0",
      DateTimeStarted: "2027-01-12T07:00:00-08:00",
      DateTimeLastHeard: now,
      ServerDateTime: now,
    }),
    "GET /api/v1/speech/jobs/Queue": () => ({
      Waiting: 2,
      Transcribing: 1,
      OldestWaiting: "2027-01-12T11:57:00-08:00",
      Items: [],
      AudioToDelete: [],
      ServerDateTime: now,
    }),
  };
}
