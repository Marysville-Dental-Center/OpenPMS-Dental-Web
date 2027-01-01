// SPDX-License-Identifier: AGPL-3.0-or-later
// What a completed procedure has used, as the procedure's own panel opens it.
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
import Materials from "./supplies";

giveSizes();
const Settings = { IsImplant: true, IsLotTracked: true };
const supply = { SupplyNum: 41, Descript: "Sample implant 4 mm", LevelOnHand: 2, Settings };
const lot = { SupplyLotNum: 3, SupplyNum: 41, LotNumber: "A123", DateExpiry: "2028-01-31", QtyOnHand: 1 };
const proc = {
  ...{ ProcNum: 71, PatNum: 912, ProcDate: "2027-01-05", ProcStatus: "C", ToothNum: "14", CodeNum: 2 },
  ...{ ProcCode: "EX020", AbbrDesc: "Implant", IsAwaiting: false, Defaults: [] },
  Held: [{ SupplyNum: 41, SupplyLotNum: 3, Quantity: 1 }],
};
let permissions: { PermType: string }[];
let isTracking: string;
let status: string;
let sent: unknown[];
const json = (body: unknown) => Response.json(body);

beforeEach(() => {
  [permissions, isTracking, status, sent] = [[{ PermType: "ProcCompleteEditMisc" }], "1", "C", []];
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(address, "http://localhost");
    const path = pathname.replace("/api/v1", "");
    if (path === "/capabilities") return json({ TimeZone: "America/Los_Angeles" });
    if (path === "/auth/me") return json({ Permissions: permissions });
    if (path === "/referencedata") {
      const own = [{ SettingKey: "InventoryTrackingEnabled", SettingValue: isTracking }];
      const names = (searchParams.get("Lists") ?? "").split(",");
      const Items = names.map((Name) => ({ Name, Version: "1", Rows: Name === "ForkSettings" ? own : [] }));
      return json({ Items });
    }
    if (path === "/supplies/Shown") return json({ Items: [], Suppliers: [], Covers: {} });
    if (path === "/supplyprocpendings/Materials")
      return json({ Procs: [{ ...proc, ProcStatus: status }], Supplies: [supply], Lots: [lot], Covers: {} });
    if (method === "POST") sent.push(JSON.parse(String(body)));
    return json({ Items: [], ProcNumsSkipped: [] });
  });
});

const onDone = vi.fn();
const Page = () => (
  <AskProvider>
    <NoticeProvider>
      <SidePanelProvider>
        <Materials inputs={{ ProcNums: [71] }} onClose={onDone} />
      </SidePanelProvider>
    </NoticeProvider>
  </AskProvider>
);
const routerOf = () =>
  createRouter({
    routeTree: createRootRoute({ component: Page, notFoundComponent: () => null }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
const start = () => {
  const router = routerOf();
  return render(
    <QueryClientProvider client={newMemory()}>
      <PracticeTime>
        <RouterProvider router={router as never} />
      </PracticeTime>
    </QueryClientProvider>,
  );
};

test("what was confirmed stands there with its lot, and is changed as a whole", async () => {
  start();
  const quantity = await screen.findByLabelText("Qty, Sample implant 4 mm");
  await expectNoAxeFaults();
  fireEvent.change(quantity, { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "OK" }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(sent).toEqual([{ ProcNums: [71], Lines: [{ ProcNum: 71, SupplyNum: 41, SupplyLotNum: 3, Quantity: 2 }] }]);
});

test("without the permission, or where stock isn't tracked any more, one reads the lot of the implant", async () => {
  permissions = [];
  const { unmount } = start();
  await screen.findByText(/^A123/);
  screen.getByText(/You need the permission "Miscellaneous edit on Completed Procedure"/);
  expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  await expectNoAxeFaults();
  unmount();
  isTracking = "0";
  status = "TP";
  start();
  await screen.findByText(/^A123/);
  screen.getByText(/Stock isn't tracked/);
});

test("one that isn't complete has none", async () => {
  status = "TP";
  start();
  await screen.findByText(/^Materials are recorded for complete procedures/);
});
