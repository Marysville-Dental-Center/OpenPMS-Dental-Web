// SPDX-License-Identifier: AGPL-3.0-or-later
// Deposit slips, and the payments that a new one can take: made up.
import { before } from "./claims.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;

export function depositAnswers(today, Refusal) {
  const people = [
    [821, "Example", "Eva"],
    [440, "Model", "Carla"],
    [105, "Pattern", "Dan"],
    [702, "Specimen", "Finn"],
    [533, "Test", "Gina"],
    [1201, "Trial", "Jon"],
  ].map(([PatNum, LName, FName]) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "" }));
  const patient = (PayNum, PatNum, back, PayType, PayAmt, CheckNum = "") => ({
    PayNum,
    PayAmt,
    PatNum,
    PayDate: before(today, back),
    PayType,
    CheckNum,
    BankBranch: CheckNum && "00-000",
    ClinicNum: null,
  });
  const insurance = (ClaimPaymentNum, CarrierName, back, PayType, CheckAmt, CheckNum = "") => ({
    ClaimPaymentNum,
    CheckAmt,
    CheckDate: before(today, back),
    CarrierName,
    PayType,
    CheckNum,
    BankBranch: CheckNum && "00-000",
    ClinicNum: null,
  });
  let patients = [
    patient(301, 821, 0, 641, 120, "1182"),
    patient(302, 440, 0, 641, 245, "4410"),
    patient(303, 105, 1, 642, 60),
    patient(304, 702, 1, 641, 88.5, "0937"),
    patient(305, 533, 1, 641, 150, "2205"),
    patient(306, 1201, 1, 642, 35),
  ];
  let insurances = [
    insurance(401, "Sample Insurance", 0, 601, 1240, "700184"),
    insurance(402, "Example Dental", 0, 601, 438, "55902"),
    insurance(403, "Pattern Mutual", 1, 601, 224, "31877"),
    insurance(404, "Sample Insurance", 1, 602, 312),
  ];
  const sum = (Payments, ClaimPayments) =>
    cents(
      [...Payments.map((one) => one.PayAmt), ...ClaimPayments.map((one) => one.CheckAmt)].reduce((a, b) => a + b, 0),
    );
  const slip = (DepositNum, back, Payments, ClaimPayments, more = {}) => ({
    Deposit: {
      DepositNum,
      DateDeposit: before(today, back),
      BankAccountInfo: "Sample Bank, checking",
      Amount: sum(Payments, ClaimPayments),
      Memo: "",
      Batch: `${1200 + DepositNum}`,
      DepositAccountNum: null,
      IsSentToQuickBooksOnline: false,
      ...more,
    },
    Payments,
    ClaimPayments,
    IsDraft: false,
    TransactionNum: null,
    AccountNum: null,
    DeleteRefusal: null,
  });
  let slips = [30, 29, 28, 27].map((num, at) =>
    slip(
      num,
      at + 2,
      [patient(200 + num, 912, at + 2, 641, 120 + at * 10, `${1100 + num}`)],
      [insurance(100 + num, "Sample Insurance", at + 2, 601, 800 + at * 75.25, `${7000 + num}`)],
    ),
  );
  let version = 1;
  const whole = (num) => {
    const found = slips.find(({ Deposit }) => Deposit.DepositNum === num);
    if (!found) throw new Refusal(404, "not_found", "The deposit does not exist any more");
    return {
      ...found,
      People: [...people, { PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "" }],
      Covers: { PatNums: [] },
    };
  };
  return Object.entries({
    "GET /deposits/List": () => ({
      Items: slips
        .toSorted(
          (a, b) =>
            a.Deposit.DateDeposit.localeCompare(b.Deposit.DateDeposit) || a.Deposit.DepositNum - b.Deposit.DepositNum,
        )
        .map(({ Deposit }) => ({ ...Deposit, ClinicNums: [], TransactionNum: null, IsDraft: false })),
      ItemsNext: null,
    }),
    "GET /deposits/{}/Whole": ({ nums }) => whole(nums[0]),
    "GET /deposits/NewEdit": ({ query }) => {
      const wanted = (name) => query.getAll(name).flatMap((one) => one.split(",").map(Number));
      const [types, insTypes] = [wanted("PayTypes"), wanted("InsPayTypes")];
      const from = query.get("DateFrom") ?? "";
      return {
        BankAccountInfo: "Sample Bank, checking",
        Payments: patients.filter((one) => one.PayDate >= from && (types.length === 0 || types.includes(one.PayType))),
        ClaimPayments: insurances.filter(
          (one) => one.CheckDate >= from && (insTypes.length === 0 || insTypes.includes(one.PayType)),
        ),
        People: people,
        Covers: { PatNums: people.map(({ PatNum }) => PatNum) },
      };
    },
    "POST /deposits/Save": ({ body }) => {
      version += 1;
      const { DateDeposit, Memo, Batch, BankAccountInfo } = body;
      const fields = { DateDeposit, Memo, Batch, BankAccountInfo };
      if (body.DepositNum) {
        slips = slips.map((one) =>
          one.Deposit.DepositNum === body.DepositNum ? { ...one, Deposit: { ...one.Deposit, ...fields } } : one,
        );
        return { ...whole(body.DepositNum), LedgerSaveNum: version };
      }
      const on = patients.filter(({ PayNum }) => body.Payments.some((one) => one.PayNum === PayNum));
      const onIns = insurances.filter((one) =>
        body.ClaimPayments.some((other) => other.ClaimPaymentNum === one.ClaimPaymentNum),
      );
      patients = patients.filter((one) => !on.includes(one));
      insurances = insurances.filter((one) => !onIns.includes(one));
      slips = [...slips, slip(31, 0, on, onIns, fields)];
      return { ...whole(31), LedgerSaveNum: version };
    },
    "DELETE /deposits/{}": ({ nums }) => {
      const { Payments, ClaimPayments } = whole(nums[0]);
      patients = [...patients, ...Payments];
      insurances = [...insurances, ...ClaimPayments];
      slips = slips.filter(({ Deposit }) => Deposit.DepositNum !== nums[0]);
    },
    "POST /preferences/Save": ({ body }) => ({ Changed: body.Items, ProgramSettingsChanged: [] }),
    "POST /clinicprefs/Set": ({ body }) => ({ Changed: body.Items }),
  });
}
