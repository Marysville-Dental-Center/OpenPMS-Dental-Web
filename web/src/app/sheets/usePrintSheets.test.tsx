// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a sheet is printed that has more words than place, one is told which, and what its PDF does with them.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AskProvider } from "../../ui/Dialog";
import type { Filled, SheetField } from "./drawing";
import { usePrintSheets } from "./usePrintSheets";

const text = (FieldValue: string, more: SheetField = {}): SheetField => ({
  FieldType: "StaticText",
  FieldValue,
  FontName: "Arial",
  FontSize: 9,
  Width: 300,
  Height: 15,
  ...more,
});
const sheet = (...Fields: SheetField[]): Filled => ({ Sheet: { SheetType: "Consent" }, Fields });
const long = "Made-up first line\nsecond line\nthird line";

function Page({ one, onEnd }: { one: Filled; onEnd: (how: string) => void }) {
  const { put, paper } = usePrintSheets();
  const go = () =>
    put([one]).then(
      () => onEnd("printed"),
      (error: Error) => onEnd(error.message),
    );
  return (
    <>
      <button type="button" onClick={go}>
        Go
      </button>
      {paper}
    </>
  );
}

function open(one: Filled) {
  const print = vi.fn(() => window.dispatchEvent(new Event("afterprint")));
  vi.stubGlobal("print", print);
  const ended: string[] = [];
  render(
    <AskProvider>
      <Page one={one} onEnd={(how) => ended.push(how)} />
    </AskProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  return { print, ended };
}

test("a text that is longer than its place is named, and printed once somebody has said so", async () => {
  const label = sheet(text(long));
  const { print, ended } = open({ ...label, Sheet: { ...label.Sheet, SheetType: "LabelPatient" } });
  const question = await screen.findByText(/“Made-up first line second line third line”/);
  expect(question.textContent).toMatch(/the copy that is filed, ends there/);
  expect(print).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  await waitFor(() => expect(ended).toEqual(["printed"]));
});

test("of a prescription it says that the place grows in a PDF", async () => {
  const rx = sheet(text(long));
  open({ ...rx, Sheet: { ...rx.Sheet, SheetType: "Rx" } });
  const question = await screen.findByText(/“Made-up first line second line third line”/);
  expect(question.textContent).toMatch(/the place grows, and what is below moves down/);
});

test("who cancels prints nothing", async () => {
  const { print, ended } = open(sheet(text(long)));
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(ended).toEqual(["It was cancelled."]));
  expect(print).not.toHaveBeenCalled();
});

test("where all fits, or grows, nobody is asked", async () => {
  const { print, ended } = open(sheet(text("one line"), text(long, { YPos: 50, GrowthBehavior: "DownGlobal" })));
  await waitFor(() => expect(ended).toEqual(["printed"]));
  expect(print).toHaveBeenCalledTimes(1);
});
