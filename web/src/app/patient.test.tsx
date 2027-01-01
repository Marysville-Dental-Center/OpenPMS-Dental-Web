// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { SidePanelProvider } from "./panel";
import { PatientProvider, usePatient } from "./patient";

beforeEach(cleanup);

let selected: ReturnType<typeof usePatient>;
function Who() {
  selected = usePatient();
  return <p>{selected.PatNum ?? "nobody"}</p>;
}

async function start(address: string) {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <PatientProvider>
            <Who />
          </PatientProvider>
        </SidePanelProvider>
      </AskProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: [address] }) });
  render(<RouterProvider router={router as never} />);
  await screen.findByText(/nobody|\d+/);
  return router;
}

test("nobody is selected any more: the patient's page gives way, and who it was is among the recent ones", async () => {
  const router = await start("/patients/912/chart");
  await act(() => selected.select(913));
  expect(router.history.location.pathname).toBe("/patients/913/chart");
  await act(() => selected.select(null));
  await screen.findByText("nobody");
  await waitFor(() => expect(router.history.location.pathname).toBe("/"));
  expect(selected.recent).toEqual([913, 912]);
  await act(() => selected.select(914));
  expect(selected.PatNum).toBe(914);
  expect(selected.recent).toEqual([913, 912]);
});

test("where the page is nobody's it stays", async () => {
  const router = await start("/appointments/book?date=2027-01-12");
  await act(() => selected.select(912));
  await act(() => selected.select(null));
  await screen.findByText("nobody");
  expect(router.history.location.href).toBe("/appointments/book?date=2027-01-12");
});
