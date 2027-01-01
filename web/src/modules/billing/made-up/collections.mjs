// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounts that are late, and what the collection agency has of them: made up.
import { before } from "./claims.mjs";

export function collectionAnswers(today, Refusal) {
  const account = (PatNum, LName, FName, PriProv, BillingType, ages, InsEst, back, more = {}) => {
    const [Bal_0_30, Bal_31_60, Bal_61_90, BalOver90] = ages;
    return {
      PatNum,
      LName,
      FName,
      MiddleI: "",
      Preferred: "",
      ClinicNum: null,
      PriProv,
      BillingType,
      Bal_0_30,
      Bal_31_60,
      Bal_61_90,
      BalOver90,
      BalTotal: ages.reduce((sum, one) => sum + one, 0),
      InsEst,
      PayPlanDue: 0,
      DateLastPay: before(today, back),
      DateLastProc: before(today, back + 20),
      DateBalBegan: before(today, back + 10),
      HasInsPending: InsEst > 0,
      HasUnreceivedClaim: InsEst > 0,
      HasUnsentProcs: false,
      HasAddress: true,
      IsAdult: true,
      LastTransType: null,
      LastTransDateTime: null,
      LastStatusType: null,
      LastStatusDateTime: null,
      DateTimeSuspended: null,
      ServiceType: null,
      ...more,
    };
  };
  const at = (back, time) => `${before(today, back)}T${time}:00-08:00`;
  const sent = (type, back, time, ServiceType) => ({
    LastTransType: type,
    LastTransDateTime: at(back, time),
    LastStatusType: "PL",
    LastStatusDateTime: at(back, time),
    ServiceType,
  });
  let accounts = [
    account(661, "Blank", "Otto", 22, 631, [0, 0, 120, 410], 0, 139),
    account(662, "Draft", "Lena", 21, 631, [32, 32, 0, 180], 48, 120),
    account(663, "Mock", "Hugo", 23, 631, [0, 75.5, 0, 210], 0, 164),
    account(664, "Muster", "Lena", 22, 632, [0, 100, 100, 300], 0, 123),
    account(665, "Proof", "Vera", 22, 631, [130, 0, 0, 290], 0, 203),
    account(655, "Test", "Ben", 21, 631, [0, 0, 62, 155], 0, 107),
    account(1201, "Trial", "Jon", 21, 631, [0, 19, 0, 240], 0, 217),
    account(1202, "Trial", "Nora", 24, 631, [142, 0, 0, 165], 90, 101),
    account(666, "Zeta", "Mia", 22, 631, [0, 0, 84, 190], 0, 181, { IsAdult: false }),
    account(911, "Demo", "Jon", 21, 631, [424.8, 0, 0, 0], 212.4, 20),
    account(667, "Dummy", "Paul", 21, 634, [0, 0, 0, 260], 0, 212, sent("PL", 49, "15:41", "Accelerator")),
    account(440, "Model", "Carla", 23, 634, [0, 0, 46, 155], 0, 13, sent("PP", 13, "02:00", "Accelerator")),
    account(668, "Omega", "Tim", 22, 634, [0, 0, 0, 236], 0, 284, sent("PL", 119, "16:05", "ProfitRecovery")),
    account(669, "Sketch", "Rita", 24, 635, [0, 0, 0, 120], 0, 144),
    account(821, "Example", "Eva", 21, 635, [0, 0, 1200, 0], 0, 70),
  ];
  const first = [
    [440, 1, "02:00", "PP", -46, 201],
    [667, 1, "15:41", "PL", 0, 260],
    [440, 0, "08:30", "DB", 46, 247],
    [668, 0, "09:02", "SS", 0, 236],
  ];
  let history = first.map(([PatNum, back, time, TransType, TransAmt, AccountBalance], index) => {
    const { LName, FName } = accounts.find((one) => one.PatNum === PatNum);
    return {
      TsiTransLogNum: 9101 + index,
      PatNum,
      PatientName: { LName, FName, MiddleI: "", Preferred: "" },
      ClinicNum: null,
      UserNum: 1,
      TransType,
      TransDateTime: at(back, time),
      ServiceType: "Accelerator",
      ServiceCode: "Diplomatic",
      ClientId: "SAMPLE1",
      TransAmt,
      AccountBalance,
      FKeyType: TransAmt < 0 ? "PaySplit" : TransAmt > 0 ? "Adjustment" : "None",
      AggTransLogNum: null,
    };
  });
  const change = (PatNums, more) => {
    accounts = accounts.map((one) => (PatNums.includes(one.PatNum) ? { ...one, ...more } : one));
  };
  const log = (PatNums, TransType) => {
    const next = PatNums.map((PatNum, index) => {
      const { LName, FName, BalTotal, InsEst } = accounts.find((one) => one.PatNum === PatNum);
      return {
        ...history[0],
        TsiTransLogNum: 9200 + history.length + index,
        PatNum,
        PatientName: { LName, FName, MiddleI: "", Preferred: "" },
        TransType,
        TransDateTime: at(0, "09:08"),
        TransAmt: 0,
        AccountBalance: BalTotal - InsEst,
        FKeyType: "None",
      };
    });
    history = [...next, ...history];
  };
  const aging = {
    JobNum: 1,
    RunNum: 30,
    State: "Succeeded",
    DateTimeStart: at(0, "02:00"),
    DateTimeEnd: at(0, "02:01"),
    FamiliesTotal: 900,
    FamiliesDone: 900,
    DateLastAging: today,
  };
  return Object.entries({
    "GET /accountmodules/Receivables": ({ query }) => {
      const clinics = query.getAll("ClinicNums").flatMap((one) => one.split(",").map(Number));
      const Items = accounts.filter((one) => clinics.length === 0 || clinics.includes(one.ClinicNum ?? 0));
      return { Items, Count: Items.length, Next: null, ServerDateTime: at(0, "09:08") };
    },
    "POST /accountmodules/RunAging": ({ body }) => ({ ...aging, AlreadyToday: !body.Force }),
    "GET /accountmodules/RunAging": () => ({ ...aging, AlreadyToday: false }),
    "POST /transworld/placements": ({ body }) => {
      const before = body.PatNums.filter((num) => num === 665);
      if (before.length > 0 && !body.Confirm?.includes("sent_before"))
        throw new Refusal(409, "confirm_required", "Sent before", {
          Reason: "sent_before",
          Accounts: before.map((PatNum) => ({ PatNum, SentAt: at(2, "10:15"), IsUnsettled: true })),
        });
      change(body.PatNums, { BillingType: 634, ...sent("PL", 0, "09:08", body.ServiceType) });
      log(body.PatNums, "PL");
      return { Items: body.PatNums.map((PatNum) => ({ PatNum, Sent: true, TransType: "PL" })), ClinicProblems: [] };
    },
    "POST /transworld/accounts/Status": ({ body }) => {
      change(body.PatNums, { BillingType: body.NewBillingType, LastTransType: body.TransType });
      log(body.PatNums, body.TransType);
      return { Items: body.PatNums.map((PatNum) => ({ PatNum, Sent: true, TransType: body.TransType })) };
    },
    "POST /patients/{}/SetFamilyBillingType": ({ nums, body }) => {
      change(nums, { BillingType: body.BillingType });
      return { PatNums: nums };
    },
    "POST /patients/RestrictFamilySchedules": ({ body }) => ({ PatNums: body.Guarantors }),
    "GET /transworld/history": ({ query }) => {
      const has = (name, value) => {
        const wanted = query.getAll(name).flatMap((one) => one.split(","));
        return wanted.length === 0 || wanted.includes(`${value}`);
      };
      const Items = history.filter(
        (one) =>
          one.TransDateTime.slice(0, 10) >= (query.get("DateFrom") ?? "") &&
          one.TransDateTime.slice(0, 10) <= (query.get("DateTo") ?? "9999") &&
          has("TransTypes", one.TransType) &&
          has("ClientIds", one.ClientId) &&
          has("FamilyOf", one.PatNum),
      );
      return { TotalCount: Items.length, Items, ClientIds: ["SAMPLE1", "SAMPLE9"], Covers: { PatNums: [] } };
    },
    "GET /transworld/history/{}/Message": ({ nums }) => {
      const found = history.find((one) => one.TsiTransLogNum === nums[0]);
      if (!found) throw new Refusal(404, "not_found", "The message does not exist any more");
      const field = (Name, Value, IsHidden = false) => ({ Name, Value: IsHidden ? null : Value, IsHidden });
      return {
        TsiTransLogNum: nums[0],
        Fields: [
          field("CLIENT NUMBER", found.ClientId),
          field("TRANSMITTAL/REFERENCE NUMBER", `${found.PatNum}`),
          field("TRANSACTION TYPE", found.TransType),
          field("TRANSACTION DATE", "12312026"),
          field("DEBTOR DATE OF BIRTH", "", true),
          field("NEW BALANCE", found.AccountBalance.toFixed(2)),
        ],
      };
    },
  });
}
