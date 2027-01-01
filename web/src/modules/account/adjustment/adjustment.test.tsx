// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as another module opens it: what one sees, what goes to the API, and what the API asks.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { type PanelInputs, useOpenPanel } from "../../../app/panels";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../panels/adjustment";
import { ManyAdjustments } from "./ManyAdjustments";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const def = (DefNum: number, ItemName: string, ItemValue: string, more = {}) => ({
  DefNum,
  Category: "AdjTypes",
  ItemOrder: DefNum,
  ItemName,
  ItemValue,
  IsHidden: false,
  Supp: "",
  ...more,
});
const procedure = {
  ProcNum: 7,
  ProcDate: "2026-09-15",
  ProcStatus: "C",
  ProvNum: 91,
  ClinicNum: null,
  CodeNum: 1,
  ToothNum: "19",
  Surf: "MO",
  Fee: 320,
  WriteOff: 26,
  InsPaid: 195.2,
  InsEst: 0,
  Adjusted: 0,
  PatientPaid: 60,
  PatientPortion: 38.8,
};
const stored = {
  AdjNum: 40,
  PatNum: 912,
  AdjDate: "2026-12-31",
  AdjAmt: -10,
  AdjType: 2,
  ProvNum: 91,
  ClinicNum: null,
  AdjNote: "Waited 40 minutes that day.",
  ProcNum: 7,
  ProcDate: "2026-09-15",
  DateEntry: "2026-12-31",
};

const clinic = (ClinicNum: number, Abbr: string) => ({ ClinicNum, Abbr, ItemOrder: ClinicNum, IsHidden: false });
let granted: { PermType: string; DateLimit?: string }[];
let prefs: Record<string, string>;
/** The clinics that the person is kept to. */
let limits: { IsRestricted: boolean; ClinicNums: number[] };
let window: Record<string, unknown>;
let asked: { method: string; path: string; body: Record<string, unknown> | undefined; headers: Headers }[];
/** What a save is answered, one after the other; then it is done. */
let refusals: { status: number; code: string; question?: object }[];
const saves = () => asked.filter(({ method, path }) => method !== "GET" && path.startsWith("/adjustments"));

async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: string; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown) =>
    new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  asked.push({ method, path, body: body ? JSON.parse(body) : undefined, headers: new Headers(headers) });
  if (method !== "GET" && path.startsWith("/adjustments")) {
    const refusal = refusals.shift();
    if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
    return method === "DELETE" ? say(204, null) : say(200, { ...stored });
  }
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, { User: { UserNum: 1, UserGroupNums: [1] }, Permissions: granted, Clinics: limits });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search")
    return say(200, { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }] });
  if (path === "/referencedata") {
    const rows: Record<string, unknown[]> = {
      Defs: [
        def(1, "Copy of records", "+"),
        def(2, "Courtesy discount", "-"),
        def(3, "Cash discount", "-", { Supp: "10.00" }),
        def(4, "Made-up plan", "dp"),
      ],
      Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
      Providers: [{ ProvNum: 91, Abbr: "EXAM", LName: "Example", FName: "", ItemOrder: 1, IsHidden: false }],
      Clinics: [clinic(5, "NORTH"), clinic(6, "SOUTH")],
      ProcedureCodes: [{ CodeNum: 1, ProcCode: "EX001", Descript: "Made-up filling", TreatArea: "Surf" }],
    };
    const names = url.searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/adjustments/40/Edit") return say(200, window);
  if (path === "/adjustments/NewEdit")
    return say(200, {
      ...window,
      Adjustment: null,
      RowETag: null,
      Procedure: url.searchParams.get("ProcNum") ? procedure : null,
    });
  if (path === "/accountmodules/912/Charges")
    return say(200, {
      Charges: [
        {
          Type: "Procedure",
          ProcNum: 7,
          Date: "2026-09-15",
          PatNum: 912,
          ProvNum: 91,
          ClinicNum: null,
          AmountOriginal: 320,
          LeftAttached: 38.8,
          Left: 38.8,
          Splits: [],
          OnPlans: [],
          Procedure: { ...procedure, Descript: "Made-up filling", IsOrthoLinked: false },
        },
      ],
    });
  return say(204, null);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  granted = ["AdjustmentCreate", "AdjustmentEdit", "ProcCompleteAddAdj"].map((PermType) => ({ PermType }));
  prefs = { EasyNoClinics: "1", RigorousAdjustments: "1" };
  limits = { IsRestricted: false, ClinicNums: [] };
  window = {
    PatNum: 912,
    Adjustment: stored,
    RowETag: '"row 5"',
    Procedure: procedure,
    Splits: [],
    PayPlanNums: [],
    IsGuarantorInCollections: false,
    Patients: [{ PatNum: 912, LName: "Demo", FName: "Ines", Guarantor: 912, PriProv: 91, ClinicNum: null }],
    Covers: { PatNums: [912] },
  };
  asked = [];
  refusals = [];
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function Opener({ inputs }: { inputs: PanelInputs["adjustment"] }) {
  const open = useOpenPanel();
  const { panel } = useSidePanel();
  return (
    <>
      <button type="button" onClick={() => void open("adjustment", inputs)}>
        Open
      </button>
      {panel}
    </>
  );
}

function show(shown: ReactNode) {
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>{shown}</SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
}

async function opened(inputs: PanelInputs["adjustment"]) {
  show(<Opener inputs={inputs} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  // While it loads the panel is another element.
  await screen.findByLabelText("Note");
  return screen.getByRole("complementary", { name: "Edit Adjustment" });
}
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const isGone = () => waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Adjustment" })).toBe(null));

test("a stored one shows its amount without the sign, and what is left with it", async () => {
  const panel = await opened({ AdjNum: 40 });
  expect((within(panel).getByRole("radio", { name: "Courtesy discount" }) as HTMLInputElement).checked).toBe(true);
  const amount = within(panel).getByRole("textbox", { name: /^Amount/ }) as HTMLInputElement;
  expect(amount.value).toBe("10.00");
  expect(document.activeElement).toBe(amount);
  expect(panel.textContent).toContain("This Adjustment-10.00Remaining$28.80");
  expect(await within(panel).findByText("Demo, Ines")).toBeTruthy();
  type(amount, "15");
  expect(panel.textContent).toContain("Remaining$23.80");
  // With a type that adds it is the other way.
  fireEvent.click(within(panel).getByRole("radio", { name: "Copy of records" }));
  expect(panel.textContent).toContain("Remaining$53.80");
  await expectNoAxeFaults(panel);
});

test("Save sends only what was changed, with the version of the row and a key, and closes", async () => {
  const panel = await opened({ AdjNum: 40 });
  type(within(panel).getByRole("textbox", { name: /^Amount/ }), "12.50");
  press("Save");
  await isGone();
  const [save] = saves();
  expect(saves()).toHaveLength(1);
  expect(save).toMatchObject({ method: "PUT", path: "/adjustments/40", body: { AdjAmt: -12.5 } });
  expect(save?.headers.get("If-Match")).toBe('"row 5"');
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
});

test("Save without a change sends nothing", async () => {
  await opened({ AdjNum: 40 });
  press("Save");
  await isGone();
  expect(saves()).toEqual([]);
});

test("for a broken appointment it comes with type, provider and today", async () => {
  const panel = await opened({ PatNum: 912, AdjType: 1, ProvNum: 91 });
  press("Save");
  expect(await within(panel).findByText("Please enter an amount.")).toBeTruthy();
  expect(saves()).toEqual([]);
  type(within(panel).getByRole("textbox", { name: /^Amount/ }), "50");
  press("Save");
  await isGone();
  expect(saves()[0]).toMatchObject({
    method: "POST",
    path: "/adjustments",
    body: { PatNum: 912, AdjAmt: 50, AdjType: 1, ProvNum: 91, ProcNum: null },
  });
});

test("Attach takes a procedure with one click, and then a percent of its fee can be entered", async () => {
  const panel = await opened({ PatNum: 912 });
  expect(within(panel).queryByRole("radio", { name: "% of Fee" })).toBe(null);
  press("Attach");
  fireEvent.click(await within(panel).findByRole("button", { name: /EX001.*Made-up filling/ }));
  expect(await within(panel).findByText("Remaining")).toBeTruthy();
  // The type brings the percent that the practice has given it.
  fireEvent.click(within(panel).getByRole("radio", { name: "Cash discount" }));
  expect((within(panel).getByRole("textbox", { name: /^Percent/ }) as HTMLInputElement).value).toBe("10");
  expect(panel.textContent).toContain("Amount: $32.00");
  expect(panel.textContent).toContain("Remaining$6.80");
  press("Save");
  await isGone();
  expect(saves()[0]?.body).toMatchObject({ ProcNum: 7, AdjAmt: -32, PercentOfFee: 10 });
});

test("Detach keeps the dollars that a percent came to", async () => {
  const panel = await opened({ AdjNum: 40 });
  fireEvent.click(within(panel).getByRole("radio", { name: "% of Fee" }));
  type(within(panel).getByRole("textbox", { name: /^Percent/ }), "5");
  press("Detach");
  expect((within(panel).getByRole("textbox", { name: /^Amount/ }) as HTMLInputElement).value).toBe("16.00");
  expect(within(panel).getByText("None attached.")).toBeTruthy();
});

test("what the API asks is asked, and the save goes again with the answer", async () => {
  const choices = [
    { value: "Yes", label: "OK" },
    { value: "No", label: "Cancel" },
  ];
  const text = "Remaining amount is negative.  Continue?";
  refusals = [{ status: 409, code: "question", question: { code: "overpaid_procedure", text, choices } }];
  const panel = await opened({ AdjNum: 40 });
  type(within(panel).getByRole("textbox", { name: /^Amount/ }), "100");
  press("Save");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("Remaining amount is negative.");
  fireEvent.click(within(question).getByRole("button", { name: "OK" }));
  await isGone();
  expect(saves()).toHaveLength(2);
  expect(saves()[1]?.body).toMatchObject({ AdjAmt: -100, Answers: { overpaid_procedure: "Yes" } });
});

test("changed by somebody else: nothing is saved over it, and one can look at it", async () => {
  refusals = [{ status: 412, code: "precondition_failed" }];
  const panel = await opened({ AdjNum: 40 });
  type(within(panel).getByRole("textbox", { name: /^Amount/ }), "11");
  press("Save");
  expect(await screen.findByText(/^Someone else changed this adjustment meanwhile/)).toBeTruthy();
  window = { ...window, Adjustment: { ...stored, AdjAmt: -20 }, RowETag: '"row 6"' };
  press("Show the change");
  await waitFor(() =>
    expect((screen.getByRole("textbox", { name: /^Amount/ }) as HTMLInputElement).value).toBe("20.00"),
  );
  expect(saves()).toHaveLength(1);
});

test("with a payment on it, it stays with its procedure and can't be deleted", async () => {
  window = { ...window, Splits: [{ SplitNum: 1, PayNum: 2, DatePay: "2027-01-02", ProvNum: 91, Amount: 5 }] };
  const panel = await opened({ AdjNum: 40 });
  const isOff = (name: string) => within(panel).getByRole("button", { name }).getAttribute("aria-disabled");
  expect([isOff("Detach"), isOff("Delete")]).toEqual(["true", "true"]);
  expect(document.body.textContent).toContain("Cannot delete adjustment while a payment split is attached.");
});

test("Delete asks first, and goes with the version of the row", async () => {
  await opened({ AdjNum: 40 });
  press("Delete");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("Courtesy discount, -$10.00");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await isGone();
  expect(saves()[0]).toMatchObject({ method: "DELETE", path: "/adjustments/40" });
  expect(saves()[0]?.headers.get("If-Match")).toBe('"row 5"');
});

test("without the permission it is there to read, and names what is missing", async () => {
  granted = [{ PermType: "AccountModule" }];
  const panel = await opened({ AdjNum: 40 });
  expect(panel.textContent).toContain('To read only. You need the permission "Adjustment Edit".');
  expect(within(panel).queryByRole("button", { name: "Save" })).toBe(null);
  expect((within(panel).getByRole("textbox", { name: /^Amount/ }) as HTMLInputElement).readOnly).toBe(true);
});

test("a discount plan's keeps its type", async () => {
  window = { ...window, Adjustment: { ...stored, AdjType: 4 } };
  const panel = await opened({ AdjNum: 40 });
  expect(panel.textContent).toContain("Discount PlanMade-up plan");
  expect(within(panel).queryByRole("radio", { name: "Courtesy discount" })).toBe(null);
  expect(panel.textContent).toContain("Remaining$28.80");
});

test("where links are enforced provider stays the procedure's, until somebody with Setup edits it anyway", async () => {
  prefs = { ...prefs, RigorousAdjustments: "0" };
  granted = [...granted, { PermType: "Setup" }];
  const panel = await opened({ AdjNum: 40 });
  expect(panel.textContent).toContain("so provider should not be edited");
  await act(async () => press("Edit Anyway"));
  expect(panel.textContent).not.toContain("should not be edited");
});

const onClose = vi.fn();
const many = async (ProcNums: number[]) => {
  onClose.mockClear();
  show(<ManyAdjustments PatNum={912} who="Demo, Ines" ProcNums={ProcNums} screens={() => []} onClose={onClose} />);
  return within(await screen.findByRole("table", { name: "Procedures" }));
};
const pickType = async (name: RegExp) => {
  fireEvent.click(screen.getByRole("combobox", { name: /^Type/ }));
  fireEvent.click(await screen.findByRole("option", { name }));
};

test("Add Multiple: what is selected is ticked; the percent of a type comes by itself, and all are saved together", async () => {
  const table = await many([7]);
  expect((table.getByRole("checkbox", { name: /EX001/ }) as HTMLInputElement).checked).toBe(true);
  await expectNoAxeFaults(document.body);
  press("Add");
  await screen.findByText("Please pick an adjustment type.");
  await pickType(/Cash discount/);
  expect((screen.getByLabelText(/^Percent/) as HTMLInputElement).value).toBe("10");
  press("Add");
  await table.findByText("-32.00");
  expect(table.getByText("6.80")).toBeTruthy();
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(saves()).toHaveLength(1);
  expect(saves()[0]).toMatchObject({
    path: "/adjustments/Many",
    body: { PatNum: 912, CountCredits: "Allocated", Items: [{ ProcNum: 7, AdjAmt: -32, AdjType: 3, ProvNum: 91 }] },
  });
});

test("Add Multiple: more than is left is asked about, where the practice wants that, and stays out with No", async () => {
  prefs = { ...prefs, AdjustmentBlockNegativeExceedingPatPortion: "0" };
  const table = await many([7]);
  await pickType(/Courtesy discount/);
  type(screen.getByRole("textbox", { name: /^Amount/ }), "50");
  press("Save");
  const dialog = await screen.findByRole("dialog", { name: "Overpaid Procedure Warning" });
  expect(dialog.textContent).toContain("Remaining amount on 1 procedure(s) is negative. Continue?");
  fireEvent.click(within(dialog).getByRole("button", { name: "No" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toEqual([]);
  expect(table.queryByText("-50.00")).toBeNull();
});

test("Add Multiple: Update changes a ticked one of the list, whose note comes into the form", async () => {
  const table = await many([7]);
  await pickType(/Courtesy discount/);
  type(screen.getByRole("textbox", { name: /^Amount/ }), "5");
  type(screen.getByLabelText("Note"), "First");
  press("Add");
  const five = await table.findByRole("checkbox", { name: "Courtesy discount -5.00" });
  expect(screen.getByRole("button", { name: /^Update/ }).getAttribute("aria-disabled")).toBe("true");
  type(screen.getByLabelText("Note"), "Something else");
  fireEvent.click(five);
  expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("First");
  type(screen.getByRole("textbox", { name: /^Amount/ }), "8");
  press("Update");
  await table.findByRole("checkbox", { name: "Courtesy discount -8.00" });
  expect(table.queryByText("-5.00")).toBeNull();
  await expectNoAxeFaults(document.body);
  press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body).toMatchObject({ Items: [{ AdjAmt: -8, AdjNote: "First", ProcNum: 7 }] });
});

test("Add Multiple: Delete takes the ticked ones out of the list, and leaves the others", async () => {
  const table = await many([7]);
  await pickType(/Copy of records/);
  for (const amount of ["5", "6", "7"]) {
    type(screen.getByRole("textbox", { name: /^Amount/ }), amount);
    press("Add");
    await table.findByRole("checkbox", { name: `Copy of records ${amount}.00` });
  }
  expect(screen.getByRole("button", { name: "Delete" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(table.getByRole("checkbox", { name: "Copy of records 5.00" }));
  fireEvent.click(table.getByRole("checkbox", { name: "Copy of records 7.00" }));
  press("Delete 2 adjustments");
  await waitFor(() => expect(table.queryByRole("checkbox", { name: "Copy of records 5.00" })).toBeNull());
  press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body).toMatchObject({ Items: [{ AdjAmt: 6 }] });
});

test("Attach shows what came to a procedure and what was taken off it", async () => {
  await opened({ PatNum: 912 });
  press("Attach");
  fireEvent.click(await screen.findByText("Breakdown"));
  const said = screen.getByText("Breakdown").closest("details")?.textContent;
  expect(said).toBe("BreakdownFee320.00Patient Paid-60.00Ins Paid-195.20Write-offs-26.00Left38.80");
  await expectNoAxeFaults(document.body);
});

test("who is kept to one clinic is offered that one only, here and in Add Multiple", async () => {
  prefs = { ...prefs, EasyNoClinics: "0" };
  limits = { IsRestricted: true, ClinicNums: [6] };
  window.Patients = [{ PatNum: 912, LName: "Demo", FName: "Ines", Guarantor: 912, PriProv: 91, ClinicNum: 6 }];
  const offered = async () => {
    fireEvent.click(screen.getByRole("combobox", { name: /^Clinic/ }));
    const list = await screen.findByRole("listbox", { name: "Clinic" });
    return within(list)
      .getAllByRole("option")
      .map((one) => one.textContent);
  };
  await opened({ PatNum: 912 });
  await waitFor(async () => expect(await offered()).toEqual(["SOUTH"]));
  expect(screen.queryByRole("button", { name: "None" })).toBeNull();
  cleanup();
  const table = await many([7]);
  expect(table.getByRole("columnheader", { name: "Clinic" })).toBeTruthy();
  await waitFor(async () => expect(await offered()).toEqual(["Inherit", "SOUTH"]));
});
