// SPDX-License-Identifier: AGPL-3.0-or-later
// A made-up account with a postcard vendor, and patients to mail to. Nothing is asked of anybody.
import { addDays } from "./card.mjs";

export function makePostcards({ now, refuse }) {
  const today = now().slice(0, 10);
  const day = (count) => addDays(today, count);
  const patient = (PatNum, LName, FName, Address, DateLastVisit, more) => ({
    PatNum,
    LName,
    FName,
    Preferred: "",
    Birthdate: "1980-04-02",
    AgeYears: 46,
    Email: `${FName.toLowerCase()}@example.com`,
    Address,
    Address2: "",
    City: "Sampletown",
    State: "OR",
    Zip: "97000",
    Country: "",
    PatStatus: "Patient",
    PreferContactMethod: "None",
    ClinicNum: null,
    DateLastVisit,
    DateNextAppointment: null,
    NextAptNum: null,
    Guarantor: PatNum,
    GuarantorLName: LName,
    GuarantorFName: FName,
    GuarantorPreferred: "",
    ...more,
  });
  const patients = [
    patient(440, "Model", "Carla", "31 Pattern Lane", day(-200)),
    patient(912, "Demo", "Ines", "12 Example Street", day(-120)),
    patient(913, "Demo", "Jon", "12 Example Street", day(-90), { Guarantor: 912 }),
    patient(501, "Muster", "Paul", "", day(-60)),
  ];
  const designs = [
    {
      DesignID: 4021,
      Name: "Time for your visit",
      SizeLabel: "6 x 9",
      MailClasses: ["FirstClass", "Standard"],
      ProofFront: "https://www.example.com/front.png",
      IsUpload: false,
      UnfilledFields: [],
    },
    {
      DesignID: 3975,
      Name: "New hours",
      SizeLabel: "4.25 x 6",
      MailClasses: ["FirstClass"],
      ProofFront: null,
      IsUpload: true,
      UnfilledFields: ["Phone"],
    },
  ];
  const made = [];
  const open = [];
  const vendor = [
    {
      OrderID: 70461,
      OrderDate: `${day(0)}T09:00:00`,
      Status: "Pending",
      DesignID: 4021,
      BatchID: 3318,
      Reference: "ops-0-example",
      IsCancelable: true,
    },
  ];
  const count = ({ PatNums, IsOneCardPerHousehold }) => {
    const all = patients.filter((one) => PatNums.includes(one.PatNum));
    const good = all.filter((one) => one.Address);
    const cards = IsOneCardPerHousehold ? new Set(good.map((one) => one.Address)).size : good.length;
    return {
      Recipients: cards,
      OutsideUS: 0,
      IncompleteAddress: all.length - good.length,
      SharedCard: good.length - cards,
    };
  };
  const state = { next: "Placed" };
  return {
    made,
    open,
    state,
    routes: {
      "GET /postcards": () => ({
        IsConfigured: true,
        Environment: "Sandbox",
        IsAgreementOnFile: true,
        ReturnAddress: "Sample Dental\n1 Example Street\nSampletown, OR 97000",
        DefaultMailClass: "Standard",
        OpenOrders: open.filter((one) => one.State === "InDoubt" || one.State === "Sending"),
      }),
      "GET /postcards/Designs": () => ({ Items: designs }),
      "POST /postcards/DesignEditor": ({ body }) => ({
        DesignID: body.DesignID ?? 4022,
        Url: "https://www.example.com/editor",
      }),
      "GET /patients/ForMailing": () => ({
        Items: patients,
        Count: patients.length,
        Next: null,
        ServerDateTime: now(),
      }),
      "POST /postcards/Recipients": ({ body }) => ({
        ...count(body),
        ...(body.IsAskingVendor && {
          Check: {
            CheckID: "c1",
            State: "Done",
            Addresses: 2,
            Checked: 2,
            ValidAddresses: 1,
            InvalidAddresses: 1,
            InvalidPatNums: [440],
            Code: null,
          },
        }),
      }),
      "POST /postcards/Estimate": ({ body }) => {
        const Recipients = count(body);
        const EstimatedTotal = Recipients.Recipients * 0.8;
        return {
          EstimateID: `e${Recipients.Recipients}-${body.DesignID}-${body.MailClass}`,
          ExpiresAt: new Date(Date.parse(now()) + 3_600_000).toISOString(),
          Recipients,
          EstimatedTotal,
          LineItems: [{ Name: "Postcard", Quantity: Recipients.Recipients, Price: 0.8, LineTotal: EstimatedTotal }],
          Environment: "Sandbox",
        };
      },
      "POST /postcards/Orders": ({ body }) => {
        if (open.some((one) => one.State === "InDoubt") && !body.Confirm)
          throw refuse(409, "confirm_required", "Another order is in doubt", { Reason: "order_in_doubt" });
        const order = {
          PostcardOrderNum: made.length + 1,
          State: state.next,
          Reference: `ops-0-${made.length + 1}`,
          StartedAt: now(),
          UserNum: 1,
          ClinicNum: 0,
          DesignID: 4021,
          MailClass: "Standard",
          MailDate: today,
          Recipients: 2,
          EstimatedTotal: 1.6,
          Environment: "Sandbox",
          OrderID: state.next === "Placed" ? 70500 : null,
          BatchID: null,
          Message: null,
        };
        made.push(body);
        open.push(order);
        return order;
      },
      "GET /postcards/Orders": () => ({ Items: vendor }),
      "POST /postcards/OrderResolve": ({ body: { PostcardOrderNum, Outcome } }) => {
        const one = open.find((each) => each.PostcardOrderNum === PostcardOrderNum);
        if (Outcome === "NotPlaced") one.State = "Refused";
        if (Outcome === "SendAgain") Object.assign(one, { State: "Placed", OrderID: 70501 });
        return { ...one };
      },
      "POST /postcards/OrderCancel": ({ body: { OrderID } }) => {
        const one = vendor.find((each) => each.OrderID === OrderID);
        Object.assign(one, { Status: "Canceled", IsCancelable: false });
        return one;
      },
    },
  };
}
