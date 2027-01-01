// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel "Letters and labels" as another module opens it: what one sees, what goes to the API, and that nothing goes twice.
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import Letters from "./panels/letters";
import { type Asked, open, refuse, savedByColleague } from "./testing";

giveSizes();
let downloads: string[];
let print: ReturnType<typeof vi.fn>;
beforeEach(() => {
  downloads = [];
  print = vi.fn(() => void setTimeout(() => window.dispatchEvent(new Event("afterprint"))));
  vi.stubGlobal("print", print);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Inputs = Parameters<typeof Letters>[0]["inputs"];
const start = (inputs: Inputs, how?: Parameters<typeof open>[1]) =>
  open(({ open: show, close }) => void show(<Letters inputs={inputs} onClose={close} />), how);
const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
const isFree = (name: string) => {
  const button = screen.getByRole("button", { name });
  return !button.hasAttribute("disabled") && button.getAttribute("aria-disabled") !== "true";
};
/** What the button is described by. */
const said = (button: HTMLElement) =>
  document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent ?? button.title;
const choose = async (label: string, text: string) => {
  const field = (await screen.findByLabelText(label)) as HTMLSelectElement;
  const option = [...field.options].find((one) => one.text === text);
  fireEvent.change(field, { target: { value: option?.value } });
};
const shows = (text: string | RegExp) => screen.findByText(text);

test("a letter to the patient opens filled on the page for forms", async () => {
  const { router } = await start({ PatNum: 912 });
  await press("Patient Letter");
  await waitFor(() => expect(router.history.location.href).toBe("/forms/0?PatNum=912&BuiltIn=PatientLetter"));
});

test("a label: seen, entered in the audit trail, and printed", async () => {
  const { of } = await start({ PatNum: 912, tab: "labels" });
  await shows("12 Example Street");
  fireEvent.click(await screen.findByLabelText(/Dana Pattern, DDS/));
  await shows("3 Example Court");
  await expectNoAxeFaults(document.body);
  await press("Print Label");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  // It is about a referral, so the patient has no line.
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
    { Kind: "Sheet", Action: "Printed", Date: "2026-12-31", Name: "Label Referral" },
  ]);
});

test("a label for somebody without an address says so before it is printed", async () => {
  const field = { FieldType: "OutputText", XPos: 25, Width: 300, Height: 19 };
  await start(
    { PatNum: 912, tab: "labels" },
    {
      instead: ({ name }) =>
        name === "POST /sheets/Fill"
          ? {
              Sheet: { Width: 108, Height: 346, IsLandscape: true },
              Fields: [
                { ...field, FieldName: "nameFL", FieldValue: "Ines Demo", YPos: 10 },
                { ...field, FieldName: "cityStateZip", FieldValue: ",  ", YPos: 30 },
              ],
              Grids: [],
            }
          : undefined,
    },
  );
  await shows("Left empty, as nothing is known: city state zip.");
});

test("a birth date is covered on the screen and whole on the paper", async () => {
  await start({ PatNum: 912, tab: "labels" });
  fireEvent.click(await screen.findByLabelText(/^Radiograph/));
  await shows("BDay: x/x/xxxx");
  await shows(/covered on the screen/);
  print.mockImplementation(() => {
    expect(document.querySelector("[data-paper]")?.textContent).toContain("BDay: 4/3/1984");
    window.dispatchEvent(new Event("afterprint"));
  });
  await press("Print Label");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
});

test("a label that can't be entered isn't printed", async () => {
  await start(
    { PatNum: 912, tab: "labels" },
    {
      instead: ({ name }) => {
        if (name === "POST /audit/trail/Printing") throw refuse(503, "unavailable", "Not now");
        return undefined;
      },
    },
  );
  await shows("12 Example Street");
  await press("Print Label");
  await shows(/^Not printed\./);
  expect(print).not.toHaveBeenCalled();
});

test("a merged letter says before what is missing, and is kept in the images with its commlog, each once", async () => {
  let isLost = true;
  const { of } = await start(
    { PatNum: 912, tab: "merge" },
    {
      instead: ({ name }) => {
        if (name !== "POST /commlogs/Batch" || !isLost) return undefined;
        isLost = false;
        throw refuse(503, "unavailable", "Not now");
      },
    },
  );
  await choose("Letters", "Welcome");
  await shows(/as nothing is known: Salutation\./);
  await shows(/in the setup doesn't: Nobody\./);
  await shows(/link to the data of an earlier merge. The letter is made without it./);
  await shows(/Your next visit is at 9:00 AM/);
  await expectNoAxeFaults(document.body);
  await press("Word File");
  await shows(/its commlog is not/);
  await press("Word File");
  await waitFor(() => expect(of("POST /commlogs/Batch")).toHaveLength(2));
  // No patient's name on the file that goes out.
  expect(downloads).toEqual(["Welcome.docx", "Welcome.docx"]);
  expect(of("POST /documents/Files")).toHaveLength(1);
  expect(of("POST /documents")).toHaveLength(1);
  expect(of("POST /documents")[0]?.body).toMatchObject({ PatNum: 912, DocCategory: 762, Origin: "LetterMerge" });
  const [first, second] = of("POST /commlogs/Batch").map(({ body }) => body);
  expect(second).toEqual(first);
  expect(first.Items).toMatchObject([{ PatNum: 912, TypeAuto: "MISC", Mode_: "Mail", Note: "Letter sent: Welcome. " }]);
});

test("a letter for the chart is the same one when it is sent again, and then its properties show", async () => {
  const keys: (string | null)[] = [];
  const files: string[] = [];
  await start(
    { PatNum: 912, tab: "merge" },
    {
      instead: ({ name, headers, body }: Asked) => {
        if (name !== "POST /documents/ChartLetters") return undefined;
        keys.push(headers.get("Idempotency-Key"));
        files.push(body.Letter.FileKey);
        if (keys.length === 1) throw new TypeError("the line is down");
        return undefined;
      },
    },
  );
  await choose("Letters", "Welcome");
  await waitFor(() => expect(isFree("Chart Letter")).toBe(true));
  await press("Chart Letter");
  await waitFor(() => expect(keys).toHaveLength(1));
  await waitFor(() => expect(isFree("Chart Letter")).toBe(true));
  await press("Chart Letter");
  await shows("Chart Letter Properties");
  expect(new Set(files).size).toBe(1);
  expect(new Set(keys).size).toBe(1);
});

test("a template that isn't there, or is of the older kind, is said", async () => {
  await start(
    { PatNum: 912, tab: "merge" },
    {
      more: {
        LetterMerges: [{ LetterMergeNum: 1, Description: "A", Category: 761, TemplateName: "a.doc", Fields: [] }],
      },
    },
  );
  await shows(/older format/);
  cleanup();
  await start(
    { PatNum: 912, tab: "merge" },
    {
      instead: ({ name }) => {
        if (name === "GET /practicefiles/File") throw refuse(409, "folder_not_served", "Not served");
        return undefined;
      },
    },
  );
  await shows(/lies outside the practice's own files/);
});

test("without the permission Chart Letter says which one is missing", async () => {
  await start({ PatNum: 912, tab: "merge" }, { has: ["ChartModule"] });
  await choose("Letters", "Welcome");
  const button = await screen.findByRole("button", { name: /^Chart Letter/ });
  await waitFor(() => expect(said(button)).toMatch(/permission/i));
});

test("the list of chart letters leads to one and back", async () => {
  await start({ PatNum: 912, tab: "chart" });
  await press(/Referral to Dr. Pattern/);
  await shows("Chart Letter Properties");
  await press("All chart letters");
  await press(/Referral to Dr. Pattern/);
  await shows("Chart Letter Properties");
});

test("a description is saved with the version it was read in", async () => {
  const { of } = await start({ DocNum: 7801 });
  fireEvent.change(await screen.findByLabelText("Description"), { target: { value: "To Dr. Pattern" } });
  await expectNoAxeFaults(document.body);
  await press("Save");
  await waitFor(() => expect(of("PUT /documents/7801/ChartLetter")).toHaveLength(1));
  const [one] = of("PUT /documents/7801/ChartLetter");
  expect(one?.body).toEqual({ Description: "To Dr. Pattern" });
  expect(one?.headers.get("If-Match")).toBe('"1"');
  await shows("The chart letter is saved.");
});

test("a letter that a colleague has changed is signed only by somebody who has seen it", async () => {
  const { of, colleague } = await start({ DocNum: 7801 });
  await shows("Chart Letter Properties");
  await press("Clear");
  await savedByColleague("/documents/7801/ChartLetter", "/documents/7801/ChartLetter", { Description: "Theirs" });
  await colleague("document.updated");
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Description").value).toBe("Theirs"));
  await press("Save");
  await shows(/Someone else changed this letter just now/);
  expect(of("PUT /documents/7801/ChartLetter")).toHaveLength(1);
  await press("Clear");
  await press("Save");
  await waitFor(() => expect(of("PUT /documents/7801/ChartLetter")[1]?.body).toEqual({ Clear: true }));
});

test("a file that was changed outside is said, and goes into the log once", async () => {
  const { of } = await start({ DocNum: 7803 });
  await shows("No Match");
  await waitFor(() => expect(of("POST /documents/7803/ChartLetter/LogMismatch")).toHaveLength(1));
});

test("an old version can only be read", async () => {
  const { of } = await start({ DocNum: 7802 });
  expect(await screen.findAllByText(/Only the current version/)).not.toHaveLength(0);
  expect(screen.getByLabelText("Description").hasAttribute("readonly")).toBe(true);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(of("PUT /documents/7802/ChartLetter")).toHaveLength(0);
});

test("the changed file becomes the next version", async () => {
  const { of } = await start({ DocNum: 7801 });
  await shows("Match");
  const input = screen.getByLabelText("The changed letter");
  fireEvent.change(input, { target: { files: [new File(["x"], "other.txt")] } });
  await shows(/must be a .docx file/);
  fireEvent.change(input, { target: { files: [new File(["made up"], "letter.docx")] } });
  await shows("The file is the letter's new version.");
  await waitFor(() => expect(of("GET /documents/7804/ChartLetter").length).toBeGreaterThan(0));
  expect(of("POST /documents/7801/ChartLetter/Versions")).toHaveLength(1);
});

test("a letter that a colleague has changed while the question was open isn't deleted", async () => {
  const { of, colleague } = await start({ DocNum: 7801 });
  await press("Delete Chart Letter");
  await screen.findByRole("dialog");
  const at = "/documents/7801/ChartLetter";
  await savedByColleague(at, at, { Description: "Theirs" });
  await colleague("document.updated");
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Description").value).toBe("Theirs"));
  await press("Delete");
  await shows(/Someone else/);
  expect(of("DELETE /documents/7801/ChartLetter")[0]?.headers.get("If-Match")).toBe('"1"');
});

test("a chart letter is deleted after a question", async () => {
  const { of } = await start({ DocNum: 7801 });
  await press("Delete Chart Letter");
  await press("Delete");
  await waitFor(() => expect(of("DELETE /documents/7801/ChartLetter")).toHaveLength(1));
});
