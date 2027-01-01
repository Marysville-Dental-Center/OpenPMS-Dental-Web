// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims that were sent and aren't at their payer yet, and a payer's site that asks for a code: made up.
import { before } from "./claims.mjs";

const pdf =
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n";

export function heldAnswers(today, Refusal) {
  // The server writes the times of its own work in UTC.
  const at = (back, time) => new Date(`${before(today, back)}T${time}:00-08:00`).toISOString();
  const delivery = (DeliveryNum, ClaimNum, PayerNum, State, DateTimeCreated, part) => ({
    DeliveryNum,
    BatchNum: 11,
    ClaimIdentifier: `${ClaimNum}`,
    ClaimNum,
    PatNum: null,
    PayerNum,
    State,
    Parts: [{ PartNum: 1, Channel: "Electronic", Contents: ["Claim"], State, MayBeWithPayer: false, ...part }],
    DateTimeCreated,
  });
  let deliveries = [
    delivery(301, 48830, 1, "Held", at(0, "08:20"), { FailReason: null }),
    delivery(302, 48822, 1, "Held", at(1, "16:10"), { WaitingFor: "Attachments" }),
    delivery(303, 48819, 2, "Held", at(1, "14:45"), { Channel: "Fax" }),
    delivery(304, 48824, 1, "Failed", at(1, "16:52"), {
      MayBeWithPayer: null,
      FailureClass: "MayBeWithPayer",
      FailReason: "The connection ended after the claim was given, and no answer came.",
      Attempts: 1,
      DateTimeSent: at(1, "16:52"),
    }),
    delivery(305, 48818, 3, "Failed", at(1, "13:30"), {
      Channel: "Fax",
      FailReason: "The line was busy three times.",
      Attempts: 3,
    }),
  ];
  const mailing = (MailingNum, ClaimNum, State, back, Contents, Pages) => ({
    MailingNum,
    DeliveryNum: MailingNum + 100,
    ClaimIdentifier: `${ClaimNum}`,
    ClaimNum,
    PatNum: null,
    PayerNum: 4,
    ClinicNum: null,
    Address: { Name: "Paper Plan Ltd.", Address: "4 Example Street", City: "Sampletown", State: "OR", Zip: "97000" },
    Contents,
    Pages,
    State,
    DateTimeCreated: at(back, "08:02"),
  });
  let mailings = [
    mailing(401, 48828, "Waiting", 0, ["ClaimForm", "Images", "Label"], 2),
    mailing(402, 48829, "Waiting", 0, ["ClaimForm", "Eob", "Label"], 4),
    mailing(403, 48817, "Printed", 1, ["ClaimForm", "CoverLetter", "Label"], 2),
  ];
  const hold = (HoldNum, ClaimNum, PatNum, back, Name, booked) => ({
    ClaimNum,
    PatNum,
    Alert: booked ? null : "NotBooked",
    Hold: {
      HoldNum,
      State: "Waiting",
      Group: "Crowns",
      PrepDate: before(today, back),
      WaitFrom: before(today, back),
      ProcNums: [HoldNum],
      SeatCodes: ["EX002"],
      SeatBooked: booked ? { AptNum: 1, AptDateTime: `${before(today, -5)}T09:00:00-08:00` } : null,
      DateTimeCreated: at(back, "12:00"),
    },
    References: [{ Kind: "Patient", Num: PatNum, Text: `patient ${PatNum}`, Name }],
  });
  let holds = [hold(501, 48741, 702, 21, "Specimen, Finn", true), hold(502, 48655, 440, 49, "Model, Carla", false)];
  let interventions = [
    {
      InterventionNum: 601,
      Kind: "OneTimeCode",
      State: "Open",
      PayerNum: 1,
      Prompt: "Enter the 6-digit code that was sent to the phone ending in 42.",
      ExpectsResponse: true,
      WaitingItems: 3,
      DateTimeRaised: at(0, "08:55"),
      DateTimeExpires: new Date(Date.now() + 13 * 60_000).toISOString(),
    },
  ];
  const payer = (PayerNum, Name, fax) => ({
    PayerNum,
    Name,
    PayerIds: [],
    Channels: [
      { Channel: "Electronic", Transactions: ["Claims837"], State: "Ok" },
      ...(fax ? [{ Channel: "Fax", Transactions: ["Claims837"], State: "Ok" }] : []),
    ],
  });
  const payers = [
    payer(1, "Sample Insurance"),
    payer(2, "Pattern Mutual", true),
    payer(3, "Example Dental", true),
    payer(4, "Paper Plan Ltd."),
  ];
  const list = (Items) => ({ Items, Next: null, ServerDateTime: at(0, "09:12") });
  const changeMailing = (num, more) => {
    const old = mailings.find(({ MailingNum }) => MailingNum === num);
    if (!old)
      throw new Refusal(409, "mailing_done", "Done already", {
        detail: "This mailing was mailed or cancelled already.",
      });
    mailings = more
      ? mailings.map((one) => (one === old ? { ...one, ...more } : one))
      : mailings.filter((one) => one !== old);
    return { ...old, ...more };
  };
  const leave = (num) => {
    holds = holds.filter(({ ClaimNum }) => ClaimNum !== num);
    return { ClaimNum: num };
  };
  return Object.entries({
    "GET /clearinghouse/deliveries": ({ query }) =>
      list(deliveries.filter(({ State }) => State === query.get("State"))),
    "GET /clearinghouse/deliveries/{}": ({ nums }) => deliveries.find(({ DeliveryNum }) => DeliveryNum === nums[0]),
    "POST /clearinghouse/deliveries/{}/Send": ({ nums }) => {
      const one = deliveries.find(({ DeliveryNum }) => DeliveryNum === nums[0]);
      deliveries = deliveries.filter((other) => other !== one);
      return { ...one, State: "Sent" };
    },
    "POST /claims/{}/Retry": ({ nums }) => {
      deliveries = deliveries.filter(({ ClaimNum }) => ClaimNum !== nums[0]);
      return { ClaimNum: nums[0] };
    },
    "GET /clearinghouse/mailings": () => list(mailings),
    "GET /clearinghouse/mailings/Print": () => pdf,
    "GET /clearinghouse/mailings/{}/document": () => pdf,
    "POST /clearinghouse/mailings/{}/MarkPrinted": ({ nums }) => changeMailing(nums[0], { State: "Printed" }),
    "POST /clearinghouse/mailings/{}/MarkMailed": ({ nums }) => changeMailing(nums[0]),
    "POST /clearinghouse/mailings/{}/Cancel": ({ nums }) => changeMailing(nums[0]),
    "POST /claims/Printed": () => undefined,
    "GET /claims/SeatHolds": () => ({ Items: holds }),
    "POST /claims/{}/WaitForSeat": ({ nums }) => ({ ClaimNum: nums[0] }),
    "POST /claims/{}/ReleaseSeatHold": ({ nums }) => leave(nums[0]),
    "GET /clearinghouse/interventions": () => list(interventions),
    "POST /clearinghouse/interventions/{}/Respond": ({ nums }) => {
      const one = interventions.find(({ InterventionNum }) => InterventionNum === nums[0]);
      interventions = interventions.filter((other) => other !== one);
      return { ...one, State: "Answered" };
    },
    "GET /clearinghouse/payers": () => list(payers),
  });
}
