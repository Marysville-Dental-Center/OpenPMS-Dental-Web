// SPDX-License-Identifier: AGPL-3.0-or-later
// The time clock: nothing is recorded twice, nothing is lost without a word, and nothing goes out by itself.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../../ui/testing";
import { Lost, type Office, openAt, refuse } from "../testing";

const punches = "POST /clockevents/Punch";
/** Opens the panel from the menu at the person's letters. */
async function openClock(given: Partial<Office> = {}) {
  const app = openAt("/setup", given);
  fireEvent.click(await screen.findByRole("button", { name: "Fran Dummy" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Clock In, Clock Out/ }));
  const panel = await screen.findByRole("complementary", { name: "Time Clock" });
  await within(panel).findByText("Server Time");
  return { ...app, panel: within(panel), element: panel };
}
const press = (panel: ReturnType<typeof within>, name: string) => fireEvent.click(panel.getByRole("button", { name }));

test("one clocks out for lunch and in again, from any page", async () => {
  const { panel, element, of, office } = await openClock();
  await panel.findByText("Working");
  expect(panel.queryByRole("button", { name: "Clock In" })).toBeNull();
  expect(await panel.findByText("7:52 AM -")).toBeTruthy();
  await expectNoAxeFaults(element);

  // Nothing is chosen for anybody.
  press(panel, "Clock Out");
  expect(of(punches)).toHaveLength(0);
  expect(panel.getByText("Please select a status first.")).toBeTruthy();

  office.time = "12:02";
  fireEvent.click(panel.getByRole("radio", { name: "Lunch" }));
  press(panel, "Clock Out");
  await panel.findByText("Clocked out for Lunch at 12:02 PM.");
  expect(await panel.findByText("7:52 AM - 12:02 PM")).toBeTruthy();

  office.time = "13:00";
  press(panel, "Clock In");
  await panel.findByText("Clocked in at 1:00 PM.");
  await panel.findByText("Working");
  const sent = of(punches);
  expect(sent.map(({ body }) => body.Punch)).toEqual(["Lunch", "In"]);
  expect(sent[0]?.body).toEqual({ PunchKey: expect.any(String), EmployeeNum: 1, Punch: "Lunch" });
  expect(sent[0]?.body.PunchKey).not.toBe(sent[1]?.body.PunchKey);
  expect(sent[0]?.headers.get("Idempotency-Key")).toBeTruthy();
});

test("two quick clicks are one punch", async () => {
  const { panel, of } = await openClock();
  fireEvent.click(await panel.findByRole("radio", { name: "Home" }));
  press(panel, "Clock Out");
  press(panel, "Clock Out");
  await panel.findByText(/Clocked out for Home/);
  expect(of(punches)).toHaveLength(1);
});

test("an answer is lost, but the server has the punch: it is said, and nothing goes out again", async () => {
  const { panel, of, office } = await openClock();
  fireEvent.click(await panel.findByRole("radio", { name: "Home" }));
  office.instead = ({ name }) => {
    if (name === punches) throw new Lost(true);
  };
  press(panel, "Clock Out");
  await panel.findByText("The answer was lost, but the server has it: Home.");
  expect(panel.getByRole("button", { name: "Clock In" })).toBeTruthy();
  expect(panel.queryByRole("button", { name: "Clock Out" })).toBeNull();
  expect(of(punches)).toHaveLength(1);
});

test("an answer is lost and the server has nothing: the person presses again, and it is a new punch", async () => {
  const { panel, of, office } = await openClock();
  fireEvent.click(await panel.findByRole("radio", { name: "Home" }));
  office.instead = ({ name }) => {
    if (name === punches) throw new Lost();
  };
  press(panel, "Clock Out");
  await panel.findByText(/The server has not recorded it so far\. Press Clock Out again/);
  expect(of(punches)).toHaveLength(1);
  office.instead = () => undefined;
  office.time = "09:20";
  press(panel, "Clock Out");
  await panel.findByText("Clocked out for Home at 9:20 AM.");
  const [first, second] = of(punches);
  expect(first?.body.PunchKey).not.toBe(second?.body.PunchKey);
  expect(of(punches)).toHaveLength(2);
});

test("it arrives late, after the look: the page says so by itself", async () => {
  const { panel, of, office, hear, routes } = await openClock();
  fireEvent.click(await panel.findByRole("radio", { name: "Home" }));
  office.instead = ({ name }) => {
    if (name === punches) throw new Lost();
  };
  press(panel, "Clock Out");
  await panel.findByText(/has not recorded it so far/);
  routes[punches]?.({ body: of(punches)[0]?.body, given: {}, nums: [] });
  hear("clockevent.updated", { Key: 501 });
  await panel.findByText("The answer was lost, but the server has it: Home.");
  expect(of(punches)).toHaveLength(1);
});

test("the server is away: nobody knows, and pressed again it is the same punch", async () => {
  const { panel, of, office } = await openClock();
  fireEvent.click(await panel.findByRole("radio", { name: "Home" }));
  office.instead = ({ name }) => {
    if (name.includes("/clockevents")) throw new Lost(name === punches);
  };
  press(panel, "Clock Out");
  // A read is tried three times before it counts as failed.
  await panel.findByText(/It may be recorded or not/, {}, { timeout: 12_000 });
  expect(of(punches)).toHaveLength(1);
  // Either can be right as long as nothing is known.
  expect(panel.getByRole("button", { name: "Clock In" })).toBeTruthy();
  office.instead = () => undefined;
  press(panel, "Clock Out");
  await panel.findByText("Clocked out for Home at 9:12 AM.");
  const [first, second] = of(punches);
  expect(second?.body).toEqual(first?.body);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
}, 30_000);

test("a refusal is said in the words of the Windows app, and what the server has is read", async () => {
  const { panel, of, office } = await openClock({ EmployeeNum: 3 });
  await panel.findByText("Never clocked in");
  office.instead = ({ name }) => {
    if (name === punches) throw refuse(422, "too_early", "Too early", { NotBefore: "07:45:00" });
  };
  const before = of("GET /clockevents/States").length;
  press(panel, "Clock In");
  await panel.findByText("Cannot clock in until 7:45 AM.");
  await waitFor(() => expect(of("GET /clockevents/States").length).toBeGreaterThan(before));
});

test("without a pay period for the day the page says why the time card shows nothing", async () => {
  const { panel, office, routes } = await openClock({ EmployeeNum: 3 });
  await panel.findByText("Never clocked in");
  office.instead = ({ name, body }) =>
    name === punches
      ? { ...(routes[punches]?.({ body, given: {}, nums: [] }) as object), HasPayPeriod: false }
      : undefined;
  press(panel, "Clock In");
  await panel.findByText(/No dates exist for this pay period\./);
});

test("where the API wants a time, it gets the server's own", async () => {
  const prefs = { ClockEventAllowBreak: "0", LocalTimeOverridesServerTime: "1" };
  const { panel, of, office } = await openClock({ prefs, EmployeeNum: 3 });
  await panel.findByText("Never clocked in");
  office.time = "09:31";
  press(panel, "Clock In");
  await panel.findByText("Clocked in at 9:31 AM.");
  expect(of(punches)[0]?.body.DateTime).toBe("2027-01-12T09:31:04-08:00");
});

test("without the server's time nobody is clocked in by the computer's", async () => {
  const { panel, of, office } = await openClock({ prefs: { LocalTimeOverridesServerTime: "1" }, EmployeeNum: 3 });
  await panel.findByText("Never clocked in");
  office.instead = ({ name }) => {
    if (name === "GET /payperiods") throw new Lost();
  };
  press(panel, "Clock In");
  await panel.findByText(/the server's time isn't known, and this computer's time doesn't count/);
  expect(of(punches)).toHaveLength(0);
});

test("a user without an employee is told so", async () => {
  openAt("/setup", { EmployeeNum: null });
  fireEvent.click(await screen.findByRole("button", { name: "Fran Dummy" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Clock In, Clock Out/ }));
  await screen.findByText("No employee belongs to your user");
});
