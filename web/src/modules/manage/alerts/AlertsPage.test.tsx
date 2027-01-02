// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Lost, openAt, refuse } from "../testing";

giveSizes();
const has = ["WorkflowSetup", "PaymentCreate"];
const grid = () => screen.findByRole("grid", { name: "Alerts" });
const rowOf = async (text: string) =>
  (await within(await grid()).findByText(text)).closest('[role="row"]') as HTMLElement;
const cell = async (text: string) => (await rowOf(text)).children[2] as Element;
const mark = async (text: string, ctrlKey = false) =>
  fireEvent.pointerDown(await cell(text), { pointerType: "mouse", button: 0, ctrlKey });
/** From the menu of a row. */
const choose = async (text: string, entry: string) => {
  await mark(text);
  fireEvent.contextMenu(await cell(text));
  fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(`^${entry}`) }));
};
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const names = async () =>
  within(await grid())
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent ?? "");

test("both kinds in one list, the new ones first, each part with its number", async () => {
  const { of } = openAt("/alerts", { has });
  const rejected = await rowOf("Claims were rejected");
  expect(rejected.textContent).toMatch(/W7NewWorkflowFran Dummy/);
  const all = await names();
  expect(all.findIndex((row) => row.includes("A job keeps failing"))).toBeGreaterThan(
    all.findIndex((row) => row.includes("A certificate ends")),
  );
  // The same twice is one line.
  expect(all.filter((row) => row.includes("A certificate ends"))).toHaveLength(1);
  // A number in the text stands there by its name.
  await within(await grid()).findByText(/Demo, Ines, tomorrow 10:00 AM/);
  expect(of("GET /workflow/alerts")[0]?.query).toMatchObject({ ForCaller: "true" });
  screen.getByRole("radio", { name: "All 5" });
  await expectNoAxeFaults(document.body);
  fireEvent.click(screen.getByRole("radio", { name: "Claims 1" }));
  await waitFor(async () => expect(await names()).toHaveLength(1));
  expect(window.location.search).toBe("?tab=claims");
});

test("Mine keeps what waits for whoever is signed in", async () => {
  openAt("/alerts", { has });
  await rowOf("Claims were rejected");
  fireEvent.click(screen.getByRole("checkbox", { name: "Mine" }));
  await waitFor(async () => expect(await names()).toHaveLength(1));
  await rowOf("Claims were rejected");
});

test("Open leads to what it speaks of: the program's is read with it, the workflow's stays open", async () => {
  const { of } = openAt("/alerts", { has });
  await rowOf("Claims were rejected");
  fireEvent.click(screen.getByRole("button", { name: /^Open, Patient would like a callback/ }));
  await waitFor(() => expect(window.location.pathname).toBe("/appointments/301"));
  await waitFor(() =>
    expect(of("POST /alertitems/MarkRead").map(({ body }) => body)).toEqual([{ AlertItemNums: [2201] }]),
  );

  const again = openAt("/alerts", { has });
  await rowOf("Claims were rejected");
  fireEvent.click(screen.getByRole("button", { name: "Open, Claims were rejected" }));
  await waitFor(() => expect(window.location.pathname).toBe("/claims/4471"));
  expect(again.asked.filter(({ name }) => name.startsWith("POST /workflow"))).toHaveLength(0);
});

test("online payments stay unread when somebody opens them who may not take them in", async () => {
  const { of } = openAt("/alerts", { has: [] });
  await rowOf("Claims were rejected");
  fireEvent.click(screen.getByRole("button", { name: "Open, Pending Online Payments" }));
  await waitFor(() => expect(window.location.pathname).toBe("/billing/card-transactions"));
  expect(of("POST /alertitems/MarkRead")).toHaveLength(0);
});

test("the details: names as links, and the alert is acknowledged with a note", async () => {
  const { of } = openAt("/alerts?alert=W7", { has });
  const details = await panel("Claims were rejected");
  const link = details.getByRole("link", { name: /the claim of Demo, Ines/ });
  expect(link.getAttribute("href")).toBe("/claims/4471");
  await expectNoAxeFaults(document.body);
  fireEvent.click(details.getByRole("button", { name: "Acknowledge" }));
  const settle = await panel("Acknowledge");
  fireEvent.change(settle.getByRole("textbox", { name: "Note" }), { target: { value: "Sent again" } });
  await expectNoAxeFaults(document.body);
  fireEvent.click(settle.getByRole("button", { name: "Cancel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(settle.getByRole("button", { name: "Acknowledge" }));
  await screen.findByText("The alert is acknowledged.");
  expect(of("POST /workflow/alerts/7/Acknowledge").map(({ body }) => body)).toEqual([{ Note: "Sent again" }]);
  await waitFor(async () => expect((await rowOf("Claims were rejected")).textContent).toContain("Acknowledged"));
});

test("an answer is lost: the list is read, and what is done doesn't go out again", async () => {
  const { of, office } = openAt("/alerts", { has });
  await choose("Claims were rejected", "Resolve");
  const settle = await panel("Resolve");
  office.instead = ({ name }) => {
    if (name === "POST /workflow/alerts/7/Resolve") throw new Lost(true);
  };
  fireEvent.click(settle.getByRole("button", { name: "Resolve" }));
  await screen.findByText(/^No answer came, so it may be done already\./);
  fireEvent.click(screen.getByRole("button", { name: "Close the panel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
  await waitFor(() =>
    expect(screen.queryByText("Claims were rejected", { selector: '[role="gridcell"] *' })).toBeNull(),
  );
  expect(of("POST /workflow/alerts/7/Resolve")).toHaveLength(1);
});

test("without the permission the button names it, but who an alert is for may acknowledge it; stock goes by itself", async () => {
  openAt("/alerts?alert=W7", { has: [] });
  const details = await panel("Claims were rejected");
  const blocked = details.getByRole("button", { name: "Acknowledge" });
  expect(blocked.getAttribute("aria-disabled")).toBe("true");

  const { of } = openAt("/alerts?alert=W5", { has: [] });
  const stock = await panel("Stock is low");
  expect(stock.getByRole("button", { name: "Resolve" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(stock.getByRole("button", { name: "Acknowledge" }));
  const settle = await panel("Acknowledge");
  settle.getByText(/This counts for all whom it is for/);
  fireEvent.click(settle.getByRole("button", { name: "Acknowledge" }));
  await waitFor(() => expect(of("POST /workflow/alerts/5/Acknowledge").map(({ body }) => body)).toEqual([{}]));
});

test("deleting is for everybody, so it is asked first, and takes all that say the same", async () => {
  const { of } = openAt("/alerts", { has });
  await choose("A certificate ends in 30 days", "Delete");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/This will delete the alert for all users/);
  expect(of("POST /alertitems/DeleteMany")).toHaveLength(0);
  fireEvent.click(question.getByRole("button", { name: "Delete for all users" }));
  await waitFor(() => expect(screen.queryByText("A certificate ends in 30 days")).toBeNull());
  expect(of("POST /alertitems/DeleteMany")[0]?.body).toEqual({ AlertItemNums: [2186, 2187] });
});

test("Acknowledge of several: the program's are deleted after the question or read, the workflow's get a note", async () => {
  const { of } = openAt("/alerts", { has });
  await mark("Claims were rejected");
  await mark("Pending Online Payments", true);
  await mark("A certificate ends in 30 days", true);
  fireEvent.click(await screen.findByRole("button", { name: "Acknowledge" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete for all users" }));
  const settle = await panel("Acknowledge");
  expect(of("POST /alertitems/DeleteMany")[0]?.body).toEqual({ AlertItemNums: [2186, 2187] });
  expect(of("POST /alertitems/MarkRead")[0]?.body).toEqual({ AlertItemNums: [2198] });
  fireEvent.click(settle.getByRole("button", { name: "Acknowledge" }));
  await waitFor(() => expect(of("POST /workflow/alerts/7/Acknowledge")).toHaveLength(1));
});

test("Mark all as read takes the program's, and says what stays", async () => {
  const { of } = openAt("/alerts", { has });
  await rowOf("Claims were rejected");
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  await screen.findByText(/2 alerts of the workflow stay/);
  expect(of("POST /alertitems/MarkRead").map(({ body }) => body.AlertItemNums.sort())).toEqual([
    [2186, 2187, 2198, 2201],
  ]);
  screen.getByRole("radio", { name: "All 2" });
});

test("one half couldn't be read: the other is there, and that is said", async () => {
  openAt("/alerts", {
    has,
    instead: ({ name }) => {
      if (name === "GET /workflow/alerts") throw refuse(403, "forbidden", "Not permitted");
    },
  });
  await rowOf("Pending Online Payments");
  await screen.findByText(/The workflow's alerts couldn't be read/);
});

test("what a colleague raises or settles shows by itself", async () => {
  const { alerts, hear } = openAt("/alerts", { has });
  await rowOf("Stock is low");
  const stock = alerts.alerts.find(({ AlertNum }) => AlertNum === 5);
  if (stock) stock.State = "Resolved";
  hear("workflow.alert.cleared", { Key: 5 });
  await waitFor(() => expect(screen.queryByText("Stock is low")).toBeNull());
});

const two = [
  { ClinicNum: 1, Abbr: "North", Description: "North", ItemOrder: 0, IsHidden: false },
  { ClinicNum: 2, Abbr: "South", Description: "South", ItemOrder: 1, IsHidden: false },
];

test("with clinics one chooses whose alerts; somebody who is limited to one begins with it", async () => {
  const prefs = { EasyNoClinics: "0" };
  const { asked } = openAt("/alerts", { has, prefs, clinics: two });
  const choice = await screen.findByLabelText("Clinic");
  const last = () => asked.filter(({ name }) => name === "GET /alertitems/Mine").at(-1)?.query;
  await waitFor(() => expect(last()).toEqual({}));
  fireEvent.change(choice, { target: { value: "2" } });
  await waitFor(() => expect(last()).toEqual({ ClinicNum: "2" }));
  const limited = openAt("/alerts", { has, prefs, clinics: two, limits: { IsRestricted: true, ClinicNums: [2] } });
  expect(await screen.findByLabelText("Clinic")).toBeTruthy();
  expect(screen.queryByRole("option", { name: "No clinic" })).toBeNull();
  await waitFor(() =>
    expect(limited.asked.filter(({ name }) => name === "GET /alertitems/Mine").at(-1)?.query).toEqual({
      ClinicNum: "2",
    }),
  );
});
