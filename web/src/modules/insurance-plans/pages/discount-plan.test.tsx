// SPDX-License-Identifier: AGPL-3.0-or-later
// The discount plans, one of them, and its saves, against made-up plans.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { bodyOf, draftOf } from "../discount";
import { lost, open, Refusal } from "../testing";

giveSizes();
const page = "/insurance/discount-plans";
const row = async (name: string) =>
  (await screen.findByText(name, { selector: "[role=gridcell] *, [role=gridcell]" })).closest(
    "[role=row]",
  ) as HTMLElement;
const press = (name: string | RegExp, at: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const show = async (name: string) => {
  fireEvent.doubleClick((await row(name)).querySelector("[role=gridcell]") as Element);
  await screen.findByLabelText(/Plan Note/);
  return panel(name);
};
const type = (at: Awaited<ReturnType<typeof panel>>, label: string, value: string) => {
  const field = at.getByLabelText(new RegExp(`^${label}`));
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const choose = (at: Awaited<ReturnType<typeof panel>>, field: RegExp, option: string) => {
  fireEvent.click(at.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const sent = (of: ReturnType<typeof open>["of"], name: string) => of(name).map(({ body }) => body);

test("nothing is a limit of its own: -1, and 0 is none a year", () => {
  const draft = draftOf({ ExamFreqLimit: 0, XrayFreqLimit: -1, AnnualMax: -1 });
  expect([draft.ExamFreqLimit, draft.XrayFreqLimit, draft.AnnualMax]).toEqual(["0", "", null]);
  expect(bodyOf({ ExamFreqLimit: "0", XrayFreqLimit: " ", AnnualMax: 150050 })).toEqual({
    ExamFreqLimit: 0,
    XrayFreqLimit: -1,
    AnnualMax: 1500.5,
  });
});

test("the plans by name, and the hidden ones behind them when somebody wants them", async () => {
  const { of } = open(page);
  expect((await row("Members, family")).textContent).toContain("Member discount10");
  expect(screen.queryByText("Members 2024")).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByLabelText("Show Hidden"));
  await row("Yes");
  const names = screen.getAllByRole("row").map((one) => /^Members(, [a-z]+| 2024)/.exec(one.textContent ?? "")?.[0]);
  expect(names.filter(Boolean)).toEqual(["Members, adult", "Members, family", "Members 2024"]);
  expect(of("GET /discountplans").map(({ query }) => query.IsHidden)).toEqual(["false", undefined]);
  expect(window.location.search).toBe("?hidden=1");
});

test("a new plan sends every member, as the program does", async () => {
  const { of } = open(page);
  await row("Members, adult");
  press("Add");
  const form = await panel("New Discount Plan");
  press("Save", form);
  await form.findByText("Please enter a description.");
  form.getByText("Please select a fee schedule.");
  form.getByText("Please select an adjustment type.");
  await expectNoAxeFaults();
  type(form, "Description", "Members, child");
  choose(form, /^Fee Schedule/, "Members");
  // Only those that are for discount plans.
  fireEvent.click(form.getByRole("combobox", { name: /^Adjustment Type/ }));
  expect(screen.getAllByRole("option").map((one) => one.textContent)).toEqual(["Member discount"]);
  fireEvent.click(screen.getByRole("option"));
  type(form, "Exam", "2");
  type(form, "Annual Max", "1000");
  press("Save", form);
  await screen.findByText("The discount plan is added.");
  expect(sent(of, "POST /discountplans")).toEqual([
    {
      Description: "Members, child",
      FeeSchedNum: 7611,
      DefNum: 7621,
      IsHidden: false,
      PlanNote: "",
      ExamFreqLimit: 2,
      XrayFreqLimit: -1,
      ProphyFreqLimit: -1,
      FluorideFreqLimit: -1,
      PerioFreqLimit: -1,
      LimitedExamFreqLimit: -1,
      PAFreqLimit: -1,
      AnnualMax: 1000,
    },
  ]);
  await row("Members, child");
});

test("a change sends only what was changed, with the version; hiding one that patients have asks", async () => {
  const { of } = open(page);
  const form = await show("Members, family");
  await expectNoAxeFaults();
  type(form, "Prophylaxis", "two");
  press("Save", form);
  await form.findByText("A whole number, or nothing.");
  type(form, "Prophylaxis", "");
  fireEvent.click(form.getByLabelText("Hidden"));
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/existing patients on plan will remain/);
  press("Hide", question);
  await waitFor(() => expect(form.getByLabelText<HTMLInputElement>("Hidden").checked).toBe(true));
  press("Save", form);
  await screen.findByText("The discount plan is saved.");
  const [save] = of("PUT /discountplans/52");
  expect(save?.body).toEqual({ ProphyFreqLimit: -1, IsHidden: true });
  expect(save?.headers.get("If-Match")).toBe('"1"');
  await waitFor(() => expect(screen.queryByText("Members, family")).toBeNull());
});

test("who has the plan is read only when somebody asks", async () => {
  const { of } = open(page);
  const form = await show("Members, family");
  const names = "GET /discountplans/52/Patients";
  expect(of(names)).toHaveLength(0);
  press("List Patients", form);
  await form.findByRole("button", { name: "Sample, Anna" });
  expect(of(names)).toHaveLength(1);
  // Nobody's name is in the address.
  expect(window.location.search).toBe("");
});

test("the answer is lost: it says so, and what was typed stays", async () => {
  const { of } = open(page, { instead: ({ name }) => (name === "PUT /discountplans/51" ? lost() : undefined) });
  const form = await show("Members, adult");
  type(form, "Plan Note", "New words");
  press("Save", form);
  await waitFor(() => expect(form.getByRole("alert").textContent).toMatch(/may have been saved/));
  expect(of("PUT /discountplans/51")).toHaveLength(1);
  expect(form.getByLabelText<HTMLTextAreaElement>("Plan Note").value).toBe("New words");
});

test("without the permission it is the same list and the same panel, to read", async () => {
  open(page, { has: ["TPModule"] });
  await row("Members, adult");
  expect(screen.getByRole("button", { name: "Add" }).getAttribute("aria-disabled")).toBe("true");
  const form = await show("Members, adult");
  form.getByText(/Only to read\. To change it you need the permission/);
  expect(form.queryByRole("button", { name: "Save" })).toBeNull();
  expect(form.getByLabelText<HTMLInputElement>(/^Description/).readOnly).toBe(true);
});

test("a plan that somebody has merged away meanwhile", async () => {
  open(page, {
    instead: ({ name }) => {
      if (name === "GET /discountplans/51") throw new Refusal(404, "not_found", "No such discount plan");
      return undefined;
    },
  });
  fireEvent.doubleClick((await row("Members, adult")).querySelector("[role=gridcell]") as Element);
  const form = await panel("Discount Plan");
  await waitFor(() => expect(form.queryByText(/Loading/)).toBeNull());
  expect(form.queryByLabelText(/Description/)).toBeNull();
});

test.each([
  ["another field", { AnnualMax: 900 }, /What you typed still stands here beside it/],
  ["the same field", { PlanNote: "Theirs" }, /Someone else changed the same thing just now/],
])("a colleague saves %s while one types", async (_, theirs, words) => {
  let isTheirs = false;
  const { of, discounts } = open(page, {
    instead: ({ name, headers }) => {
      if (name === "PUT /discountplans/51" && !isTheirs && headers.get("If-Match") === '"1"') {
        isTheirs = true;
        throw new Refusal(412, "changed_meanwhile", "It has changed since.");
      }
      if (name !== "GET /discountplans/51" || !isTheirs) return undefined;
      return { ...discounts().find((one) => one.DiscountPlanNum === 51), ...theirs };
    },
  });
  const form = await show("Members, adult");
  type(form, "Plan Note", "Mine");
  press("Save", form);
  await form.findByText(words);
  press("Save", form);
  await screen.findByText("The discount plan is saved.");
  // Only one's own field goes, both times.
  expect(of("PUT /discountplans/51").map(({ body }) => body)).toEqual([{ PlanNote: "Mine" }, { PlanNote: "Mine" }]);
});
