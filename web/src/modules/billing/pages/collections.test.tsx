// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["Billing", "AccountModule"];

const unsent = () => screen.findByRole("grid", { name: "Accounts not sent to the agency" });
const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const mark = (name: string) => {
  const row = screen.getByRole("gridcell", { name }).closest('[role="row"]');
  fireEvent.click(row?.querySelector("[data-check]") as HTMLElement, { detail: 1 });
};
const dialog = () => screen.findByRole("dialog");
/** Answers the question with these words, and waits until it is gone. */
const answer = async (title: RegExp, button: string) => {
  const heading = await screen.findByRole("heading", { name: title });
  press(button, await dialog());
  await waitFor(() => expect(heading.isConnected).toBe(false));
};
const ready = async () => {
  await unsent();
  // The aging is over, so that one may send.
  await waitFor(() => expect(screen.queryByText(/Calculating aging/)).toBeNull());
};

test("aging runs on opening, once a day, and the lists are filtered by the defaults", async () => {
  const { of } = open("/collections", { has });
  await ready();
  expect(of("POST /accountmodules/RunAging").map(({ body }) => body)).toEqual([{ Force: false }]);
  screen.getByText("9 accounts");
  screen.getByRole("radio", { name: "Sent 3" });
  await expectNoAxeFaults();
  press("Run Aging");
  await answer(/Run aging again/, "Run Aging");
  await waitFor(() => expect(of("POST /accountmodules/RunAging").at(-1)?.body).toEqual({ Force: true }));
});

test("accounts go to the agency only after how many and how much, and what was sent before is asked", async () => {
  const { of } = open("/collections", { has });
  await ready();
  mark("Blank, Otto");
  mark("Proof, Vera");
  mark("Zeta, Mia");
  press("Send to Agency");
  // One is older than Accelerator wants. The one who is no adult is left out and not asked about.
  await answer(/^1 account over 180 days old/, "Send them too");
  await screen.findByRole("heading", { name: "Send 2 accounts, $950.00, to the agency?" });
  within(await dialog()).getByText(/1 account will not be sent: invalid birthdate/);
  expect(of("POST /transworld/placements")).toHaveLength(0);
  await answer(/^Send 2 accounts/, "Send to Agency");
  await answer(/^Sent before/, "Leave them out");
  await screen.findByText("1 account sent to the agency.");
  const sends = of("POST /transworld/placements").map(({ body }) => body);
  expect(sends).toEqual([
    { PatNums: [661, 665], ServiceType: "Accelerator" },
    { PatNums: [661], ServiceType: "Accelerator" },
  ]);
  await screen.findByRole("radio", { name: "Sent 4" });
});

test("outstanding claims are asked about first, and the family's scheduling last", async () => {
  const { of } = open("/collections", { has });
  await ready();
  mark("Draft, Lena");
  mark("Test, Ben");
  press("Send to Agency");
  await answer(/outstanding claims/, "Send anyway");
  await answer(/^Send 2 accounts/, "Send to Agency");
  await answer(/Restrict appointment scheduling/, "Restrict");
  await waitFor(() => expect(of("POST /patients/RestrictFamilySchedules")[0]?.body).toEqual({ Guarantors: [662] }));
});

test("without an answer it says that they may have arrived, and sends nothing again", async () => {
  const { of } = open("/collections", {
    has,
    instead: ({ name }) => {
      if (name !== "POST /transworld/placements") return undefined;
      throw new Refusal(409, "save_in_doubt", "It may have been saved. Look before you save again.");
    },
  });
  await ready();
  mark("Blank, Otto");
  mark("Test, Ben");
  press("Send to Agency");
  await answer(/^Send 2 accounts/, "Send to Agency");
  await screen.findByText(/2 accounts may have reached the agency/);
  expect(of("POST /transworld/placements")).toHaveLength(1);
});

test("canceled: nothing goes out", async () => {
  const { of } = open("/collections", { has });
  await ready();
  mark("Blank, Otto");
  mark("Test, Ben");
  press("Send to Agency");
  await answer(/^Send 2 accounts/, "Cancel");
  expect(of("POST /transworld/placements")).toHaveLength(0);
});

test("accounts are excluded and come back", async () => {
  const { of } = open("/collections", { has });
  await ready();
  mark("Blank, Otto");
  mark("Test, Ben");
  press("Mark Excluded");
  await screen.findByText("2 accounts marked excluded.");
  expect(of("POST /patients/661/SetFamilyBillingType")[0]?.body).toEqual({
    BillingType: 635,
    Reason: "MarkedExcluded",
  });
  await screen.findByRole("radio", { name: "Excluded 4" });
});

test("an account is suspended with its new billing type, after the rules of the agency", async () => {
  const { of } = open("/collections?view=sent", { has });
  await screen.findByRole("grid", { name: "Accounts at the agency" });
  await waitFor(() => expect(screen.queryByText(/Calculating aging/)).toBeNull());
  mark("Model, Carla");
  mark("Omega, Tim");
  press("Update Agency");
  const panel = await screen.findByRole("complementary", { name: /Update Agency: 2 accounts/ });
  press("Update Agency", panel);
  within(panel).getByText("Please select a new status first.");
  fireEvent.change(within(panel).getByLabelText("New Status"), { target: { value: "0" } });
  press("Update Agency", panel);
  within(panel).getByText(/select a new billing type/);
  fireEvent.change(within(panel).getByLabelText("New Billing Type"), { target: { value: "0" } });
  press("Update Agency", panel);
  await answer(/^Suspend 2 accounts, \$437.00/, "Suspend");
  await screen.findByText("2 accounts suspended.");
  expect(of("POST /transworld/accounts/Status")[0]?.body).toEqual({
    PatNums: [440, 668],
    TransType: "SS",
    NewBillingType: 631,
    Source: "ArManager",
  });
});

test("the history shows a message field by field", async () => {
  const { of } = open("/collections?view=history", { has });
  const list = await screen.findByRole("grid", { name: "Messages to and from the agency" });
  expect(of("GET /transworld/history")[0]?.query.get("DateFrom")).toBe("2026-12-30");
  fireEvent.click(within(list).getByRole("gridcell", { name: "Omega, Tim" }), { detail: 1 });
  await screen.findByText("SS (Suspend)");
  screen.getByText("Hidden");
  await expectNoAxeFaults();
});

test("somebody without the permission reads nothing", async () => {
  const { of } = open("/collections", { has: ["AccountModule"] });
  await screen.findByText('You need the permission "Billing".');
  expect(of("GET /accountmodules/Receivables")).toHaveLength(0);
});

test("a list is exported as it shows", async () => {
  const kept: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => `blob:${kept.push(file as Blob)}`);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
  open("/collections", { has });
  await ready();
  fireEvent.click(screen.getByRole("columnheader", { name: /^Guarantor/ }));
  press("More in Collections");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Export .csv" }));
  const lines = (await kept[0]?.text())?.trim().split("\r\n") ?? [];
  expect(lines).toHaveLength(11);
  expect(lines[0]).toContain('"Guarantor"');
  expect(lines[1]).toContain('"Blank, Otto"');
  expect(lines[10]).toContain('"9 accounts"');
  vi.restoreAllMocks();
});
