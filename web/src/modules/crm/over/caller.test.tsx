// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is calling, over a page that has nothing to do with it.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { now, open, serve } from "../testing";

giveSizes();
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const call = (more: object = {}) => ({
  CallNum: 81,
  State: "Ringing",
  Phone: "+15035550100",
  ContactNum: null,
  ContactName: null,
  CallerName: "DEMO INES",
  DateTimeStart: now.toISOString(),
  ...more,
});
const nobody = { Phone: "+15035550100", IsPracticeLine: false, IsTextable: true, Patients: [], Businesses: [] };
function begin({ calls = [call()], match = nobody as object, has = ["CommContacts"], isEnabled = true } = {}) {
  const made = serve(has);
  made.own["GET /comm/calls/Live"] = () => ({
    Items: calls,
    IsStale: false,
    IsEnabled: isEnabled,
    ServerDateTime: now.toISOString(),
  });
  made.own["POST /comm/contacts/Match"] = () => match;
  open("/help");
  return made;
}
const notice = async () => within(await screen.findByRole("article", {}, { timeout: 8000 }));

test("a patient is calling: the name, the number, and their chart", async () => {
  const { asked } = begin({
    match: {
      ...nobody,
      Patients: [{ PatNum: 912, Name: "Demo, Ines", PhoneField: "WirelessPhone", HasUpcomingAppointment: true }],
    },
  });
  const card = await notice();
  await card.findByText("Patient, mobile phone; has an appointment booked");
  card.getByText("(503) 555-0100");
  card.getByText("Is calling");
  await expectNoAxeFaults();
  // The number goes in the body, never in an address.
  expect(asked.find(({ name }) => name.endsWith("/comm/contacts/Match"))).toEqual({
    name: "POST /comm/contacts/Match",
    given: { Phone: "+15035550100" },
  });
  // Nothing takes the keyboard from what somebody is doing.
  expect(screen.getByRole("article").contains(document.activeElement)).toBe(false);
  fireEvent.click(card.getByRole("button", { name: "Open chart" }));
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/912/));
});

test("a new number becomes a contact, and opens", async () => {
  const { saves } = begin();
  const card = await notice();
  await card.findByText("New number. Not in Open PMS or the CRM yet.");
  fireEvent.click(card.getByRole("button", { name: "Add and open" }));
  await waitFor(() => expect(location.href).toMatch(/\/crm\?contact=\d+/));
  expect(saves()).toContainEqual({ name: "POST /comm/contacts", given: { Phone: "+15035550100" } });
});

test("an answered call is one line, and can be put away", async () => {
  begin({ calls: [call({ State: "Answered" })] });
  const card = await notice();
  card.getByText("On a call");
  expect(card.queryByText("New number. Not in Open PMS or the CRM yet.")).toBeNull();
  fireEvent.click(card.getByRole("button", { name: "More" }));
  await card.findByText("New number. Not in Open PMS or the CRM yet.");
  fireEvent.click(card.getByRole("button", { name: /^Hide the call/ }));
  expect(screen.queryByRole("article")).toBeNull();
});

test("a hidden number: whoever asks for it moves the call to that number", async () => {
  const { own, asked } = begin({ calls: [call({ Phone: null, CallerName: null })] });
  own["POST /comm/calls/81/AssignNumber"] = () => ({ CallNum: 81, ContactNum: 58 });
  const card = await notice();
  card.getByText("No caller ID");
  fireEvent.click(card.getByRole("button", { name: "Got their number?" }));
  fireEvent.click(card.getByRole("button", { name: "Move this call to that number" }));
  card.getByText("Enter the phone number.");
  fireEvent.change(card.getByLabelText(/^Their number/), { target: { value: "503 555 0111" } });
  fireEvent.click(card.getByRole("button", { name: "Move this call to that number" }));
  await waitFor(() => expect(location.href).toMatch(/\/crm\?contact=58/));
  expect(asked).toContainEqual({ name: "POST /comm/calls/81/AssignNumber", given: { Phone: "503 555 0111" } });
  expect(asked.some(({ name }) => name.endsWith("/comm/contacts/Match"))).toBe(false);
  expect(screen.queryByRole("article")).toBeNull();
});

test("without the right, and where the server reads no calls, there is nothing", async () => {
  const { asked } = begin({ has: [] });
  await waitFor(() => expect(asked.length).toBeGreaterThan(0));
  await new Promise((done) => setTimeout(done, 300));
  expect(asked.some(({ name }) => name === "GET /comm/calls/Live")).toBe(false);
  cleanup();
  begin({ isEnabled: false });
  await new Promise((done) => setTimeout(done, 500));
  expect(screen.queryByRole("article")).toBeNull();
});

test("the calls are asked once for the whole page, not for each patient, and name nobody", async () => {
  const { asked } = begin({ calls: [] });
  const live = () => asked.filter(({ name }) => name.includes("/comm/calls/Live"));
  await waitFor(() => expect(live()).toHaveLength(1));
  for (const address of ["/patients/912/communication", "/patients/913/communication", "/help"]) {
    act(() => history.pushState(null, "", address));
    await new Promise((done) => setTimeout(done, 300));
  }
  // One request, and nothing in its address.
  expect(live().map(({ name }) => name)).toEqual(["GET /comm/calls/Live"]);
  expect(asked.some(({ name }) => name.endsWith("/comm/contacts/Match"))).toBe(false);
}, 15_000);
