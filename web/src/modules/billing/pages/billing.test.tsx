// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["Billing", "AccountModule"];

const list = () => screen.findByRole("grid", { name: "Statements" });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const mark = (patient: string) =>
  fireEvent.click(row(patient).querySelector("[data-check]") as HTMLElement, { detail: 1 });
const dialog = () => screen.findByRole("dialog");

test("one button sends all that wait, and afterwards it says what went, what did not, and what is to be printed", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("about:blank");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  const { of } = open("/billing/statements", { has });
  await list();
  await screen.findByText("3 by mail");
  await expectNoAxeFaults();
  press("Send 12 statements");
  press("Send", await dialog());
  const panel = await screen.findByRole("complementary", { name: "12 statements" });
  await within(panel).findByText("Sending statements: 0 of 12");
  await within(panel).findByText("8 sent, 3 to print");
  within(panel).getByText("Draft, Lena");
  within(panel).getByText("No email address");
  await expectNoAxeFaults();
  expect(of("POST /workflow/statements/Send")[0]?.body.StatementNums).toHaveLength(12);
  press("Print 3", panel);
  await within(panel).findByText(/Did every statement print\?/);
  expect(of("POST /workflow/statementmailings/71/MarkPrinted")).toHaveLength(0);
  press("Yes, they are printed", panel);
  await screen.findByText("The printed statements are marked as sent.");
  await waitFor(() => expect(screen.queryByText("Blank, Otto")).toBeNull());
});

test("an answer that is lost is no result: the very same send goes again", async () => {
  let tries = 0;
  const { of } = open("/billing/statements", {
    has,
    instead: ({ name }) => {
      if (name !== "POST /workflow/statements/Send" || tries > 0) return undefined;
      tries += 1;
      throw new TypeError("lost");
    },
  });
  await list();
  mark("Demo, Jay");
  press("Send 1 statement");
  press("Send", await dialog());
  const panel = await screen.findByRole("complementary", { name: "1 statement" });
  await screen.findByText(/No answer came, so the statements may be sent already/);
  expect(within(panel).queryByText(/0 sent/)).toBeNull();
  press("Send again", await dialog());
  await within(panel).findByText(/\d+ sent, \d+ to print/);
  const keys = of("POST /workflow/statements/Send").map(({ headers }) => headers.get("Idempotency-Key"));
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});

test("a send that began and can't be followed is looked at again, not sent again", async () => {
  let isAway = true;
  const { of } = open("/billing/statements", {
    has,
    instead: ({ name }) => {
      if (isAway && name.startsWith("GET /workflow/statementruns/")) throw new Refusal(503, "unavailable", "Away");
      return undefined;
    },
  });
  await list();
  mark("Demo, Jay");
  press("Send 1 statement");
  press("Send", await dialog());
  const panel = await screen.findByRole("complementary", { name: "1 statement" });
  await within(panel).findByText(/The run goes on/, {}, { timeout: 8_000 });
  expect(within(panel).queryByText(/0 sent/)).toBeNull();
  isAway = false;
  press("Look again", panel);
  await within(panel).findByText(/\d+ sent, \d+ to print/, {}, { timeout: 8_000 });
  expect(of("POST /workflow/statements/Send")).toHaveLength(1);
});

test("a print batch says when it was made in the practice's time", async () => {
  const batch = {
    MailingNum: 7,
    DateTimeCreated: "2026-12-31T17:10:00Z",
    ClinicNum: null,
    Pages: 1,
    StatementNums: [901],
  };
  open("/billing/statements", {
    has,
    instead: ({ name }) =>
      name === "GET /workflow/statementmailings"
        ? { Items: [batch], ServerDateTime: "2026-12-31T17:11:00Z" }
        : undefined,
  });
  await list();
  press("More for Billing");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Print Batches/ }));
  await screen.findByText(/^12\/31\/2026 9:10 AM/);
});

test("marked ones go alone, and electronic ones with the whole account are asked about", async () => {
  const Options = { DateRangeFrom: null };
  const { of } = open("/billing/statements", {
    has,
    instead: ({ name, query }) =>
      name === "GET /statements/BillingList" && query.get("Parts")
        ? { Items: [{ StatementNum: 901, Mode_: "Electronic", Options }], Count: 1, Covers: { PatNums: [] } }
        : undefined,
  });
  await list();
  mark("Demo, Jay");
  press("Send 1 statement");
  press("Send", await dialog());
  await screen.findByText(/could result in many pages/);
  press("Cancel", await dialog());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /workflow/statements/Send")).toHaveLength(0);
});

test("sent ones go back to unsent, and nothing else of them changes", async () => {
  const { of } = open("/billing/statements", { has });
  await list();
  fireEvent.click(screen.getByRole("radio", { name: "Sent" }));
  const name = await screen.findByText("Test, Gina");
  fireEvent.doubleClick(name);
  const panel = await screen.findByRole("complementary", { name: "Test, Gina" });
  const status = await within(panel).findByLabelText("Status");
  await expectNoAxeFaults();
  fireEvent.change(status, { target: { value: "0" } });
  press("Save", panel);
  await screen.findByText("1 changed.");
  expect(of("POST /statements/UpdateMany")[0]?.body).toEqual({ StatementNums: [890], Changes: { IsSent: false } });
});

test("all unsent ones are deleted only after a question", async () => {
  const { of } = open("/billing/statements", { has });
  await list();
  press("More for Billing");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete all unsent" }));
  const asked = await dialog();
  within(asked).getByText("12 unsent statements are deleted. What was sent stays.");
  press("Delete", asked);
  await screen.findByText("Unsent statements deleted: 12.");
  expect(of("POST /statements/Delete")[0]?.body).toMatchObject({ From: "BillingList", UnsentOnly: true });
});

/** 1,200 statements that wait, at a server that takes a thousand at once as the API does. `stopsAt`: the save that is refused. */
function many({ stopsAt = 0 } = {}) {
  let waiting = Array.from({ length: 1200 }, (_, at) => ({
    ...{
      StatementNum: 2001 + at,
      ETag: '"1"',
      PatNum: 9001 + at,
      LName: "Example",
      FName: `Nr ${at + 1}`,
      MiddleI: "",
    },
    ...{ Preferred: "", ClinicNum: null, BillingType: 631, IsSent: false, DateSent: "2027-01-01", Mode_: "Mail" },
    ...{ StatementType: "NotSet", LimitedCustomFamily: "None", SuperFamily: null, DateLastStatement: null },
    ...{ BalTotal: 50, InsEst: 0, PayPlanDue: 0 },
  }));
  const taken = (nums: readonly number[]) => {
    if (nums.length > 1000) throw new Refusal(422, "validation", "At most 1000 statements.");
    return new Set(nums);
  };
  let saves = 0;
  return open("/billing/statements", {
    has,
    instead: ({ name, query, body }) => {
      if (name === "GET /statements/BillingList") {
        const nums = query.getAll("StatementNums").flatMap((one) => one.split(",").map(Number));
        const asked = nums.length > 0 ? taken(nums) : null;
        const Items = waiting.filter(({ StatementNum }) => !asked || asked.has(StatementNum));
        const Options = {
          HidePayment: false,
          SinglePatient: false,
          Intermingled: false,
          IsServiceDateView: false,
          Note: "",
        };
        const shown = Items.slice(0, Number(query.get("Limit") ?? 100));
        return { Items: asked ? shown.map((one) => ({ ...one, Options })) : Items, Next: null, Count: Items.length };
      }
      if (name !== "POST /statements/UpdateMany" && name !== "POST /statements/Delete") return undefined;
      const nums = [...taken(body?.StatementNums)];
      saves += 1;
      if (saves === stopsAt) throw new Refusal(409, "another_at_work", "Somebody else is at work on them.");
      if (name.endsWith("UpdateMany"))
        return { Updated: nums.map((StatementNum) => ({ StatementNum })), NotUpdated: [] };
      waiting = waiting.filter(({ StatementNum }) => !nums.includes(StatementNum));
      return { Deleted: nums, NotDeleted: [] };
    },
  });
}

test("more statements than the server takes at once are changed in parts, and a part that is refused is the only one that goes again", async () => {
  const { of } = many({ stopsAt: 2 });
  const grid = await list();
  await within(grid).findByText("Example, Nr 1");
  fireEvent.click(within(grid).getByRole("checkbox", { name: "Select all" }));
  press("Edit Selected");
  const panel = await screen.findByRole("complementary", { name: "1200 statements" });
  fireEvent.change(await within(panel).findByLabelText("Status"), { target: { value: "1" } });
  press("Save", panel);
  await within(panel).findByText(/1000 changed already\. .*Somebody else is at work on them/);
  press("Save", panel);
  await screen.findByText("1200 changed.");
  const sent = of("POST /statements/UpdateMany").map(({ body }) => body.StatementNums.length);
  expect(sent).toEqual([1000, 200, 200]);
});

test("more than a thousand unsent ones are deleted in parts", async () => {
  const { of } = many();
  await within(await list()).findByText("Example, Nr 1");
  press("More for Billing");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete all unsent" }));
  press("Delete", await dialog());
  await screen.findByText("Unsent statements deleted: 1200.");
  expect(of("POST /statements/Delete").map(({ body }) => body.StatementNums.length)).toEqual([1000, 200]);
});

test("a list is made with the practice's defaults, and the new email statements are offered", async () => {
  const { of } = open("/billing/statements?view=options", { has, prefs: { StatementAutoSendEmail: "1" } });
  await screen.findByRole("heading", { name: "Billing Options" });
  await screen.findByText("Your account is 60 days past due.");
  await expectNoAxeFaults();
  press("Create List");
  await screen.findByText("Send the new email statements now? (1)", {}, { timeout: 8_000 });
  expect(of("POST /workflow/statements/Create")[0]?.body).toMatchObject({
    DateRangeFrom: "2026-11-16",
    ExcludeLessThan: 5,
    LastStatementBefore: "2026-11-30",
    Intermingled: true,
  });
  press("Not now", await dialog());
  await screen.findByText("Trial, Nora");
});

test("a mistyped date of Billing Options makes no list: empty would be the whole history", async () => {
  const { of } = open("/billing/statements?view=options", { has });
  const from = await screen.findByLabelText("Start Date");
  fireEvent.change(from, { target: { value: "13/45/2026" } });
  press("Create List");
  await screen.findByText(/^Please fix data entry errors first\. /);
  expect(of("POST /workflow/statements/Create")).toHaveLength(0);
  fireEvent.click(screen.getByRole("radio", { name: "90" }));
  press("Create List");
  await waitFor(() => expect(of("POST /workflow/statements/Create")).toHaveLength(1));
});

test("when no account fits, the choices stay", async () => {
  open("/billing/statements?view=options", { has });
  const less = await screen.findByLabelText("Exclude if Balance is less than");
  fireEvent.change(less, { target: { value: "99999" } });
  press("Create List");
  await screen.findByText(/No account fits these choices/, {}, { timeout: 8_000 });
  expect(less).toHaveProperty("value", "99999");
});

test("the choices become the practice's defaults", async () => {
  const { of } = open("/billing/statements?view=options", { has });
  const less = await screen.findByLabelText("Exclude if Balance is less than");
  fireEvent.change(less, { target: { value: "12" } });
  press("More for Billing Options");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Save As Default" }));
  await screen.findByText("Settings saved.");
  const items = of("POST /preferences/Save")[0]?.body.Items;
  expect(items).toContainEqual({ PrefName: "BillingExcludeLessThan", ValueString: "12", ValueOld: "5" });
});

test("Billing Defaults: nothing is saved with two that exclude each other, and then only what was changed", async () => {
  const saved = "POST /preferences/Save";
  const { of } = open("/billing/statements", { has: [...has, "Setup"] });
  await list();
  press("More for Billing");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Defaults" }));
  const box = await screen.findByRole("checkbox", { name: "Single patient only" });
  const panel = screen.getByRole("complementary", { name: "Billing Defaults" });
  await expectNoAxeFaults();
  fireEvent.click(box);
  press("Save", panel);
  await within(panel).findByText(/^Cannot select both/);
  expect(of(saved)).toHaveLength(0);
  fireEvent.click(box);
  fireEvent.change(within(panel).getByLabelText("By e-mail"), { target: { value: "1" } });
  press("Save", panel);
  await screen.findByText("Billing Defaults saved");
  expect(of(saved)[0]?.body).toEqual({
    Items: [{ PrefName: "StatementAutoSendEmail", ValueString: "1", ValueOld: null }],
    ProgramSettings: [{ SettingKey: "StatementSendSetupSaved", SettingValue: "1", ValueOld: null }],
  });
});

test("Billing Defaults: an e-mail in HTML has the tools of the e-mail, and isn't saved with an open table", async () => {
  const { of } = open("/billing/statements", { has: [...has, "Setup"] });
  await list();
  press("More for Billing");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Defaults" }));
  await screen.findByLabelText("Email type");
  const panel = screen.getByRole("complementary", { name: "Billing Defaults" });
  fireEvent.change(within(panel).getByLabelText("Email type"), { target: { value: "1" } });
  const words = await within(panel).findByLabelText("Plain Text/HTML");
  fireEvent.change(words, { target: { value: "<b>Thank you</b>" } });
  press("Table", panel);
  press("Save", panel);
  await within(panel).findByText(/^A table is open/);
  press("Cancel", panel);
  press("Save", panel);
  await screen.findByText("Billing Defaults saved");
  expect(of("POST /preferences/Save")[0]?.body.Items).toMatchObject([
    { PrefName: "BillingEmailType", ValueString: "1" },
    { PrefName: "BillingEmailBodyText", ValueString: "<b>Thank you</b>" },
  ]);
});

test("a statement that waits is drawn now; once it is printed it is filed and counts as sent", async () => {
  const { asked, of } = open("/billing/statements", { has });
  await list();
  fireEvent.contextMenu(screen.getByText("Blank, Otto"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Preview and Print" }));
  const panel = await screen.findByRole("complementary", { name: "Statement" });
  await within(panel).findByTitle("Statement on paper");
  within(panel).getByText(/^Drawn now, from the account as it is today/);
  expect(asked.find(({ name }) => name.includes("/app/papers/Statements/"))?.query.get("Fresh")).toBe("true");
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue({
    focus: () => {},
    print: () => {},
  } as unknown as Window);
  press("Print", panel);
  fireEvent.click(await within(panel).findByRole("button", { name: "Yes, mark as sent" }));
  await screen.findByText("The statement is filed and marked as sent.");
  expect(asked.filter(({ name }) => /^POST .*\/Document$/.test(name))).toHaveLength(1);
  expect(of("POST /statements/UpdateMany")[0]?.body.Changes).toEqual({ IsSent: true });
  expect(of("POST /audit/trail/Printing")[0]?.body.Kind).toBe("Statement");
  vi.restoreAllMocks();
});
