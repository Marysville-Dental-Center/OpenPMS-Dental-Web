// SPDX-License-Identifier: AGPL-3.0-or-later
// Front Desk Devices: tablets, PINs, who works where, and the computers.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { type Device, deviceFault, inOrder, kindText, rolesText, type Session, whoIs } from "./devices/words";
import { openAt } from "./testing";

test("devices that are off stand at the end, and only when they are asked for", () => {
  const all = [
    { Name: "B", State: "Revoked" },
    { Name: "C", State: "Active" },
    { Name: "A", State: "Locked" },
  ] as Device[];
  expect(inOrder(all, false).map(({ Name }) => Name)).toEqual(["A", "C"]);
  expect(inOrder(all, true).map(({ Name }) => Name)).toEqual(["A", "C", "B"]);
  expect(rolesText(["CheckIn", "StaffSessions"])).toBe("Staff sign-in, Patient check-in");
  expect(deviceFault({ Name: "", Roles: ["CheckIn"] }, true)).toBeNull();
  expect(deviceFault({ Name: "", Roles: ["CheckIn"] }, false)).toMatch(/needs a name/);
  expect(deviceFault({ Name: "A", Roles: [] }, true)).toMatch(/at least one role/);
  const session = { Kind: "DevicePatient", Mode: "Chairside", FirstName: "Ines", StaffName: "Fran" } as Session;
  expect([kindText(session), whoIs(session)]).toEqual(["Patient, chairside", "Ines with Fran"]);
});

const more = async (name: string, entry: string) => {
  const row = (await screen.findByText(name)).closest("tr") as HTMLElement;
  fireEvent.click(within(row).getByRole("button", { name: /^What can be done/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const yes = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("a locked device is unlocked, and a new one gets a code that shows once", async () => {
  const { last } = openAt("/setup/devices", { has: ["SecurityAdmin"] });
  await screen.findByText(/^Locked until/);
  expect(screen.queryByText("Old tablet")).toBeNull();
  await expectNoAxeFaults();
  await more("Room 2", "Unlock");
  await waitFor(() => expect(screen.queryByText(/^Locked until/)).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "New device..." }));
  const panel = within(await screen.findByRole("complementary", { name: "New Shared Device" }));
  fireEvent.change(panel.getByLabelText("Name"), { target: { value: "Room 3" } });
  fireEvent.click(panel.getByRole("checkbox", { name: "Patient check-in" }));
  fireEvent.click(panel.getByRole("button", { name: "Get a code" }));
  expect(await panel.findByText("ABCD-EFGH-JKLM")).toBeTruthy();
  expect(last("POST /api/v1/frontdesk/devices/EnrollCodes")?.body).toEqual({
    Name: "Room 3",
    ClinicNum: null,
    Roles: ["StaffSessions"],
  });
  fireEvent.click(panel.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByText("ABCD-EFGH-JKLM")).toBeNull());
});

test("a device is changed as it was opened", async () => {
  const { last } = openAt("/setup/devices", { has: ["SecurityAdmin"] });
  fireEvent.click(await screen.findByRole("button", { name: "Waiting room" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Time clock" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/frontdesk/devices/{}")?.body).toMatchObject({ Roles: ["CheckIn", "TimeClock"] }),
  );
  expect(last("PUT /api/v1/frontdesk/devices/{}")?.ifMatch).toBeTruthy();
});

test("a new PIN shows once, and the old one is gone", async () => {
  openAt("/setup/devices?view=pins", { has: ["SecurityAdmin"] });
  await screen.findByRole("table", { name: "PINs" });
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("combobox", { name: "New PIN for" }));
  const [first] = within(await screen.findByRole("listbox")).getAllByRole("option");
  if (!first) throw new Error("no user");
  fireEvent.click(first);
  fireEvent.click(screen.getByRole("button", { name: "New PIN..." }));
  await yes("Make a PIN");
  expect(await screen.findByText(/482915/)).toBeTruthy();
  await yes("Done");
  await waitFor(() => expect(screen.queryByText(/482915/)).toBeNull());
});

test("one's own session can't be closed, others after a question", async () => {
  const { last } = openAt("/setup/devices?view=sessions", { has: ["Setup", "SecurityAdmin"] });
  const table = await screen.findByRole("table", { name: "Sessions of staff" });
  await expectNoAxeFaults();
  expect(await screen.findByText("Patient check-in")).toBeTruthy();
  const [only, ...others] = within(table).getAllByRole("checkbox");
  expect(others).toEqual([]);
  if (only) fireEvent.click(only);
  fireEvent.click(screen.getByRole("button", { name: "Close selected" }));
  await yes("Close them");
  await waitFor(() => expect(last("POST /api/v1/computers/CloseSessions")?.body).toEqual({ SessionNums: [32] }));
});

test("a computer's zoom is reset by its settings", async () => {
  const { last } = openAt("/setup/devices?view=computers", { has: ["Setup"] });
  await screen.findByText("OP-1");
  await expectNoAxeFaults();
  await more("FRONT-1", "Reset Zoom");
  expect(await screen.findByText("FRONT-1 has no settings of its own.")).toBeTruthy();
  await more("OP-1", "Reset Zoom");
  await waitFor(() => expect(last("POST /api/v1/computerprefs/{}/ResetZoom")).toBeTruthy());
});

test("who may not see the devices is told what is missing", async () => {
  const { asked } = openAt("/setup/devices", { has: ["Setup"] });
  expect(await screen.findByText(/Security Admin/)).toBeTruthy();
  expect(asked.some(({ name }) => name.includes("frontdesk"))).toBe(false);
});
