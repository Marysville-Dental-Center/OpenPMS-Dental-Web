// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up alerts, of the program and of the workflow. Who sees which one is the API's: here all are for whoever asks.
import { addDays } from "./card.mjs";

const actions = {
  read: ["MarkAsRead"],
  all: ["MarkAsRead", "OpenForm", "Delete"],
  show: ["MarkAsRead", "ShowItemValue", "Delete"],
};

export function makeAlerts({ now, refuse, change = () => {} }) {
  const today = now().slice(0, 10);
  const at = (days, time) => `${addDays(today, days)}T${time}:00${now().slice(19)}`;
  const item = (AlertItemNum, Type, Description, time, more) => ({
    AlertItemNum,
    Type,
    Description,
    SecDateTEntry: time,
    ClinicNum: -1,
    Severity: "Low",
    Actions: actions.read,
    FormToOpen: "None",
    FKey: null,
    ItemValue: "",
    UserNum: null,
    IsRead: false,
    ...more,
  });
  const items = [
    item(2198, "OnlinePaymentsPending", "1 online payment", at(0, "07:58"), {
      Actions: ["MarkAsRead", "OpenForm"],
      FormToOpen: "FormOnlinePayments",
    }),
    item(2201, "CallbackRequested", "PatNum: 912, tomorrow 10:00 AM", at(0, "08:12"), {
      Actions: actions.all,
      FormToOpen: "FormApptEdit",
      FKey: 301,
    }),
    // The same twice: one line, read and deleted together.
    item(2186, "Generic", "A certificate ends in 30 days", at(-1, "06:00"), {
      Actions: actions.show,
      ItemValue: "Web server of the practice.",
    }),
    item(2187, "Generic", "A certificate ends in 30 days", at(-1, "06:00"), {
      Actions: actions.show,
      ItemValue: "Web server of the practice.",
    }),
    item(2150, "Update", "New version 1.4 is installed", at(-4, "21:00"), { IsRead: true }),
  ];
  const alert = (AlertNum, Title, Detail, time, more) => ({
    AlertNum,
    Kind: "NeedsPerson",
    Severity: "Warning",
    State: "Open",
    Title,
    Detail,
    Code: null,
    Source: "clearinghouse",
    JobNum: null,
    RunNum: null,
    Resource: null,
    Occurrences: 1,
    DateTimeRaised: time,
    DateTimeLastOccurred: time,
    AcknowledgedByUserNum: null,
    DateTimeAcknowledged: null,
    AcknowledgeNote: null,
    Action: null,
    ActionKeys: null,
    References: [],
    For: null,
    ...more,
  });
  const patient = { Kind: "Patient", Num: 912, Text: "patient 912", Name: "Demo, Ines", PatNum: 912 };
  const alerts = [
    alert(
      7,
      "Claims were rejected",
      "The payer doesn't know the member of claim 4471. Correct it and send it again.",
      at(0, "08:55"),
      {
        Severity: "Error",
        Occurrences: 2,
        DateTimeRaised: at(-1, "15:10"),
        Code: "claim_rejected.4471",
        Action: "OpenClaim",
        ActionKeys: { ClaimNum: 4471, PatNum: 912 },
        For: { ProvNum: null, UserNum: 1 },
        References: [
          {
            Kind: "Claim",
            Num: 4471,
            Text: "claim 4471",
            Name: "the claim of Demo, Ines, 12/18/2026, Sample Insurance (primary), $440.00",
            Short: "the claim of Demo, Ines, 12/18/2026, Sample Insurance",
            Subject: "Demo, Ines, 12/18/2026, Sample Insurance",
            PatNum: 912,
          },
          patient,
        ],
      },
    ),
    alert(5, "Stock is low", "Order more of supply 31.", at(0, "06:30"), {
      Kind: "Stock",
      Source: "inventory",
      Resource: "/supplies/31",
      RecipientPermission: "InventoryAdjust",
      References: [{ Kind: "Supply", Num: 31, Text: "supply 31", Name: "Composite A2, 10 capsules" }],
    }),
    alert(4, "A job keeps failing", "The mail server refused the sign-in.", at(-2, "02:10"), {
      Kind: "JobFailing",
      State: "Acknowledged",
      Source: "workflow",
      JobNum: 3,
      RunNum: 88,
      Occurrences: 6,
      AcknowledgedByUserNum: 2,
      DateTimeAcknowledged: at(-1, "09:00"),
      AcknowledgeNote: "The provider was called.",
    }),
  ];
  const wanted = ({ AlertItemNums }) => items.filter((one) => AlertItemNums.includes(one.AlertItemNum));
  const open = (number) => {
    const one = alerts.find(({ AlertNum }) => AlertNum === number);
    if (!one) throw refuse(404, "not_found", "It is gone");
    if (one.State === "Resolved") throw refuse(409, "conflict", "The alert is resolved already.");
    return one;
  };
  return {
    items,
    alerts,
    routes: {
      "GET /alertitems/Mine": () => ({ Items: items.map((one) => ({ ...one })) }),
      "POST /alertitems/MarkRead": ({ body }) => {
        for (const one of wanted(body)) one.IsRead = true;
        change({ Type: "alertread.created" });
        return null;
      },
      "POST /alertitems/DeleteMany": ({ body }) => {
        const gone = wanted(body);
        if (gone.some(({ Actions }) => !Actions.includes("Delete")))
          throw refuse(409, "not_deletable", "Not deletable");
        for (const one of gone) items.splice(items.indexOf(one), 1);
        change({ Type: "alertitem.deleted" });
        return null;
      },
      "GET /workflow/alerts": () => ({
        Items: alerts.filter(({ State }) => State !== "Resolved").map((one) => ({ ...one })),
        Next: null,
        ServerDateTime: now(),
      }),
      "POST /workflow/alerts/{}/Acknowledge": ({ nums: [number], body }) => {
        const one = open(number);
        Object.assign(one, {
          State: "Acknowledged",
          AcknowledgedByUserNum: 1,
          DateTimeAcknowledged: now(),
          AcknowledgeNote: body?.Note ?? null,
        });
        change({ Type: "workflow.alert.acknowledged", Key: number });
        return { ...one };
      },
      "POST /workflow/alerts/{}/Resolve": ({ nums: [number] }) => {
        const one = open(number);
        if (one.Kind === "Stock" || one.Kind === "Reminder") throw refuse(409, "resolves_itself", "It resolves itself");
        one.State = "Resolved";
        change({ Type: "workflow.alert.cleared", Key: number });
        return { ...one };
      },
      "POST /records/Names": ({ body: { Records } }) => ({
        References: Records.map((one) =>
          one.Num === 912 ? { ...patient, ...one } : { ...one, Text: "", IsGone: true },
        ),
      }),
    },
  };
}
