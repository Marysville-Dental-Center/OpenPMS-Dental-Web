// SPDX-License-Identifier: AGPL-3.0-or-later
// Calling a number of a list: by the practice's link, where it has one, and otherwise by hand (app/call.tsx, app/CallPanel.tsx).
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();
const pharmacy = {
  PharmacyNum: 8801,
  StoreName: "Zebra Pharmacy",
  Phone: "(503)555-0144 x12",
  Fax: "",
  Address: "",
  City: "",
  Note: "",
};
const link = { ProgramNum: 8811, ProgName: "DentalTekSmartOfficePhone", ProgDesc: "Made-up phone", Enabled: true };

function open({ programs = [link] as object[], answer = () => ({ Result: "Placed" }) as unknown } = {}) {
  const made = openAt("/lists/pharmacies", { lists: { Pharmacies: [pharmacy], Programs: programs } });
  (made.routes as Record<string, unknown>)["POST /api/v1/programs/{}/PhoneCall"] = answer;
  const calls = () => made.asked.filter(({ name }) => name.endsWith("/PhoneCall"));
  return { ...made, calls };
}
const call = async () => {
  fireEvent.click(
    await screen.findByRole("button", { name: "What can be done with Zebra Pharmacy" }, { timeout: 8000 }),
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: "Call (503)555-0144" }));
  await screen.findByText("(503)555-0144", { selector: "[data-panel] p" }, { timeout: 8000 });
  return within(screen.getByRole("complementary", { name: "Call" }));
};

test("with the link one's own phone rings, by one press, and only the number goes out", async () => {
  const { calls } = open();
  const panel = await call();
  await panel.findByText(/Your phone rings now/);
  panel.getByText("Zebra Pharmacy");
  panel.getByText("Extension 12");
  expect(calls().map(({ body }) => body)).toEqual([{ PhoneNumber: "(503)555-0144" }]);
  await expectNoAxeFaults();
  fireEvent.click(panel.getByRole("button", { name: "Call again" }));
  await waitFor(() => expect(calls()).toHaveLength(2));
});

test("without the link the number stands there to dial by hand, and nothing is asked", async () => {
  const { calls } = open({ programs: [{ ...link, Enabled: false }] });
  const panel = await call();
  await panel.findByText("Dial on your phone:");
  expect(panel.queryByRole("button", { name: "Call again" })).toBeNull();
  expect(calls()).toHaveLength(0);
});

test("no answer: a phone may ring, so nothing is called again by itself", async () => {
  const { calls } = open({
    answer: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  const panel = await call();
  await panel.findByText(/Nobody knows whether a phone rings/, {}, { timeout: 15_000 });
  const count = calls().length;
  await new Promise((done) => setTimeout(done, 300));
  expect(calls()).toHaveLength(count);
});
