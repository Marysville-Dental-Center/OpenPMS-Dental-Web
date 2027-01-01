// SPDX-License-Identifier: AGPL-3.0-or-later
// My settings and About, against made-up settings.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lost, open, Refusal } from "../testing";

giveSizes();
const set = "POST /userodprefs/Set";
const renew = "POST /frontdesk/pins/Me/New";
const press = (name: string | RegExp, at: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const turnOn = async (name: RegExp) => {
  const one = await screen.findByRole<HTMLInputElement>("switch", { name });
  await waitFor(() => expect(one.disabled).toBe(false));
  return one;
};

test("who one is here, as the practice has set it", async () => {
  open("/me");
  await screen.findByText("Front Desk");
  // Each kind once, though it is there for two clinics.
  await screen.findByText("Phones and forms");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("My settings");
  expect(screen.getByRole("link", { name: "Me" }).getAttribute("aria-current")).toBe("page");
  await expectNoAxeFaults();
});

test("a setting that says no by being there: switched off with an empty text, and on by taking it away", async () => {
  const { of, prefs } = open("/me?part=log-off");
  const ask = await turnOn(/^Ask me before I log off/);
  expect(ask.checked).toBe(true);
  fireEvent.click(ask);
  await waitFor(() => expect(prefs().some((one) => one.FkeyType === "SuppressLogOffMessage")).toBe(true));
  await waitFor(() => expect(ask.checked).toBe(false));
  screen.getByText(/^On this computer you are logged off after 20 minutes without use\./);
  await expectNoAxeFaults();
  fireEvent.click(ask);
  await waitFor(() => expect(ask.checked).toBe(true));
  expect(of(set).map(({ body }) => body)).toEqual([
    { Items: [{ FkeyType: "SuppressLogOffMessage", ValueString: "" }] },
    { Items: [{ FkeyType: "SuppressLogOffMessage", ValueString: null }] },
  ]);
});

test("one that says yes by being there", async () => {
  const { of } = open("/me?part=chart");
  const own = await turnOn(/^Show my own procedures in another color/);
  expect(own.checked).toBe(false);
  fireEvent.click(own);
  await waitFor(() => expect(own.checked).toBe(true));
  expect(of(set)[0]?.body).toEqual({ Items: [{ FkeyType: "ToothChartUsesDiffColorByProv", ValueString: "" }] });
});

test("commlogs: what nobody has chosen is on, and a choice is 1 or 0", async () => {
  const { of } = open("/me?part=commlog");
  const date = await turnOn(/^Set Date \/ Time to now/);
  await waitFor(() => expect(date.checked).toBe(true));
  const note = await turnOn(/^Clear Note/);
  await waitFor(() => expect(note.checked).toBe(false));
  fireEvent.click(note);
  await waitFor(() => expect(note.checked).toBe(true));
  expect(of(set)[0]?.body).toEqual({ Items: [{ FkeyType: "CommlogPersistClearNote", ValueString: "1" }] });
});

test("tasks: both choices, and from how many lists popups come", async () => {
  const { of } = open("/me?part=tasks");
  await screen.findByText(/^Popups come from 4 lists, 1 is blocked\./);
  fireEvent.click(await turnOn(/^Show tasks collapsed at first/));
  await waitFor(() => expect(of(set)[0]?.body).toEqual({ Items: [{ FkeyType: "TaskCollapse", ValueString: "1" }] }));
  await expectNoAxeFaults();
});

test("dictation: each choice is saved at once, with what stood there before", async () => {
  const { of } = open("/me?part=dictation");
  const first = await screen.findByRole<HTMLSelectElement>("combobox", { name: "Show first" });
  expect(first.selectedOptions[0]?.textContent).toBe("Summary");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Hold it while I speak" }));
  const own = "POST /preferences/UpdateUserProgramSetting";
  await waitFor(() => expect(of(own)).toHaveLength(1));
  await waitFor(() =>
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Hold it while I speak" }).checked).toBe(true),
  );
  fireEvent.change(first, { target: { value: "0" } });
  await waitFor(() => expect(of(own)).toHaveLength(2));
  expect(of(own).map(({ body }) => body)).toEqual([
    { Setting: "DictationHoldToTalk", SettingValue: "1", ValueOld: null },
    { Setting: "DictationShowFirst", SettingValue: "AsDictated", ValueOld: "Summary" },
  ]);
});

test("a setting whose answer is lost isn't sent again", async () => {
  const { of } = open("/me?part=commlog", { instead: ({ name }) => (name === set ? lost() : undefined) });
  fireEvent.click(await turnOn(/^Clear End/));
  await screen.findByText(/The answer was lost, so it may have been saved/);
  expect(of(set)).toHaveLength(1);
});

test("a new PIN is asked about, shown once, and is then nowhere", async () => {
  const { of } = open("/me?part=pin");
  await screen.findByText("You have a PIN, since 10/12/2026 9:30 AM.");
  press("Get a new PIN");
  await answer("Cancel");
  expect(of(renew)).toHaveLength(0);
  press("Get a new PIN");
  await answer("Get a new PIN");
  await screen.findByText("481 736");
  await expectNoAxeFaults();
  expect(window.location.href).not.toMatch(/481/);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/481/);
  press("I have memorized it");
  await waitFor(() => expect(screen.queryByText("481 736")).toBeNull());
  await screen.findByText(/since 01\/12\/2027/);
});

test("the answer with the PIN is lost: it asks for the very same one, and who leaves hears what that means", async () => {
  const { of } = open("/me?part=pin", { instead: ({ name }) => (name === renew ? lost() : undefined) });
  await screen.findByText(/You have a PIN/);
  press("Get a new PIN");
  await answer("Get a new PIN");
  await screen.findByText(/^No answer came, so the new PIN may be made already\./);
  expect(of(renew)).toHaveLength(1);
  press("Ask again");
  await waitFor(() => expect(of(renew)).toHaveLength(2));
  const [one, other] = of(renew);
  expect(other?.headers.get("Idempotency-Key")).toBe(one?.headers.get("Idempotency-Key"));
});

const inSetup = "Your e-mail address is changed in Setup.";
const features = [["/emailaddresses", "OwnAddressChecked"]] as const;
const none = { Items: [], Next: null, ServerDateTime: "2027-01-12T09:00:00-08:00" };
const without = ({ name }: { name: string }) => (name === "GET /emailaddresses" ? none : undefined);

test("one's own mail address says when it has to be signed in again", async () => {
  const { of } = open("/me?part=email");
  await screen.findByText("The mail service refused it. Sign in again.");
  expect(of("GET /emailaddresses")[0]?.query).toEqual({ UserNum: "1" });
  await expectNoAxeFaults();
});

test("one's own address is changed here when the server lists OwnAddressChecked, or with Setup", async () => {
  open("/me?part=email", { features });
  await screen.findByRole("button", { name: "Edit" });
  expect(screen.queryByText(inSetup)).toBeNull();
  open("/me?part=email", { has: ["Setup"] });
  await screen.findByRole("button", { name: "Edit" });
  expect(screen.queryByText(inSetup)).toBeNull();
  open("/me?part=email");
  await screen.findByText(inSetup);
  expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
});

test("who has no address adds one when the server lists OwnAddressChecked, or with Setup", async () => {
  open("/me?part=email", { instead: without, features });
  await screen.findByRole("button", { name: "Add" });
  open("/me?part=email", { instead: without, has: ["Setup"] });
  await screen.findByRole("button", { name: "Add" });
  open("/me?part=email", { instead: without });
  await screen.findByText(/You have none/);
  await screen.findByText(inSetup);
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  await expectNoAxeFaults();
});

test("About: the versions, what is down, and the earlier versions", async () => {
  open("/about");
  await screen.findByText("1.4.0, since 12/28/2026");
  await screen.findByText("File store");
  expect(screen.getByText("1.0, Made up 1.2.3")).toBeTruthy();
  press("Earlier versions");
  await screen.findByText("1.3.0");
  await expectNoAxeFaults();
});

test("the speed is measured as often as somebody says, and nothing is changed by it", async () => {
  const { asked } = open("/about");
  await screen.findByText("File store");
  const before = asked.length;
  fireEvent.change(screen.getByLabelText("Round trips"), { target: { value: "0" } });
  expect(screen.getByRole("button", { name: "Measure now" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(screen.getByLabelText("Round trips"), { target: { value: "3" } });
  press("Measure now");
  await screen.findByText("A small question, on average");
  expect(asked.slice(before).map(({ name }) => name)).toEqual(Array(3).fill("GET /health"));
});

test("without an answer the measure says so", async () => {
  let isDown = false;
  open("/about", {
    instead: ({ name }) => {
      if (name === "GET /health" && isDown) throw new Refusal(503, "down", "The server is away");
      return undefined;
    },
  });
  await screen.findByText("File store");
  isDown = true;
  press("Measure now");
  await waitFor(() => expect(screen.getByRole("alert").textContent).not.toBe(""));
});

test("what goes to support can be read first, and has nobody in it", async () => {
  open("/about");
  await screen.findByText("File store");
  press("Measures for support");
  const text = (await screen.findByRole("region", { name: "Measures for support" })).textContent ?? "";
  expect(text).toContain("fileStore: Down");
  expect(text).not.toMatch(/Fran|FRONT-1/);
  fireEvent.click(screen.getByRole("button", { name: "GNU AGPL, version 3" }));
  expect((await screen.findByRole("region", { name: "GNU AGPL, version 3" })).textContent).toContain(
    "GNU AFFERO GENERAL PUBLIC LICENSE",
  );
  fireEvent.click(screen.getByRole("button", { name: "Hide: GNU AGPL, version 3" }));
  expect(screen.queryByRole("region", { name: "GNU AGPL, version 3" })).toBeNull();
});
