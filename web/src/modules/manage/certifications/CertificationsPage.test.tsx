// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { openAt } from "../testing";
import { type Cert, holdersOf, inOrder, placesAfter, rowsOf } from "./certifications";

giveSizes();
const has = ["CertificationSetup", "CertificationEmployee"];
type Within = ReturnType<typeof within>;
const press = (of: Within, name: string) => fireEvent.click(of.getByRole("button", { name }));
const type = (of: Within, name: string | RegExp, value: string) =>
  fireEvent.change(of.getByRole("textbox", { name }), { target: { value } });
const rowOf = async (text: string) =>
  (await screen.findByRole("rowheader", { name: text })).closest("tr") as HTMLElement;
const main = () => within(screen.getByRole("main"));

test("the order of the categories and of the certifications in them, without what is hidden", () => {
  const cert = (CertNum: number, CertCategoryNum: number, ItemOrder: number, more: Partial<Cert> = {}): Cert => ({
    CertNum,
    CertCategoryNum,
    ItemOrder,
    ...more,
  });
  const categories = [
    { DefNum: 2, ItemName: "Safety" },
    { DefNum: 1, ItemName: "Clinical" },
  ];
  const certs = [cert(1, 1, 0), cert(2, 2, 1), cert(3, 2, 0), cert(4, 2, 2, { IsHidden: true }), cert(5, 9, 0)];
  const numbers = (all: readonly Cert[]) => all.map(({ CertNum }) => CertNum);
  expect(numbers(inOrder(certs, categories))).toEqual([3, 2, 1]);
  const done = [
    { CertNum: 1, DateCompleted: "2026-01-01" },
    { CertNum: 2, DateCompleted: "2026-05-01" },
  ];
  const shown = (how: object) =>
    numbers(
      rowsOf(certs, categories, done, { categories: new Set(), onlyOpen: false, byDate: false, ...how }).map(
        ({ cert: one }) => one,
      ),
    );
  expect(shown({ byDate: true })).toEqual([2, 1, 3]);
  expect(shown({ onlyOpen: true, byDate: true })).toEqual([3]);
  expect(shown({ categories: new Set([1]) })).toEqual([1]);
  expect(placesAfter([cert(3, 2, 0), cert(2, 2, 1), cert(4, 2, 5)], 1, -1)).toEqual([
    { CertNum: 2, ItemOrder: 0 },
    { CertNum: 3, ItemOrder: 1 },
    // A hole that a deleted one has left is closed with it.
    { CertNum: 4, ItemOrder: 2 },
  ]);
  const employee = (EmployeeNum: number, FName: string, IsHidden = false) =>
    ({ EmployeeNum, FName, LName: "Example", IsHidden }) as Parameters<typeof holdersOf>[1][number];
  const people = [employee(1, "Milo"), employee(2, "Ivy"), employee(3, "Gone", true)];
  const held = [1, 2, 3].map((EmployeeNum) => ({ EmployeeNum, DateCompleted: `2026-0${EmployeeNum}-01` }));
  expect(holdersOf(held, people, false).map(({ name }) => name)).toEqual(["Ivy Example", "Milo Example"]);
});

test("an employee's completions: a date is entered in its line, never one ahead", async () => {
  const { of, certifications } = openAt("/certifications", { has });
  const hygiene = await rowOf("Hand hygiene");
  expect(within(hygiene).getByRole("button", { name: "Edit Hand hygiene" }).getAttribute("aria-disabled")).toBe("true");
  press(main(), "Fran Dummy");
  await waitFor(async () => expect((await rowOf("Emergency drill")).textContent).toContain("With the whole team"));
  await expectNoAxeFaults(document.body);
  press(main(), "Edit Hand hygiene");
  type(main(), "Date", "01/13/2027");
  press(main(), "Save");
  await screen.findByText("Date can not be greater than today.");
  press(main(), "Today");
  type(main(), "Note", "Shown by Milo");
  press(main(), "Save");
  await screen.findByText("The completion is saved.");
  expect(of("POST /certemployees").map(({ body }) => body)).toEqual([
    { CertNum: 2, EmployeeNum: 1, DateCompleted: "2027-01-12", Note: "Shown by Milo" },
  ]);
  expect(certifications.completed).toHaveLength(4);
});

test("a completion is changed with its version, and deleted after a question", async () => {
  const { asked } = openAt("/certifications?employee=1", { has });
  await waitFor(async () => expect((await rowOf("Emergency drill")).textContent).toContain("With the whole team"));
  press(main(), "Edit Emergency drill");
  await screen.findByRole("textbox", { name: "Note" });
  type(main(), "Note", "Again");
  press(main(), "Save");
  await waitFor(async () => expect((await rowOf("Emergency drill")).textContent).toContain("Again"));
  const sent = asked.find(({ name }) => name === "PUT /certemployees/11");
  expect(sent?.headers.get("If-Match")).toMatch(/^"\d+"$/);
  press(main(), "Edit Emergency drill");
  await screen.findByRole("button", { name: "Delete" });
  press(main(), "Delete");
  press(within(await screen.findByRole("dialog")), "Delete");
  await waitFor(async () => expect((await rowOf("Emergency drill")).textContent).not.toContain("Again"));
});

test("who has completed one, by name or by date", async () => {
  openAt("/certifications?view=complete", { has });
  const rows = async () => {
    await screen.findByRole("rowheader", { name: /Fran/ });
    return screen.getAllByRole("rowheader").map((one) => one.textContent);
  };
  const byName = await rows();
  expect(byName).toHaveLength(2);
  await expectNoAxeFaults(document.body);
  fireEvent.click(screen.getByRole("checkbox", { name: "Sort By Date Completed" }));
  expect((await rows())[1]).toMatch(/Fran/);
});

test("the setup: the order, a new one, and one in use isn't deleted", async () => {
  const { of, certifications } = openAt("/certifications", { has });
  await rowOf("Hand hygiene");
  press(main(), "Setup");
  const setup = within(await screen.findByRole("complementary", { name: "Certification Setup" }));
  await expectNoAxeFaults(document.body);
  press(setup, "Move Hand hygiene up");
  await waitFor(() =>
    expect(of("POST /certs/Reorder")[0]?.body).toEqual({
      Items: [
        { CertNum: 2, ItemOrder: 0 },
        { CertNum: 1, ItemOrder: 1 },
      ],
    }),
  );
  press(setup, "Emergency drill");
  await waitFor(() => expect(setup.getByRole("button", { name: "Delete" }).getAttribute("aria-disabled")).toBe("true"));
  press(setup, "Cancel");
  press(setup, "Add");
  press(setup, "Save");
  await setup.findByText("Description cannot be blank.");
  type(setup, /Description/, "Fire extinguisher");
  press(setup, "Save");
  await screen.findByText("The certification is saved.");
  expect(certifications.certs.at(-1)).toMatchObject({ Description: "Fire extinguisher", CertCategoryNum: 881 });
  await rowOf("Fire extinguisher");
});
