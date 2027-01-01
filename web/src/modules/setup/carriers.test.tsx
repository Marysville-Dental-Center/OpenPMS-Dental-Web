// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance carriers: the tax ID, the codes that need a preauthorization, combining two, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  type Carrier,
  carrierFault,
  changeOf,
  draftOf,
  mismatches,
  preAuthOf,
  tinShown,
  tinStored,
} from "./lists/carrier";
import { openAt } from "./testing";

giveSizes();

test("a tax ID has nine digits, and one that nobody touched stays", () => {
  expect([tinStored("12-3456789"), tinStored("123 456 789"), tinStored(""), tinStored("12-345")]).toEqual([
    "123456789",
    "123456789",
    "",
    null,
  ]);
  expect([tinShown("123456789"), tinShown("old 12")]).toEqual(["12-3456789", "old 12"]);
  const first = draftOf({ CarrierName: "Sample", TIN: "old 12" });
  expect(carrierFault({ ...first, Phone: "1" }, first)).toBeNull();
  expect(carrierFault({ ...first, TIN: "12" }, first)).toMatch(/nine digits/);
  expect(carrierFault({ ...first, CarrierName: " " }, first)).toMatch(/blank/);
});

test("codes that need a preauthorization", () => {
  const isCode = (code: string) => code.toUpperCase() === "EX001";
  expect(preAuthOf("ex001,EX001,EX003\u2011EX005,EX9,ex9", isCode)).toEqual({
    codes: "ex001,EX003-EX005,EX9",
    fault: null,
    unknown: ["EX9"],
  });
  expect(preAuthOf("EX001, EX002", isCode).fault).toMatch(/Spaces/);
  expect(preAuthOf("EX001,", isCode).fault).toMatch(/empty entry/);
  expect(preAuthOf("EX005-EX003", isCode).fault).toMatch(/after its end/);
  // Ends of another length are no range, but one code.
  expect(preAuthOf("EX5-EX003", isCode).unknown).toEqual(["EX5-EX003"]);
});

test("only what was changed is sent, in the API's own words", () => {
  const first = draftOf({ CarrierName: "Sample", TIN: "old 12", ApptTextBackColor: -0x1000000 });
  expect(first.ApptTextBackColor).toBe(0);
  expect(changeOf({ ...first, isTrusted: true, coinsurance: "insurance", TIN: "12-3456789" }, first)).toEqual({
    TrustedEtransFlags: ["RealTimeEligibility"],
    IsCoinsuranceInverted: true,
    TIN: "123456789",
  });
  const colored = draftOf({ ApptTextBackColor: -1 });
  expect(changeOf({ ...colored, ApptTextBackColor: 0 }, colored)).toEqual({ ApptTextBackColor: -0x1000000 });
});

test("a blank field of the one that goes is no difference", () => {
  const kept = { CarrierName: "A", City: "Here", ElectID: "X1", IsHidden: false } as Carrier;
  const other = { CarrierName: "A", City: "", ElectID: "X2", IsHidden: true } as Carrier;
  expect(mismatches(kept, [other])).toEqual(["Carrier ElectID", "Is Hidden"]);
  expect(mismatches(kept, [kept])).toEqual([]);
});

const has = ["CarrierCreate", "CarrierEdit", "InsCarrierCombine"];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("a carrier is opened with who uses it, and saved", async () => {
  const { last } = openAt("/lists/carriers", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Sample Insurance" }));
  const codes = await screen.findByLabelText<HTMLTextAreaElement>(/^Procedures requiring/);
  await screen.findByText("Ins Plan Subscribers: 4");
  expect(screen.queryByText("Trial, Noa")).toBeNull();
  press("Show all");
  expect(screen.getByText("Trial, Noa")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(codes, { target: { value: `${codes.value},EX999` } });
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save anyway" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/carriers/{}")?.body).toEqual({ PreAuthCodes: "EX502,EX503-EX505,EX999" }),
  );
  expect(last("PUT /api/v1/carriers/{}")?.ifMatch).toBeTruthy();
});

test("two carriers become one, after what differs was said", async () => {
  const { last } = openAt("/lists/carriers", { has });
  fireEvent.click(await screen.findByLabelText("Select Sample Insurance"));
  fireEvent.click(screen.getByLabelText("Select Sample Insurance Co."));
  await expectNoAxeFaults();
  press("Combine");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Sample Insurance,/ }));
  await screen.findByText(/These differ between the selected carriers: Carrier Name, Carrier Address\./);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Combine" }));
  await waitFor(() => expect(last("POST /api/v1/carriers/{}/Combine")?.body).toEqual({ CarrierNums: [4552] }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Sample Insurance Co." })).toBeNull());
});

test("a new one starts with what was searched for, and is found afterwards", async () => {
  const { last } = openAt("/lists/carriers", { has });
  await screen.findByRole("button", { name: "Demo Health" });
  fireEvent.change(screen.getByLabelText("Carrier"), { target: { value: "New plan" } });
  press("Add");
  const name = await screen.findByLabelText<HTMLInputElement>(/^Carrier Name/);
  expect(name.value).toBe("New plan");
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/carriers")?.body).toEqual({ CarrierName: "New plan" }));
  await screen.findByRole("button", { name: "New plan" });
});
