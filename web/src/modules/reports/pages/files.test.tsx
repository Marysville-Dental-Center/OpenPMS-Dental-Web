// SPDX-License-Identifier: AGPL-3.0-or-later
// The reports that become files: the two for Arizona, and UDS+ with the setup of its lines. And those that become postcards and labels.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { udsSetup } from "../made-up/files.mjs";
import { definitionList, run } from "../made-up/runs.mjs";
import { type Answers, type Asked, refuse, serve } from "../testing";

giveSizes();

let asked: Asked[];
let answers: Answers;
let granted: string[];
let setup: string;
let kept: { name: string; file: Blob }[];
const today = "2027-01-12";
const sent = (name: string) => asked.filter((one) => one.name === name).map(({ body }) => body);

beforeEach(() => {
  cleanup();
  vi.restoreAllMocks();
  granted = ["Reports", "PatientDOBView", "Setup", "FamilyModule"];
  setup = udsSetup;
  kept = [];
  answers = {
    "GET /reports": definitionList,
    "POST /records/Names": ({ Records }) => ({
      References: (Records as { Num: number }[]).map((one) => ({ ...one, Name: `Sample, Person ${one.Num}` })),
    }),
    "POST /preferences/Save": () => ({ Items: [] }),
  };
  for (const { Report } of definitionList().Items)
    answers[`POST /reports/${Report}/Run`] = (body) => run(Report, body, today);
  let file = new Blob();
  vi.spyOn(URL, "createObjectURL").mockImplementation((made) => {
    file = made as Blob;
    return "blob:made";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    kept.push({ name: this.download, file });
  });
});

const start = async (address: string, title: string) => {
  asked = serve(
    () => granted.map((PermType) => ({ PermType })),
    () => answers,
    {
      Prefs: [
        { PrefName: "EasyNoClinics", ValueString: "1" },
        { PrefName: "UdsPlusDentalLineCodes", ValueString: setup },
      ],
    },
  );
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: title });
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("the eligibility file is made when one asks for it, and what was left out stands below", async () => {
  await start("/reports/eligibility-file", "Eligibility File");
  const button = await screen.findByRole("button", { name: "Save File" });
  expect(sent("POST /reports/EligibilityFile/Run")).toEqual([]);
  fireEvent.click(button);
  const list = await screen.findByRole("grid", { name: "What was wrong or changed" });
  expect(sent("POST /reports/EligibilityFile/Run")).toEqual([{ DateFrom: "2026-12-12", DateTo: today, Wait: 2 }]);
  expect(screen.getByText("ApcEligibility.txt is on this computer now, with 1 line. 2 lines left out.")).toBeTruthy();
  expect(kept.map(({ name }) => name)).toEqual(["ApcEligibility.txt"]);
  // No mark before the first place, and each line with its end.
  expect(await kept[0]?.file.text()).toMatch(/^000000123456789.*A\r\n$/);
  await within(list).findAllByText("Sample, Person 913");
  expect(within(list).getAllByText("Left out").length).toBe(3);
  await expectNoAxeFaults();

  // Another period: what was said of the last one is gone.
  press("Later");
  await waitFor(() => expect(screen.queryByRole("grid", { name: "What was wrong or changed" })).toBeNull());
});

test("nothing is saved without a line, without the payment type, or without the right for birth dates", async () => {
  const whole = run("EncounterFile", {}, today);
  answers["POST /reports/EncounterFile/Run"] = () => ({ ...whole, Notes: ["SetupMissing"] });
  await start("/reports/encounter-file?from=2027-01-01&to=2027-01-05", "Encounter File");
  fireEvent.click(await screen.findByRole("button", { name: "Save File" }));
  await screen.findByText(/exactly one payment type with the name NOAH/);
  answers["POST /reports/EncounterFile/Run"] = () => ({
    ...whole,
    Tables: whole?.Tables.map((table) => ({ ...table, Rows: [], Count: 0 })),
  });
  press("Save File");
  await screen.findByText("No file was saved: there is no line for it.");
  answers["POST /reports/EncounterFile/Run"] = () => refuse(503, "unavailable");
  press("Save File");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(kept).toEqual([]);

  cleanup();
  granted = ["Reports"];
  await start("/reports/encounter-file", "Encounter File");
  fireEvent.click(await screen.findByRole("button", { name: "Save File" }));
  expect(sent("POST /reports/EncounterFile/Run")).toEqual([]);
});

test("UDS+ has all lines together below the lines, and its file with each visit", async () => {
  await start("/reports/uds-plus?from=2026-01-01&to=2026-12-31", "FQHC UDS+ Dental Services");
  const list = await screen.findByRole("grid", { name: "FQHC UDS+ Dental Services" });
  const last = within(list).getByText("Any line (each visit and patient once)").closest('[role="row"]');
  expect(last?.textContent).toContain("2,894");
  expect(screen.getByText("4 set up, 1 without codes")).toBeTruthy();
  expect(screen.queryByText("Show each visit")).toBeNull();
  await expectNoAxeFaults();
  press("Save File");
  await waitFor(() => expect(kept.map(({ name }) => name)).toEqual(["UdsPlusDental_20260101_20261231.csv"]));
  expect(sent("POST /reports/UdsPlus/Run").at(-1)).toEqual({
    DateFrom: "2026-01-01",
    DateTo: "2026-12-31",
    Options: { IncludeVisits: true },
    Wait: 2,
  });
  expect((await kept[0]?.file.text())?.split("\r\n")).toHaveLength(5);
});

test("the setup of UDS+ takes lines and codes, says what is wrong, and runs the report again", async () => {
  await start("/reports/uds-plus", "FQHC UDS+ Dental Services");
  await screen.findByRole("grid", { name: "FQHC UDS+ Dental Services" });
  press("Setup");
  const codes = await screen.findByLabelText("Procedure Codes of 30");
  await expectNoAxeFaults();
  fireEvent.change(codes, { target: { value: "EX9-EX1" } });
  press("Add Table 6A Lines");
  expect(screen.getByText(/added without codes/)).toBeTruthy();
  press("Delete 27");
  press("Add");
  press("Save");
  expect(await screen.findByText('"EX9-EX1": the range starts after it ends.')).toBeTruthy();
  expect(sent("POST /preferences/Save")).toEqual([]);

  const runs = sent("POST /reports/UdsPlus/Run").length;
  fireEvent.change(screen.getByLabelText("Procedure Codes of 30"), { target: { value: " EX120 " } });
  press("Save");
  await waitFor(() => expect(sent("POST /preferences/Save")).toHaveLength(1));
  const [item] = (sent("POST /preferences/Save")[0] as { Items: { ValueString: string; ValueOld: string }[] }).Items;
  expect(item?.ValueOld).toBe(udsSetup);
  const { Lines } = JSON.parse(item?.ValueString ?? "") as { Lines: { Line: string; Codes: string }[] };
  expect(Lines.map(({ Line, Codes }) => `${Line} ${Codes}`)).toEqual([
    "28 EX001-EX009",
    "29 EX110, EX111",
    "30 EX120",
    "32 EX2*",
    "31 ",
    "33 ",
    "34 ",
  ]);
  await waitFor(() => expect(sent("POST /reports/UdsPlus/Run").length).toBe(runs + 1));

  // The panel stays open, and the next save knows what the last one has stored.
  press("Delete 34");
  press("Save");
  await waitFor(() => expect(sent("POST /preferences/Save")).toHaveLength(2));
  const [, second] = sent("POST /preferences/Save") as { Items: { ValueOld: string }[] }[];
  expect(second?.Items[0]?.ValueOld).toBe(item?.ValueString);
});

test("a setup that nobody can read is said, and no file can be made of it", async () => {
  setup = "{";
  await start("/reports/uds-plus", "FQHC UDS+ Dental Services");
  expect(await screen.findByText("The setup can't be read")).toBeTruthy();
  press("Save File");
  expect(kept).toEqual([]);
  press("Setup");
  expect(await screen.findByText(/Saving here replaces it/)).toBeTruthy();
});

test("birthday postcards: the message, how the first one reads, and the cards on paper", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  await start("/reports/birthdays", "Birthdays");
  await screen.findByRole("grid", { name: "Birthdays" });
  press("Postcards");
  const panel = await screen.findByRole("complementary", { name: "Birthday Postcards" });
  await expectNoAxeFaults();
  press("Next");
  expect(screen.getByRole("complementary", { name: "Birthday Postcards" })).toBeTruthy();
  fireEvent.change(within(panel).getByLabelText("Message"), { target: { value: "Dear ?FName, happy ?AgeOrdinal!" } });
  expect(within(panel).getByText("Dear Addie, happy 43rd!")).toBeTruthy();
  press("Save Message");
  await waitFor(() =>
    expect(sent("POST /preferences/Save")).toEqual([
      {
        Items: [{ PrefName: "BirthdayPostcardMsg", ValueString: "Dear ?FName, happy ?AgeOrdinal!", ValueOld: null }],
      },
    ]),
  );
  press("Next");
  expect(await screen.findByText("Finn Blank")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: /^Print/ }).at(-1) as HTMLElement);
  await waitFor(() => expect(print).toHaveBeenCalled());
  expect(sent("POST /audit/trail/Printing")).toEqual([{ Kind: "BirthdayPostcards", Action: "Previewed" }]);
  expect(document.querySelector("[data-paper]")?.textContent).toContain("Dear Dan, happy 11th!");
});

test("letters from the Treatment Finder are for the marked patients, each once", async () => {
  await start("/reports/treatment-finder", "Treatment Finder");
  const list = await screen.findByRole("grid", { name: "Treatment Finder" });
  fireEvent.click(within(list).getByRole("checkbox", { name: "Select all" }));
  press("Letters");
  const panel = await screen.findByRole("complementary", { name: "Letters" });
  expect(within(panel).getByText("3 patients")).toBeTruthy();
});

test("labels from the Treatment Finder go to the marked patients", async () => {
  await start("/reports/treatment-finder", "Treatment Finder");
  const list = await screen.findByRole("grid", { name: "Treatment Finder" });
  expect(screen.queryByRole("button", { name: "Labels" })).toBeNull();
  fireEvent.click(within(list).getByRole("checkbox", { name: "Select all" }));
  press("Labels");
  const panel = await screen.findByRole("complementary");
  expect(within(panel).getByText(/3 labels/)).toBeTruthy();
  await expectNoAxeFaults();
});
