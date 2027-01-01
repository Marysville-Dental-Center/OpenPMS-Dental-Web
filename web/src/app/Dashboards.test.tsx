// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { expectNoAxeFaults } from "../ui/testing";
import { Dashboards } from "./Dashboards";
import { newMemory } from "./data";
import { NoticeProvider } from "./notice";
import { SidePanelProvider } from "./panel";

const opened = vi.hoisted(() => ({ all: [] as unknown[] }));
vi.mock("./panels", () => ({
  useOpenPanel:
    () =>
    async (...asked: unknown[]) =>
      void opened.all.push(asked),
}));

let rights: { PermType: string; FKey?: number }[];
beforeEach(() => {
  opened.all = [];
  vi.stubGlobal("fetch", async (address: string) => {
    const { pathname } = new URL(address, "http://localhost");
    if (pathname.endsWith("/auth/me"))
      return Response.json({ User: { UserNum: 1, UserName: "Fran" }, Permissions: rights });
    const layout = (SheetDefNum: number, Description: string, SheetType = "PatientDashboardWidget") => ({
      SheetDefNum,
      Description,
      SheetType,
    });
    return Response.json({
      Items: [
        {
          Name: "SheetDefs",
          Version: "1",
          Rows: [layout(41, "Sample teeth"), layout(40, "Example facts"), layout(7, "A consent", "Consent")],
        },
      ],
      ServerDateTime: "2027-01-12T10:00:00Z",
    });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = () => {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <NoticeProvider>
          <SidePanelProvider>
            <Dashboards PatNum={912} />
          </SidePanelProvider>
        </NoticeProvider>
      </AskProvider>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
};

test("those that one may open, by name; one of them opens beside the page and stays", async () => {
  rights = [{ PermType: "DashboardWidget" }];
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Sample teeth" }));
  const names = screen.getAllByRole("button").map((one) => one.textContent);
  expect(names.filter((name) => /Example|Sample|consent/.test(name ?? ""))).toEqual(["Example facts", "Sample teeth"]);
  expect(opened.all).toEqual([["patient-dashboard", { PatNum: 912, SheetDefNum: 41 }, { staysOpen: true }]]);
  await expectNoAxeFaults();
});

test("just one opens at once, and without the right it says where it is given", async () => {
  rights = [{ PermType: "DashboardWidget", FKey: 40 }];
  show();
  await vi.waitFor(() =>
    expect(opened.all).toEqual([["patient-dashboard", { PatNum: 912, SheetDefNum: 40 }, { staysOpen: true }]]),
  );
  cleanup();
  opened.all = [];
  rights = [];
  show();
  await screen.findByText("You may open none of the dashboards");
  expect(opened.all).toEqual([]);
});
