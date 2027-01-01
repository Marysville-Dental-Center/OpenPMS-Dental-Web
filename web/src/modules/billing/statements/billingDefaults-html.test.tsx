// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a text is whole HTML is asked of the browser. The other rules are in billingDefaults.test.ts.
import { expect, test } from "vitest";
import * as rules from "./billingDefaults";

const stored = rules.storedFrom(
  [
    { PrefName: "BillingDefaultsLastDays", ValueString: "45" },
    { PrefName: "BillingDefaultsNote", ValueString: "Thank you." },
    { PrefName: "BillingEmailBodyText", ValueString: "Your statement." },
    { PrefName: "BillingEmailType", ValueString: "0" },
  ],
  [],
  [
    { ClinicNum: 2, PrefName: "BillingDefaultsNote", ValueString: "From the north." },
    { ClinicNum: 2, PrefName: "SomethingElse", ValueString: "1" },
  ],
);

test("what can't be: both of two, a number of days that is none, HTML without its ends", () => {
  const both = { BillingDefaultsIntermingle: "1", BillingDefaultsSinglePatient: "1" };
  expect(rules.faultOfPractice(stored, { ...rules.noDraft, prefs: both })).toMatch(/^Cannot select both/);
  expect(rules.faultOfPractice(stored, { ...rules.noDraft, prefs: { BillingDefaultsLastDays: "256" } })).toMatch(/255/);
  expect(rules.faultOfPractice(stored, rules.noDraft)).toBeNull();
  expect(rules.faultOfBody("<b>Hello", "1")).toMatch(/not valid HTML/);
  expect(rules.faultOfBody("<b>Hello</b> & <br></br> &< 5", "1")).toBeNull();
  expect(rules.faultOfBody("Hello<br/>you", "1")).toMatch(/not valid HTML/);
  expect(rules.faultOfBody("[[color:red|Hello", "1")).toMatch(/\[\[/);
  expect(rules.faultOfBody("<b>Hello", "0")).toBeNull();
  const draft = rules.withMessage(
    stored,
    rules.withMessage(stored, rules.noDraft, 2, "BillingEmailType", "1"),
    2,
    "BillingEmailBodyText",
    "<b>",
  );
  expect(rules.bodyFault(stored, draft)?.clinic).toBe(2);
});
