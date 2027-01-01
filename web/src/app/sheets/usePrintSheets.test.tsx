// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a sheet is printed that has more words than place, one is told which fields; a prescription that would lack a part isn't printed.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AskProvider } from "../../ui/Dialog";
import { NoticeProvider } from "../notice";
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

function Page({ all, onEnd }: { all: readonly Filled[]; onEnd: (how: string) => void }) {
  const { put, paper } = usePrintSheets();
  const go = () =>
    put(all).then(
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

function open(...all: Filled[]) {
  const print = vi.fn(() => window.dispatchEvent(new Event("afterprint")));
  vi.stubGlobal("print", print);
  const ended: string[] = [];
  render(
    <NoticeProvider>
      <AskProvider>
        <Page all={all} onEnd={(how) => ended.push(how)} />
      </AskProvider>
    </NoticeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  return { print, ended };
}

const onAppointment = (...fields: SheetField[]): Filled => ({
  Sheet: { SheetType: "LabelAppointment" },
  Fields: fields,
});
const label = (...fields: SheetField[]): Filled => ({ Sheet: { SheetType: "LabelPatient" }, Fields: fields });
const rx = (...fields: SheetField[]): Filled => ({ Sheet: { SheetType: "Rx" }, Fields: fields });
const output = (FieldName: string, FieldValue: string, more: SheetField = {}) =>
  text(FieldValue, { FieldType: "OutputText", FieldName, ...more });

test("a text that is longer than its place is named, and ends there once somebody has said so", async () => {
  const { print, ended } = open(
    onAppointment(output("nameFL", long)),
    onAppointment(output("nameFL", long), output("address", long, { YPos: 50 })),
  );
  const question = await screen.findByText(/will be missing on paper/);
  expect(question.textContent).toContain("the patient's name (2 sheets), the patient's address (1 sheet).");
  expect(print).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  await waitFor(() => expect(ended).toEqual(["printed"]));
  expect(print).toHaveBeenCalledTimes(1);
});

test("a prescription that would lack a part of what is prescribed isn't printed, and nobody is asked", async () => {
  const { print, ended } = open(rx(output("Sig", long), output("pat.nameFL", long, { YPos: 50 })));
  await waitFor(() => expect(ended).toHaveLength(1));
  expect(ended[0]).toMatch(/^Nothing is printed.*into its field: the directions\. Shorten/);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(print).not.toHaveBeenCalled();
});

test("of a long name on a prescription somebody is asked, and a text that fits when it is smaller is just printed", async () => {
  const { ended } = open(
    rx(output("pat.nameFL", long), output("Sig", "one\ntwo", { YPos: 50, FontSize: 11, Height: 27 })),
  );
  expect((await screen.findByText(/will be missing on paper/)).textContent).toContain("field: the patient's name.");
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  await waitFor(() => expect(ended).toEqual(["printed"]));
});

test("a label without its city line isn't printed, and the person hears whose it is", async () => {
  const many = output("cityStateZip", long, { YPos: 50 });
  const { print, ended } = open(label(output("nameFL", "Maria Muster"), many), label(output("nameFL", "Max Muster")));
  await waitFor(() => expect(ended).toHaveLength(1));
  expect(ended[0]).toBe(
    "The city line doesn't fit on the label of Maria Muster. Shorten the address, or use a larger label.",
  );
  expect(print).not.toHaveBeenCalled();
});

test("a label without room even for the initial and the last name isn't printed, and nobody is asked", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ PatNum: 912, FName: "Maximiliana", MiddleI: "Wilhelmina Q", LName: "Papertrail-Longlastname" }),
  );
  const one = label(output("nameFL", "Maximiliana Papertrail-Longlastname", { Width: 40 }));
  const { ended } = open({ ...one, Sheet: { ...one.Sheet, PatNum: 912 } });
  await waitFor(() => expect(ended).toHaveLength(1));
  expect(ended[0]).toMatch(/^Nothing is printed.*the patient's name\./);
});

test("on a laboratory slip a first name doesn't become an initial, and a label isn't printed with half a name that nobody knows", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ PatNum: 912, FName: "Maximiliana", LName: "Papertrail-Longlastname" }),
  );
  const name = text("Patient: Maximiliana Papertrail-Longlastname", { Width: 160 });
  const of = (SheetType: "LabSlip" | "RoutingSlip") => open({ Sheet: { SheetType, PatNum: 912 }, Fields: [name] });
  const slip = of("LabSlip");
  await waitFor(() => expect(slip.ended).toHaveLength(1));
  expect(slip.ended[0]).toMatch(/^Nothing is printed/);
  cleanup();
  const other = of("RoutingSlip");
  fireEvent.click(await screen.findByRole("button", { name: "Print" }));
  await waitFor(() => expect(other.ended).toEqual(["printed"]));
  cleanup();
  const unknown = open(label(output("nameFL", "Invented Oral Surgery Center of the Valley", { Width: 60 })));
  await waitFor(() => expect(unknown.ended).toHaveLength(1));
  expect(unknown.ended[0]).toMatch(/^Nothing is printed.*the patient's name\./);
});

test("of the patient's name the initial and the last one are never what is missing", async () => {
  const fetched = vi.fn(async () =>
    Response.json({ PatNum: 912, FName: "Maximiliana", MiddleI: "Wilhelmina Q", LName: "Papertrail-Longlastname" }),
  );
  vi.stubGlobal("fetch", fetched);
  const name = "Dr. Maximiliana Wilhelmina Q Papertrail-Longlastname";
  const one = label(output("nameFL", name, { Width: 120 }));
  const { ended } = open({ ...one, Sheet: { ...one.Sheet, PatNum: 912 } });
  const texts: (string | null)[] = [];
  vi.stubGlobal("print", () => {
    texts.push(...[...document.querySelectorAll("[data-paper] text")].map((line) => line.textContent));
    window.dispatchEvent(new Event("afterprint"));
  });
  fireEvent.click(await screen.findByRole("button", { name: "Print" }));
  await waitFor(() => expect(ended).toEqual(["printed"]));
  expect(texts).toEqual(["M. Papertrail-Longlastname"]);
  expect(fetched).toHaveBeenCalledTimes(1);
});

test("a font that nobody has is told, and another one printed", async () => {
  const { ended } = open(label(output("nameFL", "one line", { FontName: "Nobody Sans" })));
  await screen.findByText(/asks for a font that the web app doesn't have: Nobody Sans\./);
  await waitFor(() => expect(ended).toEqual(["printed"]));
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
