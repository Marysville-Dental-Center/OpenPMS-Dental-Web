// SPDX-License-Identifier: AGPL-3.0-or-later
// The Audit Trail for the practice and for one patient, one entry of it, and the trail of one record.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lost, open, Refusal } from "../testing";

giveSizes();

const has = ["AuditTrail", "ViewAppointmentAuditTrail"];
const list = () => screen.findByRole("grid", { name: "Audit Trail" });
const rows = async () =>
  within(await list())
    .getAllByRole("row")
    .slice(1);
const rowWith = async (words: RegExp) => {
  const found = (await rows()).find((one) => words.test(one.textContent ?? ""));
  if (!found) throw new Error(`No row with ${words}`);
  return found;
};
const trail = "GET /audit/trail";
/** So many lines after that one, and always more. */
const many = (count: number, after: number) => ({
  Items: Array.from({ length: count }, (_, at) => ({
    SecurityLogNum: after + at + 1,
    LogDateTime: "2026-12-31T08:00:00-08:00",
    PermType: "Setup",
    LogText: `Line ${after + at + 1}`,
    UserNum: null,
    UserName: null,
    PatNum: null,
    PatientName: null,
    CompName: "",
    FKey: 0,
    LogSource: "None",
    DateTPrevious: null,
    DateService: null,
  })),
  Next: String(after + count),
});
/** A date that stands: typed, and then left. */
const type = (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};
const choose = (field: string, choice: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: field }));
  fireEvent.click(within(screen.getByRole("listbox", { name: field })).getByRole("option", { name: choice }));
};

test("it opens with the newest of the last ten days, as many as the practice wants", async () => {
  const { of } = open("/audit", { has });
  const first = (await rows())[0]?.textContent;
  expect(first).toMatch(/12\/31\/2026.*4:42 PM.*Demo, Ines #912.*Fran Dummy.*Appointment Edit.*Confirmed to Arrived/);
  expect(of(trail).map(({ query }) => query)).toEqual([{ DateFrom: "2026-12-21", DateTo: "2026-12-31", Limit: "50" }]);
  expect(screen.getByText(/The newest 50 entries\. There are older ones/)).toBeTruthy();
  // Who isn't there any more has a number, and a view its own word.
  expect((await rowWith(/has logged on/)).textContent).toContain("Unknown (77)");
  expect((await rowWith(/Demo, Leo/)).textContent).toContain("Chart Module Viewed");
  await expectNoAxeFaults();
});

test("a filter goes into the address as numbers and names of permissions, and Back takes it away", async () => {
  const { of } = open("/audit", { has });
  await list();
  choose("Permission", "Payment Create");
  await waitFor(() => expect(of(trail)).toHaveLength(2));
  choose("User", "None");
  await waitFor(() => expect(of(trail).at(-1)?.query).toMatchObject({ PermType: "PaymentCreate", UserNum: "0" }));
  expect(window.location.search).toBe("?permission=PaymentCreate&user=0");
  await waitFor(async () => expect((await rows())[0]?.textContent).toContain("Recurring charge"));
  history.back();
  await waitFor(() => expect(window.location.search).toBe("?permission=PaymentCreate"));
  expect(screen.getByRole("combobox", { name: "User" }).textContent).toBe("All");
});

test("days: what is typed counts when it stands, an empty one is asked for, and the wrong order reads nothing", async () => {
  const { of } = open("/audit", { has });
  await list();
  type("From Date", "12/30/2026");
  await waitFor(() => expect(of(trail).at(-1)?.query).toMatchObject({ DateFrom: "2026-12-30" }));
  type("From Date", "");
  await screen.findByText("Enter a date.");
  type("To Date", "12/01/2026");
  await screen.findByText("This is before the From Date.");
  expect(of(trail)).toHaveLength(2);
  expect(screen.queryByRole("grid")).toBeNull();
  type("To Date", "12/31/2026");
  await list();
  type("Previous From Date", "11/01/2026");
  await waitFor(() => expect(of(trail).at(-1)?.query).toMatchObject({ DatePreviousFrom: "2026-11-01" }));
  expect((await rowWith(/Subscriber ID/)).textContent).toContain("Test, Gina");
});

test("how many: more than one answer holds are read one after the other", async () => {
  const { of } = open("/audit", {
    has,
    instead: ({ name, query }) => (name === trail ? many(Number(query.Limit), Number(query.After ?? 0)) : undefined),
  });
  await list();
  const field = screen.getByLabelText("Limit Rows");
  fireEvent.change(field, { target: { value: "0" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText("Enter a number from 1 to 99,999.");
  fireEvent.change(field, { target: { value: "2100" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText(/The newest 2,100 entries/);
  expect(
    of(trail)
      .slice(1)
      .map(({ query }) => [query.After, query.Limit]),
  ).toEqual([
    [undefined, "1000"],
    ["1000", "1000"],
    ["2000", "100"],
  ]);
});

test("one patient, one entry of theirs with all it says, and the trail of its appointment", async () => {
  const { of } = open("/audit?patient=912", { has });
  await list();
  expect(of(trail)[0]?.query).toMatchObject({ PatNum: "912" });
  // No name in the address nor in the title of the window, which browsers keep.
  expect(`${document.title} ${window.location.href}`).not.toContain("Ines");
  const row = await rowWith(/Confirmed to Arrived/);
  fireEvent.doubleClick(row.querySelector('[role="gridcell"]') ?? row);
  const entry = within(await screen.findByRole("complementary", { name: "Appointment Edit" }));
  expect(entry.getByRole("link", { name: "Demo, Ines #912" }).getAttribute("href")).toBe("/patients/912");
  expect(entry.getByText("12/31/2026 4:42 PM")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.contextMenu(row.querySelector('[role="gridcell"]') ?? row);
  fireEvent.click(await screen.findByRole("menuitem", { name: /Audit Trail of this appointment/ }));
  const record = within(await screen.findByRole("complementary", { name: "Audit Trail for Appointment" }));
  await record.findByRole("grid", { name: "Audit Trail" });
  expect(of("GET /audit/trail/Record")[0]?.query).toEqual({
    Kind: "Appointment",
    PatNum: "912",
    Key: "88123",
    Limit: "1000",
  });
  expect(record.getByText(/before the update to 12\.3/)).toBeTruthy();
  await expectNoAxeFaults();
});

test("who may not read it asks nothing and sees which permission is missing", async () => {
  const { of } = open("/audit", { has: ["Setup"] });
  await screen.findByRole("heading", { name: "You may not do this" });
  expect(screen.getByText(/permission/).textContent).toContain("Audit Trail");
  expect(of(trail)).toHaveLength(0);
});

test("when it can't be read, no entry of before stands there; Refresh reads anew", async () => {
  let isAway = false;
  const { of } = open("/audit", {
    has,
    instead: ({ name }) => {
      if (name === trail && isAway) throw new Refusal(409, "audit_unavailable", "The audit trail can't be written");
      return undefined;
    },
  });
  await list();
  isAway = true;
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByText("The audit trail can't be written");
  expect(screen.queryByRole("grid")).toBeNull();
  isAway = false;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await list();
  expect(of(trail)).toHaveLength(3);
});

test("the connection breaks between two answers: what is there stays, and says that it isn't all", async () => {
  open("/audit?rows=2000", {
    has,
    instead: ({ name, query }) => {
      if (name !== trail) return undefined;
      return query.After ? lost() : many(1000, 0);
    },
  });
  await screen.findByText(/Only the newest ones are here/);
  expect((await rows())[0]?.textContent).toContain("Line 1");
});

test("the entries come on paper once the audit trail has it", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  const { of } = open("/audit", { has });
  const found = await rows();
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
    { Kind: "AuditTrail", Action: "Previewed" },
  ]);
  const paper = document.querySelector("[data-paper]");
  expect(paper?.textContent).toMatch(/Audit Trail\d\d\/\d\d\/2026 to/);
  expect(paper?.querySelectorAll("tbody tr").length).toBeGreaterThanOrEqual(found.length);
  vi.unstubAllGlobals();
});
