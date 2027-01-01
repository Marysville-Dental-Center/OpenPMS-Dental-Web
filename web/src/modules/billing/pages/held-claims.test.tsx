// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { open } from "../testing";

giveSizes();
const has = ["ClaimSend", "ClaimView", "AccountModule"];
const address = "/insurance/held";

const list = () => screen.findByRole("grid", { name: "Claims held" });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const choose = async (patient: string, entry: string | RegExp) => {
  fireEvent.contextMenu(screen.getByText(patient));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};

test("all kinds stand in one list, each with its next step", async () => {
  open(address, { has });
  await list();
  expect(screen.getByRole("radio", { name: "All 10" })).toBeTruthy();
  const next = (patient: string) => within(row(patient)).getByRole("button").textContent;
  expect(next("Demo, Ines")).toBe("Send");
  expect(next("Blank, Otto")).toBe("Print");
  expect(next("Dummy, Paul")).toBe("Mark Mailed");
  expect(next("Pattern, Dan")).toBe("Retry");
  expect(next("Specimen, Finn")).toBe("Keep Waiting");
  expect(within(row("Model, Carla")).getByText("No seat booked · 49 days")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Failed 2" }));
  await waitFor(() => expect(screen.queryByText("Demo, Ines")).toBeNull());
  expect(location.search).toBe("?view=failed");
});

test("a claim is sent another way, and by fax only where the payer takes it", async () => {
  const { of } = open(address, { has });
  await list();
  await choose("Draft, Lena", "Send by Fax");
  await screen.findByText("The claim is being faxed to the payer.");
  expect(of("POST /clearinghouse/deliveries/303/Send")[0]?.body).toEqual({ Channel: "Fax" });
  fireEvent.contextMenu(screen.getByText("Demo, Ines"));
  await screen.findByRole("menuitem", { name: /no fax channel for claims/ });
});

test("before a second send it says that the payer may have the claim, and begins at No", async () => {
  const { of } = open(address, { has });
  await list();
  fireEvent.click(within(row("Pattern, Dan")).getByRole("button", { name: "Retry" }));
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/The payer may already have this claim/);
  expect(document.activeElement?.textContent).toBe("Don't retry");
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't retry" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /claims/48824/Retry")).toHaveLength(0);
  await choose("Pattern, Dan", "Retry by Mail");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Retry" }));
  await screen.findByText("The claim will be printed with the day's mailings.");
  expect(of("POST /claims/48824/Retry")[0]?.body).toEqual({ DeliveryNum: 304, Channel: "Mail" });
});

test("packets are marked mailed only when somebody says that they came out", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("about:blank");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  const { of } = open(address, { has });
  await list();
  press("Print all 2");
  await screen.findByRole("region", { name: "Claims to Mail" });
  const [print] = of("GET /clearinghouse/mailings/Print");
  expect(print?.query.get("Labels")).toBe("Packet");
  expect(of("POST /claims/Printed")).toHaveLength(0);
  press("Yes, mark them mailed");
  await screen.findByText("2 mailings marked mailed.");
  expect(of("POST /clearinghouse/mailings/401/MarkPrinted")).toHaveLength(1);
  expect(of("POST /clearinghouse/mailings/401/MarkMailed")[0]?.body).toEqual({ DateMailed: "2026-12-31" });
  expect(of("POST /claims/Printed")[0]?.body).toEqual({ ClaimNums: [48828, 48829], AskNextInsurance: false });
  await waitFor(() => expect(screen.queryByText("Blank, Otto")).toBeNull());
});

test("a mailing is canceled only with a reason", async () => {
  const { of } = open(address, { has });
  await list();
  await choose("Dummy, Paul", "Cancel Mailing");
  const panel = await screen.findByRole("complementary", { name: "Cancel Mailing" });
  fireEvent.click(within(panel).getByRole("button", { name: "Cancel Mailing" }));
  await within(panel).findByText("Please enter why the mailing will not be sent.");
  fireEvent.change(within(panel).getByRole("textbox"), { target: { value: "Sent another way" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Cancel Mailing" }));
  await screen.findByText("The mailing is canceled.");
  expect(of("POST /clearinghouse/mailings/403/Cancel")[0]?.body).toEqual({ Reason: "Sent another way" });
});

test("what a payer's site asks for is sent once, and its field is empty afterwards", async () => {
  const { of } = open(address, { has });
  await list();
  press("Respond");
  const code = await screen.findByLabelText(/Code or answer/);
  await expectNoAxeFaults();
  fireEvent.change(code, { target: { value: " 123456 " } });
  const panel = screen.getByRole("complementary", { name: "Payer Site Needs a Person" });
  fireEvent.click(within(panel).getByRole("button", { name: "Send" }));
  await screen.findByText("The answer is sent. What waited goes on.");
  expect(of("POST /clearinghouse/interventions/601/Respond")[0]?.body).toEqual({ Response: "123456" });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Respond" })).toBeNull());
});

test("somebody without the permission is told so, and nothing is asked that would be refused", async () => {
  const { asked } = open(address, { has: ["AccountModule"] });
  await screen.findByText(/Claim Send/);
  expect(asked.filter(({ name }) => /clearinghouse|claim/i.test(name))).toEqual([]);
});

test("a claim goes on waiting for its seat, or is sent on the preparation date, with its version", async () => {
  const { of } = open(address, { has });
  await list();
  await choose("Specimen, Finn", "Keep Waiting");
  await screen.findByText("The claim goes on waiting for its seat.");
  await choose("Model, Carla", "Send on Prep Date");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send on Prep Date" }));
  await screen.findByText(/^The claim waits to be sent/);
  expect(of("POST /claims/48655/ReleaseSeatHold")[0]?.headers.get("If-Match")).toBe('"c48655"');
});
