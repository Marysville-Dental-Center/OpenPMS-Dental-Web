// SPDX-License-Identifier: AGPL-3.0-or-later
// The sheet of a screening: saved, then the screening made from it, then what was ticked entered in the chart, and back to the group.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";

giveSizes();
const empty = "0;d,m,ling;d,m,ling;,,;,,;,,;,,;m,d,ling;m,d,ling;m,d,buc;m,d,buc;,,;,,;,,;,,;d,m,buc;d,m,buc";
const field = (FieldType: string, FieldName: string, YPos: number, more: object = {}) => ({
  FieldType,
  FieldName,
  FieldValue: "",
  XPos: 60,
  YPos,
  Width: 200,
  Height: 18,
  ...more,
});
const layout = () => [
  field("Parameter", "ScreenGroupNum", 0, { FieldValue: "12" }),
  field("ComboBox", "Gender", 40, { ReportableName: "Gender", FieldValue: "Male;Male|Female|Unknown" }),
  field("ComboBox", "Race/Ethnicity", 70, { ReportableName: "Race", FieldValue: ";Unknown|Asian|White" }),
  field("ScreenChart", "ChartSealantTreatment", 100, { FieldValue: empty, Width: 731, Height: 128 }),
  field("ScreenChart", "ChartSealantComplete", 300, { FieldValue: empty, Width: 731, Height: 128 }),
  field("CheckBox", "FluorideProc", 500, { ReportableName: "Fluoride", Width: 11, Height: 11 }),
];
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2030-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

interface Asked {
  name: string;
  // biome-ignore lint/suspicious/noExplicitAny: what was sent, looked at field by field
  body: any;
}
let asked: Asked[];
let PatNum: number | null;
/** What is planned for the patient already. */
let planned: object[];
/** By its name: what the next one comes to. */
let refusals: Record<string, [status: number, code: string, title: string][]>;
const of = (name: string) => asked.filter((one) => one.name === name).map(({ body }) => body);

async function serve(address: string, { method = "GET", body }: { method?: string; body?: string } = {}) {
  const say = (status: number, answer: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  const [plain = "", query = ""] = address.replace("/api/v1", "").split("?");
  const name = `${method} ${plain}`;
  const given = body ? JSON.parse(body) : undefined;
  asked.push({ name, body: given });
  const no = refusals[name]?.shift();
  if (no) return say(no[0], { type: "about:blank", title: no[2], status: no[0], code: no[1] });
  const Sheet = {
    SheetType: "Screening",
    PatNum,
    DateTimeSheet: "2027-01-11T09:00:00-08:00",
    Description: "Screening",
  };
  const whole = (Fields: object[], SheetNum: number) =>
    say(200, {
      Sheet: { ...Sheet, SheetNum },
      Fields: Fields.map((one, index) => ({ ...one, SheetFieldNum: index + 1 })),
      Signatures: [],
    });
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /auth/me")
    return say(200, {
      Permissions: ["AccountModule", "ChartModule", "SheetEdit", "SheetDelete"].map((PermType) => ({ PermType })),
    });
  if (name === "GET /capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /referencedata")
    return say(200, {
      Items: (new URLSearchParams(query).get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (plain.startsWith("/accountmodules/")) return say(200, {});
  if (name === "POST /patients/Search")
    return say(200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false });
  if (name === "POST /sheets/Fill") return say(200, { Sheet, Fields: layout(), Grids: [] });
  if (name === "GET /sheets/31/Whole") return whole(layout(), 31);
  if (name === "DELETE /sheets/31") return say(204, undefined);
  if (name === "POST /sheets/Save") return whole(given.SheetNum ? layout() : given.Fields, 31);
  if (name === "POST /screens/FromSheet") return say(200, { ScreenNum: 51, SheetNum: 31 });
  if (name === "GET /procedurelogs") return say(200, { Items: planned, Next: null });
  if (name === "POST /procedurelogs/Batch")
    return say(200, { Items: given.Entries.map((one: object) => ({ ...one, ProcNum: 900 })), Warnings: [] });
  if (name === "POST /procedurelogs/ChangeStatus") return say(200, { Items: [], Warnings: [] });
  return say(404, { type: "about:blank", title: "Nothing", status: 404, code: "not_found" });
}

beforeEach(() => {
  asked = [];
  PatNum = 912;
  planned = [];
  refusals = {};
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const open = async (address: string) => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("button", { name: "Save" }, { timeout: 15_000 });
};
const ofPerson = "/forms/0?PatNum=912&BuiltIn=Screening&ScreenGroupNum=12&ScreenPatNum=34&ProvNum=5";
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const mark = (chart: string, place: string, value: string) => {
  const all = screen.getAllByLabelText(place);
  const one = all.find((each) => each.closest("fieldset")?.getAttribute("aria-label") === chart);
  fireEvent.change(one as Element, { target: { value } });
};
const where = () => window.location.pathname + window.location.search;

test("the sheet is saved, its screening made, and what was marked and ticked is entered, each by itself", async () => {
  planned = [
    { ProcNum: 801, ToothNum: "3", Surf: "L", ProcStatus: "TP" },
    { ProcNum: 802, ToothNum: "30", Surf: "b", ProcStatus: "TP" },
  ];
  await open(ofPerson);
  expect(of("POST /sheets/Fill")).toEqual([{ BuiltIn: "Screening", PatNum: 912, ScreenGroupNum: 12, ProvNum: 5 }]);
  // It is somebody's own: what the chart says of them stays.
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Gender" }).value).toBe("Male");
  expect(screen.queryByRole("button", { name: "To Kiosk" })).toBeNull();
  expect(screen.getByRole("button", { name: "Print", description: "Save the screening first." })).toBeTruthy();
  mark("Sealants needed", "Tooth 3, lingual", "S");
  mark("Sealants needed", "Tooth 4", "S");
  mark("Sealants needed", "Tooth 5", "C");
  mark("Sealants placed", "Tooth 30, buccal", "S");
  mark("Sealants placed", "Tooth 4", "S");
  fireEvent.click(screen.getByRole("checkbox", { name: "Fluoride" }));
  await press("Save & Next");
  await waitFor(() => expect(where()).toBe("/public-health?group=12&after=34"));
  expect(of("POST /screens/FromSheet")).toEqual([{ SheetNum: 31, ScreenPatNum: 34 }]);
  const entered = (one: object) => ({ PatNum: 912, Source: "Screening", Entries: [{ ...one, ProvNum: 5 }] });
  // The one on tooth 3 is planned already.
  expect(of("POST /procedurelogs/Batch")).toEqual([
    entered({ ProcCode: "D1351", ProcStatus: "TP", ToothNum: "4", Surf: "O" }),
    entered({ ProcCode: "D1206", ProcStatus: "C" }),
  ]);
  // That on tooth 4 was planned a moment ago.
  expect(of("POST /procedurelogs/ChangeStatus")).toEqual(
    [900, 802]
      .toSorted((one, other) => one - other)
      .map((ProcNum) => ({ ProcNums: [ProcNum], ProcStatus: "C", Source: "Screening", ProvNum: 5 }))
      .toReversed(),
  );
});

test("what the chart refuses is named with its reason, and the screening stays", async () => {
  refusals["POST /procedurelogs/Batch"] = [[422, "no_such_code", "There is no such code"]];
  await open(ofPerson);
  mark("Sealants needed", "Tooth 4", "S");
  mark("Sealants placed", "Tooth 12", "S");
  // Nobody else's sheet opens over what somebody has to read.
  await press("Save & Next");
  await waitFor(() => expect(where()).toBe("/public-health?group=12"));
  await screen.findByText(
    /these procedures were not entered in the chart\. Enter them there:\s+D1351 #4 O: There is no such code/,
  );
  expect(of("POST /procedurelogs/Batch")).toHaveLength(2);
});

test("without its screening the page stays, and Retry goes on from there without a second sheet", async () => {
  refusals["POST /screens/FromSheet"] = [[503, "busy", "The server is busy"]];
  await open(ofPerson);
  fireEvent.click(screen.getByRole("checkbox", { name: "Fluoride" }));
  await press("Save");
  await screen.findByText(/The sheet is saved, but its screening isn't/);
  expect(screen.getByRole("button", { name: "Save", description: "Retry first." })).toBeTruthy();
  expect(of("POST /procedurelogs/Batch")).toEqual([]);
  await press("Retry");
  await waitFor(() => expect(where()).toBe("/public-health?group=12"));
  expect(of("POST /sheets/Save")).toHaveLength(1);
  expect(of("POST /screens/FromSheet")).toHaveLength(2);
  expect(of("POST /procedurelogs/Batch")).toHaveLength(1);
});

test("somebody without a name begins with unknown sex and race, and gets no procedures", async () => {
  PatNum = null;
  await open("/forms/0?BuiltIn=Screening&ScreenGroupNum=12");
  expect(asked.some(({ name }) => name.includes("accountmodules"))).toBe(false);
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Gender" }).value).toBe("Unknown");
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Race" }).value).toBe("Unknown");
  mark("Sealants needed", "Tooth 4", "S");
  await press("Save & Next");
  await waitFor(() => expect(where()).toBe("/public-health?group=12&after=nobody"));
  expect(of("POST /screens/FromSheet")).toEqual([{ SheetNum: 31 }]);
  expect(asked.some(({ name }) => name.includes("procedurelogs"))).toBe(false);
});

test("a stored one brings its screening up to date, also when nothing was changed in it", async () => {
  await open("/forms/31?PatNum=912&ScreenGroupNum=12&ScreenPatNum=34");
  expect(screen.queryByRole("button", { name: "Save & Next" })).toBeNull();
  await press("Save");
  await waitFor(() => expect(where()).toBe("/public-health?group=12"));
  expect(of("POST /sheets/Save")).toEqual([]);
  expect(of("POST /screens/FromSheet")).toEqual([{ SheetNum: 31, ScreenPatNum: 34 }]);
});

test("deleting the sheet says that its screening goes too, and leads back to the group", async () => {
  await open("/forms/31?PatNum=912&ScreenGroupNum=12&ScreenPatNum=34");
  await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "More" }).at(-1) as Element));
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: "Delete" })));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("Its screening is deleted with it.");
  await act(async () => void fireEvent.click(within(question).getByRole("button", { name: "Delete" })));
  await waitFor(() => expect(where()).toBe("/public-health?group=12"));
  expect(of("DELETE /sheets/31")).toHaveLength(1);
  expect(of("POST /screens/FromSheet")).toEqual([]);
});
