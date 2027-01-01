// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["Setup", "RepeatChargeTool", "AccountModule"];
const finance = "POST /workflow/billingcharges/FinanceCharges";
const late = "POST /workflow/billingcharges/LateCharges";
const repeating = "POST /workflow/billingcharges/RepeatingCharges";

const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const answer = async (title: RegExp, button: string) => {
  const heading = await screen.findByRole("heading", { name: title });
  press(button, await screen.findByRole("dialog"));
  await waitFor(() => expect(heading.isConnected).toBe(false));
};
const ready = async () => {
  await screen.findByRole("heading", { name: "Charges" });
  await waitFor(() => expect(screen.queryByText(/Calculating aging/)).toBeNull());
};
const slow = { timeout: 8_000 };
/** In Show Features a practice chooses late charges in place of finance charges. */
const withLate = { ShowFeatureLateCharges: "1" };

test("finance charges run only after a question with their settings, and then say how many and how much", async () => {
  const { of } = open("/billing/charges", { has });
  await ready();
  await expectNoAxeFaults();
  press("Run");
  await screen.findByText(/18% APR, dated 12\/31\/2026.*How many accounts and how much is shown only after the run/);
  expect(of(finance)).toHaveLength(0);
  await answer(/Run Finance Charges/, "Run");
  await screen.findByText("5 of 14 accounts");
  await screen.findByText("Charges made: 14, $96.40.", {}, slow);
  expect(of(finance)).toHaveLength(1);
  expect(of(finance)[0]?.body).toMatchObject({ Kind: "Finance", APR: 18, AgeOfAccount: "Over90", IsCompound: true });
  expect(location.search).toMatch(/run=\d+/);
});

test("the server's question is asked, and No starts nothing", async () => {
  const { of } = open("/billing/charges", { has });
  await ready();
  fireEvent.change(screen.getByLabelText("APR, in percent"), { target: { value: "1" } });
  press("Run");
  await answer(/Run Finance Charges/, "Run");
  await screen.findByText(/APR is much lower/);
  press("No", await screen.findByRole("dialog"));
  await waitFor(() => expect(of(finance)).toHaveLength(2));
  expect(of(finance)[1]?.body.Answers).toEqual({ low_apr: "No" });
  // Nothing was started, and there is nothing to say about it.
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" }).getAttribute("aria-busy")).not.toBe("true"));
  expect(screen.queryByText(/of 14 accounts/)).toBeNull();
});

test.each([
  ["Finance Charges", "", finance, 504, "save_in_doubt"],
  ["Finance Charges", "", finance, 500, "internal"],
  ["Late Charges", "?view=late", late, 504, "save_in_doubt"],
  ["the repeating charges", "?view=repeating", repeating, 504, "save_in_doubt"],
  ["the repeating charges", "?view=repeating", repeating, 500, "internal"],
])(
  "%s%s without an answer: only the very same start goes again, and the page follows the run",
  async (name, view, start, status, code) => {
    let isLost = true;
    const { of } = open(`/billing/charges${view}`, {
      has,
      prefs: start === late ? withLate : {},
      instead: (asked) => {
        if (asked.name !== start || !isLost) return undefined;
        isLost = false;
        throw new Refusal(status, code, "Made-up fault");
      },
    });
    await ready();
    press("Run");
    await answer(new RegExp(`^Run ${name}`), "Run");
    const question = await screen.findByRole("dialog", { name: "Try again?" });
    expect(question.textContent).toContain("so the run may be started already.");
    press("Try again", question);
    await waitFor(() => expect(location.search).toMatch(/run=\d+/), slow);
    const [first, second, ...more] = of(start);
    expect(more).toEqual([]);
    expect(second?.body).toEqual(first?.body);
    expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  },
);

test("an undo whose answer is lost goes again as the very same", async () => {
  let tries = 0;
  const { of } = open("/billing/charges", {
    has,
    instead: ({ name }) => {
      if (name !== `${finance}/Undo` || tries > 0) return undefined;
      tries += 1;
      throw new TypeError("lost");
    },
  });
  await ready();
  press("Run");
  await answer(/Run Finance Charges/, "Run");
  await screen.findByText("Charges made: 14, $96.40.", {}, slow);
  press("Undo finance charges");
  await answer(/Undo all finance charges/, "Undo");
  await screen.findByText(/No answer came, so the charges may be undone already/);
  press("Undo again", await screen.findByRole("dialog"));
  await screen.findByText("Charges deleted: 13.", {}, slow);
  expect(screen.queryByText("Charges made: 14, $96.40.")).toBeNull();
  const keys = of(`${finance}/Undo`).map(({ headers }) => headers.get("Idempotency-Key"));
  expect(keys).toEqual([keys[0], keys[0]]);
});

test("Show Features: late charges stand in place of finance charges, and repeating charges can be hidden", async () => {
  open("/billing/charges?view=repeating", { has, prefs: { ...withLate, EasyHideRepeatCharges: "1" } });
  await ready();
  await screen.findByLabelText("Maximum charge");
  expect(screen.queryByRole("radio", { name: "Repeating Charges" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Billing/Finance Charges" })).toBeNull();
});

test("the charges of the last day are undone after a question", async () => {
  const { of } = open("/billing/charges", { has });
  await ready();
  press("Undo finance charges");
  await answer(/Undo all finance charges for 12\/01\/2026/, "Undo");
  await screen.findByText("Charges deleted: 13.", {}, slow);
  screen.getByRole("gridcell", { name: "Model, Carla" });
  expect(of(`${finance}/Undo`)[0]?.body).toEqual({ Kind: "Finance", ChargeDate: "2026-12-01" });
});

test("a run that did not get to its end is found, and goes on", async () => {
  const { of } = open("/billing/charges", { has, prefs: withLate });
  await ready();
  await screen.findByText("A run of charges did not get to its end.");
  press("Show");
  await screen.findByRole("heading", { name: "Charges Not Finished" });
  screen.getByRole("gridcell", { name: "Draft, Lena" });
  await expectNoAxeFaults();
  press("Go On");
  await screen.findByText("Charges made: 14, $190.00.", {}, slow);
  expect(of(late)[0]?.body).toEqual({ ContinueRunNum: 40 });
});

test("late charges that can't run say why, and ask nothing", async () => {
  const { of } = open("/billing/charges", { has, prefs: withLate });
  await ready();
  fireEvent.change(screen.getByLabelText("Maximum charge"), { target: { value: "1" } });
  press("Run");
  await screen.findByText("The maximum charge must be greater than or equal to the minimum charge.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(of(late)).toHaveLength(0);
});

test("a mistyped limit or date runs nothing, and a billing charge needs its amount", async () => {
  const { of } = open("/billing/charges", { has });
  await ready();
  for (const name of ["Exclude if balance is less than", "Exclude accounts not billed since", "Charge at least"]) {
    const field = screen.getByLabelText(name);
    fireEvent.change(field, { target: { value: "1x" } });
    press("Run");
    await screen.findByText(/^Please fix data entry errors first\. /);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(field, { target: { value: "" } });
  }
  fireEvent.click(screen.getByRole("radio", { name: "Billing Charge" }));
  const amount = screen.getAllByLabelText("Billing Charge").find((one) => one.getAttribute("type") !== "radio");
  fireEvent.change(amount as HTMLElement, { target: { value: "" } });
  press("Run");
  await screen.findByText("Please enter the amount of the billing charge.");
  expect(of(finance)).toHaveLength(0);
});

test("a mistyped start date changes no amounts: blank means everybody", async () => {
  const { of } = open("/billing/charges?view=repeating", { has });
  await ready();
  fireEvent.change(screen.getByLabelText("Procedure Code"), { target: { value: "EX003" } });
  fireEvent.change(screen.getByLabelText("Current Charge Amount"), { target: { value: "32" } });
  fireEvent.change(screen.getByLabelText("New Charge Amount"), { target: { value: "34" } });
  fireEvent.change(screen.getByLabelText("Start Date"), { target: { value: "13/45/2026" } });
  press("Update");
  await screen.findByText(/^Please fix data entry errors first\. /);
  expect(of("POST /repeatcharges/ChangeAmounts")).toHaveLength(0);
});

test("repeating charges run, and many amounts are changed only after one sees whose", async () => {
  const { of } = open("/billing/charges?view=repeating", { has });
  await ready();
  press("Run");
  await answer(/Run the repeating charges/, "Run");
  await screen.findByText("9 procedures added. 2 claims added.", {}, slow);
  expect(of("POST /workflow/billingcharges/RepeatingCharges")[0]?.body).toEqual({ RunAging: true });

  fireEvent.change(screen.getByLabelText("Procedure Code"), { target: { value: "EX003" } });
  fireEvent.change(screen.getByLabelText("Current Charge Amount"), { target: { value: "32" } });
  fireEvent.change(screen.getByLabelText("New Charge Amount"), { target: { value: "34" } });
  press("Update");
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/will be changed: 2. Their amount of \$32.00 becomes \$34.00/);
  within(dialog).getByText("Model, Carla");
  press("Update", dialog);
  await screen.findByRole("heading", { name: "2 repeat charges were updated" });
  expect(of("POST /repeatcharges/ChangeAmounts").map(({ body }) => body.PreviewOnly)).toEqual([true, false]);
});

test("who has only the repeating charges can run only these", async () => {
  const { of } = open("/billing/charges", { has: ["RepeatChargeTool"] });
  await screen.findByText('You need the permission "Setup" to run these.');
  expect(of("POST /accountmodules/RunAging")).toHaveLength(0);
});
