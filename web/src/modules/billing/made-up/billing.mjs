// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the pages of Billing, in the shapes of the API's specification: for the made-up web server (dev/pretend.mjs) and for
// the tests. Everybody is invented, codes and amounts too. "Today" is the day that `begin` is given.
import { claimAnswers } from "./claims.mjs";
import { heldAnswers } from "./held.mjs";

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
  Clearinghouses: [
    { ClearinghouseNum: 1, Description: "Sample Clearinghouse", ClinicNum: null, CommBridge: "OpenPmsApi" },
  ],
  Defs: [
    def(601, "InsurancePaymentType", "Check"),
    def(602, "InsurancePaymentType", "EFT"),
    def(603, "InsurancePaymentType", "Virtual card", "N"),
    def(611, "ClaimPaymentGroups", "Main"),
    def(612, "ClaimPaymentGroups", "Second"),
    def(621, "ClaimCustomTracking", "Asked the payer"),
    def(622, "ClaimCustomTracking", "Waits for the patient"),
  ],
  Prefs: [
    ["EasyNoClinics", "1"],
    ["ClaimsSendWindowValidatesOnLoad", "1"],
    ["EraRefreshOnLoad", "1"],
    ["EraShowStatusAndClinic", "1"],
    ["EraShowControlIdFilter", "1"],
  ].map(([PrefName, ValueString], at) => ({ PrefNum: 900 + at, PrefName, ValueString, Comments: "" })),
};

/** Where a made-up answer says no. */
export class Refusal extends Error {
  constructor(status, code, title, more = {}) {
    super(title);
    this.problem = { type: "about:blank", title, status, code, ...more };
  }
}

/** `answer("GET", "/claims/ToSend", query, body)`: what the API would say, or undefined for what isn't there. It remembers what was saved. */
export function begin(today) {
  const all = [...claimAnswers(today, Refusal), ...heldAnswers(today, Refusal)];
  return (method, path, query, body) => {
    for (const [name, give] of all) {
      const [wanted, address] = name.split(" ");
      const found = wanted === method && new RegExp(`^${address.replaceAll("{}", "(\\d+)")}$`).exec(path);
      if (found) return { body: give({ query, body, nums: found.slice(1).map(Number) }) };
    }
    return undefined;
  };
}
