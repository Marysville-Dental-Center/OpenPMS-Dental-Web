// SPDX-License-Identifier: AGPL-3.0-or-later
// The first page of the Tools, and the small jobs on the whole practice.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lost, open, Refusal } from "../testing";

giveSizes();

const has = ["Setup", "SecurityAdmin", "InsPlanChangeSubsc", "PaymentCreate"];
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

const wholeOnly = ["/patients/ReformatPhoneNumbers", "WholeNumbersOnly"] as const;
const newOnes = ["/insplans/{PlanNum}/MoveSubscribers", "NewSubscriptions"] as const;

test("the first page has every entry of the old menu: here, somewhere else, or no longer needed", async () => {
  open("/tools", { has });
  const link = async (name: string) => (await screen.findByRole("link", { name })).getAttribute("href");
  expect(await link("Audit Trail")).toBe("/audit");
  expect(await link("Patients")).not.toBeNull();
  expect(await link("Procedure Lock Tool")).toBe("/tools/procedure-lock-tool");
  expect(screen.getByText(/Manage > Billing > Charges > Late Charges/)).toBeTruthy();
  const over = within(screen.getByRole("region", { name: "No longer needed" }));
  expect(over.getByText(/the browser zooms/)).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(screen.getByLabelText("Filter Tools"), { target: { value: "kiosk" } });
  expect(screen.getAllByRole("link", { name: /Kiosk/ })).toHaveLength(2);
  expect(screen.queryByRole("link", { name: "Procedure Lock Tool" })).toBeNull();
});

test("Telephone Numbers asks, runs once and counts", async () => {
  const { of } = open("/tools/telephone-numbers", { has, can: [wholeOnly] });
  await screen.findByText(/any other number stays as it is/);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Reformat" }).getAttribute("aria-disabled")).toBeNull(),
  );
  press("Reformat");
  await answer("Reformat");
  await screen.findByText(/reformatted: 12 patients, 1 emergency contact, 0 carriers/);
  expect(of("POST /patients/ReformatPhoneNumbers")).toHaveLength(1);
});

test("a tool that waits for a later server is closed until then, with the reason", async () => {
  const later = "This comes with a later version of the server.";
  const button = (name: string) => screen.getByRole("button", { name });
  for (const [address, name, one] of [
    ["/tools/telephone-numbers", "Reformat", wholeOnly],
    ["/tools/move-subscribers?from=802&into=801", "Move", newOnes],
  ] as const) {
    const { asked } = open(address, { has });
    const why = () => document.getElementById(button(name).getAttribute("aria-describedby") ?? "")?.textContent;
    await waitFor(() => expect(why()).toContain(later));
    press(name);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(asked.some(({ name: sent }) => sent.startsWith("POST"))).toBe(false);
    open(address, { has, can: [one] });
    await waitFor(() => expect(button(name).getAttribute("aria-disabled")).toBeNull());
  }
});

test("Close Payment Plans goes on until the server has looked at all, and says where it stopped", async () => {
  const { of } = open("/tools/close-payment-plans", { has });
  fireEvent.click(await screen.findByLabelText("Include Insurance Payment Plans"));
  press("Close the plans");
  within(await screen.findByRole("dialog")).getByText(/How many there are can't be told before/);
  await answer("Close the plans");
  await screen.findByText("Success. 3 plans closed.");
  const body = { OlderPlans: false, InsurancePlans: true };
  expect(of("POST /payplans/ClosePaid").map((one) => one.body)).toEqual([
    { ...body, AfterPayPlanNum: 0 },
    { ...body, AfterPayPlanNum: 50 },
  ]);
  await expectNoAxeFaults();
  open("/tools/close-payment-plans", {
    has,
    instead: ({ name, body: sent }) => (name.endsWith("/ClosePaid") && sent.AfterPayPlanNum ? lost() : undefined),
  });
  await screen.findByRole("button", { name: "Close the plans" });
  press("Close the plans");
  await answer("Close the plans");
  await screen.findByText(/2 plans closed before it stopped\. The answer was lost/);
});

test("the lock: more than 7 days need another permission, and the order of the days counts", async () => {
  const { of } = open("/tools/procedure-lock-tool", {
    has: ["Setup"],
    instead: ({ name }) =>
      name === "GET /procedurelogs"
        ? {
            Items: [
              { ProcNum: 1, IsLocked: false },
              { ProcNum: 2, IsLocked: false },
              { ProcNum: 3, IsLocked: true },
            ],
            Next: null,
          }
        : undefined,
  });
  const from = await screen.findByLabelText("From");
  const set = (text: string) => {
    fireEvent.change(from, { target: { value: text } });
    fireEvent.blur(from);
  };
  const isOff = () => screen.getByRole("button", { name: "Lock" }).getAttribute("aria-disabled");
  expect(isOff()).toBeNull();
  set("12/01/2026");
  expect(isOff()).toBe("true");
  set("12/31/2026");
  await screen.findByText("This is before the first date.");
  set("12/28/2026");
  screen.getByText(/^Locks all completed procedures and all group notes .* \(EC and EO\) stays open\.$/);
  press("Lock");
  within(await screen.findByRole("dialog")).getByText(
    /but no EC or EO procedures\. Not locked yet on these days: 2 completed procedures, and their group notes\./,
  );
  expect(of("GET /procedurelogs")[0]?.query).toMatchObject({
    ProcStatuses: "C",
    ProcDateFrom: "2026-12-28",
    ProcDateTo: "2026-12-30",
  });
  await answer("Lock");
  await screen.findByText(
    "Locked now on these days: 23 procedures and group notes, with those that were locked before.",
  );
  expect(of("POST /procedurelogs/Lock")[0]?.body).toEqual({ DateFrom: "2026-12-28", DateTo: "2026-12-30" });
});

test("the status setter: a list on demand, a question, and who could not be changed by name", async () => {
  const { of } = open("/tools/patient-status-setter", { has });
  await screen.findByRole("button", { name: "Create List" });
  expect(of("GET /patients/ForStatus")).toHaveLength(0);
  fireEvent.click(screen.getByLabelText("Planned Procedures"));
  press("Create List");
  const list = await screen.findByRole("grid", { name: "Patients" });
  const before = within(list).getAllByRole("row").length;
  expect(of("GET /patients/ForStatus")[0]?.query).toMatchObject({
    PatStatus: "Patient",
    Since: "2024-12-31",
    Without: "Completed,Appointments",
  });
  await expectNoAxeFaults();
  press("Select All");
  press("Change status");
  await answer("Change status");
  await screen.findByText(/changed from Patient to Inactive\. Not changed: .*another patient has the e-mail address\./);
  expect(of("POST /patients/SetStatuses")[0]?.body).toMatchObject({ StatusBefore: "Patient", PatStatus: "Inactive" });
  // Only the one who was refused is still in the list.
  await waitFor(() => expect(within(screen.getByRole("grid")).getAllByRole("row")).toHaveLength(2));
  expect(before).toBeGreaterThan(2);
});

test("Move Subscribers is followed to its end, by a number that stands in the address", async () => {
  const { of } = open("/tools/move-subscribers?from=802&into=801", { has, can: [newOnes] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Move" }).getAttribute("aria-disabled")).toBeNull());
  press("Move");
  await answer("Move");
  await screen.findByText("Count of Subscribers Moved: 4.");
  expect(window.location.search).toContain("run=88");
  expect(of("POST /insplans/802/MoveSubscribers").map(({ body }) => body)).toEqual([{ IntoPlanNum: 801 }]);
});

test("a hidden plan says that who was moved still stands on it", async () => {
  const at = (IsHidden: boolean) =>
    open("/tools/move-subscribers?from=802", {
      has,
      instead: ({ name }) =>
        name === "GET /insplans/Shown"
          ? {
              Items: [
                {
                  PlanNum: 802,
                  CarrierName: "Sample Insurance",
                  GroupNum: "",
                  EmpName: "",
                  GroupName: "",
                  SubscriberCount: 12,
                  IsHidden,
                },
              ],
              Count: 1,
              Next: null,
              Covers: { PatNums: [] },
            }
          : undefined,
    });
  at(false);
  await screen.findByText("12 subscribers. It keeps its claims and is hidden at the end.");
  at(true);
  await screen.findByText(/^It is hidden\. 12 subscribers stand on it still: also those who were moved/);
});

test("a move that runs already is shown, and nothing new begins", async () => {
  const run = { RunNum: 70, State: "Done", Done: 9, Total: 9, SubscribersMoved: 9, Message: "" };
  open("/tools/move-subscribers?from=802&into=801", {
    has,
    can: [newOnes],
    instead: ({ name }) => {
      if (name === "GET /insplans/MoveRuns/70") return run;
      if (name.endsWith("/MoveSubscribers"))
        throw new Refusal(409, "already_running", "It runs already", { RunNum: 70 });
      return undefined;
    },
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Move" }).getAttribute("aria-disabled")).toBeNull());
  press("Move");
  await answer("Move");
  await screen.findByText("Count of Subscribers Moved: 9.");
});

test("the Family Balancer: deleting transfers says how many, looks for a backup first, and going on without one is entered", async () => {
  const { of } = open("/tools/family-balancer", {
    has,
    checksTransfers: true,
    instead: ({ name, body }) => {
      if (name.endsWith("/FamilyBalancer") && (body as { PreviewOnly?: boolean }).PreviewOnly)
        return { Families: 4, TransfersToDelete: 6, PaymentsKept: 1 };
      return name === "GET /backups/Status" ? { IsRecentEnough: false, LastGoodAt: null } : undefined;
    },
  });
  await waitFor(() =>
    expect(screen.getByLabelText<HTMLInputElement>(/Delete All Transfers, regardless of date/).disabled).toBe(false),
  );
  fireEvent.click(await screen.findByLabelText(/Delete All Transfers, regardless of date/));
  press("Start FIFO");
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByText(/No good backup is known\. It is not recent/)).toBeTruthy();
  const counts = /^6 income transfers of 4 families would be deleted now\. 1 payment that looks like one stays\./;
  expect(question.getByText(counts)).toBeTruthy();
  fireEvent.click(question.getByRole("button", { name: "Start FIFO" }));
  await screen.findByText("4 families, 2 payments.");
  expect(of("POST /backups/StepsWithout").map(({ body }) => body)).toEqual([{ Step: "FamilyBalancer" }]);
  const body = { DateIncomeTransfer: "2026-12-31", DateAsOf: "2026-12-31", DeleteTransfers: true };
  expect(of("POST /workflow/billingcharges/FamilyBalancer").map(({ body }) => body)).toEqual([
    { Tool: "IncomeTransferFifo", ...body, PreviewOnly: true },
    { Tool: "IncomeTransferFifo", ...body },
  ]);
  expect(screen.getByRole("region", { name: "Output" }).textContent).toContain("Guarantor 911: 2 transfers");
  await expectNoAxeFaults();
});

test("with a server that can't say how many transfers it would delete, none are deleted from here", async () => {
  open("/tools/family-balancer", { has, prefs: automation });
  await screen.findByText("Delete All Transfers comes with a later version of the server.");
  for (const box of screen.getAllByLabelText<HTMLInputElement>(/^Delete All Transfers/))
    expect(box.disabled).toBe(true);
  press("Configure Automation");
  expect((await screen.findByLabelText<HTMLInputElement>("Delete All Transfers")).disabled).toBe(true);
});

test("without the permission each job names it and asks nothing", async () => {
  const { of } = open("/tools/patient-status-setter", { has: [] });
  await screen.findByRole("heading", { name: "You may not do this" });
  expect(of("GET /patients/ForStatus")).toEqual([]);
});

test("the Family Balancer starts nothing while its date can't be read: empty would be every family", async () => {
  const { of } = open("/tools/family-balancer", { has });
  const since = await screen.findByLabelText("Changed Since Date");
  fireEvent.change(since, { target: { value: "13/45/2026" } });
  press("Start FIFO");
  const question = screen.queryByRole("dialog");
  if (question) fireEvent.click(within(question).getByRole("button", { name: "Start FIFO" }));
  await screen.findByText(/^Please fix data entry errors first\. Changed Since Date: /);
  expect(of("POST /workflow/billingcharges/FamilyBalancer")).toEqual([]);
});

const automation = {
  FamilyBalancerEnabled: "0",
  FamilyBalancerTimeRun: "0001-01-01 00:00:00",
  FamilyBalancerUseFIFO: "1",
  FamilyBalancerChangedSinceUseLastDayRun: "0",
  FamilyBalancerChangedSinceNumDays: "14",
  FamilyBalancerDeleteAllTransfers: "0",
};

test("Configure Automation: what was changed goes out at once, and deleting all transfers is asked about first", async () => {
  const { of } = open("/tools/family-balancer", {
    has,
    prefs: automation,
    checksTransfers: true,
    instead: ({ name }) =>
      name === "POST /preferences/Save" ? { Changed: [], ProgramSettingsChanged: [] } : undefined,
  });
  await screen.findByRole("button", { name: "Configure Automation" });
  press("Configure Automation");
  fireEvent.click(await screen.findByLabelText("Enabled"));
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Delete All Transfers").disabled).toBe(false));
  fireEvent.click(screen.getByLabelText("Delete All Transfers"));
  await expectNoAxeFaults();
  press("Save");
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByText(/^Each day at 12:00 AM this deletes all income transfers of /)).toBeTruthy();
  expect(of("POST /preferences/Save")).toEqual([]);
  fireEvent.click(question.getByRole("button", { name: "Save" }));
  await screen.findByText("The settings are saved.");
  expect(of("POST /preferences/Save").map(({ body }) => body)).toEqual([
    {
      Items: [
        { PrefName: "FamilyBalancerEnabled", ValueString: "1", ValueOld: "0" },
        { PrefName: "FamilyBalancerDeleteAllTransfers", ValueString: "1", ValueOld: "0" },
      ],
    },
  ]);
  expect(screen.queryByLabelText("Enabled")).toBeNull();
});

test("Configure Automation: a colleague's change is not overwritten, and what was typed stays", async () => {
  open("/tools/family-balancer", {
    has,
    prefs: automation,
    instead: ({ name }) => {
      if (name === "POST /preferences/Save") throw new Refusal(409, "changed_elsewhere", "Changed");
      return undefined;
    },
  });
  await screen.findByRole("button", { name: "Configure Automation" });
  press("Configure Automation");
  fireEvent.click(await screen.findByLabelText("Use Rigorous"));
  press("Save");
  await screen.findByText(/Someone else has changed these settings meanwhile, so nothing was saved/);
  expect((screen.getByLabelText("Use Rigorous") as HTMLInputElement).checked).toBe(true);
});

test("Configure Automation needs Setup as well, and isn't there for a single family", async () => {
  open("/tools/family-balancer", { has: ["SecurityAdmin"], prefs: automation });
  const button = await screen.findByRole("button", { name: "Configure Automation" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  open("/tools/family-balancer?patient=911", { has, prefs: automation });
  await screen.findByRole("button", { name: "Start FIFO" });
  expect(screen.queryByRole("button", { name: "Configure Automation" })).toBeNull();
});
