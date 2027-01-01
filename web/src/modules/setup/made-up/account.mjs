// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up dunning messages, templates of payment plans, and the account for electronic statements.

export function makeAccount({ lists, table }) {
  lists.Defs.push(
    ...[
      ["BillingTypes", 4261, "Standard Account"],
      ["BillingTypes", 4262, "Payment plan"],
      ["PaySplitUnearnedType", 4271, "Prepayment"],
      ["PaySplitUnearnedType", 4272, "TP Prepayment"],
    ].map(([Category, DefNum, ItemName]) => ({
      DefNum,
      Category,
      ItemOrder: DefNum,
      ItemName,
      ItemValue: "",
      ItemColor: 0,
      IsHidden: false,
      Supp: "",
    })),
  );
  const own = (name, value) => Object.defineProperty(lists, name, { writable: true, value });
  own(
    "Dunnings",
    [
      [null, 0, "Unknown", "Thank you for paying soon.", ""],
      [4261, 30, "No", "Your account is past due.", "Past due 30 days"],
      [4261, 60, "No", "Please call us about your account.", "Past due 60 days"],
      [4262, 30, "Yes", "A payment of your plan is open.", ""],
    ].map(([BillingType, AgeAccount, InsIsPending, DunMessage, MessageBold], at) => ({
      DunningNum: 5101 + at,
      BillingType,
      AgeAccount,
      InsIsPending,
      DunMessage,
      MessageBold,
      EmailSubject: at === 2 ? "About your account" : "",
      EmailBody: at === 2 ? "Dear [nameFLnoPref], please call us." : "",
      DaysInAdvance: 0,
      ClinicNum: null,
      IsSuperFamily: false,
      EmailType: "Regular",
    })),
  );
  own(
    "PayPlanTemplates",
    [
      ["Twelve months", 0, 0, 12, {}],
      ["Small payments", 5, 50, 0, { InterestDelay: 3 }],
      ["Old one", 0, 25, 0, { IsHidden: true }],
    ].map(([PayPlanTemplateName, APR, PayAmt, NumberOfPayments, more], at) => ({
      PayPlanTemplateNum: 5201 + at,
      PayPlanTemplateName,
      ClinicNum: null,
      APR,
      InterestDelay: 0,
      PayAmt,
      NumberOfPayments,
      ChargeFrequency: "Monthly",
      DownPayment: 100,
      DynamicPayPlanTPOption: "AwaitComplete",
      Note: "",
      IsHidden: false,
      SheetDefNum: null,
      ...more,
    })),
  );
  own("EbillRows", [
    {
      EbillNum: 5301,
      ClinicNum: null,
      ClientAcctNumber: "EX-0042",
      PracticeAddress: "PracticePhysical",
      RemitAddress: "PracticeBilling",
      HasCredentials: true,
    },
  ]);
  return {
    ...table("dunnings", "Dunnings", "DunningNum"),
    "GET /api/v1/dunnings": () => ({ Items: [...lists.Dunnings], Next: null }),
    ...table("payplantemplates", "PayPlanTemplates", "PayPlanTemplateNum"),
    "GET /api/v1/payplantemplates": () => ({ Items: [...lists.PayPlanTemplates], Next: null }),
    ...table("ebills", "EbillRows", "EbillNum"),
    "GET /api/v1/ebills": () => ({ Items: [...lists.EbillRows], Next: null }),
    "POST /api/v1/ebills/{}/Credentials": (_user, { UserName }, key) => {
      const row = lists.EbillRows.find(({ EbillNum }) => EbillNum === key);
      row.HasCredentials = UserName !== null;
      return { EbillNum: key, HasCredentials: row.HasCredentials };
    },
    "POST /api/v1/creditcards/DefaultProcedures": () => ({ Count: 7 }),
  };
}
