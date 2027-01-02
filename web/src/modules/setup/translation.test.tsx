// SPDX-License-Identifier: AGPL-3.0-or-later
// Language Translation: which words show, and what is stored when one types.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { openAt } from "./testing";
import {
  categoriesOf,
  elsewhere,
  linesOf,
  type Translation,
  unusedOf,
  usualCulture,
  type Word,
} from "./translation/words";

const word = (ClassType: string, English: string): Word => ({ LanguageNum: 1, ClassType, English, IsObsolete: false });
const into = (ClassType: string, English: string, Culture: string, text: string): Translation => ({
  LanguageForeignNum: 1,
  ClassType,
  English,
  Culture,
  Translation: text,
  Comments: "",
});

test("words by category, with their own translation and that of another country", () => {
  const words = [word("Statements", "Total"), word("Statements", "Balance"), word("FormX", "Close")];
  const done = [into("Statements", "Balance", "es-MX", "Saldo"), into("Statements", "Total", "fr-CA", "Total")];
  expect(categoriesOf(words, false)).toEqual(["Statements"]);
  expect(categoriesOf(words, true)).toEqual(["FormX", "Statements"]);
  const lines = linesOf(words, done, "Statements", "es-US");
  expect(lines.map((one) => [one.word.English, one.own, one.other?.Translation])).toEqual([
    ["Balance", undefined, "Saldo"],
    ["Total", undefined, undefined],
  ]);
  // Another country's form of the language is enough, another language isn't.
  const unused = (category: string, culture: string) =>
    unusedOf(words, done, category, culture).map((one) => one.English);
  expect(unused("Statements", "es-US")).toEqual(["Total"]);
  expect(unused("Statements", "fr-FR")).toEqual(["Balance"]);
  expect(unused("FormX", "es-US")).toEqual(["Close"]);
  expect(elsewhere(words, done)).toEqual({ count: 2, cultures: ["es-MX", "fr-CA"] });
  expect(elsewhere(unusedOf(words, done, "FormX", "es-US"), done)).toEqual({ count: 0, cultures: [] });
  expect(usualCulture([...done, into("a", "b", "fr-CA", "c")], "es-US")).toBe("fr-CA");
  expect(usualCulture([], "es-US")).toBe("es-US");
});

const typeIn = (word: string, text: string) => {
  const name = `Spanish (United States) of ${word}`;
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}: `) }));
  const field = screen.getByRole("textbox", { name });
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};

test("a translation is typed in the list, and is gone when it is blank", async () => {
  const { last, asked } = openAt("/setup/translation?category=Statements", { has: ["Setup"] });
  const list = await screen.findByRole("table", { name: "Words" });
  expect(within(list).getByText("Saldo total")).toBeTruthy();
  expect(screen.queryByText("Made-up window")).toBeNull();
  await expectNoAxeFaults();
  typeIn("Your next visit", "Su próxima visita");
  await waitFor(() =>
    expect(last("POST /api/v1/languageforeigns")?.body).toEqual({
      ClassType: "Statements",
      English: "Your next visit",
      Culture: "es-US",
      Translation: "Su próxima visita",
      Comments: "",
    }),
  );
  typeIn("Balance", "Saldo nuevo");
  await waitFor(() => expect(last("PUT /api/v1/languageforeigns/{}")?.body).toEqual({ Translation: "Saldo nuevo" }));
  expect(asked.some(({ name }) => name.startsWith("DELETE"))).toBe(false);
});

test("a translation that is made blank is deleted after a question", async () => {
  const { asked } = openAt("/setup/translation?category=sheetDefs", { has: ["Setup"] });
  await screen.findByRole("button", { name: /^Spanish \(United States\) of Signature: Firma/ });
  const deletes = () => asked.filter(({ name }) => name.startsWith("DELETE"));
  typeIn("Signature", "");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await screen.findByText("It isn't deleted.");
  expect(deletes()).toHaveLength(0);
  fireEvent.blur(screen.getByRole("textbox", { name: /of Signature$/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(deletes()).toHaveLength(1));
});

test("what nobody has translated is deleted after a question", async () => {
  const { last } = openAt("/setup/translation?category=Statements", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "Delete Unused" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toMatch(/2 words of Statements without a translation into Spanish/);
  expect(dialog.textContent).not.toMatch(/into another language/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() =>
    expect(last("POST /api/v1/languages/Delete")?.body).toEqual({
      Items: [
        { ClassType: "Statements", English: "Estimated insurance" },
        { ClassType: "Statements", English: "Your next visit" },
      ],
    }),
  );
  await waitFor(() => expect(screen.queryByText("Your next visit")).toBeNull());
});

test("a word that is translated only into another language is deleted too, and the question says so", async () => {
  const { asked, last } = openAt("/setup/translation?category=sheetDefs&language=fr-FR", { has: ["Setup"] });
  const press = async (answer: string) => {
    fireEvent.click(await screen.findByRole("button", { name: "Delete Unused" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toMatch(
      /1 of them has a translation into another language: Spanish \(United States\)\./,
    );
    expect(dialog.textContent).toMatch(/kept, but then show in no list/);
    fireEvent.click(within(dialog).getByRole("button", { name: answer }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };
  await press("Cancel");
  expect(asked.some(({ name }) => name === "POST /api/v1/languages/Delete")).toBe(false);
  await press("Delete");
  await waitFor(() =>
    expect(last("POST /api/v1/languages/Delete")?.body?.Items).toContainEqual({
      ClassType: "sheetDefs",
      English: "Signature",
    }),
  );
  expect(asked.some(({ name }) => name.startsWith("DELETE"))).toBe(false);
});

test("without the right nothing can be typed", async () => {
  openAt("/setup/translation?category=Statements", { has: [] });
  await screen.findByRole("table", { name: "Words" });
  expect(screen.queryByRole("button", { name: /Your next visit: .*Change it/ })).toBeNull();
});
