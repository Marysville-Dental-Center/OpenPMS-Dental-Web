// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Lost, openAt } from "../testing";

giveSizes();
const people = [
  { PatNum: 912, LName: "Demo", FName: "Ines", Preferred: "", MiddleI: "", Birthdate: "1980-04-02" },
  { PatNum: 501, LName: "Muster", FName: "Paul", Preferred: "", MiddleI: "", Birthdate: "1970-04-02" },
];
type Instead = NonNullable<Parameters<typeof openAt>[1]>["instead"];
const openKiosk = (given: { has?: string[]; instead?: Instead } = {}) =>
  openAt("/kiosk", {
    has: given.has ?? ["Setup"],
    instead: (one) =>
      given.instead?.(one) ??
      (one.name === "POST /patients/Search"
        ? {
            Items: people.filter(({ PatNum, LName }) =>
              one.body.PatNums
                ? one.body.PatNums.includes(PatNum)
                : JSON.stringify(one.body).toLowerCase().includes(LName.toLowerCase()),
            ),
            HasMore: false,
          }
        : undefined),
  });
const button = (name: string) => screen.findByRole("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
const isOff = async (name: string) => (await button(name)).getAttribute("aria-disabled") === "true";
async function choose(name: string) {
  fireEvent.click(await screen.findByRole("combobox", { name: "Patient" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Search Patient" }), { target: { value: name } });
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

test("who is on each kiosk, and that nobody is loaded before somebody is chosen", async () => {
  openKiosk();
  const row = (await screen.findByRole("rowheader", { name: "KIOSK-1" })).closest("tr") as HTMLElement;
  expect(row.textContent).toContain("Model, Carla");
  expect(row.textContent).toContain("Medical History");
  expect(screen.getByText("Not running any more")).toBeTruthy();
  expect(await isOff("Load KIOSK-2")).toBe(true);
  expect(await isOff("Start a kiosk on this computer")).toBe(true);
  await expectNoAxeFaults(document.body);
});

test("a patient with forms is loaded, one without isn't", async () => {
  const { of, kiosks } = openKiosk();
  await choose("Muster");
  await screen.findByText("No form waits for this patient.");
  expect(await isOff("Load KIOSK-2")).toBe(true);
  await choose("Demo");
  await screen.findByText("Consent");
  await press("Load KIOSK-2");
  await button("Clear KIOSK-2");
  expect(of("POST /frontdesk/kiosks/2/Load").map(({ body }) => body)).toEqual([{ PatNum: 912 }]);
  expect(kiosks.kiosks[1]?.PatNum).toBe(912);
});

test("somebody else was faster: it is said, and the kiosk shows who is on it", async () => {
  const { kiosks } = openKiosk();
  await choose("Demo");
  await screen.findByText("Consent");
  const second = kiosks.kiosks[1];
  if (second) second.PatNum = 440;
  await press("Load KIOSK-2");
  await screen.findByText("Another patient is on this kiosk by now. Clear it first.");
  await button("Clear KIOSK-2");
});

test("clearing asks first, and names who was on it", async () => {
  const { of } = openKiosk();
  await press("Clear KIOSK-1");
  const question = within(await screen.findByRole("dialog"));
  fireEvent.click(question.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /frontdesk/kiosks/1/Clear")).toEqual([]);
  await press("Clear KIOSK-1");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Clear" }));
  await button("Load KIOSK-1");
  expect(of("POST /frontdesk/kiosks/1/Clear").map(({ body }) => body)).toEqual([{ PatNum: 440 }]);
});

test("a row is deleted after a question; after a lost answer the same goes again", async () => {
  let isLost = true;
  const { of } = openKiosk({
    instead: ({ name }) => {
      if (name !== "DELETE /frontdesk/kiosks/3" || !isLost) return;
      isLost = false;
      throw new Lost(true);
    },
  });
  await press("More for HYGIENE-ROOM");
  fireEvent.click(await screen.findByRole("menuitem", { name: /Delete/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await screen.findByText(/^No answer came, so it may be done already\./);
  await press("Try again");
  await waitFor(() => expect(screen.queryByRole("rowheader", { name: "SERVER-2" })).toBeNull());
  const [first, second] = of("DELETE /frontdesk/kiosks/3");
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
});

test("the password is sent and never shown; without Setup it can't be changed", async () => {
  const saved = (one: { name: string }) =>
    one.name === "POST /preferences/Save" ? { Changed: [], ProgramSettingsChanged: [] } : undefined;
  const { of } = openKiosk({ instead: saved });
  const field = (await screen.findByLabelText("Password", { selector: "input" })) as HTMLInputElement;
  expect(field.type).toBe("password");
  expect(await isOff("Save Password")).toBe(true);
  fireEvent.change(field, { target: { value: "made-up" } });
  await press("Save Password");
  await screen.findByText("The password is saved.");
  expect(field.value).toBe("");
  expect(of("POST /preferences/Save").map(({ body }) => body)).toEqual([
    { Items: [{ PrefName: "TerminalClosePassword", ValueString: "made-up" }] },
  ]);
  openKiosk({ has: [] });
  expect(await isOff("Save Password")).toBe(true);
});
