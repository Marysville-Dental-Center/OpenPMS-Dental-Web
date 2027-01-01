// SPDX-License-Identifier: AGPL-3.0-or-later
// A record that was opened by its address names its patient itself: then it is asked too, and nothing of it shows before.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  useLocation,
} from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { newMemory } from "./data";
import { Gated, useGate } from "./mayOpen";
import { SidePanelProvider } from "./panel";
import { notOpen, PatientProvider, usePatient } from "./patient";
import { useWhose } from "./whose";

let asked = 0;
beforeEach(() => {
  asked = 0;
  vi.stubGlobal("fetch", async (_: string, { body = "{}" }: { body?: string }) => {
    asked += 1;
    const [PatNum] = JSON.parse(body).PatNums;
    return Response.json({ Items: [{ PatNum, MayOpen: PatNum !== 914 }], HasMore: false });
  });
});
afterEach(() => void vi.unstubAllGlobals());

function Claim({ number, tab }: { number: number; tab: string | null }) {
  useWhose(number, tab);
  return <p>{`Claim of ${number}`}</p>;
}
let selected: ReturnType<typeof usePatient>;
function Inside() {
  const path = useLocation({ select: (location) => location.pathname });
  selected = usePatient();
  const gate = useGate(path);
  const number = Number(/\d+$/.exec(path)?.[0] ?? 0);
  return (
    <Gated gate={gate} onSelectPatient={() => {}}>
      {/* An appointment has a head of its own, so it stands under no tab. */}
      {number > 0 && <Claim key={number} number={number} tab={path.startsWith("/claims") ? "account" : null} />}
    </Gated>
  );
}
const open = async (address: string) => {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <PatientProvider asksFirst>
            <Inside />
          </PatientProvider>
        </SidePanelProvider>
      </AskProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: [address] }) });
  await act(async () => {
    render(
      <QueryClientProvider client={newMemory()}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>,
    );
  });
  return router;
};
const isSeen = (words: string) => {
  const found = screen.queryByText(words);
  return found !== null && found.closest("[hidden]") === null;
};

test("the window began with a claim of somebody who may not be opened", async () => {
  await open("/claims/914");
  expect(await screen.findByText(notOpen)).toBeTruthy();
  expect(isSeen("Claim of 914")).toBe(false);
  expect(selected.PatNum).toBeNull();
});

test("a page with a head of its own is asked about too", async () => {
  await open("/appointments/914");
  expect(await screen.findByText(notOpen)).toBeTruthy();
  expect(isSeen("Claim of 914")).toBe(false);
});

test("with somebody who may be, it shows", async () => {
  await open("/claims/912");
  await waitFor(() => expect(isSeen("Claim of 912")).toBe(true));
});

test("from a list in the app nobody asks", async () => {
  const router = await open("/claims");
  await act(async () => router.history.push("/claims/914"));
  await waitFor(() => expect(isSeen("Claim of 914")).toBe(true));
  expect(asked).toBe(0);
});
