// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { open, serve } from "../testing";

giveSizes();
beforeEach(cleanup);

const click = (at: Element) => fireEvent.pointerDown(at, { pointerType: "mouse", button: 0 });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const choose = (name: string) => fireEvent.click(screen.getByRole("menuitemradio", { name }));
const inbox = () => screen.findByRole("grid", { name: "Needs attention" });
const names = (grid: HTMLElement) =>
  within(grid)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("[data-column=contact]")?.textContent);
const here = () => location.pathname + location.search;

test("who waits stands there with the time, and who is on a call now", async () => {
  serve();
  open("/crm");
  const grid = await inbox();
  expect(names(grid)).toEqual([
    "Nils Sample(503) 555-0183",
    "(503) 555-0158, Caller ID: EXAMPLE O",
    "Finn Specimen(503) 555-0147",
    "Ines Mockup(503) 555-0171",
    "Olga Placeholder(503) 555-0164",
    "(no caller ID)",
  ]);
  expect(within(grid).getByText("21 min")).toBeTruthy();
  expect(within(grid).getByText("Since 8:51 AM")).toBeTruthy();
  expect(within(grid).getByText("Answered by Lena")).toBeTruthy();
  expect(await screen.findByRole("region", { name: "On a call now" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Inbox 6" })).toBeTruthy();
  await expectNoAxeFaults();
});

test("Mark handled wants a note, and closes only what stood there", async () => {
  const { own, refuse, saves } = serve();
  open("/crm");
  await inbox();
  click(screen.getByText("Nils Sample"));
  press("Mark handled");
  const note = screen.getByLabelText("What was done, e.g. left VM");
  fireEvent.keyDown(note, { key: "Enter" });
  expect(await screen.findByText("Write what was done.")).toBeTruthy();
  expect(saves()).toEqual([]);
  // Something new came meanwhile: the note stays, and the next Done is for the row as it is then.
  const again = "POST /comm/inbox/83/Handle";
  own[again] = () => refuse(409, "changed_since_read", "Something new arrived");
  fireEvent.change(note, { target: { value: "Left VM" } });
  press("Done");
  expect(await screen.findByText(/Something new arrived/)).toBeTruthy();
  expect((screen.getByLabelText("What was done, e.g. left VM") as HTMLInputElement).value).toBe("Left VM");
  delete own[again];
  press("Done");
  expect(await screen.findByText("Nils Sample: done")).toBeTruthy();
  expect(saves().at(-1)).toMatchObject({ name: again, given: { InboxItemNums: [301], Note: "Left VM" } });
  await waitFor(() => expect(within(screen.getByRole("grid")).queryByText("Nils Sample")).toBeNull());
  // The next one is chosen, so that one can go on.
  expect(screen.getByRole("region", { name: /What can be done with \(503\) 555-0158/ })).toBeTruthy();
});

test("a status sorts somebody out of the inbox, and Not a fit wants a reason", async () => {
  const { saves } = serve();
  open("/crm");
  await inbox();
  click(screen.getByText("(no caller ID)"));
  const bar = screen.getByRole("region", { name: /What can be done with/ });
  fireEvent.click(within(bar).getByRole("button", { name: "New" }));
  // Nobody without a number can become a lead.
  expect(screen.queryByRole("menuitemradio", { name: /^Lead/ })).toBeNull();
  choose("Spam");
  expect(await screen.findByText("(no caller ID): Spam")).toBeTruthy();
  // The one before is chosen now, as it was the last in the list.
  press("Not a fit");
  press("Save");
  expect(await screen.findByText("Pick why they are not going ahead.")).toBeTruthy();
  await expectNoAxeFaults();
  const why = screen.getByLabelText("Why") as HTMLSelectElement;
  const option = [...why.options].find(({ text }) => text.endsWith("Too far away"));
  fireEvent.change(why, { target: { value: option?.value } });
  press("Save");
  expect(await screen.findByText("Olga Placeholder: Not going ahead")).toBeTruthy();
  expect(saves().map(({ name, given }) => [name, given])).toEqual([
    ["POST /comm/contacts/90/Classify", { Stage: "Spam" }],
    ["POST /comm/inbox/64/NotAFit", { LostReason: "TooFar" }],
  ]);
});

test("what was closed of late says how, and can be reopened", async () => {
  const { asked, saves } = serve();
  open("/crm?view=closed");
  await screen.findByRole("grid", { name: "Recently closed" });
  expect(asked.find(({ name }) => name === "GET /comm/inbox")?.given).toMatchObject({
    State: "Closed",
    ClosedDays: "4",
  });
  click(screen.getByText("Dana Trial"));
  press("Reopen");
  expect(await screen.findByText("Dana Trial: back in Needs attention")).toBeTruthy();
  expect(saves().map(({ name }) => name)).toEqual(["POST /comm/inbox/items/308/Reopen"]);
});

test("a name is searched in one status, then in all, and never stands in the address", async () => {
  const { asked } = serve();
  open("/crm?tab=Lead");
  await screen.findByRole("grid", { name: "Contacts" });
  const search = () => screen.getByLabelText("Search contacts");
  fireEvent.change(search(), { target: { value: "12" } });
  fireEvent.keyDown(search(), { key: "Enter" });
  expect(screen.getByText("Search a number with at least three digits.")).toBeTruthy();
  fireEvent.change(search(), { target: { value: "trial" } });
  fireEvent.keyDown(search(), { key: "Enter" });
  fireEvent.click(await screen.findByRole("button", { name: "Search all contacts" }));
  expect(await screen.findByText("Dana Trial")).toBeTruthy();
  expect(here()).toBe("/crm?tab=All");
  expect(asked.filter(({ name }) => name.endsWith("/Search")).at(-1)?.given).toMatchObject({
    Q: "trial",
    Sort: "Heard",
  });
  await expectNoAxeFaults();
});

test("a number that nobody has is added from the search", async () => {
  const { saves } = serve();
  open("/crm?tab=All");
  await screen.findByRole("grid", { name: "Contacts" });
  const search = screen.getByLabelText("Search contacts");
  fireEvent.change(search, { target: { value: "503 555 0199" } });
  fireEvent.keyDown(search, { key: "Enter" });
  fireEvent.click(await screen.findByRole("button", { name: "Add this number" }));
  await waitFor(() => expect(here()).toBe("/crm?contact=901"));
  expect(saves().at(-1)).toMatchObject({ name: "POST /comm/contacts", given: { Phone: "+15035550199" } });
});

test("Add a number says what is wrong with it", async () => {
  serve();
  open("/crm");
  await inbox();
  press("Add a number");
  const panel = await screen.findByRole("complementary", { name: "Add a number" });
  const add = () => fireEvent.click(within(panel).getByRole("button", { name: "Add and open" }));
  add();
  expect(within(panel).getByText("Enter the phone number.")).toBeTruthy();
  fireEvent.change(within(panel).getByLabelText(/Phone number/), { target: { value: "55" } });
  add();
  expect(await within(panel).findByText(/That is not a phone number/)).toBeTruthy();
  await expectNoAxeFaults();
});

test("calls, voicemail and the sync", async () => {
  const { asked } = serve();
  open("/crm?tab=calls&from=2026-12-30&to=2026-12-31");
  const calls = await screen.findByRole("grid", { name: "Calls" });
  expect(within(calls).getAllByText("Not answered")).toHaveLength(2);
  expect(asked.find(({ name }) => name === "GET /comm/calls")?.given).toMatchObject({
    From: "2026-12-30T00:00:00-08:00",
    To: "2027-01-01T00:00:00-08:00",
  });
  fireEvent.click(screen.getByRole("link", { name: "Voicemail" }));
  const voicemail = await screen.findByRole("grid", { name: "Voicemail" });
  expect(within(voicemail).getByText("No longer on the phone system")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("link", { name: "Sync" }));
  const sync = await screen.findByRole("grid", { name: "Sync" });
  expect(within(sync).getByText("4 failed in a row, last 9:07 AM: No answer in time.")).toBeTruthy();
  await expectNoAxeFaults();
});

test("without the permission the page says which one it is, and asks for nothing", async () => {
  const { asked } = serve([]);
  open("/crm");
  expect(await screen.findByText(/You need the permission/)).toBeTruthy();
  expect(asked.filter(({ name }) => name.includes("/comm/"))).toEqual([]);
});

test("nothing with a time is asked before the practice's zone is known", async () => {
  const { asked, own } = serve();
  let answer = () => {};
  own["GET /capabilities"] = () =>
    new Promise((done) => {
      answer = () => done({ TimeZone: "America/Los_Angeles" });
    });
  open("/crm?tab=calls&from=2026-12-30&to=2026-12-31");
  await screen.findByRole("heading", { level: 1, name: "CRM" });
  await new Promise((done) => setTimeout(done, 100));
  expect(asked.filter(({ name }) => name === "GET /comm/calls")).toEqual([]);
  answer();
  await screen.findByRole("grid", { name: "Calls" });
  expect(asked.filter(({ name }) => name === "GET /comm/calls").map(({ given }) => given.From)).toEqual([
    "2026-12-30T00:00:00-08:00",
  ]);
});
