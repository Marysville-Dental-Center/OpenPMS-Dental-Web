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
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("My settings");
  expect(screen.getByRole("link", { name: "Me" }).getAttribute("aria-current")).toBe("page");
  await expectNoAxeFaults();
});

test("a setting that is there or not: switched on with an empty text, and off by taking it away", async () => {
  const { of, prefs } = open("/me?part=view");
  fireEvent.click(await turnOn(/^Close\/Log off message is suppressed/));
  await waitFor(() => expect(prefs().some((one) => one.FkeyType === "SuppressLogOffMessage")).toBe(true));
  const one = await turnOn(/^Close\/Log off message is suppressed/);
  await waitFor(() => expect(one.checked).toBe(true));
  await expectNoAxeFaults();
  fireEvent.click(one);
  await waitFor(() => expect(one.checked).toBe(false));
  expect(of(set).map(({ body }) => body)).toEqual([
    { Items: [{ FkeyType: "SuppressLogOffMessage", ValueString: "" }] },
    { Items: [{ FkeyType: "SuppressLogOffMessage", ValueString: null }] },
  ]);
});

test("commlogs: what nobody has chosen is on, and a choice is 1 or 0", async () => {
  const { of } = open("/me?part=commlog");
  const date = await turnOn(/^Date \/ Time/);
  await waitFor(() => expect(date.checked).toBe(true));
  const note = await turnOn(/^Note/);
  await waitFor(() => expect(note.checked).toBe(false));
  fireEvent.click(note);
  await waitFor(() => expect(note.checked).toBe(true));
  expect(of(set)[0]?.body).toEqual({ Items: [{ FkeyType: "CommlogPersistClearNote", ValueString: "1" }] });
});

test("a setting whose answer is lost isn't sent again", async () => {
  const { of } = open("/me?part=commlog", { instead: ({ name }) => (name === set ? lost() : undefined) });
  fireEvent.click(await turnOn(/^End/));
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

test("one's own mail address says when it has to be signed in again", async () => {
  const { of } = open("/me?part=email");
  await screen.findByText("The mail service refused it. Sign in again.");
  expect(of("GET /emailaddresses")[0]?.query).toEqual({ UserNum: "1" });
  // Changing one needs the permission Setup; looking at it doesn't.
  expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
  await expectNoAxeFaults();
});

test("who has no address needs the permission to get one", async () => {
  const none = { Items: [], Next: null, ServerDateTime: "2027-01-12T09:00:00-08:00" };
  open("/me?part=email", { instead: ({ name }) => (name === "GET /emailaddresses" ? none : undefined) });
  await screen.findByText(/You have none/);
  expect(screen.getByRole("button", { name: "Add" }).getAttribute("aria-disabled")).toBe("true");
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
