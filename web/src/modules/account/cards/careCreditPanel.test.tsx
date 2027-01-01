// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panel asks of CareCredit for one patient. What becomes of it stands in app/careCredit.test.tsx.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { CareCreditPanel, SelfService } from "./CareCreditPanel";

const works = vi.hoisted(() => ({ here: 0 as number | undefined }));
vi.mock("../../../app/clinicHere", () => ({ useClinicHere: () => works.here }));

giveSizes();
let asked: Record<string, unknown>[];
let status: string;
let byProvider: string;
let has: string[];
let noClinics = "1";
/** That of the practice. */
let state: string;
const merchants = [
  { ProvNum: 1, ClinicNum: 0, State: "Closed" },
  { ProvNum: 2, ClinicNum: 0, State: "Usable" },
];
const provider = (ProvNum: number, Abbr: string) => ({ ProvNum, Abbr, IsHidden: false });
beforeEach(() => {
  [noClinics, works.here, state] = ["1", 0, "OR"];
  [asked, status, byProvider, has] = [[], "", "0", ["AccountModule", "Setup"]];
  vi.spyOn(window, "open").mockReturnValue(null);
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(address, "http://localhost");
    const path = pathname.replace("/api/v1", "");
    if (path === "/capabilities") return Response.json({ TimeZone: "America/Los_Angeles", Parts: [] });
    if (path === "/auth/me")
      return Response.json({
        Permissions: has.map((PermType) => ({ PermType })),
        Clinics: { Enabled: false, IsRestricted: false, ClinicNums: [] },
      });
    if (path === "/referencedata") {
      const rows: Record<string, object[]> = {
        Programs: [{ ProgramNum: 73, ProgName: "CareCredit", Enabled: true }],
        ProgramProperties: [
          {
            ProgramNum: 73,
            PropertyDesc: "CareCreditIsMerchantNumberByProv",
            PropertyValue: byProvider,
            ClinicNum: null,
          },
          { ProgramNum: 73, PropertyDesc: "CareCreditPatField", PropertyValue: "5", ClinicNum: null },
        ],
        Providers: [provider(1, "BLUE"), provider(2, "GRAY"), provider(3, "RED")],
        PatFieldDefs: [{ PatFieldDefNum: 5, FieldName: "Financing", FieldType: "CareCreditStatus" }],
        Clinics: [
          { ClinicNum: 3, Abbr: "North" },
          { ClinicNum: 4, Abbr: "South" },
        ],
        Prefs: [
          { PrefName: "EasyNoClinics", ValueString: noClinics },
          { PrefName: "PracticeST", ValueString: state },
        ],
      };
      const names = (searchParams.get("Lists") ?? "").split(",");
      return Response.json({ Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })) });
    }
    if (path === "/carecredit/merchants") return Response.json({ Items: merchants });
    if (path === "/accountmodules/912")
      return Response.json({ PatNum: 912, PatFields: [{ FieldName: "Financing", FieldValue: status }] });
    if (method === "POST") asked.push(JSON.parse(String(body)));
    return Response.json({ type: "", title: "Refused", status: 422, code: "made_up" }, { status: 422 });
  });
});

const onClose = vi.fn();
const patient = { PatNum: 912, who: "Demo, Ines", PriProv: 1, ClinicNum: 3, onClose };
let isLink = false;
const Page = () => (
  <AskProvider>
    <NoticeProvider>
      <SidePanelProvider>
        {isLink ? <SelfService {...patient} balance={12_050} /> : <CareCreditPanel {...patient} />}
      </SidePanelProvider>
    </NoticeProvider>
  </AskProvider>
);
function start(asLink = false) {
  isLink = asLink;
  const routeTree = createRootRoute({ component: Page, notFoundComponent: () => null });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <PracticeTime>
        <RouterProvider router={router as never} />
      </PracticeTime>
    </QueryClientProvider>,
  );
}
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

test("the link begins with what the patient owes, by the patient's own provider", async () => {
  start(true);
  expect(await screen.findByLabelText("Amount")).toHaveProperty("value", "120.50");
  await expectNoAxeFaults();
  await press("OK");
  await waitFor(() =>
    expect(asked).toEqual([{ LandingPage: "PR", PatNum: 912, ClinicNum: 3, ProvNum: 1, PurchaseAmount: 120.5 }]),
  );
});

test("an amount below zero, which the API doesn't take, goes nowhere", async () => {
  start(true);
  const amount = await screen.findByLabelText("Amount");
  fireEvent.change(amount, { target: { value: "-5" } });
  fireEvent.blur(amount);
  await screen.findByText(/^Number must be greater than or equal to/);
  await press("OK");
  expect(asked).toEqual([]);
});

test("where the patient's provider has no usable number, the link asks for another one who has", async () => {
  [byProvider, noClinics] = ["1", "0"];
  start(true);
  await screen.findByText(/^Provider 'BLUE' does not have a usable Merchant Number\. Select a different provider\.$/);
  await press("OK");
  expect(asked).toEqual([]);
  fireEvent.click(screen.getByLabelText("Provider"));
  // Only who can take it.
  expect(screen.queryByRole("option", { name: "RED" })).toBeNull();
  fireEvent.click(await screen.findByRole("option", { name: "GRAY" }));
  await expectNoAxeFaults();
  await press("OK");
  await waitFor(() => expect(asked).toMatchObject([{ LandingPage: "PR", ProvNum: 2, PurchaseAmount: 120.5 }]));
});

test("the window begins with the clinic one works in, and not with the patient's", async () => {
  [works.here, noClinics, state] = [4, "0", "CA"];
  start();
  expect((await screen.findByRole("combobox", { name: "Clinic" })).textContent).toContain("South");
  // In this state the patient applies alone.
  await press("Apply");
  expect(screen.getByRole("button", { name: /^Apply/ }).getAttribute("aria-disabled")).toBe("true");
  await press("Lookup");
  await waitFor(() => expect(asked).toMatchObject([{ LandingPage: "LU", ClinicNum: 4 }]));
});

test("an application, a lookup, the reports; promotions need Setup", async () => {
  has = ["AccountModule"];
  start();
  await press("Apply");
  await waitFor(() => expect(asked).toHaveLength(1));
  await expectNoAxeFaults();
  const same = { ClinicNum: 0, ProvNum: 1 };
  expect(asked[0]).toEqual({ LandingPage: "AP", PatNum: 912, EstimatedFeeAmount: 1, ...same });
  await press("Lookup");
  await waitFor(() => expect(asked).toHaveLength(2));
  expect(asked[1]).toEqual({ LandingPage: "LU", ServiceType: "L", PatNum: 912, ...same });
  await press("Reports");
  await waitFor(() => expect(asked).toHaveLength(3));
  expect(asked[2]).toEqual({ LandingPage: "HM", ServiceType: "R", ...same });
  expect(screen.getByRole("button", { name: /^Promotions/ }).getAttribute("aria-disabled")).toBe("true");
});

test("who is pre-approved gets the offer; a closed number of a provider opens nothing, another provider's does", async () => {
  [status, byProvider, noClinics] = ["Pre-Approved", "1", "0"];
  start();
  await screen.findByText("CareCredit has closed this merchant number.");
  expect(screen.getByRole("button", { name: /^Accept or decline/ }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByLabelText("Provider"));
  // Only those with a number of their own.
  expect(screen.queryByRole("option", { name: "RED" })).toBeNull();
  fireEvent.click(await screen.findByRole("option", { name: "GRAY" }));
  await press("Accept or decline the offer");
  await waitFor(() =>
    expect(asked).toEqual([{ LandingPage: "QS", PatNum: 912, EstimatedFeeAmount: 1, ClinicNum: 0, ProvNum: 2 }]),
  );
});
