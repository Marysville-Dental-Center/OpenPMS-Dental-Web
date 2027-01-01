// SPDX-License-Identifier: AGPL-3.0-or-later
// The reports in which claims and insurance payments are finished.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { makeClaims } from "../made-up/claims.mjs";
import { definitionList, run } from "../made-up/runs.mjs";
import { type Answers, type Asked, refuse, serve } from "../testing";

giveSizes();

const today = "2027-01-12";
let asked: Asked[];
let answers: Answers;
let granted: object[];
const made = () => asked.filter(({ name }) => name === "POST /claims/FromProcedures").map(({ body }) => body);

beforeEach(() => {
  cleanup();
  const claims = makeClaims(today);
  granted = [
    { PermType: "Reports" },
    { PermType: "ClaimView" },
    { PermType: "InsPayCreate" },
    { PermType: "PayPlanEdit" },
    { PermType: "ChartModule" },
    { PermType: "NewClaimsProcNotBilled", DateLimit: "2027-01-01" },
  ];
  answers = { "GET /reports": definitionList };
  for (const report of [
    "ProcsNotBilled",
    "ClaimsNotSent",
    "UnfinalizedInsPay",
    "InsPendingSupplementals",
    "IncompleteProcNotes",
    "TreatmentFinder",
    "DynamicPayPlanOvercharged",
  ])
    answers[`POST /reports/${report}/Run`] = (body) => run(report, body, today, claims);
  for (const [name, answer] of Object.entries(claims.routes)) answers[name] = (given) => answer({ given });
  asked = serve(
    () => granted,
    () => answers,
    {
      Prefs: [
        ["EasyNoClinics", "1"],
        ["EasyHidePublicHealth", "1"],
        ["ClearinghouseDefaultDent", "1"],
        ["ClaimProcsNotBilledToInsAutoGroup", "1"],
      ].map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
    },
  );
});

const start = async (slug: string, title: string) => {
  history.replaceState(null, "", `/reports/${slug}`);
  render(<Frame />);
  return await screen.findByRole("grid", { name: title });
};
const notBilled = (query = "") =>
  start(`procedures-not-billed-to-insurance${query}`, "Procedures Not Billed to Insurance");
const press = (name: string, at: HTMLElement = document.body) =>
  fireEvent.click(within(at).getByRole("button", { name }));
const all = (grid: HTMLElement) => fireEvent.click(within(grid).getByRole("checkbox", { name: "Select all" }));
const panel = () => screen.findByRole("complementary", { name: "New Claims" });

test("marked procedures become claims, one request for each that goes together", async () => {
  const grid = await notBilled();
  // What the claims are grouped by isn't for reading.
  expect(within(grid).queryByText("Coverages")).toBeNull();
  all(grid);
  press("New Claims");
  const beside = await panel();
  expect(within(beside).getByText(/up to 5 claims/)).toBeTruthy();
  expect(made()).toEqual([]);
  await expectNoAxeFaults();
  press("Create Claims", beside);
  expect(await within(beside).findByText("Number of claims created: 5")).toBeTruthy();
  expect(made().map((body) => body?.ProcNums)).toEqual([[9601, 9602], [9603], [9604], [9605]]);
  expect(made()[2]).toMatchObject({ PatNum: 915, HasPriClaim: true, HasSecClaim: false, Source: "ProcNotBilled" });
  expect(await screen.findByText("No procedures in this period that aren't billed.")).toBeTruthy();
});

test("the server's questions are asked, and what it refuses stands by the patient's name", async () => {
  const usual = answers["POST /claims/FromProcedures"];
  answers["POST /claims/FromProcedures"] = (body) => {
    if (body.PatNum === 914) return refuse(422, "claim_not_made", { detail: "The plan is set not to bill." });
    if (body.PatNum !== 912 || body.Answers) return usual?.(body);
    const choices = [
      { value: "Yes", label: "Yes" },
      { value: "No", label: "No" },
    ];
    return refuse(409, "question", {
      question: { code: "zero_fee_procedures", text: "One has no fee. Go on?", choices },
    });
  };
  all(await notBilled());
  press("New Claims");
  press("Create Claims", await panel());
  const question = await screen.findByRole("dialog");
  expect(within(question).getByText("One has no fee. Go on?")).toBeTruthy();
  press("Yes", question);
  const beside = await panel();
  expect(await within(beside).findByText("Number of claims created: 3")).toBeTruthy();
  expect(made()[1]).toMatchObject({ ProcNums: [9601, 9602], Answers: { zero_fee_procedures: "Yes" } });
  expect(within(beside).getByText(/^Testcase, Kim: .*The plan is set not to bill\./)).toBeTruthy();
});

test("nothing is made for what is dated before the permission reaches", async () => {
  all(await notBilled("?from=2026-12-01&to=2026-12-31"));
  press("New Claims");
  expect(await screen.findByText(/all procedure dates extend past the lock date/)).toBeTruthy();
  expect(screen.queryByRole("complementary", { name: "New Claims" })).toBeNull();
});

test("Claims Not Sent: the words of the window, and a double click opens the claim", async () => {
  const grid = await start("claims-not-sent", "Claims Not Sent");
  expect(within(grid).getAllByText("WaitQ")).toHaveLength(2);
  expect(within(grid).getByText("Hold").closest("[role=row]")?.textContent).toContain("Sec");
  fireEvent.doubleClick(within(grid).getByText("Hold"));
  await waitFor(() => expect(location.pathname).toBe("/claims/9452"));
});

const menuOf = (row: HTMLElement) => fireEvent.contextMenu(row);
const choose = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));

test("a payment that isn't finished is opened or deleted, and for a claim one is made", async () => {
  const saved = (word: string) => asked.filter(({ name }) => name.startsWith(word) && !name.endsWith("/Run"));
  answers["GET /claimpayments/88/Edit"] = () => ({ ClaimPayment: { ClaimPaymentNum: 88, ETag: '"p88"' } });
  answers["DELETE /claimpayments/88"] = () => refuse(409, "in_use", { title: "An EOB is attached" });
  answers["POST /claimpayments/Batch"] = () => ({ ClaimPaymentNum: 91 });
  const grid = await start("unfinalized-insurance-payments", "Unfinalized Insurance Payments");
  const payment = within(grid).getByText("Mockup, Ada (one of 3 patients)");
  menuOf(payment);
  choose("Delete Payment");
  press("Delete", await screen.findByRole("dialog"));
  await waitFor(() => expect(saved("DELETE").map(({ name }) => name)).toEqual(["DELETE /claimpayments/88"]));
  // It is still there, and the report says so.
  await waitFor(() => expect(asked.filter(({ name }) => name.endsWith("/Run"))).toHaveLength(2));

  menuOf(within(grid).getByText("Stencil, Dan"));
  choose("Create Check");
  await waitFor(() => expect(location.search).toBe("?payment=91&new=1"));
  expect(saved("POST /claimpayments").map(({ body }) => body)).toEqual([
    { FinalizeClaimNum: 9470, Source: "UnfinalizedInsPay" },
  ]);
});

test("a pending supplemental says whether too much or too little was paid", async () => {
  const grid = await start("insurance-pending-supplementals", "Insurance Pending Supplementals");
  expect(within(grid).getByText("-12.50").closest("[role=row]")?.textContent).toContain("Overpaid");
  expect(within(grid).getByText("45.00").closest("[role=row]")?.textContent).toContain("Underpaid");
});

test("the Treatment Finder: patient and family in one cell, how to reach them, and the chart with a double click", async () => {
  const grid = await start("treatment-finder", "Treatment Finder");
  expect(within(grid).getAllByText("I: 1,500.00 F: 3,000.00")).toHaveLength(2);
  expect(within(grid).getByText("Hm:555-0140")).toBeTruthy();
  // The address is only in files.
  expect(within(grid).queryByText("Sampletown")).toBeNull();
  const row = within(grid).getByText("Hm:555-0140");
  menuOf(row);
  expect(screen.getByRole("menuitem", { name: /Go to Family/ }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  fireEvent.doubleClick(row);
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/912\/chart/));
});

test("an unfinished note is finished in the chart", async () => {
  const grid = await start("incomplete-procedure-notes", "Incomplete Procedure Notes");
  fireEvent.doubleClick(within(grid).getByText("Stencil, Dan"));
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/915\/chart/));
});

test("what a payment plan charged too much is offset after a question", async () => {
  const grid = await start("payment-plans-overcharged", "Payment Plans Overcharged");
  all(grid);
  press("Fix");
  press("Fix", await screen.findByRole("dialog"));
  expect(await screen.findByText("2 items: offset")).toBeTruthy();
  expect(asked.filter(({ name }) => name === "POST /payplans/OffsetOvercharged").map(({ body }) => body)).toEqual([
    {
      Items: [
        { PayPlanNum: 51, LinkType: "Procedure", FKey: 9651 },
        { PayPlanNum: 52, LinkType: "Adjustment", FKey: 9652 },
      ],
    },
  ]);
  expect(await screen.findByText("No payment plan of this period has charged too much.")).toBeTruthy();
});

test("the overcharged plans of the selected patient alone", async () => {
  answers["POST /patients/Search"] = () => ({ Items: [{ PatNum: 912, LName: "Mockup", FName: "Ada" }], Next: null });
  const grid = await start("payment-plans-overcharged", "Payment Plans Overcharged");
  const runs = () => asked.filter(({ name }) => name.endsWith("/Run")).map(({ body }) => body?.PatNums);
  press("Choices");
  const choices = await screen.findByRole("complementary", { name: "Choices" });
  expect(within(choices).getByText("Select a patient first.")).toBeTruthy();
  press("Close", choices);

  // Whoever was looked at last is the selected one.
  const [first] = within(grid).getAllByText("Mockup, Ada");
  fireEvent.doubleClick(first as HTMLElement);
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/912\//));
  history.back();
  await screen.findByRole("grid", { name: "Payment Plans Overcharged" });
  press("Choices");
  const again = await screen.findByRole("complementary", { name: "Choices" });
  fireEvent.click(await within(again).findByRole("radio", { name: "Mockup, Ada" }));
  press("OK", again);
  await waitFor(() => expect(runs().at(-1)).toEqual([912]));
  expect(await screen.findByText("Only one patient")).toBeTruthy();
});
