// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of insurance: what the rules say, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  attributesOf,
  type BlueBook,
  blueBookFault,
  copyOf,
  type Form,
  fromXml,
  isUsualCode,
  type PayerId,
  percentShown,
  percentStored,
  type Rule,
  rulesTo,
  ruleWords,
  toXml,
} from "./insurance/rules";
import { openAt } from "./testing";

giveSizes();

test("the percent of a category is 0 to 100, or none", () => {
  expect([percentStored(""), percentStored("80"), percentStored("101"), percentStored("x")]).toEqual([
    -1,
    80,
    null,
    null,
  ]);
  expect([percentShown(-1), percentShown(0)]).toEqual(["", "0"]);
  expect([isUsualCode("DABCD"), isUsualCode("EX001")]).toEqual([true, false]);
});

const rule = (RuleType: Rule["RuleType"], LimitType: Rule["LimitType"] = "Years") =>
  ({ InsBlueBookRuleNum: 1, RuleType, LimitType }) as Rule;

test("the rules of the blue book", () => {
  expect(ruleWords(rule("InsurancePlan"), false).type).toBe("Disabled");
  expect(ruleWords(rule("InsurancePlan"), true).type).toMatch(/received claims/);
  expect(ruleWords(rule("ProviderFee"), true)).toEqual({ type: "Standard provider fee", matching: "All" });
  const book: BlueBook = {
    feature: "BlueBook",
    percent: "80",
    usesPlan: true,
    method: 0,
    rules: [{ rule: rule("GroupNumber"), limit: "2" }],
  };
  expect(blueBookFault(book)).toBeNull();
  expect(blueBookFault({ ...book, percent: "" })).toMatch(/between 0 and 100/);
  expect(blueBookFault({ ...book, rules: [{ rule: rule("GroupNumber"), limit: "-1" }] })).toMatch(/Limit/);
  expect(rulesTo([{ rule: rule("GroupNumber", "None"), limit: "5" }])).toEqual([
    { InsBlueBookRuleNum: 1, LimitType: "None", LimitValue: 0 },
  ]);
});

test("a claim form goes into a file and comes back as a new one", () => {
  const form: Form = {
    ClaimFormNum: 7,
    Description: "Form <1> & more",
    FontName: "Arial",
    FontSize: 9,
    IsHidden: false,
    PrintImages: true,
    OffsetX: 0,
    OffsetY: -3,
    Width: 850,
    Height: 1100,
    UniqueID: "",
    Items: [
      {
        ClaimFormItemNum: 1,
        ClaimFormNum: 7,
        ImageFileName: "",
        FieldName: "A",
        FormatString: "MM",
        XPos: 1.5,
        YPos: 2,
        Width: 0,
        Height: 0,
      },
    ],
  };
  expect(fromXml(toXml(form))).toEqual(copyOf(form));
  expect(copyOf(form)).not.toHaveProperty("ClaimFormNum");
  expect([fromXml("<Other/>"), fromXml("no file"), fromXml("<ClaimForm><Width>x</Width></ClaimForm>")]).toEqual([
    null,
    null,
    null,
  ]);
});

test("what a clearinghouse says about a payer", () => {
  const values = (row: object) => attributesOf(row as PayerId).map(({ value }) => value);
  expect(values({ CommBridge: "ClaimConnect", Attributes: "0,6" }).filter(Boolean)).toHaveLength(2);
  expect(values({ CommBridge: "EDS", Attributes: "" })).toEqual(["PAPER", "", "", "", "", "", "M"]);
  expect(values({ CommBridge: "None", Attributes: "0" })).toEqual([]);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const yes = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("categories: order, and a range with a code that isn't a usual one", async () => {
  const { last } = openAt("/setup/insurance/insurance-categories");
  const grip = await screen.findByRole("button", { name: /^Move Diagnostic/ });
  await expectNoAxeFaults();
  fireEvent.keyDown(grip, { key: "ArrowUp", altKey: true });
  await waitFor(() =>
    expect(last("POST /api/v1/covcats/Reorder")?.body).toMatchObject({
      Items: [{ CovCatNum: 5402, CovOrder: 0 }, { CovCatNum: 5401, CovOrder: 1 }, {}, {}],
    }),
  );
  press("EX210 - EX299");
  fireEvent.change(await screen.findByLabelText("To Code"), { target: { value: "EX200" } });
  press("Save");
  await screen.findByText("From Code must be less than To Code.");
  fireEvent.change(screen.getByLabelText("To Code"), { target: { value: "EX298" } });
  press("Save");
  await yes("Use it");
  await waitFor(() => expect(last("PUT /api/v1/covspans/{}")?.body).toEqual({ ToCode: "EX298" }));
  press("Set to Defaults");
  await yes("Reset");
  await screen.findByText(/Missing category: Crowns/);
});

test("a filing code with its subtypes, which are saved by themselves", async () => {
  const { last } = openAt("/setup/insurance/insurance-filing-codes");
  fireEvent.click(await screen.findByRole("button", { name: "Made-up commercial" }));
  fireEvent.change(await screen.findByLabelText("New subtype"), { target: { value: "Another" } });
  await expectNoAxeFaults();
  press("Add the subtype");
  await waitFor(() =>
    expect(last("POST /api/v1/insfilingcodesubtypes")?.body).toEqual({ InsFilingCodeNum: 5501, Descript: "Another" }),
  );
  await screen.findByText("Another");
});

test("the blue book is saved with its rules in their order", async () => {
  const { last } = openAt("/setup/insurance/insurance-blue-book");
  const limit = await screen.findByLabelText("Limit of Group Number");
  await expectNoAxeFaults();
  fireEvent.change(limit, { target: { value: "3" } });
  fireEvent.keyDown(screen.getByRole("button", { name: /^Move .*Group Number/ }), { key: "ArrowUp", altKey: true });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/insbluebookrules/Save")?.body).toMatchObject({
      AllowedFeeSchedsAutomate: "BlueBook",
      InsBlueBookUcrFeePercent: 80,
      GenerateAllowedFeeScheds: false,
      Rules: [
        { InsBlueBookRuleNum: 5802, LimitType: "Years", LimitValue: 3 },
        { InsBlueBookRuleNum: 5801 },
        {},
        {},
        {},
        {},
      ],
    }),
  );
  expect(last("POST /api/v1/insbluebookrules/Save")?.body).not.toHaveProperty("InsBlueBookAnonShareEnable");
});

test("claim forms: a copy, the default one, and the plans given to another", async () => {
  const { last } = openAt("/setup/insurance/claim-forms");
  const more = await screen.findByRole("button", { name: /^What can be done with Sample form 2019/ });
  await expectNoAxeFaults();
  fireEvent.click(more);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  await waitFor(() =>
    expect(last("POST /api/v1/claimforms/Save")?.body).toMatchObject({ Description: "Sample form 2019", Items: [{}] }),
  );
  expect(last("POST /api/v1/claimforms/Save")?.body).not.toHaveProperty("ClaimFormNum");
  fireEvent.click(screen.getAllByRole("button", { name: /^What can be done with Sample form 2019/ })[0] as HTMLElement);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Reassign its plans" }));
  fireEvent.change(await screen.findByLabelText("Claim form for them"), { target: { value: "0" } });
  press("Reassign");
  await waitFor(() => expect(last("POST /api/v1/claimforms/{}/Reassign")?.body).toEqual({ ToClaimFormNum: 5601 }));
  await screen.findByText("31 plans changed.");
});

test("payer IDs: that of a clearinghouse keeps its number", async () => {
  const { last } = openAt("/setup/insurance/payer-ids");
  fireEvent.click(await screen.findByRole("button", { name: "Sample Insurance" }));
  expect((await screen.findByRole<HTMLInputElement>("textbox", { name: /^Payer ID/ })).readOnly).toBe(true);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("switch", { name: "Is Medicaid" }));
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/electids/{}")?.body).toEqual({ IsMedicaid: true }));
});

test("insurance verification: days, and the codes of Medicaid", async () => {
  const { last } = openAt("/setup/insurance/insurance-verification");
  const [standard] = await screen.findAllByLabelText(/^Plan benefits haven't/);
  await expectNoAxeFaults();
  fireEvent.change(standard as HTMLElement, { target: { value: "60" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toMatchObject({
      Items: [{ PrefName: "InsVerifyBenefitEligibilityDays", ValueString: "60", ValueOld: "90" }],
    }),
  );
});
