// SPDX-License-Identifier: AGPL-3.0-or-later
// Outstanding Insurance Claims, whose list one works in.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { claimLists, makeClaims } from "../made-up/claims.mjs";
import { definitionList, run } from "../made-up/runs.mjs";
import { type Answers, type Asked, refuse, serve } from "../testing";

giveSizes();

const today = "2027-01-12";
let asked: Asked[];
let answers: Answers;
let granted: object[];
let prefs: object[];
const bodies = (end: string) => asked.filter(({ name }) => name.endsWith(end)).map(({ body }) => body);

beforeEach(() => {
  cleanup();
  const claims = makeClaims(today);
  granted = ["Reports", "UpdateCustomTracking", "SecurityAdmin", "ClaimView", "AccountModule"].map((PermType) => ({
    PermType,
  }));
  prefs = [{ PrefName: "EasyNoClinics", ValueString: "1" }];
  answers = {
    "GET /reports": definitionList,
    "POST /reports/OutstandingInsClaims/Run": (body) => run("OutstandingInsClaims", body, today, claims),
    "GET /clearinghouse/deliveries": () => ({ Items: [], Next: null, ServerDateTime: `${today}T18:00:00Z` }),
    "GET /clearinghouse/mailings": () => ({
      Items: [{ ClaimNum: 48824, State: "Waiting" }],
      Next: null,
      ServerDateTime: `${today}T18:00:00Z`,
    }),
  };
  for (const [name, answer] of Object.entries(claims.routes)) answers[name] = (given) => answer({ given });
  asked = serve(
    () => granted,
    () => answers,
    {
      ...claimLists,
      Userods: [
        { UserNum: 1, UserName: "Front Desk" },
        { UserNum: 2, UserName: "Dr. Example" },
        { UserNum: 3, UserName: "No Rights" },
      ],
      get Prefs() {
        return prefs;
      },
    },
  );
});

const start = async (address = "/reports/outstanding-insurance-claims") => {
  history.replaceState(null, "", address);
  render(<Frame />);
  return await screen.findByRole("grid", { name: "Outstanding Insurance Claims" });
};
const here = () => location.pathname + location.search;
const runs = () => bodies("/Run");
const rowOf = (amount: string) => screen.getByText(amount).closest("[role=row]") as HTMLElement;
const click = (at: Element) => fireEvent.pointerDown(at, { pointerType: "mouse", button: 0 });
/** By the box before the row. */
const mark = (...amounts: string[]) => {
  for (const amount of amounts) click(rowOf(amount).firstElementChild as Element);
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const choose = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));

test("the columns of the window, the count and the sum, and what is known of one claim beside it", async () => {
  const grid = await start();
  expect(runs()).toEqual([{ Wait: 2 }]);
  expect(
    within(grid)
      .getAllByRole("columnheader")
      .map((one) => one.textContent)
      .filter(Boolean),
  ).toEqual(
    "Carrier,Phone,Type,User,Patient,Service,Sent,Delivery,Sent Orig,Track Stat,Date Stat,Error,Amount".split(","),
  );
  expect(within(grid).getByText("12 claims")).toBeTruthy();
  expect(within(grid).getByText("6,418.00")).toBeTruthy();
  expect(within(rowOf("148.50")).getByText("Sec")).toBeTruthy();
  expect(await within(rowOf("148.50")).findByText("To mail")).toBeTruthy();
  expect((screen.getByLabelText("Days Old (min)") as HTMLInputElement).value).toBe("30");

  click(screen.getByText("224.00"));
  const beside = await screen.findByRole("complementary", { name: "Claim of Mock, Ivo" });
  expect(within(beside).getByText("EX-104")).toBeTruthy();
  expect(within(beside).getByText("EX001004")).toBeTruthy();
  await expectNoAxeFaults();
});

test("marked claims are given to somebody, and only their patients are read again", async () => {
  await start();
  mark("224.00", "96.00");
  press("Assign User");
  // Somebody without the permission to change sent claims can't be chosen.
  const other = await screen.findByRole("menuitem", { name: "Assign to Dr. Example" });
  expect(screen.queryByRole("menuitem", { name: "Assign to No Rights" })).toBeNull();
  fireEvent.click(other);
  expect(await screen.findByText("2 claims: assigned to Dr. Example")).toBeTruthy();
  expect(bodies("/Assign")).toEqual([{ ClaimNums: [9404, 9405], UserNum: 2 }]);
  await waitFor(() => expect(within(rowOf("224.00")).getByText("Dr. Example")).toBeTruthy());
  expect(runs()).toEqual([{ Wait: 2 }, { PatNums: [916, 917], Wait: 2 }]);
  expect(screen.getByText("12 claims")).toBeTruthy();
});

test("Mine, days old and carrier are in the row, and a name isn't in the address", async () => {
  await start();
  press("Mine");
  await waitFor(() => expect(here()).toBe("/reports/outstanding-insurance-claims?Users=1"));
  await waitFor(() => expect(screen.getByText("4 claims")).toBeTruthy());
  fireEvent.change(screen.getByLabelText("(max)"), { target: { value: "20" } });
  fireEvent.keyDown(screen.getByLabelText("(max)"), { key: "Enter" });
  expect(screen.getByText("Must not be less than the other.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("(max)"), { target: { value: "80" } });
  fireEvent.keyDown(screen.getByLabelText("(max)"), { key: "Enter" });
  await waitFor(() => expect(here()).toContain("old=30-80"));
  await waitFor(() => expect(screen.getByText("3 claims")).toBeTruthy());
  fireEvent.change(screen.getByLabelText("Carrier"), { target: { value: "sample" } });
  fireEvent.keyDown(screen.getByLabelText("Carrier"), { key: "Enter" });
  await waitFor(() => expect(screen.getByText("2 claims")).toBeTruthy());
  expect(here()).not.toContain("sample");
  expect(runs().at(-1)).toEqual({
    DateFrom: "2026-10-24",
    DateTo: "2026-12-13",
    Text: "sample",
    Options: { Users: [1] },
    Wait: 2,
  });
});

test("a new tracking status with its error, and none only after a question", async () => {
  await start();
  mark("224.00", "96.00");
  press("Update Custom Tracking");
  const panel = await screen.findByRole("complementary", { name: "Custom Tracking Status Update" });
  const save = () => fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  expect(within(panel).getByText("For 2 claims.")).toBeTruthy();
  save();
  expect(await within(panel).findByText("You must specify a Custom Track Status.")).toBeTruthy();
  await expectNoAxeFaults();
  const pick = (label: RegExp, text: string) => {
    const field = within(panel).getByLabelText(label) as HTMLSelectElement;
    const option = [...field.options].find((one) => one.text === text);
    fireEvent.change(field, { target: { value: option?.value } });
  };
  pick(/Error Code/, "Missing X-ray");
  expect(within(panel).getByText("The payer asks for an X-ray of the tooth.")).toBeTruthy();
  pick(/Custom Track Status/, "None");
  save();
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  expect(bodies("/CustomTracking")).toEqual([]);
  pick(/Custom Track Status/, "Waiting for EOB");
  save();
  expect(await screen.findByText("2 claims: custom tracking updated")).toBeTruthy();
  expect(bodies("/CustomTracking")).toEqual([
    { ClaimNums: [9404, 9405], TrackingDefNum: 9322, TrackingErrorDefNum: 9331, Note: "" },
  ]);
  await waitFor(() => expect(within(rowOf("224.00")).getByText("Waiting for EOB")).toBeTruthy());
});

test("claims are cleared after a question, and never a preauthorization", async () => {
  await start();
  mark("224.00", "187.00");
  press("More");
  choose("Zero Claims");
  const sure = await screen.findByRole("dialog");
  expect(within(sure).getByText(/This clears out 2 claims with zero dollar payments/)).toBeTruthy();
  fireEvent.click(within(sure).getByRole("button", { name: "Zero Claims" }));
  await waitFor(() => expect(screen.getByText("10 claims")).toBeTruthy());
  expect(bodies("/ZeroOut")).toEqual([{ ClaimNums: [9404, 9406] }]);
  expect(screen.queryByText("224.00")).toBeNull();

  mark("96.00");
  mark("1,180.00");
  press("More");
  choose("Zero Claims");
  expect(await screen.findByText("Cannot clear preauths with zero dollar payments.")).toBeTruthy();
  expect(bodies("/ZeroOut")).toHaveLength(1);
});

test("what was refused is said, and the list stays", async () => {
  answers["POST /claimtrackings/Assign"] = () => refuse(409, "in_use");
  await start();
  mark("224.00", "96.00");
  press("Assign User");
  choose("Unassign");
  expect(await screen.findByText(/^Not assigned\./)).toBeTruthy();
  expect(runs()).toHaveLength(1);
});

test("the practice's own columns, and dates in place of days old", async () => {
  prefs = [
    { PrefName: "EasyNoClinics", ValueString: "1" },
    { PrefName: "OutstandingInsReportDateFilterTab", ValueString: "1" },
    { PrefName: "ReportsShowPatNum", ValueString: "1" },
  ];
  cleanup();
  const own = ["PatName", "SubID", "Amount"].map((InternalName, ItemOrder) => ({
    Category: "OutstandingInsReport",
    InternalName,
    ItemOrder,
    Description: InternalName === "SubID" ? "Member" : "",
  }));
  asked = serve(
    () => granted,
    () => answers,
    { ...claimLists, Prefs: prefs, DisplayFields: own },
  );
  const grid = await start("/reports/outstanding-insurance-claims?from=2026-11-01&to=2026-11-30");
  await within(grid).findByText("Member");
  expect(screen.queryByLabelText("Days Old (min)")).toBeNull();
  expect(within(grid).getByText("916-Mock, Ivo")).toBeTruthy();
  expect(within(grid).queryByText("Carrier")).toBeNull();
});
