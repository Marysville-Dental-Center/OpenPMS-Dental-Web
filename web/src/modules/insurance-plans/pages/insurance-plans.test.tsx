// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of insurance plans, and how each bills one code, against made-up plans.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lost, open } from "../testing";

giveSizes();
const list = "GET /insplans/Shown";
const set = "POST /insplanpreferences/Set";
const row = async (name: string) =>
  (await screen.findByText(name, { selector: "[role=gridcell] *, [role=gridcell]" })).closest(
    "[role=row]",
  ) as HTMLElement;
const pick = async (name: string, more = {}) =>
  fireEvent.pointerDown(await row(name), { pointerType: "mouse", button: 0, ...more });
const press = (name: string | RegExp, at: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const entry = async (name: string) => fireEvent.click(await screen.findByRole("menuitem", { name }));
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("the plans by employer, 200 at first, then all", async () => {
  const { of } = open("/insurance/plans", { count: 260 });
  await screen.findByText("1 to 200 of 260 plans");
  await expectNoAxeFaults();
  press("Get All");
  await screen.findByText("260 plans");
  fireEvent.click(screen.getByLabelText("By carrier"));
  await screen.findByText("1 to 200 of 260 plans");
  expect(of(list).map(({ query }) => query)).toEqual([
    { OrderBy: "Employer", Limit: "200" },
    { OrderBy: "Employer", Limit: "1000" },
    { OrderBy: "Carrier", Limit: "200" },
  ]);
});

test("more than a thousand come a thousand at a time, and none is left out", async () => {
  const { of } = open("/insurance/plans", { count: 1_250 });
  await screen.findByText("1 to 200 of 1,250 plans");
  press("Show 1,000");
  await screen.findByText("1 to 1,000 of 1,250 plans");
  press("Next 1,000");
  await screen.findByText("1,001 to 1,250 of 1,250 plans");
  expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
  press("Previous 1,000");
  await screen.findByText("1 to 1,000 of 1,250 plans");
  expect(of(list).map(({ query }) => query.Offset)).toEqual([undefined, undefined, "1000"]);
});

test("what is typed asks once it rests, and stands in no address", async () => {
  const { of } = open("/insurance/plans");
  await screen.findByText("5 plans");
  fireEvent.change(screen.getByLabelText("Group Num"), { target: { value: " 1003 " } });
  await screen.findByText("1 plan");
  expect(of(list).at(-1)?.query).toEqual({ GroupNum: "1003", OrderBy: "Employer", Limit: "200" });
  expect(window.location.search).toBe("");
  // No plan has one without the program link.
  expect(screen.queryByLabelText("Trojan ID")).toBeNull();
});

test("a plan opens in its own page", async () => {
  open("/insurance/plans");
  // The first cell is the box to tick.
  fireEvent.doubleClick((await row("1002")).querySelectorAll("[role=gridcell]")[1] as Element);
  await waitFor(() => expect(window.location.pathname).toBe("/insurance/plans/7002"));
});

test("two are combined in Tools, and the one with more subscribers stays", async () => {
  open("/insurance/plans", { has: ["InsPlanMerge"] });
  await pick("1001");
  await pick("1004", { ctrlKey: true });
  press("Combine");
  await waitFor(() => expect(window.location.pathname).toBe("/tools/merge/insurance-plans"));
  expect(window.location.search).toBe("?from=7001&into=7004");
});

test("three can't be combined at once, and the button says why", async () => {
  open("/insurance/plans");
  await pick("1000");
  await pick("1001", { ctrlKey: true });
  await pick("1002", { ctrlKey: true });
  expect(screen.getByRole("button", { name: "Combine" }).getAttribute("aria-disabled")).toBe("true");
});

test("Hide Unused counts first, then asks", async () => {
  const { of, plans } = open("/insurance/plans");
  await screen.findByText("5 plans");
  press("More for the insurance plans");
  await entry("Hide Unused");
  await answer("Hide");
  await screen.findByText("Hidden: 1 plan");
  await screen.findByText("4 plans");
  expect(of("POST /insplans/HideUnused")).toHaveLength(1);
  expect(plans().filter((one) => one.IsHidden)).toHaveLength(1);
  press("More for the insurance plans");
  await entry("Hide Unused");
  await screen.findByText("All plans are in use.");
  expect(of("POST /insplans/HideUnused")).toHaveLength(1);
});

test("how each plan bills one code: set for several at once, and deleted again", async () => {
  const { of } = open("/insurance/plans?code=7631");
  await screen.findByText(/for EX004, Sample cleaning/);
  await pick("1000");
  await pick("1001", { ctrlKey: true });
  await expectNoAxeFaults();
  press("Don't Bill");
  await answer("Set");
  await screen.findByText("Done for 2 insurance plans");
  expect((await row("1000")).textContent).toContain("Do not usually bill to Ins");
  press("Delete overrides");
  await answer("Delete");
  await waitFor(async () => expect((await row("1000")).textContent).not.toContain("Do not usually"));
  const Body = { PlanNums: [7000, 7001], FKeyType: "ProcCodeNoBillIns", FKey: 7631 };
  expect(of(set).map(({ body }) => ({ ...body, PlanNums: [...body.PlanNums].sort() }))).toEqual([
    { ...Body, ValueString: "1" },
    { ...Body, ValueString: null },
  ]);
  expect(of(list)[0]?.query.CodeNum).toBe("7631");
});

test("an answer is lost: nothing goes again by itself, and by hand it is the very same", async () => {
  let isLost = true;
  const { of } = open("/insurance/plans?code=7631", {
    instead: ({ name }) => (name === set && isLost ? lost() : undefined),
  });
  await pick("1000");
  await pick("1001", { ctrlKey: true });
  press("Bill To Ins");
  await answer("Set");
  await screen.findByText(/^No answer came, so the overrides may be saved already\./);
  expect(of(set)).toHaveLength(1);
  isLost = false;
  press("Save again");
  await screen.findByText("Done for 2 insurance plans");
  const [one, other] = of(set);
  expect(other?.body).toEqual(one?.body);
  expect(other?.headers.get("Idempotency-Key")).toBe(one?.headers.get("Idempotency-Key"));
});
