// SPDX-License-Identifier: AGPL-3.0-or-later
// Practice: telephone numbers, the default provider, and the page against the made-up one.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { rowOf } from "./preferences/edit";
import { faultOf, phoneShown, phoneStored, type See } from "./preferences/rows";
import { openAt } from "./testing";

giveSizes();

test("a telephone number is stored as its ten digits", () => {
  expect(["(555)555-0100", "1 555 555 0100", "5555550100", " "].map(phoneStored)).toEqual([
    "5555550100",
    "5555550100",
    "5555550100",
    "",
  ]);
  expect(phoneStored("555-0100")).toBe("555-0100");
  expect(phoneShown("5555550100")).toBe("(555)555-0100");
});

test("what the practice can't be saved with", () => {
  const see: See = {
    now: () => "",
    hasClinics: false,
    isProgramOn: () => false,
    isWorksLinked: false,
    hasFees: (provider) => provider === 1,
    isCode: () => true,
  };
  const fault = (name: string, value: string) => {
    const row = rowOf(name);
    return row ? faultOf(row, value, see) : "no such setting";
  };
  expect(fault("PracticePhone", "555-0100")).toMatch(/ten digits/);
  expect(fault("PracticePhone", "")).toBeNull();
  expect(fault("PracticeDefaultProv", "1")).toBeNull();
  expect(fault("PracticeDefaultProv", "2")).toMatch(/fee schedule/);
  expect(fault("InsBillingProv", "-1")).toBeNull();
});

test("whether it is a medical practice isn't asked where eClinicalWorks is linked, in its standalone mode it is", async () => {
  const inMode = (PropertyValue: string) => ({
    lists: {
      Programs: [{ ProgramNum: 9904, ProgName: "eClinicalWorks", Enabled: true }],
      ProgramProperties: [{ ProgramNum: 9904, PropertyDesc: "eClinicalWorksMode", PropertyValue }],
    },
  });
  for (const [mode, isThere] of [
    ["0", false],
    ["1", true],
    ["2", false],
  ] as const) {
    openAt("/setup/practice", inMode(mode));
    await screen.findAllByLabelText("Phone");
    expect(screen.queryByLabelText("Practice is Medical") !== null, mode).toBe(isThere);
  }
});

test("the page saves what was changed, and the bank by itself", async () => {
  const { last } = openAt("/setup/practice");
  const phone = await screen.findAllByLabelText<HTMLInputElement>("Phone");
  expect(phone[0]?.value).toBe("(555)555-0100");
  await expectNoAxeFaults();
  fireEvent.change(phone[0] as HTMLInputElement, { target: { value: "555-555-0199" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toEqual({
      Items: [{ PrefName: "PracticePhone", ValueString: "5555550199", ValueOld: "5555550100" }],
    }),
  );
  const bank = await screen.findByLabelText("Bank Deposit Acct Number and Info");
  fireEvent.change(bank, { target: { value: "Another sample" } });
  fireEvent.click(screen.getByRole("button", { name: "Save the bank" }));
  await screen.findByText("The bank's number is saved.");
  expect(last("POST /api/v1/preferences/Save")?.body).toEqual({
    Items: [
      {
        PrefName: "PracticeBankNumber",
        ValueString: "Another sample",
        ValueOld: "Sample Bank, account ending 0000",
      },
    ],
  });
});
