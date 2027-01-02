// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider, useBlocker } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { SidePanelProvider, useSidePanel, useUnsaved } from "./panel";
import { PatientProvider, usePatient } from "./patient";

beforeEach(cleanup);

let selected: ReturnType<typeof usePatient>;
function Who() {
  selected = usePatient();
  return <p>{selected.PatNum ?? "nobody"}</p>;
}

/** A form with something typed, in a frame that asks before one leaves it, as the Shell does. */
function Typed() {
  const { mayLeave } = useSidePanel();
  useUnsaved(true);
  useBlocker({
    shouldBlockFn: async ({ current, next }) => current.pathname !== next.pathname && !(await mayLeave(next.pathname)),
  });
  return null;
}

async function start(address: string, isTyped = false) {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <PatientProvider>
            <Who />
            {isTyped && <Typed />}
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

test("a page holds the window at its patient only as long as it is there; what a person chose stays with the window", async () => {
  await start("/patients/912/overview");
  const other = new BroadcastChannel("openpms-patient");
  const shows = (PatNum: number) => waitFor(() => expect(selected.PatNum).toBe(PatNum));
  let release = () => {};
  act(() => {
    release = selected.stay();
  });
  expect(selected.follows).toBe(false);
  expect(window.name).toBe("");
  act(() => release());
  expect(selected.follows).toBe(true);
  other.postMessage({ PatNum: 913 });
  await shows(913);

  act(() => {
    selected.stay();
  });
  act(() => selected.setFollows(true));
  expect(selected.follows).toBe(true);
  act(() => selected.setFollows(false));
  expect(window.name).not.toBe("");
  act(() => selected.setFollows(true));
  other.close();
});

const question = () => screen.findByRole("dialog");
const answer = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
/** What the other windows hear. */
const otherWindow = () => {
  const heard: unknown[] = [];
  const channel = new BroadcastChannel("openpms-patient");
  channel.onmessage = ({ data }) => "PatNum" in data && heard.push(data.PatNum);
  return { heard, close: () => channel.close() };
};
/** Long enough for a second question, and for the other window to hear. */
const aMoment = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

test("something isn't saved: who leaves it for another patient is asked once, and then the other windows go along", async () => {
  const router = await start("/patients/912/chart", true);
  const other = otherWindow();
  act(() => void selected.select(913));
  await question();
  await answer("Leave without saving");
  await aMoment();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(router.history.location.pathname).toBe("/patients/913/chart");
  expect(selected.PatNum).toBe(913);
  expect(other.heard).toEqual([913]);
  other.close();
});

test("who stays keeps the patient, here and in the other windows", async () => {
  const router = await start("/patients/912/chart", true);
  const other = otherWindow();
  act(() => void selected.select(913));
  await question();
  await answer("Stay");
  await aMoment();
  expect(router.history.location.pathname).toBe("/patients/912/chart");
  expect(selected.PatNum).toBe(912);
  expect(other.heard).toEqual([]);
  other.close();
});
