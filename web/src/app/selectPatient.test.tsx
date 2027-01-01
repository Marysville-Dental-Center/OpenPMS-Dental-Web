// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patient that only asks who: the patient of the pages stays.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { giveSizes } from "../ui/testing";
import { newMemory } from "./data";
import { NoticeProvider } from "./notice";
import { SidePanelProvider, useSidePanel } from "./panel";
import { PatientProvider, usePatient } from "./patient";
import { SelectPatient } from "./SelectPatient";

giveSizes();

const people = [912, 913].map((PatNum) => ({
  PatNum,
  LName: "Sample",
  FName: PatNum === 912 ? "Anna" : "Ben",
  PatStatus: "Patient",
  Guarantor: PatNum,
  MayOpen: true,
}));
beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("fetch", async (address: string, { body }: { body?: string } = {}) => {
    if (address.endsWith("/auth/me"))
      return Response.json({ User: { UserNum: 1 }, Permissions: [{ PermType: "PatientEdit" }] });
    if (!address.endsWith("/patients/Search")) return Response.json({ Items: [] });
    const { PatNums, FName } = JSON.parse(body ?? "{}");
    const Items = people.filter((one) =>
      PatNums ? PatNums.includes(one.PatNum) : !FName || one.FName.toLowerCase().startsWith(FName.toLowerCase()),
    );
    return Response.json({ Items, HasMore: false });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const given = vi.fn();
function Page({ onlyAsks }: { onlyAsks: boolean }) {
  const { PatNum, select } = usePatient();
  const { open, panel } = useSidePanel();
  return (
    <>
      <p>{`Of the pages: ${PatNum}`}</p>
      <button type="button" onClick={() => void select(912)}>
        Begin
      </button>
      <button type="button" onClick={() => void open(<SelectPatient onSelect={given} onlyAsks={onlyAsks} />)}>
        Ask
      </button>
      {panel}
    </>
  );
}
async function choose(onlyAsks: boolean) {
  const routeTree = createRootRoute({
    component: () => (
      <SidePanelProvider>
        <PatientProvider>
          <NoticeProvider>
            <Page onlyAsks={onlyAsks} />
          </NoticeProvider>
        </PatientProvider>
      </SidePanelProvider>
    ),
  });
  const router = createRouter({ routeTree, history: createMemoryHistory() });
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <RouterProvider router={router as never} />
      </AskProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText("Begin"));
  await screen.findByText("Of the pages: 912");
  fireEvent.click(screen.getByText("Ask"));
  // The first time its code has to come.
  const field = await screen.findByRole("searchbox", {}, { timeout: 10_000 });
  const panel = within(screen.getByRole("complementary", { name: "Select Patient" }));
  fireEvent.change(field, { target: { value: "sample, ben" } });
  const row = await panel.findByText("Ben");
  return { panel, row };
}

test("one who is only asked for is handed over, and the patient of the pages stays; nobody new is added there", async () => {
  given.mockClear();
  const { panel, row } = await choose(true);
  expect(panel.queryByRole("button", { name: "Add Pt" })).toBeNull();
  expect(panel.queryByRole("button", { name: "Add Many" })).toBeNull();
  fireEvent.doubleClick(row);
  await waitFor(() => expect(given).toHaveBeenCalledWith(913));
  expect(screen.getByText("Of the pages: 912")).toBeTruthy();
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("without it the one that is chosen is the patient of all pages from then on", async () => {
  given.mockClear();
  const { panel, row } = await choose(false);
  expect(panel.getByRole("button", { name: "Add Pt" })).toBeTruthy();
  fireEvent.doubleClick(row);
  await screen.findByText("Of the pages: 913");
  await waitFor(() => expect(given).toHaveBeenCalledWith(913));
});
