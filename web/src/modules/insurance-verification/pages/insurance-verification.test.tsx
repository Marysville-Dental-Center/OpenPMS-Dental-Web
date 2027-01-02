// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists, one row beside them, and every save, against made-up verifications.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lost, open, Refusal } from "../testing";

giveSizes();
const page = "/appointments/insurance-verification";
const list = "GET /insverifies/Worklist";
const assign = "POST /insverifies/Assign";
const line = async (name: string) =>
  (await screen.findByText(name, { selector: "[role=gridcell] *, [role=gridcell]" })).closest(
    "[role=row]",
  ) as HTMLElement;
const pick = async (name: string, more = {}) =>
  fireEvent.pointerDown(await line(name), { pointerType: "mouse", button: 0, ...more });
const press = (name: string | RegExp, at: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const entry = async (name: string) => fireEvent.click(await screen.findByRole("menuitem", { name }));
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const beside = async (name: string) =>
  within(await screen.findByRole("complementary", { name: `Insurance of ${name}` }));
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const choose = (at: Awaited<ReturnType<typeof panel>>, field: string, option: string) => {
  fireEvent.click(at.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const names = () =>
  screen
    .getAllByRole("row")
    .map((row) => /Sample, \w+/.exec(row.textContent ?? "")?.[0])
    .filter(Boolean);

test("what has to be verified: who, when, what, how far", async () => {
  const { of } = open(page);
  const anna = await line("Sample, Anna");
  expect(anna.textContent).toContain("01/13/2027 8:00 AM");
  expect(anna.textContent).toContain("Both");
  expect((await line("Sample, Carla")).textContent).toContain("Plan");
  expect((await line("Sample, Dan")).textContent).toContain("Never");
  expect((await line("Sample, Ben")).textContent).toContain("Called, wait");
  expect(names()).toHaveLength(8);
  expect(of(list).map(({ query }) => query)).toEqual([{}]);
  expect(of("POST /insverifies/ClearExpired")).toHaveLength(1);
  // The server doesn't read from the payers here, so nobody asks.
  expect(of("GET /workflow/frequencychecks")).toHaveLength(0);
  await expectNoAxeFaults();
});

test("mine, past due and to assign are questions of their own", async () => {
  const { of } = open(page);
  await line("Sample, Anna");
  fireEvent.click(screen.getByRole("radio", { name: "Mine" }));
  await screen.findByRole("radio", { name: "Mine 2" });
  fireEvent.click(screen.getByRole("radio", { name: "Past due" }));
  await screen.findByRole("radio", { name: "Past due 2" });
  fireEvent.click(screen.getByRole("radio", { name: "To assign" }));
  await screen.findByRole("radio", { name: "To assign 4" });
  expect(of(list).map(({ query }) => query)).toEqual([{}, { UserNum: "1" }, { PastDue: "true" }, { UserNum: "0" }]);
  expect(window.location.search).toBe("?list=assign");
});

test("beside the list stands what one needs at the phone; what is masked is shown on request", async () => {
  const { of } = open(page, {
    has: ["InsPlanVerifyList", "InsuranceVerification", "PatientSSNView"],
    instead: ({ name }) =>
      name === "POST /patients/701/Show" || /ShowField|Show/.test(name) ? { SSN: "123121234" } : undefined,
  });
  await pick("Sample, Ben");
  const ben = await beside("Sample, Ben");
  for (const text of ["(503)555-0198", "SAMPLE-4411", "Example Works", "Asked about the waiting period."])
    expect(ben.getByText(text)).toBeTruthy();
  expect(ben.getByText("xxx-xx-1234")).toBeTruthy();
  // Without the permission for birth dates there is no way to ask for one.
  expect(ben.queryByRole("button", { name: /View birthdate/ })).toBeNull();
  await expectNoAxeFaults();
  press("View the subscriber's SSN", ben);
  await ben.findByText("123-12-1234");
  expect(of(list)).toHaveLength(1);
});

test("both verified are two saves with the visit, and the list comes with the last one", async () => {
  const { of, rows } = open(page);
  await pick("Sample, Anna");
  press("Verified", await beside("Sample, Anna"));
  await entry("Verify Both");
  const question = within(await screen.findByRole("dialog"));
  expect(question.getByRole("heading").textContent).toBe(
    "Are you sure you want to verify the selected patient eligibility and insurance benefits?",
  );
  await answer("Verified");
  await screen.findByText("Verified: patient eligibility and insurance benefits");
  expect(of("POST /insverifies/300/Verify").map(({ body }) => body)).toEqual([{ AptNum: 800 }]);
  expect(of("POST /insverifies/301/Verify").map(({ body }) => body)).toEqual([{ AptNum: 800 }]);
  await waitFor(() => expect(names()).not.toContain("Sample, Anna"));
  expect(rows()).toHaveLength(9);
  expect(of(list)).toHaveLength(1);
});

test("days that were typed go along with the save, for the kind of plan they are for", async () => {
  const { of } = open(`${page}?max=10&enrollment=20&m-max=9`);
  await pick("Sample, Ben");
  press("Verified", await beside("Sample, Ben"));
  await answer("Verified");
  await screen.findByText("Verified: patient eligibility");
  expect(of("POST /insverifies/302/Verify")[0]?.body).toEqual({
    AptNum: 801,
    AppointmentScheduledDays: 10,
    PatientEnrollmentDays: 20,
  });
});

test("the second of two fails: it says which one is done, and the list is read again", async () => {
  const { of } = open(page, {
    instead: ({ name }) => {
      if (name === "POST /insverifies/301/Verify") throw new Refusal(404, "not_found", "It is there no more");
      return undefined;
    },
  });
  await pick("Sample, Anna");
  press("Verified", await beside("Sample, Anna"));
  await entry("Verify Both");
  await answer("Verified");
  await screen.findByText(/^The patient eligibility is verified, the insurance benefits isn't\./);
  await waitFor(async () => expect((await line("Sample, Anna")).textContent).toContain("Plan"));
  expect(of(list).length).toBeGreaterThan(1);
});

test("several rows are assigned in one save, and only who may work with the list can have them", async () => {
  const { of } = open(page);
  await pick("Sample, Anna");
  await pick("Sample, Dan", { ctrlKey: true });
  press("Assign");
  await screen.findByRole("menuitemradio", { name: "bhelper" });
  expect(screen.queryByRole("menuitemradio", { name: /oldhand|nolist/ })).toBeNull();
  fireEvent.click(screen.getByRole("menuitemradio", { name: "bhelper" }));
  await screen.findByText("Assigned to bhelper: 2 rows");
  expect(of(assign).map(({ body }) => body)).toEqual([{ InsVerifyNums: [300, 301, 306, 307], UserNum: 3 }]);
  expect((await line("Sample, Dan")).textContent).toContain("bhelper");
  // To nobody: after a question.
  press("Assign");
  await entry("Nobody");
  await answer("Unassign");
  await screen.findByText("Nobody has it now: 2 rows");
  expect(of(assign).at(-1)?.body).toMatchObject({ UserNum: 0 });
});

test("status and note of one row: only what was changed is sent", async () => {
  const { of } = open(page);
  await pick("Sample, Ben");
  press("Status and note", await beside("Sample, Ben"));
  const change = await panel("Sample, Ben");
  expect(change.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
  choose(change, "Status", "Ready to check");
  await expectNoAxeFaults();
  press("Cancel", change);
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Save", change);
  await screen.findByText("Saved");
  expect(of(assign).map(({ body }) => body)).toEqual([{ InsVerifyNums: [302], DefNum: 7403 }]);
  expect((await line("Sample, Ben")).textContent).toContain("Ready to check");
});

test("of several rows with different notes nothing is replaced unless somebody writes", async () => {
  const { of } = open(page);
  await pick("Sample, Ben");
  await pick("Sample, Gina", { ctrlKey: true });
  press("Status and note");
  const change = await panel("2 verifications");
  await change.findByText(/They have different notes/);
  choose(change, "Assigned to", "pfront");
  press("Save", change);
  await screen.findByText("Saved for 2 rows");
  expect(of(assign)[0]?.body).toEqual({ InsVerifyNums: [302, 313], UserNum: 2 });
});

test("the answer is lost: nothing is sent again by itself, and by hand it is the very same", async () => {
  let isLost = true;
  const { of } = open(page, { instead: ({ name }) => (name === assign && isLost ? lost() : undefined) });
  await pick("Sample, Ben");
  press("Status and note", await beside("Sample, Ben"));
  const change = await panel("Sample, Ben");
  fireEvent.change(change.getByLabelText("Note"), { target: { value: "Active." } });
  press("Save", change);
  await screen.findByText(/^No answer came, so the change may be saved already\./);
  expect(of(assign)).toHaveLength(1);
  expect(change.getByLabelText<HTMLTextAreaElement>("Note").value).toBe("Active.");
  isLost = false;
  press("Save again");
  await waitFor(() => expect(of(assign)).toHaveLength(2));
  const [first, second] = of(assign);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  expect(second?.body).toEqual(first?.body);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("filters count with OK, and a wrong day says why it can't", async () => {
  const { of } = open(page);
  await line("Sample, Anna");
  press("All filters");
  const filters = await panel("Filters: Insurance verification");
  const standard = within(
    filters.getByRole("heading", { name: "Days for Standard plans" }).closest("section") as HTMLElement,
  );
  const first = standard.getByLabelText("Min days until appointment");
  fireEvent.change(first, { target: { value: "9" } });
  expect(filters.getByRole("button", { name: "OK" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(first, { target: { value: "1" } });
  choose(filters, "Carriers", "Example Dental");
  await expectNoAxeFaults();
  press("OK", filters);
  await waitFor(() => expect(of(list).at(-1)?.query).toEqual({ DateFrom: "2027-01-13", CarrierNums: "2" }));
  await screen.findByRole("button", { name: "Filters: 2" });
});

test("the history of a coverage and its plan", async () => {
  open(page);
  await pick("Sample, Anna");
  press("More for this row", await beside("Sample, Anna"));
  await entry("History");
  const history = await panel("History");
  await history.findByText("Active, no waiting period.");
  await history.findByText("Never verified.");
  expect(history.getByText(/by pfront, assigned to Fran Dummy, Called, wait/)).toBeTruthy();
});

test("a row about eligibility opens its plan with the coverage, one about the benefits alone without it", async () => {
  open(page);
  fireEvent.doubleClick(await line("Sample, Ben"));
  await waitFor(() => expect(window.location.pathname).toMatch(/\/601$/));
  expect(window.location.search).toBe("?patplan=501&from=verification");
  open(page);
  fireEvent.doubleClick(await line("Sample, Carla"));
  await waitFor(() => expect(window.location.pathname).toMatch(/\/602$/));
  expect(window.location.search).toBe("");
});

test("what the server read from the payer stands in the row and beside it", async () => {
  const check = {
    AptNum: 801,
    PatNum: 701,
    AptDateTime: "2027-01-13T10:00:00-08:00",
    State: "Read",
    DateTimeAsked: null,
    DateTimeRead: "2027-01-12T14:10:00Z",
    PatientOwes: 0,
    Lines: [
      {
        ProcNum: 1,
        ProcCode: "EX004",
        Over: true,
        How: "Estimate",
        Reason: "Frequency limit 2 per 3 years, per the payer",
      },
      { ProcNum: 2, ProcCode: "EX012", Over: false, How: "None", Limit: null },
    ],
  };
  const { of } = open(page, {
    has: ["InsPlanVerifyList", "InsuranceVerification", "AppointmentsModule"],
    features: ["PayerHistory"],
    instead: ({ name }) =>
      name === "GET /workflow/frequencychecks"
        ? { Items: [check], Next: null, ServerDateTime: "2027-01-12T09:00:00-08:00" }
        : name === "POST /workflow/frequencychecks/801/Read"
          ? { ...check, State: "Waiting" }
          : undefined,
  });
  await waitFor(async () => expect((await line("Sample, Ben")).textContent).toContain("Read 01/12/2027"));
  await pick("Sample, Ben");
  const ben = await beside("Sample, Ben");
  expect(ben.getByText("Read from the payer on 01/12/2027 6:10 AM.")).toBeTruthy();
  expect(ben.getByText(/Frequency limit 2 per 3 years/)).toBeTruthy();
  press("Read again", ben);
  await screen.findByText(/The payer is asked/);
  expect(of("POST /workflow/frequencychecks/801/Read")[0]?.body).toEqual({ PlanNum: 601 });
});

test("whoever may only read sees the list, and the buttons name the permission", async () => {
  const { of } = open(page, { has: ["InsPlanVerifyList"] });
  await pick("Sample, Ben");
  const ben = await beside("Sample, Ben");
  expect(ben.getByRole("button", { name: "Verified" }).getAttribute("aria-disabled")).toBe("true");
  expect(of("POST /insverifies/ClearExpired")).toHaveLength(0);
  open(page, { has: ["AppointmentsModule"] });
  await screen.findByText("Nothing to show");
  expect(screen.getByText(/Insurance Plan Verification Assign/)).toBeTruthy();
});

test("who is kept to one clinic can only choose that one", async () => {
  const clinic = (ClinicNum: number, Abbr: string) => ({ ClinicNum, Abbr, ItemOrder: ClinicNum, IsHidden: false });
  open(page, {
    prefs: { EasyNoClinics: "0" },
    rows: {
      Clinics: [clinic(3, "NORTH"), clinic(4, "SOUTH")],
      Userods: [{ UserNum: 1, UserName: "Fran Dummy", IsHidden: false, ClinicIsRestricted: true }],
      UserClinics: [{ UserClinicNum: 1, UserNum: 1, ClinicNum: 4 }],
    },
  });
  await line("Sample, Anna");
  press("All filters");
  const filters = await panel("Filters: Insurance verification");
  fireEvent.click(filters.getByRole("combobox", { name: "Clinics" }));
  const offered = within(screen.getByRole("listbox", { name: "Clinics" })).getAllByRole("option");
  expect(offered.map((one) => one.textContent)).toEqual(["SOUTH", "Unassigned"]);
});
