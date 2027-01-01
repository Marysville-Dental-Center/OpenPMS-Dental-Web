// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up messages and lights: elements, buttons, and what was sent today.
const argb = (color) => color - 0x1000000;
const white = -1;
const element = (SigElementDefNum, SigElementType, SigText, ItemOrder, LightRow = 0, LightColor = white) => ({
  SigElementDefNum,
  SigElementType,
  SigText,
  ItemOrder,
  LightRow,
  LightColor,
  Sound: "",
});
const messages = ["To Op 1", "To Op 2", "To Op 3", "Pt Ready", "Dr Ready", "OK", "Yes", "No", "Line 1", "We're behind"];
export const elements = [
  element(1, "User", "Doctor", 0),
  element(2, "User", "Assistant", 1),
  element(3, "User", "Front", 2),
  element(11, "Extra", "Family", 0),
  element(12, "Extra", "Spouse", 1),
  element(13, "Extra", "Urgent", 2),
  ...messages.map((text, index) => {
    const row = { "To Op 1": 1, "To Op 2": 2, "To Op 3": 3, "Pt Ready": 4 }[text] ?? 0;
    return element(21 + index, "Message", text, index, row, row ? argb(row === 4 ? 0x2e8b57 : 0xe0802a) : white);
  }),
];
const button = (SigButDefNum, ButtonText, ButtonIndex, SigElementDefNumMsg, more) => ({
  SigButDefNum,
  ButtonText,
  ButtonIndex,
  SynchIcon: 0,
  ComputerName: "",
  SigElementDefNumUser: null,
  SigElementDefNumExtra: null,
  SigElementDefNumMsg,
  ...more,
});
export const buttons = [
  button(1, "Op 1", 0, 21),
  button(2, "Op 2", 1, 22),
  button(3, "Op 3", 2, 23),
  button(4, "PtReady", 3, 24, { SigElementDefNumUser: 1 }),
  button(5, "Only a light", 5, null),
];

export function makeMessages({ now, refuse, change = () => {} }) {
  const today = now().slice(0, 10);
  const zone = now().slice(19);
  const at = (time) => time && `${today}T${time}:00${zone}`;
  const message = (SigMessageNum, ToUser, FromUser, sent, acked, more) => ({
    SigMessageNum,
    ButtonText: "",
    ButtonIndex: 0,
    SynchIcon: 0,
    FromUser,
    ToUser,
    MessageDateTime: sent,
    AckDateTime: acked,
    SigText: "",
    SigElementDefNumUser: null,
    SigElementDefNumExtra: null,
    SigElementDefNumMsg: null,
    ...more,
  });
  const all = [
    message(1, "Doctor", "Front", at("08:12"), at("08:15"), { SigText: "Lab called, back at 10" }),
    message(2, "Assistant", "Front", at("08:53"), at("08:54"), { SigText: "Carla Model is here" }),
    message(3, "Front", "Assistant", at("09:01"), null, { SigElementDefNumMsg: 30 }),
    message(4, "Doctor", "Front", at("09:08"), null, { SigElementDefNumExtra: 13, SigElementDefNumMsg: 24 }),
  ];
  const list = (Items) => ({ Items, Next: null, ServerDateTime: now() });
  const acknowledge = (those) => {
    for (const one of those) {
      if (one.AckDateTime) continue;
      one.AckDateTime = now();
      change({ Type: "sigmessage.updated", Key: one.SigMessageNum });
    }
    return list(those);
  };
  return {
    all,
    routes: {
      "GET /sigmessages": ({ given: { Acknowledged, OpenOrSince } }) =>
        list(
          all.filter(
            (one) =>
              !one.AckDateTime ||
              (String(Acknowledged) !== "false" &&
                OpenOrSince &&
                Math.max(Date.parse(one.MessageDateTime), Date.parse(one.AckDateTime)) >= Date.parse(OpenOrSince)),
          ),
        ),
      "GET /sigmessages/{}": ({ nums: [number] }) => all.find((one) => one.SigMessageNum === number),
      "POST /sigmessages": ({ body }) => {
        if (!body.SigText && !body.SigElementDefNumUser && !body.SigElementDefNumExtra && !body.SigElementDefNumMsg)
          throw refuse(400, "validation_failed", "A message has a text or an element");
        const made = message(all.length + 1, "", "", now(), null, body);
        all.push(made);
        change({ Type: "sigmessage.created", Key: made.SigMessageNum });
        return made;
      },
      "POST /sigmessages/AckMany": ({ body: { SigMessageNums } }) =>
        acknowledge(all.filter((one) => SigMessageNums.includes(one.SigMessageNum))),
      "POST /sigmessages/AckButton": ({ body: { ButtonIndex, DateTime } }) => {
        const rows = new Set(
          elements.filter((one) => one.LightRow === ButtonIndex + 1).map((one) => one.SigElementDefNum),
        );
        return acknowledge(
          all.filter(
            (one) =>
              !one.AckDateTime &&
              Date.parse(one.MessageDateTime) <= Date.parse(DateTime) &&
              [one.SigElementDefNumUser, one.SigElementDefNumExtra, one.SigElementDefNumMsg].some((n) => rows.has(n)),
          ),
        );
      },
    },
  };
}
