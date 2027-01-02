// SPDX-License-Identifier: AGPL-3.0-or-later
// Rx Manage in the frame: the list, New Rx with a template and its alert, printing, and the services of other companies.
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newer, savesMeanwhile } from "../../../app/colleague";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { type Asked, colleague, open, refuse } from "../testing";

giveSizes();
const printed = vi.fn(() => void window.dispatchEvent(new Event("afterprint")));
beforeEach(() => {
  printed.mockClear();
  vi.stubGlobal("print", printed);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Inside = ReturnType<typeof within>;
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp, inside: Inside = screen as never) => click(inside.getByRole("button", { name }));
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const panel = async (name: string | RegExp) => within(await screen.findByRole("complementary", { name }));
const dialog = async (name: string | RegExp) => within(await screen.findByRole("dialog", { name }));
const list = () => screen.findByRole("grid", { name: "Prescriptions" });
const textIn = (field: HTMLElement) => (field as HTMLInputElement).value;
/** The panel, once what it shows has been read: until then another one with the same name stands there. */
const filled = async (name: string) => {
  await screen.findByRole("combobox", { name: "Drug" });
  return panel(name);
};
const openRow = async (name: string, at = 0) => {
  await list();
  const cell = screen.getAllByRole("gridcell", { name })[at] as HTMLElement;
  await act(async () => void fireEvent.doubleClick(cell));
  return filled("Edit Rx");
};
/** New Rx with the template of these words. */
const withTemplate = async (words: string) => {
  await list();
  await press("New Rx");
  const edit = await filled("New Rx");
  const drug = await edit.findByRole("combobox", { name: "Drug" });
  await click(drug);
  type(drug, words);
  await click(edit.getAllByRole("option")[0] as HTMLElement);
  return edit;
};
/** Another company's window, as the browser gives it. */
const otherWindow = () => {
  const replace = vi.fn();
  const close = vi.fn();
  const opened = { opener: window, location: { replace }, close };
  vi.spyOn(window, "open").mockReturnValue(opened as never);
  return { opened, replace, close };
};

test("the patient's chart is opened first, and then the list shows with what is missing", async () => {
  const { asked } = open("/patients/912/prescriptions");
  await list();
  const names = asked.map((one) => one.name);
  expect(names.indexOf("GET /chartmodules/912")).toBeLessThan(names.indexOf("GET /rxpats"));
  expect(names).toContain("GET /chartmodules/912");
  expect(screen.getByText("6 prescriptions")).toBeTruthy();
  const row = within(screen.getByRole("gridcell", { name: "Days of Supply" }).closest("[role=row]") as HTMLElement);
  expect(row.getByText("Controlled")).toBeTruthy();
  expect(screen.getByText("Last looked up by Dr. Example on 05/14/2026.")).toBeTruthy();
  await expectNoAxeFaults();
});

test("on a phone the drug and its directions come first, and neither is cut off", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  open("/patients/912/prescriptions");
  await list();
  const heads = screen.getAllByRole("columnheader").map((one) => one.textContent);
  expect(heads.filter(Boolean).slice(0, 2)).toEqual(["Drug", "Sig"]);
  const whole =
    "1 tablet when in pain, at most 4 a day and never more than 2 at once. Stop after 3 days, and call if it isn't better by then";
  expect(screen.getByRole("gridcell", { name: whole }).className).toContain("wrapped");
});

test("nothing else is read when the chart may not be opened", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name === "GET /chartmodules/912") throw refuse(403, "permission_denied", "Not permitted");
      return undefined;
    },
  });
  expect(await screen.findByRole("heading", { name: "Not permitted" })).toBeTruthy();
  expect(of("GET /rxpats")).toHaveLength(0);
});

test("a template fills in the rest; its alert shows at once and is asked about before anything is saved", async () => {
  const { of } = open("/patients/912/prescriptions");
  const edit = await withTemplate("caps 250");
  expect(textIn(edit.getByLabelText("Sig"))).toBe("1 capsule 3 times a day until all are taken");
  expect(textIn(edit.getByLabelText("Disp"))).toBe("21");
  expect(await edit.findByText("This patient has the following allergies: made-up pills.")).toBeTruthy();
  await expectNoAxeFaults();
  await press("Save", edit);
  await press("Go back", await dialog("Alert"));
  expect(of("POST /rxpats")).toHaveLength(0);
  await press("Save", edit);
  await press("Continue anyway", await dialog("Alert"));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  const [save] = of("POST /rxpats");
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(save?.body).toMatchObject({
    PatNum: 912,
    RxDefNum: 1,
    RxDate: "2026-12-31",
    Drug: "Sample capsules 250 mg",
    ProvNum: 1,
    DaysOfSupply: 0,
    SendStatus: "Unsent",
  });
  expect(await screen.findByText("7 prescriptions")).toBeTruthy();
});

test("Choose another empties what the template filled in", async () => {
  const { of } = open("/patients/912/prescriptions");
  const edit = await withTemplate("caps 250");
  type(edit.getByLabelText(/^Notes/), "Made-up note");
  await edit.findByText(/made-up pills/);
  await press("Choose another", edit);
  expect(textIn(edit.getByRole("combobox", { name: "Drug" }))).toBe("");
  expect(textIn(edit.getByLabelText("Sig"))).toBe("");
  expect(textIn(edit.getByLabelText(/^Notes/))).toBe("Made-up note");
  expect(edit.queryByText(/made-up pills/)).toBeNull();
  // In one's own words there is no template, and no alert.
  type(edit.getByRole("combobox", { name: "Drug" }), "My own words");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /rxpats")).toHaveLength(1));
  expect(of("POST /rxpats")[0]?.body).toMatchObject({ Drug: "My own words", Notes: "Made-up note" });
  expect(of("POST /rxpats")[0]?.body).not.toHaveProperty("RxDefNum");
});

test("without the alerts nothing is saved", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name.endsWith("/AlertMatches")) throw refuse(403, "permission_denied");
      return undefined;
    },
  });
  const edit = await withTemplate("caps 250");
  await edit.findByText("The alerts of this template couldn't be read.");
  await press("Save", edit);
  await edit.findByText(/Nothing is saved yet/);
  expect(of("POST /rxpats")).toHaveLength(0);
});

test("the templates by key, and only the controlled ones", async () => {
  open("/patients/912/prescriptions");
  await list();
  await press("New Rx");
  const edit = await filled("New Rx");
  const drug = await edit.findByRole("combobox", { name: "Drug" });
  await click(drug);
  expect(edit.getAllByRole("option")).toHaveLength(5);
  await click(edit.getByLabelText("Controlled Only"));
  expect(edit.getAllByRole("option")).toHaveLength(1);
  fireEvent.keyDown(drug, { key: "ArrowDown" });
  await act(async () => void fireEvent.keyDown(drug, { key: "Enter" }));
  expect(textIn(drug)).toBe("Sample tablets 5 mg");
  expect((edit.getByLabelText("Controlled Substance") as HTMLInputElement).checked).toBe(true);
  expect((edit.getByLabelText("Is Proc Required") as HTMLInputElement).checked).toBe(true);
  // What a template says about its drug isn't the patient's note.
  expect(textIn(edit.getByLabelText(/^Notes/))).toBe("");
});

test("a controlled one isn't printed without its procedure and the days; it is saved, and stays open", async () => {
  const { of } = open("/patients/912/prescriptions");
  const edit = await withTemplate("tablets");
  await press("Save and Print", edit);
  expect(
    await screen.findByText("Not printed. Cannot print until missing info is fixed: Procedure, Days of Supply."),
  ).toBeTruthy();
  expect(printed).not.toHaveBeenCalled();
  expect(of("POST /rxpats")).toHaveLength(1);
  const there = await filled("Edit Rx");
  type(there.getByLabelText("Days of Supply"), "3");
  await click(there.getByRole("combobox", { name: "Procedure" }));
  await click(there.getByRole("option", { name: "Completed 05/14/2026 · Sample crown, 14" }));
  await press("Save and Print", there);
  await dialog("Did the prescription print?");
  // The second save changes the one that is there, and no other is made.
  expect(of("POST /rxpats")).toHaveLength(1);
  const number = of("POST /sheets/Fill")[0]?.body.RxNums[0];
  expect(of(`PUT /rxpats/${number}`).map((one) => one.body)).toEqual([{ DaysOfSupply: 3, ProcNum: 8801 }]);
});

test("Save and Print: the layout on paper, and it counts as printed when a person says so", async () => {
  let paper: Element | null = null;
  printed.mockImplementation(() => {
    paper = document.querySelector("[data-paper]");
    expect(paper?.textContent).toContain("Ines Demo");
    expect(paper?.textContent).toContain("Sample rinse 0.1%");
    window.dispatchEvent(new Event("afterprint"));
  });
  const { of } = open("/patients/912/prescriptions");
  const edit = await withTemplate("rinse");
  await press("Save and Print", edit);
  const question = await dialog("Did the prescription print?");
  expect(printed).toHaveBeenCalledOnce();
  expect(document.querySelector("[data-paper]")).toBeNull();
  expect(of("POST /sheets/Fill")[0]?.body).toEqual({
    BuiltIn: "Rx",
    PatNum: 912,
    ClinicNum: null,
    RxNums: [expect.any(Number)],
  });
  expect(of("POST /rxpats/Print")).toHaveLength(0);
  await press("Yes, it is printed", question);
  await waitFor(() => expect(of("POST /rxpats/Print")).toHaveLength(1));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
});

test("several: on one layout, without the one that has no provider", async () => {
  const { of } = open("/patients/912/prescriptions");
  await list();
  const boxOf = (day: string, at = 0) =>
    screen
      .getAllByRole("gridcell", { name: day })
      [at]?.closest("[role=row]")
      ?.querySelector("[data-check]") as HTMLElement;
  await act(async () => void fireEvent.click(boxOf("11/12/2026"), { detail: 1 }));
  await act(async () => void fireEvent.click(boxOf("11/12/2026", 1), { detail: 1 }));
  await act(async () => void fireEvent.click(boxOf("06/03/2019"), { detail: 1 }));
  await press("Print Selected");
  const question = await dialog("Did all 2 prescriptions print?");
  expect(question.getByText(/do not have a provider: 06\/03\/2019 Sample capsules 250 mg/)).toBeTruthy();
  expect(of("POST /sheets/Fill").map((one) => one.body)).toEqual([
    { BuiltIn: "RxMulti", PatNum: 912, ClinicNum: null, RxNums: [302, 301] },
  ]);
  await press("No", question);
  expect(of("POST /rxpats/Print")).toHaveLength(0);
});

test("several on a layout whose texts grow over its sheet: each can come on a paper of its own", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name, body }) => {
      if (name !== "POST /sheets/Fill") return undefined;
      const isOne = body?.BuiltIn === "Rx";
      const field = (YPos: number, FieldValue: string) => ({
        ...{ FieldType: "OutputText", FontName: "Arial", FontSize: 9, GrowthBehavior: "None" },
        ...{ XPos: 20, YPos, Width: 200, Height: 16, FieldValue },
      });
      const SheetType = isOne ? "Rx" : "RxMulti";
      const [Width, Height] = isOne ? [425, 550] : [850, 1100];
      const Fields = [
        { ...field(isOne ? 60 : 700, "Made-up rinse"), FieldName: "Drug" },
        {
          ...field(isOne ? 100 : 740, "Rinse with it in the morning and in the evening. ".repeat(9)),
          FieldName: "Sig",
          GrowthBehavior: "DownLocal",
        },
        field(isOne ? 130 : 830, `Signature of ${body?.RxNums}`),
      ];
      return { Sheet: { SheetType, Width, Height, IsLandscape: true }, Fields, Grids: [] };
    },
  });
  const papers: string[] = [];
  printed.mockImplementation(() => {
    for (const one of document.querySelectorAll("[data-paper] svg")) papers.push(one.textContent ?? "");
    window.dispatchEvent(new Event("afterprint"));
  });
  await list();
  for (const at of [0, 1]) {
    const row = screen.getAllByRole("gridcell", { name: "11/12/2026" })[at]?.closest("[role=row]");
    await act(async () => void fireEvent.click(row?.querySelector("[data-check]") as HTMLElement, { detail: 1 }));
  }
  await press("Print Selected");
  await press("Print one by one", await dialog("Print them one by one?"));
  const question = await dialog("Did all 2 prescriptions print?");
  expect(question.getByText("Each came on a paper of its own.")).toBeTruthy();
  expect(papers.map((text) => /Signature of (\d+)$/.exec(text)?.[1])).toEqual(["302", "301"]);
  expect(of("POST /sheets/Fill").map(({ body }) => [body?.BuiltIn, body?.RxNums])).toEqual([
    ["RxMulti", [302, 301]],
    ["Rx", [302]],
    ["Rx", [301]],
  ]);
});

const layouts = JSON.parse(readFileSync("../crates/web-server/src/papers/filled/prescriptions.json", "utf8"));
/** A server that has the built-in layout with room for two lines of directions. */
const olderServer = ({ name }: { name: string }) =>
  name === "POST /sheets/Fill"
    ? {
        Sheet: { SheetType: "Rx", Width: 425, Height: 550, IsLandscape: true },
        Fields: layouts.Rx.map((field: { FieldName: string }) =>
          field.FieldName === "Sig"
            ? { ...field, Width: 325, Height: 28, FieldValue: "One in the morning\nOne at noon\nOne at night" }
            : field,
        ),
        Grids: [],
      }
    : undefined;
test("three lines of directions on a server with the older built-in layout: printed in our places", async () => {
  let paper = "";
  printed.mockImplementation(() => {
    paper = document.querySelector("[data-paper]")?.textContent ?? "";
    window.dispatchEvent(new Event("afterprint"));
  });
  open("/patients/912/prescriptions", { instead: olderServer });
  await press("Save and Print", await withTemplate("rinse"));
  await press("No", await dialog("Did the prescription print?"));
  expect(paper).toMatch(/One in the morning.*One at noon.*One at night/);
});
test("a layout of the practice's own keeps its places: what has no room in them isn't printed", async () => {
  const more = { SheetDefs: [{ SheetDefNum: 5, SheetType: "Rx", Description: "Ours" }] };
  const own = more.SheetDefs.map((one) => ({ PrefName: "SheetsDefaultRx", ValueString: String(one.SheetDefNum) }));
  const { of } = open("/patients/912/prescriptions", { instead: olderServer, more: { ...more, Prefs: own } });
  await press("Save and Print", await withTemplate("rinse"));
  expect(await screen.findByText(/doesn't fit into its field: .*directions/i)).toBeTruthy();
  expect(of("POST /sheets/Fill")[0]?.body.SheetDefNum).toBe(5);
  expect(printed).not.toHaveBeenCalled();
});

test("Edit Rx: only what is changed goes, with the version, and the audit trail keeps what is typed", async () => {
  const { of } = open("/patients/912/prescriptions");
  const edit = await openRow("Sample rinse 0.1%");
  type(await edit.findByLabelText("Refills"), "1");
  await press("More for this prescription", edit);
  await click(screen.getByRole("menuitem", { name: /Audit Trail/ }));
  const trail = await panel("Audit Trail for Rx");
  expect(await trail.findByText(/CREATED\(Sample rinse/)).toBeTruthy();
  await press("Back", trail);
  const again = await filled("Edit Rx");
  expect(textIn(again.getByLabelText("Refills"))).toBe("1");
  await press("More for this prescription", again);
  await click(screen.getByRole("menuitem", { name: /Send Status/ }));
  await click(screen.getByRole("menuitemradio", { name: "Faxed" }));
  await press("Save", again);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  const [save] = of("PUT /rxpats/302");
  expect(save?.headers.get("If-Match")).toBe('"r1"');
  expect(save?.body).toEqual({ Refills: "1", SendStatus: "Faxed" });
});

test("somebody else was faster: theirs shows beside what one typed, and a person saves again", async () => {
  let isChanged = false;
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name === "PUT /rxpats/302" && !isChanged) {
        isChanged = true;
        throw refuse(412, "precondition_failed");
      }
      if (name !== "GET /rxpats/302/EditData" || !isChanged) return undefined;
      const RxPat = { RxNum: 302, PatNum: 912, RxDate: "2026-11-12", Drug: "Theirs", Refills: "9", ProvNum: 1 };
      return { PatNum: 912, RxPat, RowETag: '"r9"', SheetNum: null, PriProv: 1, Procedures: [] };
    },
  });
  const edit = await openRow("Sample rinse 0.1%");
  type(await edit.findByLabelText("Refills"), "1");
  await press("Save", edit);
  await edit.findByText(/Someone else changed this just now/);
  expect(textIn(edit.getByRole("combobox", { name: "Drug" }))).toBe("Theirs");
  expect(textIn(edit.getByLabelText("Refills"))).toBe("1");
  expect(edit.getByText(/Someone else has changed Refills \(stored now: 9\) just now/)).toBeTruthy();
  await press("Save", edit);
  await waitFor(() => expect(of("PUT /rxpats/302")).toHaveLength(2));
  expect(of("PUT /rxpats/302")[1]?.headers.get("If-Match")).toBe('"r9"');
  expect(of("PUT /rxpats/302")[1]?.body).toEqual({ Refills: "1" });
});

test("a new one of which nobody knows whether it was saved: after a change too it is the first that goes again", async () => {
  let isLost = true;
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name === "POST /rxpats" && isLost) throw refuse(503, "save_in_doubt");
      return undefined;
    },
  });
  const edit = await withTemplate("rinse");
  await press("Save", edit);
  await screen.findByText(/^No answer came, so the prescription may be saved already\./);
  const keys = () => of("POST /rxpats").map((one) => one.headers.get("Idempotency-Key"));
  expect(keys()).toHaveLength(1);
  type(edit.getByLabelText("Refills"), "9");
  isLost = false;
  await press("Save again");
  await waitFor(() => expect(keys()).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Save again?" })).toBeNull());
  expect(new Set(keys()).size).toBe(1);
  const [first, second] = of("POST /rxpats");
  expect(second?.body).toEqual(first?.body);
});

test("a refusal in the old window's words", async () => {
  open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name === "POST /rxpats") throw refuse(422, "provider_term");
      return undefined;
    },
  });
  const edit = await withTemplate("rinse");
  await press("Save", edit);
  await edit.findByText(/The provider selected has a Term Date prior to today/);
});

test("Delete is asked about", async () => {
  const { of } = open("/patients/912/prescriptions");
  const edit = await openRow("Sample rinse 0.1%");
  await edit.findByLabelText("Refills");
  await press("More for this prescription", edit);
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  await press("Delete", await dialog("Delete Prescription?"));
  expect(await screen.findByText("5 prescriptions")).toBeTruthy();
  expect(of("DELETE /rxpats/302")[0]?.headers.get("If-Match")).toBe('"r1"');
});

test("Delete goes with the version about which one was asked, also when a newer one was read meanwhile", async () => {
  let isChanged = false;
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name !== "GET /rxpats/302/EditData" || !isChanged) return undefined;
      const RxPat = { RxNum: 302, PatNum: 912, RxDate: "2026-11-12", Drug: "Theirs", Refills: "9", ProvNum: 1 };
      return { PatNum: 912, RxPat, RowETag: '"r9"', SheetNum: null, PriProv: 1, Procedures: [] };
    },
  });
  const edit = await openRow("Sample rinse 0.1%");
  await edit.findByLabelText("Refills");
  await press("More for this prescription", edit);
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  const question = await dialog("Delete Prescription?");
  isChanged = true;
  colleague("rxpat.updated");
  await waitFor(() => expect(textIn(edit.getByLabelText("Refills"))).toBe("9"));
  await press("Delete", question);
  await waitFor(() => expect(of("DELETE /rxpats/302")[0]?.headers.get("If-Match")).toBe('"r1"'));
});

test("without the permissions one can look, and it says what is missing", async () => {
  open("/patients/912/prescriptions", { has: ["ChartModule"] });
  const edit = await openRow("Sample rinse 0.1%");
  expect(await edit.findByText(/You need the permission/)).toBeTruthy();
  expect(edit.queryByRole("button", { name: /^Save/ })).toBeNull();
  expect((edit.getByLabelText("Refills") as HTMLInputElement).readOnly).toBe(true);
});

test("where each prescription needs a template, there is no blank one, and the provider is fixed", async () => {
  const { of } = open("/patients/912/prescriptions", {
    user: { EmployeeNum: null, ProvNum: 2 },
    more: { Prefs: [{ PrefName: "ShowFeatureEhr", ValueString: "1" }] },
  });
  await list();
  await press("New Rx");
  const edit = await filled("New Rx");
  const drug = await edit.findByRole("combobox", { name: "Drug" });
  expect(edit.getByText("Computerized Provider Order Entry")).toBeTruthy();
  expect(edit.getByRole("combobox", { name: "Provider" }).textContent).toContain("Sam Sample");
  await click(drug);
  expect(edit.queryByRole("button", { name: "Blank" })).toBeNull();
  type(drug, "My own");
  await press("Save", edit);
  await edit.findByText("Please select Rx first.");
  expect(of("POST /rxpats")).toHaveLength(0);
});

test("a template without an RxNorm says so, and who may change it gets to the templates without leaving the prescription", async () => {
  const more = { Prefs: [{ PrefName: "ShowFeatureEhr", ValueString: "1" }] };
  open("/patients/912/prescriptions", { user: { EmployeeNum: null, ProvNum: 2 }, more });
  await list();
  await press("New Rx");
  const edit = await filled("New Rx");
  await click(await edit.findByRole("combobox", { name: "Drug" }));
  await click(edit.getByRole("option", { name: /Sample rinse/ }));
  expect(await edit.findByText(/is missing an RxNorm/)).toBeTruthy();
  const link = edit.getByRole("link", { name: /Edit RxNorm in Rx Template/ });
  expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["/setup/chart/prescriptions", "_blank"]);
});

test("the monitoring service: its window first, one question at a click, and the address stays nowhere", async () => {
  const { opened, replace } = otherWindow();
  const { of } = open("/patients/912/prescriptions");
  await list();
  await press("Look up again");
  await waitFor(() => expect(replace).toHaveBeenCalledWith("https://example.com/made-up-service"));
  expect(opened.opener).toBeNull();
  expect(of("POST /rxpats/PdmpReport").map((one) => one.body)).toEqual([
    { PatNum: 912, ProgName: "PDMP", ClinicNum: 0 },
  ]);
  expect(document.body.innerHTML).not.toContain("made-up-service");
  expect(await screen.findByText(/Last looked up on 12\/31\/2026/)).toBeTruthy();
});

test("a browser that opens no windows: then the service isn't asked at all", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  const { of } = open("/patients/912/prescriptions");
  await list();
  await press("Look up again");
  expect(await screen.findByText(/Allow pop-ups for this address/)).toBeTruthy();
  expect(of("POST /rxpats/PdmpReport")).toHaveLength(0);
});

test("the other service shows its scores first, and the report at a second click", async () => {
  const { replace } = otherWindow();
  const { of } = open("/patients/912/prescriptions", {
    more: {
      Programs: [
        { ProgramNum: 182, ProgName: "PDMP", Enabled: false },
        { ProgramNum: 73, ProgName: "Bamboo", Enabled: true },
      ],
    },
  });
  await list();
  await press("Look up again");
  expect(await screen.findByText("One patient was found.")).toBeTruthy();
  expect(screen.getByText("120")).toBeTruthy();
  expect(replace).not.toHaveBeenCalled();
  await press("Open the Report");
  await waitFor(() => expect(replace).toHaveBeenCalledOnce());
  expect(of("POST /rxpats/PdmpReportOpen")[0]?.body).toEqual({ QueryID: "q1" });
  expect(screen.queryByRole("button", { name: "Open the Report" })).toBeNull();
});

test("Electronic Rx: whose page it is, for whom one prescribes, and what came back when it is closed", async () => {
  const { opened, replace } = otherWindow();
  const { of } = open("/patients/912/prescriptions");
  await list();
  await press("Electronic Rx");
  const erx = await panel("Electronic Rx");
  expect(await erx.findByText(/That page belongs to DoseSpot, for Demo, Ines/)).toBeTruthy();
  await press("Open in Its Own Window", erx);
  await waitFor(() => expect(replace).toHaveBeenCalledOnce());
  expect(opened.opener).toBeNull();
  // Somebody of the staff names the provider.
  expect(of("POST /rxpats/ErxPage")[0]?.body).toEqual({ PatNum: 912, ClinicNum: 0, Page: "Patient", ProvNum: 1 });
  expect(document.body.innerHTML).not.toContain("once=1");
  const [, close] = erx.getAllByRole("button", { name: "Close" });
  await click(close as HTMLElement);
  expect(await screen.findByText(/1 prescription came into the Chart/)).toBeTruthy();
  expect(of("POST /rxpats/ErxRefresh")[0]?.body).toEqual({ PatNum: 912, ClinicNum: 0, IsForced: true });
  expect(await screen.findByText("7 prescriptions")).toBeTruthy();
});

test("a provider prescribes there for themselves, and an address that isn't safe is not shown", async () => {
  const { replace, close } = otherWindow();
  const { of } = open("/patients/912/prescriptions", {
    user: { EmployeeNum: null, ProvNum: 1 },
    instead: ({ name }) => (name === "POST /rxpats/ErxPage" ? { Url: "http://example.com/plain" } : undefined),
  });
  await list();
  await press("Electronic Rx");
  const erx = await panel("Electronic Rx");
  await press("Open in Its Own Window", erx);
  await erx.findByText(/no address that can be opened/);
  expect(of("POST /rxpats/ErxPage")[0]?.body).not.toHaveProperty("ProvNum");
  expect(replace).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
});

test("a dose that a colleague changes meanwhile, and the page knows it, isn't written over unseen", async () => {
  open("/patients/912/prescriptions");
  const edit = await openRow("Sample rinse 0.1%");
  type(await edit.findByLabelText("Refills"), "1");
  await savesMeanwhile({
    read: /^GET \/rxpats\/302\/EditData$/,
    write: /^PUT \/rxpats\/302$/,
    change: (one) => ({ ...one, RxPat: { ...one.RxPat, Refills: "9" }, RowETag: newer }),
    seen: () => edit.getByText(/Refills \(stored now: 9\)/),
    save: () => press("Save", edit),
  });
});

test("an allergy in the patient's own words is said before any drug, and asked about before it is saved", async () => {
  const history = {
    PatNum: 912,
    Allergies: [
      {
        Allergy: { AllergyNum: 7, Reaction: "Penicilin", StatusIsActive: true },
        AllergyDef: { AllergyDefNum: 3, Description: "Other" },
      },
    ],
    Problems: [],
    Medications: [],
  };
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => (name === "GET /chartmodules/912/HealthHistory" ? history : undefined),
  });
  await list();
  await press("New Rx");
  await screen.findByRole("combobox", { name: "Drug" });
  const edit = await panel("New Rx");
  await edit.findByText("Allergies: Other (Penicilin)");
  await expectNoAxeFaults();
  // Without a template there is no alert of the practice at all: it is asked all the same.
  type(await edit.findByRole("combobox", { name: "Drug" }), "Made-up cillin");
  await press("Save", edit);
  const question = await dialog("Alert");
  question.getByText(/“Penicilin”/);
  await press("Go back", question);
  expect(of("POST /rxpats")).toHaveLength(0);
});

test("when the allergies can't be read nothing is saved without a word", async () => {
  let isAllowed = true;
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name === "GET /chartmodules/912/HealthHistory")
        throw refuse(isAllowed ? 500 : 403, isAllowed ? "broken" : "permission_denied");
      return undefined;
    },
  });
  await list();
  await press("New Rx");
  await screen.findByRole("combobox", { name: "Drug" });
  const edit = await panel("New Rx");
  type(await edit.findByRole("combobox", { name: "Drug" }), "Made-up cillin");
  await press("Save", edit);
  expect(await edit.findByText(/The patient's allergies couldn't be read/)).toBeTruthy();
  isAllowed = false;
  await press("Save", edit);
  (await dialog("Alert")).getByText(/You aren't allowed to see this patient's allergies/);
  expect(of("POST /rxpats")).toHaveLength(0);
});

// ---- Allergies ------------------------------------------------------------------------------------------------------------------------------

const allergy = (Description: string, Reaction = "", AllergyDefNum = 3) => ({
  Allergy: { AllergyNum: AllergyDefNum, AllergyDefNum, Reaction, StatusIsActive: true },
  AllergyDef: { AllergyDefNum, Description },
});
const historyWith =
  (Allergies: ReturnType<typeof allergy>[]) =>
  ({ name }: { name: string }) =>
    name === "GET /chartmodules/912/HealthHistory"
      ? { PatNum: 912, Allergies, Problems: [], Medications: [] }
      : undefined;
/** A new prescription for somebody with these; `now` can be changed while it is open. */
const withAllergies = async (now: { all: ReturnType<typeof allergy>[] }, more: Parameters<typeof open>[1] = {}) => {
  const shown = open("/patients/912/prescriptions", {
    ...more,
    instead: ({ name }) =>
      name === "GET /chartmodules/912/HealthHistory"
        ? { PatNum: 912, Allergies: now.all, Problems: [], Medications: [] }
        : undefined,
  });
  await list();
  await press("New Rx");
  await screen.findByRole("combobox", { name: "Drug" });
  return { ...shown, edit: await panel("New Rx") };
};
const posted = "POST /rxpats";

test("all allergies stand above the drug; that there are none and that nobody has asked are two things", async () => {
  const { edit } = await withAllergies({ all: [allergy("Codeine", "Hives"), allergy("Made-up latex", "", 4)] });
  await edit.findByText("Allergies: Codeine (Hives), Made-up latex");
  await expectNoAxeFaults();
  const none = await withAllergies({ all: [allergy("No Known Allergies")] });
  await none.edit.findByText("No known allergies");
  const unasked = await withAllergies({ all: [] });
  await unasked.edit.findByText("Allergies not recorded. Ask the patient.");
  // Nothing ever says that a drug is safe.
  type(unasked.edit.getByRole("combobox", { name: "Drug" }), "Codeine 30 mg");
  expect(unasked.edit.queryByText(/safe|no conflict/i)).toBeNull();
});

test("an allergy that waits on a form stands there by name, beside those of the chart or alone", async () => {
  const Forms = [
    {
      ...{ EFormNum: 31, Description: "Made-up health history", DateTimeShown: null, Problems: [], Medications: [] },
      Allergies: [{ Reason: "by_hand", Name: "Made-up penicillin" }],
    },
  ];
  const HealthWaiting = { Allergies: 1, Problems: 0, Medications: 0, Forms };
  const Resources = [{ Path: "/eforms", Since: "1.0", Features: ["HealthWaiting"] }];
  const shownWith = async (Allergies: ReturnType<typeof allergy>[]) => {
    open("/patients/912/prescriptions", {
      instead: ({ name }) =>
        name === "GET /capabilities"
          ? { TimeZone: "America/Los_Angeles", Parts: [{ Name: "core", Resources }] }
          : name === "GET /chartmodules/912/HealthHistory"
            ? { PatNum: 912, Allergies, Problems: [], Medications: [], HealthWaiting }
            : undefined,
    });
    await list();
    await press("New Rx");
    await screen.findByRole("combobox", { name: "Drug" });
    const edit = await panel("New Rx");
    await edit.findByText("Made-up penicillin");
    return edit;
  };
  const beside = await shownWith([allergy("Codeine", "Hives")]);
  beside.getByText("Allergies: Codeine (Hives)");
  beside.getByText(/^From a form, not in the chart yet/);
  await expectNoAxeFaults();
  for (const all of [[], [allergy("No Known Allergies")]]) {
    cleanup();
    const alone = await shownWith(all);
    expect(alone.queryByText(/No known allergies|not recorded/)).toBeNull();
  }
});

test("a drug with the name of an allergy is asked about before it is saved, beginning at No", async () => {
  const { edit, of } = await withAllergies({ all: [allergy("Codeine", "Hives")] });
  type(edit.getByRole("combobox", { name: "Drug" }), "Tylenol w/ codeine #3");
  await edit.findByText("Tylenol w/ codeine #3: this patient is allergic to Codeine (Hives).");
  await press("Save", edit);
  const question = await dialog("Allergy");
  question.getByText("Tylenol w/ codeine #3: this patient is allergic to Codeine (Hives). Prescribe it anyway?");
  expect(document.activeElement).toBe(question.getByRole("button", { name: "No" }));
  await press("No", question);
  expect(of(posted)).toHaveLength(0);
  // Save and Print asks as well, and who goes on is asked once.
  await press("Save and Print", edit);
  await press("Prescribe it anyway", await dialog("Allergy"));
  await waitFor(() => expect(of(posted)).toHaveLength(1));
  // The paper comes without a second question about the same.
  await dialog("Did the prescription print?");
});

test("an allergy that a colleague enters while the prescription is open counts", async () => {
  const now = { all: [allergy("Made-up latex")] };
  const { edit, of } = await withAllergies(now);
  type(edit.getByRole("combobox", { name: "Drug" }), "Codeine 30 mg");
  expect(edit.queryByText(/is allergic to/)).toBeNull();
  now.all = [...now.all, allergy("Codeine", "", 4)];
  colleague("allergy.created");
  await edit.findByText("Codeine 30 mg: this patient is allergic to Codeine.");
  // One of which the page hasn't heard yet is found as it is saved.
  type(edit.getByRole("combobox", { name: "Drug" }), "Samplecillin");
  now.all = [...now.all, allergy("Samplecillin", "", 5)];
  await press("Save", edit);
  (await dialog("Allergy")).getByText("Samplecillin: this patient is allergic to Samplecillin. Prescribe it anyway?");
  expect(of(posted)).toHaveLength(0);
});

test("Edit Rx: another drug is asked about, other directions aren't", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) =>
      name === "GET /chartmodules/912/HealthHistory"
        ? {
            PatNum: 912,
            Allergies: [allergy("Codeine"), allergy("Sample rinse", "", 4)],
            Problems: [],
            Medications: [],
          }
        : undefined,
  });
  const edit = await openRow("Sample rinse 0.1%");
  // The one that is stored is named too, and was asked about when it was entered.
  await edit.findByText("Sample rinse 0.1%: this patient is allergic to Sample rinse.");
  type(edit.getByRole("combobox", { name: "Drug" }), "Codeine 30 mg");
  await press("Save", edit);
  await press("No", await dialog("Allergy"));
  expect(of("PUT /rxpats/302")).toHaveLength(0);
  type(edit.getByRole("combobox", { name: "Drug" }), "Sample rinse 0.1%");
  type(edit.getByLabelText("Refills"), "1");
  await press("Save", edit);
  await waitFor(() => expect(of("PUT /rxpats/302")[0]?.body).toEqual({ Refills: "1" }));
});

test("a stored one whose allergy was entered since is asked about before it goes on paper, and once", async () => {
  const { of } = open("/patients/912/prescriptions", { instead: historyWith([allergy("Sample rinse", "Hives")]) });
  const edit = await openRow("Sample rinse 0.1%");
  const filled = "POST /sheets/Fill";
  const instructions = async () => {
    await press("More for this prescription", edit);
    await click(screen.getByRole("menuitem", { name: "Pat Instr." }));
  };
  await instructions();
  const question = await dialog("Allergy");
  question.getByText("Sample rinse 0.1%: this patient is allergic to Sample rinse (Hives). Prescribe it anyway?");
  expect(document.activeElement).toBe(question.getByRole("button", { name: "No" }));
  await press("No", question);
  expect(of(filled)).toHaveLength(0);
  await instructions();
  await press("Prescribe it anyway", await dialog("Allergy"));
  await waitFor(() => expect(of(filled)).toHaveLength(1));
  await press("Save and Print", edit);
  await dialog("Did the prescription print?");
  expect(of(filled)).toHaveLength(2);
});

test("Print Selected names the ones that it is about, and No prints none", async () => {
  const { of } = open("/patients/912/prescriptions", { instead: historyWith([allergy("Sample rinse")]) });
  await list();
  for (const at of [0, 1]) {
    const row = screen.getAllByRole("gridcell", { name: "11/12/2026" })[at]?.closest("[role=row]");
    await act(async () => void fireEvent.click(row?.querySelector("[data-check]") as HTMLElement, { detail: 1 }));
  }
  await press("Print Selected");
  const question = await dialog("Allergy");
  question.getByText("Sample rinse 0.1%: this patient is allergic to Sample rinse.");
  question.getByText("Print all 2 anyway? With No none of them is printed.");
  await press("No", question);
  expect(of("POST /sheets/Fill")).toHaveLength(0);
  await press("Print Selected");
  await press("Print all anyway", await dialog("Allergy"));
  await dialog("Did all 2 prescriptions print?");
});

test("when the allergies can't be read nothing stored goes on paper", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => {
      if (name === "GET /chartmodules/912/HealthHistory") throw refuse(500, "broken");
      return undefined;
    },
  });
  const edit = await openRow("Sample rinse 0.1%");
  await press("Save and Print", edit);
  await screen.findByText(/Not printed\. The patient's allergies couldn't be read\. Try it again\./);
  expect(of("POST /sheets/Fill")).toHaveLength(0);
});

// ---- A server that asks itself (AllergyAsked) ------------------------------------------------------------------------------------------------

const asksItself = {
  TimeZone: "America/Los_Angeles",
  Parts: [{ Name: "", Resources: [{ Path: "/rxpats", Features: ["AllergyAsked"] }] }],
};
/** It knows one that the page doesn't find. `of`: the request that it asks about. */
const question = (of: string, drug: string) => (asked: Asked) => {
  if (asked.name === "GET /capabilities") return asksItself;
  if (asked.name !== of || asked.body.Answers?.rx_allergy === "Yes") return undefined;
  if (asked.body.Answers?.rx_allergy) throw refuse(409, "cancelled");
  if (!asked.body.Answers) return undefined;
  const choices = [
    { value: "Yes", label: "Prescribe it anyway" },
    { value: "No", label: "No" },
  ];
  throw refuse(409, "question", "A question", {
    question: { code: "rx_allergy", text: `${drug}: this patient is allergic to Madeupine.`, choices },
  });
};

test("the server hears what a person has read and gone on with, and an earlier server hears nothing of it", async () => {
  const save = async (capabilities: object) => {
    const { of } = open("/patients/912/prescriptions", {
      instead: (asked) =>
        asked.name === "GET /capabilities" ? capabilities : historyWith([allergy("Codeine", "", 7)])(asked),
    });
    await list();
    await press("New Rx");
    await screen.findByRole("combobox", { name: "Drug" });
    const edit = await panel("New Rx");
    type(edit.getByRole("combobox", { name: "Drug" }), "Codeine 30 mg");
    await press("Save", edit);
    await press("Prescribe it anyway", await dialog("Allergy"));
    await waitFor(() => expect(of(posted)).toHaveLength(1));
    return of(posted)[0]?.body;
  };
  expect(await save(asksItself)).toMatchObject({ Answers: {}, AllergiesSeen: [7], RxAlertsSeen: [] });
  const before = await save({ TimeZone: "America/Los_Angeles" });
  for (const member of ["Answers", "AllergiesSeen", "RxAlertsSeen"]) expect(before).not.toHaveProperty(member);
});

test("the alerts of a template that a person went on with are told to the server too", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: ({ name }) => (name === "GET /capabilities" ? asksItself : undefined),
  });
  const edit = await withTemplate("caps 250");
  await edit.findByText("This patient has the following allergies: made-up pills.");
  await press("Save", edit);
  await press("Continue anyway", await dialog("Alert"));
  await waitFor(() => expect(of(posted)).toHaveLength(1));
  expect(of(posted)[0]?.body).toMatchObject({ Answers: {}, AllergiesSeen: [], RxAlertsSeen: [1] });
});

test("the server finds an allergy that the page doesn't: it is asked about, beginning at No, and No saves nothing", async () => {
  const { of } = open("/patients/912/prescriptions", { instead: question(posted, "Samplol") });
  await list();
  await press("New Rx");
  await screen.findByRole("combobox", { name: "Drug" });
  const edit = await panel("New Rx");
  type(edit.getByRole("combobox", { name: "Drug" }), "Samplol");
  await press("Save", edit);
  const asked = await dialog("One question");
  asked.getByText("Samplol: this patient is allergic to Madeupine.");
  expect(document.activeElement).toBe(asked.getByRole("button", { name: "No" }));
  await press("No", asked);
  await waitFor(() => expect(of(posted).at(-1)?.body.Answers).toEqual({ rx_allergy: "No" }));
  // Still open, and nothing to complain of.
  await waitFor(() =>
    expect(edit.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  expect(edit.queryByRole("alert")).toBeNull();
  await press("Save", edit);
  await press("Prescribe it anyway", await dialog("One question"));
  await screen.findByText("Samplol: saved.");
});

test("before the paper the server is asked, with No nothing is filled, and afterwards it is only told", async () => {
  const printed = "POST /rxpats/Print";
  const { of } = open("/patients/912/prescriptions", { instead: question(printed, "Sample rinse 0.1%") });
  const edit = await openRow("Sample rinse 0.1%");
  await press("Save and Print", edit);
  await press("No", await dialog("One question"));
  await waitFor(() => expect(of(printed)).toHaveLength(2));
  expect(of(printed)[0]?.body).toEqual({ RxNums: [302], CheckOnly: true, AllergiesSeen: [], Answers: {} });
  expect(of("POST /sheets/Fill")).toHaveLength(0);
  await press("Save and Print", edit);
  await press("Prescribe it anyway", await dialog("One question"));
  await press("Yes, it is printed", await dialog("Did the prescription print?"));
  await waitFor(() => expect(of(printed).at(-1)?.body).toEqual({ RxNums: [302] }));
});

test("the patient's instructions are asked about by the server as well", async () => {
  const { of } = open("/patients/912/prescriptions", { instead: question("POST /rxpats/Print", "Sample rinse 0.1%") });
  const edit = await openRow("Sample rinse 0.1%");
  await press("More for this prescription", edit);
  await click(screen.getByRole("menuitem", { name: "Pat Instr." }));
  await press("No", await dialog("One question"));
  await waitFor(() => expect(of("POST /rxpats/Print")).toHaveLength(2));
  expect(of("POST /rxpats/Print").every(({ body }) => body.CheckOnly)).toBe(true);
  expect(of("POST /sheets/Fill")).toHaveLength(0);
});

test("of several, what was read about one drug isn't said of another: each group is asked by itself, and one No prints none", async () => {
  const { of } = open("/patients/912/prescriptions", {
    instead: (asked) =>
      historyWith([allergy("Madeupine", "", 7)])(asked) ??
      // The server finds the same allergy for the other drug too.
      (asked.name === "POST /rxpats/Print" && asked.body.AllergiesSeen?.includes(7)
        ? undefined
        : question("POST /rxpats/Print", "The other one")(asked)),
  });
  await list();
  // One of them gets a name that the page knows by the allergy.
  const edit = await openRow("Sample rinse 0.1%");
  type(edit.getByRole("combobox", { name: "Drug" }), "Madeupine rinse");
  await press("Save", edit);
  await press("Prescribe it anyway", await dialog("Allergy"));
  await screen.findByText("Madeupine rinse: saved.");
  for (const at of [0, 1]) {
    const row = screen.getAllByRole("gridcell", { name: "11/12/2026" })[at]?.closest("[role=row]");
    await act(async () => void fireEvent.click(row?.querySelector("[data-check]") as HTMLElement, { detail: 1 }));
  }
  await press("Print Selected");
  await press("Print all anyway", await dialog("Allergy"));
  await press("No", await dialog("One question"));
  await waitFor(() => expect(of("POST /rxpats/Print").at(-1)?.body.Answers).toEqual({ rx_allergy: "No" }));
  const asked = of("POST /rxpats/Print").map(({ body }) => body);
  expect(asked.every(({ RxNums, CheckOnly }) => RxNums.length === 1 && CheckOnly)).toBe(true);
  const seen = new Map(asked.map(({ RxNums, AllergiesSeen }) => [RxNums[0], AllergiesSeen]));
  expect([...seen.values()].toSorted((a, b) => a.length - b.length)).toEqual([[], [7]]);
  expect(seen.get(302)).toEqual([7]);
  expect(of("POST /sheets/Fill")).toHaveLength(0);
});
