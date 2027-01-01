// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server does for its records: Database Maintenance and Backup.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lost, open, Refusal } from "../testing";

giveSizes();

const has = ["Setup", "Backup", "SecurityAdmin"];
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const row = async (words: string) => {
  const grid = await screen.findByRole("grid");
  const found = within(grid)
    .getAllByRole("row")
    .find((one) => one.textContent?.startsWith(words));
  if (!found) throw new Error(`No row ${words}`);
  return found;
};
/** The list draws what is near alone: scrolls down until the check is there. */
const far = async (words: string) => {
  const grid = await screen.findByRole("grid");
  for (let top = 0; top < 9000; top += 400) {
    grid.scrollTop = top;
    fireEvent.scroll(grid);
    if (within(grid).queryByText(words)) return;
  }
};
const mark = async (words: string) => fireEvent.pointerDown(await row(words), { pointerType: "mouse", button: 0 });
const posts = (asked: readonly { name: string }[]) => asked.filter(({ name }) => name.endsWith("/MaintenanceCheck"));

test("one check is run alone, says what it found, and a fix looks for a backup first", async () => {
  const { asked, of } = open("/tools/maintenance", { has });
  await mark("AppointmentsNoDateOrProcs");
  await screen.findByText(/1 marked/);
  press("Check");
  await screen.findByText("AppointmentsNoDateOrProcs: 2 found");
  expect(posts(asked)).toMatchObject([{ body: { Check: "AppointmentsNoDateOrProcs", Mode: "Check" } }]);
  await expectNoAxeFaults();
  press("Fix");
  const question = within(await screen.findByRole("dialog"));
  expect(
    question.getByText(/^The last Check found something in 1 of 1: .*Last good backup: 12\/31\/2026 3:00 AM/),
  ).toBeTruthy();
  fireEvent.click(question.getByRole("button", { name: "Fix" }));
  await screen.findByText("AppointmentsNoDateOrProcs: 2 fixed");
  expect(posts(asked)).toHaveLength(2);
  // It was recent enough, so there is nothing to enter.
  expect(of("POST /backups/StepsWithout")).toHaveLength(0);
});

test("all are run in turn until an answer is lost; then it stops and says so", async () => {
  const { asked } = open("/tools/maintenance", {
    has,
    instead: ({ name, body }) =>
      name === "POST /appointments/MaintenanceCheck" && body.Check !== "DatesNoZeros" ? lost() : undefined,
  });
  await screen.findByRole("grid");
  press("Check");
  await screen.findByText(/was lost, and nothing is run again by itself/);
  const count = posts(asked).length;
  await new Promise((done) => setTimeout(done, 50));
  expect(posts(asked)).toHaveLength(count);
});

test("for one patient only the checks that can, and hidden ones stay away until asked for", async () => {
  const { asked } = open("/tools/maintenance?patient=912", { has });
  await mark("ClaimDeleteWithNoClaimProcs");
  press("Check");
  await screen.findByText("ClaimDeleteWithNoClaimProcs: 1 found");
  expect(posts(asked)).toMatchObject([{ body: { PatNum: 912 } }]);
  open("/tools/maintenance", { has });
  await row("AppointmentsNoDateOrProcs");
  expect(screen.queryByText("AppointmentsNoPattern")).toBeNull();
  fireEvent.click(screen.getByLabelText("Show hidden"));
  await screen.findByText("AppointmentsNoPattern");
  open("/tools/maintenance?view=old", { has });
  await row("PerioMeasureDuplicateMissingTeeth");
});

test("a tool first says how much there is to do", async () => {
  const { of } = open("/tools/maintenance?view=tools", { has });
  await screen.findByRole("button", { name: "Run Etrans" });
  await expectNoAxeFaults();
  press("Run Etrans");
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByText(/1,200 electronic transactions from before 12\/31\/2025/)).toBeTruthy();
  fireEvent.click(question.getByRole("button", { name: "Run" }));
  await screen.findByText(/Etrans: The message texts of more than a year ago are removed/);
  expect(of("POST /databasemaintenances/OldTransactionTexts").map(({ body }) => body)).toEqual([
    { Mode: "Check" },
    { Mode: "Fix", NumberExpected: 1200 },
  ]);
  press("Run Remove Nulls");
  await screen.findByText("Remove Nulls: No text is missing.");
  press("Run Active TP's");
  await answer("Run");
  await screen.findByText("Active TP's: CreateMissingActiveTPs: 3 fixed");
  // The server takes these with Fix only.
  for (const [name, area] of [
    ["Patient Missing", "patients"],
    ["Ortho Duplicates", "chartmodules"],
  ]) {
    press(`Run ${name}`);
    await answer("Run");
    await waitFor(() => expect(of(`POST /${area}/MaintenanceCheck`).map(({ body }) => body.Mode)).toEqual(["Fix"]));
    await screen.findByText(`${name}: Done.`);
  }
  fireEvent.click(screen.getByText("Runs"));
  await row("12/31/2026 5:00 PMFran DummyCreateMissingActiveTPsFix3 fixed");
});

test("Backup: how it went, and asking for one", async () => {
  const { of } = open("/tools/backup", { has });
  await screen.findByText("The backups are as they should be.");
  expect(screen.getByText("every 24 hours (Nightly)")).toBeTruthy();
  expect(screen.getByText("the practice's records, the practice's files")).toBeTruthy();
  await expectNoAxeFaults();
  press("Back Up Now");
  await screen.findByText(/A backup was asked for/);
  expect(of("POST /backups/Start")).toHaveLength(1);
});

test("old data goes up to the end of the day, in as many turns as the server needs", async () => {
  let turns = 0;
  const { of } = open("/tools/backup", {
    has,
    prefs: { ArchiveDate: "2023-12-31" },
    instead: ({ name }) => {
      if (name !== "POST /securitylogs/DeleteOld") return undefined;
      turns += 1;
      return { DeletedCount: 500, IsDone: turns === 2 };
    },
  });
  fireEvent.click(await screen.findByLabelText("Audit Trail"));
  fireEvent.click(screen.getByLabelText("E-mails"));
  press("Remove Old Data");
  await answer("Remove");
  await screen.findByText("1,000 entries of the Audit Trail removed. 40 e-mails removed.");
  expect(of("POST /securitylogs/DeleteOld").map(({ body }) => body)).toEqual([
    { DateTo: "2023-12-31" },
    { DateTo: "2023-12-31" },
  ]);
  const keys = of("POST /securitylogs/DeleteOld").map(({ headers }) => headers.get("Idempotency-Key"));
  expect(new Set(keys).size).toBe(2);
  expect(of("POST /emailmessages/DeleteBefore")[0]?.body).toEqual({ DateTime: "2023-12-31T23:59:59-08:00" });
  expect(of("POST /taskhists/DeleteBefore")).toHaveLength(0);
});

test("where the Audit Trail's entries can't be removed, it says what stays too", async () => {
  const { of } = open("/tools/backup", {
    has,
    instead: ({ name }) => {
      if (name === "POST /securitylogs/DeleteOld") throw new Refusal(503, "not_set_up", "The server is not set up");
      return undefined;
    },
  });
  fireEvent.click(await screen.findByLabelText("Audit Trail"));
  fireEvent.click(screen.getByLabelText("E-mails"));
  fireEvent.click(screen.getByLabelText("History of tasks"));
  press("Remove Old Data");
  within(await screen.findByRole("dialog")).getByText(
    /Of the e-mails and the history of tasks, what has no date goes too\./,
  );
  await answer("Remove");
  await screen.findByText(/^The server is not set up\..*Not removed yet: the e-mails, the history of tasks\.$/);
  expect(of("POST /emailmessages/DeleteBefore")).toHaveLength(0);
});

test("Clean Attachments counts the attachments, and the server's lines are of their files", async () => {
  const Log = "Email Attaches successfully deleted: 0";
  open("/tools/maintenance?view=tools", {
    has,
    instead: ({ name }) => (name === "POST /emailmessages/Maintenance" ? { Count: 1, Log } : undefined),
  });
  await screen.findByRole("button", { name: "Run Clean Attachments" });
  press("Run Clean Attachments");
  await answer("Run");
  await screen.findByText(`Clean Attachments: 1 attachment removed. Of their files the server says: ${Log}`);
});

test("without Security Admin the Audit Trail's entries stay; without Backup nothing is asked", async () => {
  open("/tools/backup", { has: ["Backup"] });
  const box = await screen.findByLabelText<HTMLInputElement>(/Audit Trail \(needs the permission/);
  expect(box.disabled).toBe(true);
  const { asked } = open("/tools/backup", { has: ["Setup"] });
  await screen.findByRole("heading", { name: "You may not do this" });
  expect(asked.filter(({ name }) => /backups|DeleteOld/.test(name))).toEqual([]);
});

test("a check whose break down is another area's is checked where it is fixed", async () => {
  const { of } = open("/tools/maintenance", { has });
  const modes = (area: string) => of(`POST /${area}/MaintenanceCheck`).map(({ body }) => body.Mode);
  await mark("ClaimPaymentCheckAmt");
  press("Check");
  await waitFor(() => expect(modes("claims")).toEqual(["Check"]));
  await waitFor(() => expect(screen.getByRole("button", { name: "Check" }).getAttribute("aria-busy")).not.toBe("true"));
  expect(modes("patients")).toEqual([]);
  fireEvent.doubleClick(await row("ClaimPaymentCheckAmt"));
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByText(/marks the payments/)).toBeTruthy();
  fireEvent.click(question.getByRole("button", { name: "Break Down" }));
  await waitFor(() => expect(modes("patients")).toEqual(["Breakdown"]));
  expect(modes("claims")).toEqual(["Check"]);
});

test("what was found for one patient isn't shown for another", async () => {
  open("/tools/maintenance?patient=912", { has });
  await mark("ClaimDeleteWithNoClaimProcs");
  press("Check");
  const found = /^ClaimDeleteWithNoClaimProcs: \d+ found/;
  await screen.findByText(found);
  press("All patients");
  await waitFor(() => expect(screen.queryByText(found)).toBeNull());
  press("Fix");
  within(await screen.findByRole("dialog")).getByText(/isn't known, as not all of it was checked just before/);
});

test("before a fix it says what nobody would expect of it", async () => {
  open("/tools/maintenance", { has });
  await screen.findByRole("grid");
  press("Fix");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(
    /isn't known, as not all of it was checked just before.*A payment without splits is deleted.*becomes tooth 1/,
  );
  fireEvent.click(question.getByRole("button", { name: "Cancel" }));
  await mark("AppointmentsNoDateOrProcs");
  press("Fix");
  const other = within(await screen.findByRole("dialog"));
  expect(other.queryByText(/A payment without splits|tooth 1/)).toBeNull();
});

test("Notes White Space says that words can be joined", async () => {
  open("/tools/maintenance?view=tools", {
    has,
    instead: ({ name }) => (name.endsWith("/NotesWhiteSpace") ? { NumberFound: 4, Columns: [] } : undefined),
  });
  await screen.findByRole("button", { name: "Run Notes White Space" });
  press("Run Notes White Space");
  within(await screen.findByRole("dialog")).getByText(/^4 runs of white space .* the two are joined without a space\./);
});

test("a check that has an explanation shows it, and one that only a patient's run knows isn't in the list", async () => {
  open("/tools/maintenance", { has });
  const grid = within(await screen.findByRole("grid"));
  expect(grid.queryByText("ProcedurelogDeletedWithAttachedIncome")).toBeNull();
  fireEvent.contextMenu(await row("ClaimPaymentCheckAmt"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Explain" }));
  expect(await screen.findByText(/do not match the amounts of the claims/)).toBeTruthy();
});

test("what the checks said comes on paper, of the marked ones alone", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  const { of } = open("/tools/maintenance", { has });
  await mark("AppointmentsNoDateOrProcs");
  press("Check");
  await screen.findByText("AppointmentsNoDateOrProcs: 2 found");
  press("Print");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(of("POST /audit/trail/Printing")[0]?.body).toEqual({ Kind: "DatabaseMaintenance", Action: "Previewed" });
  const cells = [...document.querySelectorAll("[data-paper] tbody td")].map((one) => one.textContent);
  expect(cells).toEqual(["AppointmentsNoDateOrProcs", "AppointmentsNoDateOrProcs: 2 found"]);
  vi.unstubAllGlobals();
});

test("the tools that write more than a check look first, and say what to look after", async () => {
  const { of } = open("/tools/maintenance?view=tools", { has });
  const run = async (name: string, yes = "Run") => {
    press(`Run ${name}`);
    const question = await screen.findByRole("dialog");
    const text = question.textContent;
    fireEvent.click(within(question).getByRole("button", { name: yes }));
    return text;
  };
  await screen.findByRole("button", { name: "Run Ins Pay Fix" });
  expect(await run("Ins Pay Fix")).toMatch(/1 claim with 80\.50 of insurance payments on no check/);
  await screen.findByText(/Insurance checks created: 0\. Cannot make future-dated .*: Dummy, Fran, 12\/01\/2026/);
  await run("Appt Procs");
  await screen.findByText("Appt Procs: Appointments changed: 31.");
  expect(of("POST /appointments/RefreshDescriptions")[0]?.body).toEqual({ DateStart: "2026-06-30" });
  await run("Pay Plan Payments");
  await screen.findByText(/verify these accounts.*patient #912, 25\.00 on 11\/25\/2026/);
  await run("Insurance Plan Type PPO Percentage");
  await screen.findByText("Insurance Plan Type PPO Percentage: Plans changed: 7.");
  expect(of("POST /insplans/SetAll")[0]?.body).toEqual({ PlanType: "p" });
});

test("Conversion Payment Dates marks what it suggests, and dates what is marked", async () => {
  const { of } = open("/tools/maintenance?view=tools", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Run Conversion Payment Dates" }));
  const panel = within(await screen.findByRole("complementary", { name: "Conversion Payment Dates" }));
  fireEvent.change(panel.getByLabelText("Conversion date"), { target: { value: "11/30/2026" } });
  fireEvent.click(panel.getByRole("button", { name: "Find" }));
  await panel.findByText(/after 11\/30\/2026: 2\. Suggested: 1\./);
  await expectNoAxeFaults();
  fireEvent.click(panel.getByRole("button", { name: "Change Dates" }));
  await answer("Change Dates");
  await panel.findByText(/1 income transfer dated on 11\/30\/2026/);
  expect(of("POST /payments/MoveToConversionDate").map(({ body }) => body)).toEqual([
    { DateConversion: "2026-11-30", PayNums: [301] },
  ]);
  await panel.findByText(/after 11\/30\/2026: 1\. Suggested: 0\./);
});

test("Repeat Charge says whose charges change before it asks", async () => {
  const { of } = open("/tools/maintenance?view=tools", { has: [...has, "RepeatChargeTool"] });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(await screen.findByRole("button", { name: "Run Repeat Charge" }));
  const panel = within(await screen.findByRole("complementary", { name: "Multi Repeat Charge Edit" }));
  const type = (label: string, value: string) => fireEvent.change(panel.getByLabelText(label), { target: { value } });
  type("Procedure Code", "EX001");
  type("Current Charge Amount", "20");
  type("New Charge Amount", "22");
  await expectNoAxeFaults();
  fireEvent.click(panel.getByRole("button", { name: "Run" }));
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByText(/20\.00 becomes 22\.00\. Patients: Dummy, Fran\./)).toBeTruthy();
  expect(of("POST /repeatcharges/ChangeAmounts").map(({ body }) => body.PreviewOnly)).toEqual([true]);
  fireEvent.click(question.getByRole("button", { name: "Change" }));
  await panel.findByText(/1 repeat charge updated/);
  expect(of("POST /repeatcharges/ChangeAmounts")[1]?.body).toEqual({
    ProcCode: "EX001",
    ChargeAmt: 20,
    NewChargeAmt: 22,
    SuperFamilyHead: null,
    DateStartFrom: null,
    Which: "Enabled",
  });
  expect(click).toHaveBeenCalled();
  click.mockRestore();
});

test("zero dates are looked for in the tables of every area, one after the other, and the results add up", async () => {
  const addresses = [
    "POST /accounts/MaintenanceCheck",
    "POST /appointments/MaintenanceCheck",
    "POST /claims/MaintenanceCheck",
    "POST /chartmodules/MaintenanceCheck",
    "POST /emailmessages/Maintenance",
    "POST /documents/MaintenanceCheck",
    "POST /insplans/MaintenanceCheck",
    "POST /payments/MaintenanceCheck",
    "POST /patients/MaintenanceCheck",
    "POST /procedurelogs/MaintenanceCheck",
    "POST /userods/MaintenanceCheck",
    "POST /definitions/MaintenanceCheck",
    "POST /supplies/MaintenanceCheck",
    "POST /tasks/MaintenanceCheck",
    "POST /clockevents/MaintenanceCheck",
    "POST /treatplans/MaintenanceCheck",
  ];
  const { asked } = open("/tools/maintenance", {
    has,
    instead: ({ name }) => {
      const at = addresses.indexOf(name);
      if (at < 0) return undefined;
      // Two areas have some; the others have nothing to say.
      const count = { 3: 2, 12: 5 }[at] ?? 0;
      return {
        NumberFound: count,
        Count: count,
        Log: count ? `Area ${at}: ${count} zero dates\n` : "",
        References: [],
      };
    },
  });
  const sent = () => asked.filter(({ name }) => addresses.includes(name));
  await far("DatesNoZeros");
  await mark("DatesNoZeros");
  press("Check");
  await screen.findByText(/Area 3: 2 zero dates\s+Area 12: 5 zero dates/);
  expect(sent().map(({ name }) => name)).toEqual(addresses);
  for (const { name, body } of sent())
    expect(body).toEqual({ [name.includes("email") ? "Name" : "Check"]: "DatesNoZeros", Mode: "Check" });
  press("Fix");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/^The last Check found something in 1 of 1/);
  fireEvent.click(question.getByRole("button", { name: "Fix" }));
  await waitFor(() => expect(sent()).toHaveLength(32));
  expect(new Set(sent().map(({ body }) => body.Mode))).toEqual(new Set(["Check", "Fix"]));
  expect(
    sent()
      .slice(16)
      .every(({ body }) => body.Mode === "Fix"),
  ).toBe(true);
});

test("an area that says no ends the check there, and those after it aren't asked", async () => {
  const { of } = open("/tools/maintenance", {
    has,
    instead: ({ name }) => {
      if (name === "POST /claims/MaintenanceCheck") throw new Refusal(409, "maintenance_running", "It runs already");
      return undefined;
    },
  });
  await far("DatesNoZeros");
  await mark("DatesNoZeros");
  press("Fix");
  await answer("Fix");
  await screen.findByText(/^It stopped at DatesNoZeros\./);
  expect(of("POST /appointments/MaintenanceCheck")).toHaveLength(1);
  expect(of("POST /chartmodules/MaintenanceCheck")).toEqual([]);
  within(await row("DatesNoZeros")).getByText(/^ERROR: /);
});

test("the checks of automation and of the two about recalls go to addresses of their own", async () => {
  const { of } = open("/tools/maintenance", {
    has,
    instead: ({ name, body }) => {
      const isFix = body?.Mode === "Fix";
      if (name === "POST /recalltypes/RepairMissing") return { RecallsFound: 4, RecallTypesAdded: isFix ? 1 : 0 };
      if (name === "POST /recalltypes/RepairTriggers") return { TriggersFound: 3, TriggersDeleted: isFix ? 3 : 0 };
      if (name === "POST /programs/MaintenanceCheck") return { NumberFound: 0, Log: "" };
      return undefined;
    },
  });
  const check = async (name: string, button: string, said: string) => {
    await far(name);
    await mark(name);
    press(button);
    if (button === "Fix") await answer("Fix");
    await waitFor(async () => within(await row(name)).getByText(said));
  };
  await check("AutoCodeItemsWithNoAutoCode", "Check", "Done. No maintenance needed.");
  expect(of("POST /programs/MaintenanceCheck").map(({ body }) => body)).toEqual([
    { Check: "AutoCodeItemsWithNoAutoCode", Mode: "Check" },
  ]);
  await check("RecallsWithInvalidRecallType", "Check", "Recalls without a recall type: 4.");
  await check(
    "RecallsWithInvalidRecallType",
    "Fix",
    "Recalls without a recall type: 4. Temporary recall types added: 1. Give them their names.",
  );
  await check("RecallTriggerDeleteBadCodeNum", "Check", "Recall triggers without a procedure code: 3.");
  await check("RecallTriggerDeleteBadCodeNum", "Fix", "Recall triggers without a procedure code: 3. Deleted: 3.");
  for (const address of ["POST /recalltypes/RepairMissing", "POST /recalltypes/RepairTriggers"])
    expect(of(address).map(({ body }) => body)).toEqual([{ Mode: "Check" }, { Mode: "Fix" }]);
});

test("the tools that clean texts and estimates count first, and fix what they counted", async () => {
  const columnOf = (Column: string, CountRows: number, CountRowsSigned: number, CountRowsFixed: number) => ({
    ...{ Column, CountRows, CountRowsSigned, CountRowsFixed },
    ...{ CountChars: CountRows, CountRowsChanged: 0 },
  });
  const { of } = open("/tools/maintenance?view=tools", {
    has,
    instead: ({ name, body }) => {
      const isFix = body?.Mode === "Fix";
      if (name === "POST /databasemaintenances/InvalidCharacters")
        return {
          Mode: body.Mode,
          Columns: [
            columnOf("patient.LName", 2, 0, isFix ? 2 : 0),
            columnOf("procnote.Note", 5, 1, isFix ? 4 : 0),
            ...(isFix ? [] : [columnOf("commlog.Note", 0, 0, 0)]),
          ],
          Previews: [],
          Log: "",
        };
      if (name === "POST /databasemaintenances/NotesWhiteSpace")
        return { Mode: body.Mode, NumberFound: 4, Columns: [], Log: "" };
      if (name === "POST /databasemaintenances/DroppedPlanEstimates")
        return { Mode: body.Mode, NumberFound: 6, Procedures: 9, StillToCompute: isFix ? 2 : 0, Log: "" };
      return undefined;
    },
  });
  const run = async (name: string, question: RegExp, done: string) => {
    fireEvent.click(await screen.findByRole("button", { name: `Run ${name}` }));
    within(await screen.findByRole("dialog")).getByText(question);
    await answer("Run");
    await screen.findByText(`${name}: ${done}`);
  };
  const bodies = (address: string) => of(`POST /databasemaintenances/${address}`).map(({ body }) => body);

  await run(
    "Invalid Characters (GDI+)",
    /^Found in patient\.LName: 2 rows; procnote\.Note: 5 rows, 1 of them signed\./,
    "6 rows fixed.",
  );
  const [scan, fix] = bodies("InvalidCharacters");
  expect(scan.Mode).toBe("Scan");
  expect(scan.Columns).toHaveLength(19);
  // Only where something was found.
  expect(fix).toEqual({ Columns: ["patient.LName", "procnote.Note"], Mode: "Fix" });

  await run("Notes White Space", /^4 runs of white space found/, "4 runs trimmed.");
  const [look, trim] = bodies("NotesWhiteSpace");
  expect(look).toEqual({ Columns: expect.arrayContaining(["commlog.Note", "insplan.PlanNote"]), Mode: "Check" });
  expect(trim).toEqual({ Columns: look.Columns, Mode: "Fix" });

  await run(
    "Recalc Estimates",
    /^6 patients with 9 procedures that have such an estimate\./,
    "The server calculates the estimates now. Patients still to come: 2.",
  );
  expect(bodies("DroppedPlanEstimates")).toEqual([{ Mode: "Check" }, { Mode: "Fix", NumberExpected: 6 }]);
});
