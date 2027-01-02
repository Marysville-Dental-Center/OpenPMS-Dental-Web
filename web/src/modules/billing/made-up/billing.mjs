// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the pages of Billing, in the shapes of the API's specification: for the made-up web server (dev/pretend.mjs) and for
// the tests. Everybody is invented, codes and amounts too. "Today" is the day that `begin` is given.
import { cardAnswers } from "./cards.mjs";
import { chargeAnswers } from "./charges.mjs";
import { claimAnswers } from "./claims.mjs";
import { collectionAnswers } from "./collections.mjs";
import { depositAnswers } from "./deposits.mjs";
import { eraAnswers } from "./eras.mjs";
import { heldAnswers } from "./held.mjs";
import { memberAnswers } from "./members.mjs";
import { orthoAnswers } from "./ortho.mjs";
import { paymentAnswers } from "./payments.mjs";
import { recurringAnswers } from "./recurring.mjs";
import { statementAnswers } from "./statements.mjs";

const provider = (ProvNum, Abbr) => ({ ProvNum, Abbr, FName: "", LName: Abbr, IsHidden: false, IsSecondary: false });
const def = (DefNum, Category, ItemName, ItemValue = "") => ({
  DefNum,
  Category,
  ItemName,
  ItemValue,
  ItemOrder: DefNum,
  ItemColor: 0,
  IsHidden: false,
});

/** What these pages need of the practice's lists. */
export const lists = {
  Providers: [provider(21, "EXAM"), provider(22, "SAMP"), provider(23, "MUST"), provider(24, "PATT")],
  ProcedureCodes: [
    ["EX001", "Sample filling"],
    ["EX002", "Sample crown"],
    ["EX003", "Sample build-up"],
    ["EX004", "Sample cleaning of all teeth and their roots, for each quadrant"],
    ["EX005", "Desensitizing"],
  ].map(([ProcCode, Descript], at) => ({ CodeNum: 9001 + at, ProcCode, Descript, AbbrDesc: Descript })),
  Accounts: [
    { AccountNum: 101, Description: "Checking Account", AcctType: "Asset" },
    { AccountNum: 109, Description: "Practice Income", AcctType: "Income" },
  ],
  Programs: [
    { ProgramNum: 71, ProgName: "Transworld", ProgDesc: "Transworld", Enabled: true },
    { ProgramNum: 72, ProgName: "PayConnect", ProgDesc: "PayConnect", Enabled: true },
    { ProgramNum: 73, ProgName: "CareCredit", ProgDesc: "CareCredit", Enabled: true },
    { ProgramNum: 74, ProgName: "Xcharge", ProgDesc: "X-Charge", Enabled: false },
    { ProgramNum: 75, ProgName: "QuickBooksOnline", ProgDesc: "QuickBooks Online", Enabled: true },
    { ProgramNum: 76, ProgName: "EdgeExpress", ProgDesc: "Global Payments V1", Enabled: true },
  ],
  ProgramProperties: [
    ["SelectedServices", "0,1,2"],
    ["ClientIdAccelerator", "SAMPLE1"],
    ["ClientIdCollection", "SAMPLE2"],
    ["Deposit Accounts", "Bank,35|Savings,36", 75],
    ["Income Accounts", "Services,79", 75],
    ["Class Refs", "", 75],
  ].map(([PropertyDesc, PropertyValue, ProgramNum = 71], at) => ({
    ProgramPropertyNum: 801 + at,
    ProgramNum,
    PropertyDesc,
    PropertyValue,
    ClinicNum: null,
  })),
  InsFilingCodes: [{ InsFilingCodeNum: 7, Descript: "Sample filing code", ItemOrder: 0 }],
  Clearinghouses: [
    { ClearinghouseNum: 1, Description: "Sample Clearinghouse", ClinicNum: null, CommBridge: "OpenPmsApi" },
  ],
  Defs: [
    def(601, "InsurancePaymentType", "Check"),
    def(602, "InsurancePaymentType", "EFT"),
    def(603, "InsurancePaymentType", "Virtual card", "N"),
    def(641, "PaymentTypes", "Check"),
    def(642, "PaymentTypes", "Cash"),
    def(643, "PaymentTypes", "Credit card", "N"),
    def(611, "ClaimPaymentGroups", "Main"),
    def(612, "ClaimPaymentGroups", "Second"),
    def(631, "BillingTypes", "Standard"),
    def(632, "BillingTypes", "Payment plan"),
    def(633, "BillingTypes", "No finance charge"),
    def(634, "BillingTypes", "At the agency", "C"),
    def(635, "BillingTypes", "Never to the agency", "CE"),
    def(621, "ClaimCustomTracking", "Asked the payer"),
    def(622, "ClaimCustomTracking", "Waits for the patient"),
    def(625, "ClaimErrorCode", "E7", "Sent twice"),
  ],
  Prefs: [
    ["EasyNoClinics", "1"],
    ["ClaimsSendWindowValidatesOnLoad", "1"],
    ["EraRefreshOnLoad", "1"],
    ["EraShowStatusAndClinic", "1"],
    ["EraShowControlIdFilter", "1"],
    ["DateDepositsStarted", "2026-12-30"],
    ["AccountingSoftware", "0"],
    ["AccountingDepositAccounts", "101"],
    ["AccountingIncomeAccount", "109"],
    ["ArManagerUnsentAgeOfAccount", "90"],
    ["ArManagerUnsentMinBal", "100.00"],
    ["ArManagerUnsentDaysSinceLastPay", "90"],
    ["ArManagerExcludeBadAddresses", "1"],
    ["ArManagerSentAgeOfAccount", ""],
    ["ArManagerSentMinBal", "0"],
    ["ArManagerSentDaysSinceLastPay", "0"],
    ["ArManagerExcludedAgeOfAccount", ""],
    ["ArManagerExcludedMinBal", "0"],
    ["ArManagerExcludedDaysSinceLastPay", "0"],
    ["TransworldPaidInFullBillingType", "631"],
    ["ShowFeatureLateCharges", "0"],
    ["FinanceChargeAdjustmentType", "651"],
    ["BillingChargeAdjustmentType", "652"],
    ["LateChargeAdjustmentType", "653"],
    ["BillingChargeOrFinanceIsDefault", "Finance"],
    ["FinanceChargeLastRun", "2026-12-01"],
    ["LateChargeLastRunDate", "2026-12-01"],
    ["FinanceChargeAPR", "18"],
    ["FinanceChargeAtLeast", "2"],
    ["FinanceChargeOnlyIfOver", "1"],
    ["BillingChargeAmount", "5"],
    ["LateChargeDefaultBillingTypes", "631"],
    ["LateChargeExcludeBalancesLessThan", "5.00"],
    ["LateChargePercent", "2"],
    ["LateChargeMin", "2.00"],
    ["LateChargeMax", "25.00"],
    ["LateChargeDateRangeStart", "60"],
    ["LateChargeDateRangeEnd", "30"],
    ["RepeatingChargesRunAging", "1"],
    ["BillingDefaultsLastDays", "45"],
    ["BillingDefaultsIntermingle", "1"],
    ["BillingDefaultsNote", "Thank you for your visit this year."],
    ["BillingExcludeLessThan", "5"],
    ["BillingIncludeChanged", "1"],
    ["BillingExcludeBadAddresses", "1"],
    ["BillingExcludeInactive", "1"],
    ["BillingExcludeNegative", "1"],
    ["BillingIgnoreInPerson", "1"],
  ].map(([PrefName, ValueString], at) => ({ PrefNum: 900 + at, PrefName, ValueString, Comments: "" })),
};

/** Where a made-up answer says no. */
export class Refusal extends Error {
  constructor(status, code, title, more = {}) {
    super(title);
    this.problem = { type: "about:blank", title, status, code, ...more };
  }
}

/** `answer("GET", "/claims/ToSend", query, body)`: what the API would say, or undefined for what isn't there. It remembers what was saved.
 * `more`: further answers, in the same shape. */
/** A number that Billing doesn't know: another module may, as Family has the answers of payers about benefits. */
const notOurs = Symbol("not ours");

export function begin(today, more = []) {
  const payments = paymentAnswers(today, Refusal);
  const charges = chargeAnswers(today, Refusal);
  const all = [
    ...claimAnswers(today, Refusal, notOurs),
    ...heldAnswers(today, Refusal),
    ...eraAnswers(today, Refusal, ({ Message }) => payments.make(Message.Amount, Message.Payer.Name), notOurs),
    ...payments.answers,
    ...statementAnswers(today, Refusal),
    ...depositAnswers(today, Refusal),
    ...collectionAnswers(today, Refusal),
    ...recurringAnswers(today, Refusal, charges.start),
    ...charges.answers,
    ...orthoAnswers(today, Refusal),
    ...cardAnswers(today, Refusal),
    ...memberAnswers(),
    ...more,
  ];
  return (method, path, query, body) => {
    for (const [name, give] of all) {
      const [wanted, address] = name.split(" ");
      const found = wanted === method && new RegExp(`^${address.replaceAll("{}", "(\\d+)")}$`).exec(path);
      if (!found) continue;
      const given = give({ query, body, nums: found.slice(1).map(Number) });
      if (given !== notOurs) return { body: given };
    }
    return undefined;
  };
}
