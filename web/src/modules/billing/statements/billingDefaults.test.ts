// SPDX-License-Identifier: AGPL-3.0-or-later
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
const names = (items: readonly { PrefName: string }[]) => items.map(({ PrefName }) => PrefName);

test("only what was changed is sent, with what was shown before", () => {
  const draft = { ...rules.noDraft, prefs: { BillingDefaultsLastDays: "30", BillingDefaultsNote: "Thank you." } };
  expect(rules.practiceBody(stored, draft)).toEqual({
    Items: [{ PrefName: "BillingDefaultsLastDays", ValueString: "30", ValueOld: "45" }],
  });
  expect(rules.practiceBody(stored, rules.noDraft)).toBeNull();
  // Never turned on, and still not: no row for it.
  expect(rules.practiceBody(stored, { ...rules.noDraft, settings: { [rules.barcodeKey]: "0" } })).toBeNull();
  expect(rules.practiceBody(stored, { ...rules.noDraft, settings: { [rules.barcodeKey]: "1" } })).toEqual({
    ProgramSettings: [{ SettingKey: rules.barcodeKey, SettingValue: "1", ValueOld: null }],
  });
  expect(rules.hasChanges(rules.practiceSaved(stored, draft), draft)).toBe(false);
});

test("a clinic follows the practice in all that it has no value for, also as it is changed here", () => {
  const draft = rules.withMessage(stored, rules.noDraft, 0, "BillingEmailSubject", "New");
  expect(rules.messageValue(stored, draft, 2, "BillingEmailSubject")).toBe("New");
  expect(rules.messageValue(stored, draft, 2, "BillingDefaultsNote")).toBe("From the north.");
  const one = rules.withMessage(stored, draft, 2, "BillingDefaultsNote", "Hello.");
  expect(rules.clinicItems(stored, one, 2)).toEqual([
    { PrefName: "BillingDefaultsNote", ValueString: "Hello.", ValueOld: "From the north." },
  ]);
});

test("the body of an e-mail and its type are saved together", () => {
  const draft = rules.withMessage(stored, rules.noDraft, 2, "BillingEmailType", "1");
  expect(names(rules.clinicItems(stored, draft, 2))).toEqual(["BillingEmailBodyText", "BillingEmailType"]);
});

test("a clinic that leaves the practice's defaults gets all six, and gives them back again", () => {
  expect(rules.usesPractice(stored, rules.noDraft, 3)).toBe(true);
  const draft = rules.withUse(rules.noDraft, 3, false);
  const items = rules.clinicItems(stored, draft, 3);
  expect(names(items)).toEqual([...rules.messageKeys]);
  expect(items[0]).toEqual({ PrefName: "BillingDefaultsNote", ValueString: "Thank you.", ValueOld: null });
  const saved = rules.clinicSaved(stored, 3, items);
  expect(rules.clinicItems(saved, draft, 3)).toEqual([]);
  expect(rules.clinicItems(saved, rules.withUse(draft, 3, true), 3).every((one) => one.ValueString === null)).toBe(
    true,
  );
  expect(rules.clinicItems(stored, rules.withUse(rules.noDraft, 2, true), 2)).toEqual([
    { PrefName: "BillingDefaultsNote", ValueString: null, ValueOld: "From the north." },
  ]);
});

test("what can't be: both of two, a number of days that is none, HTML without its ends", () => {
  const both = { BillingDefaultsIntermingle: "1", BillingDefaultsSinglePatient: "1" };
  expect(rules.faultOfPractice(stored, { ...rules.noDraft, prefs: both })).toMatch(/^Cannot select both/);
  expect(rules.faultOfPractice(stored, { ...rules.noDraft, prefs: { BillingDefaultsLastDays: "256" } })).toMatch(/255/);
  expect(rules.faultOfPractice(stored, rules.noDraft)).toBeNull();
  expect(rules.faultOfBody("<b>Hello", "1")).toMatch(/not valid HTML/);
  expect(rules.faultOfBody("<b>Hello</b> & <br/> &< 5", "1")).toBeNull();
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
