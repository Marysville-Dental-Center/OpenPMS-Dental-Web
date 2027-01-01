// SPDX-License-Identifier: AGPL-3.0-or-later
// A new appointment that another page opens with a note and a provider, as a dictated next step does.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { AskProvider } from "../../../ui/Dialog";
import { giveSizes } from "../../../ui/testing";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
const onMade = vi.fn();
beforeEach(async () => {
  practice = new Practice(["AppointmentsModule", "AppointmentCreate", "AppointmentEdit", "ChartModule"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  onMade.mockReset();
  const read = await practice.fetch("/app/session", { headers: new Headers() });
  setSession(await read.json());
});
afterEach(() => {
  cleanup();
  setSession(null);
  practice.end();
});

const PatNum = patients[0]?.PatNum ?? 0;
function Opens() {
  const openPanel = useOpenPanel();
  const { panel } = useSidePanel();
  const inputs = { PatNum, IsPlanned: true, Note: "Crown\nWhen: in two weeks", ProvNum: 2, onMade };
  return (
    <>
      <button type="button" onClick={() => void openPanel("appointment", inputs)}>
        Open
      </button>
      {panel}
    </>
  );
}
const page = () => (
  <PracticeTime>
    <AskProvider>
      <NoticeProvider>
        <SidePanelProvider>
          <Opens />
        </SidePanelProvider>
      </NoticeProvider>
    </AskProvider>
  </PracticeTime>
);
const open = async () => {
  const router = createRouter({ routeTree: createRootRoute({ component: page }), history: createMemoryHistory() });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  return (await screen.findByRole("textbox", { name: "Appointment note" })) as HTMLTextAreaElement;
};

test("its note and its provider stand in the fields, and are stored only with Save; then whoever opened it hears so", async () => {
  const note = await open();
  expect(note.value).toBe("Crown\nWhen: in two weeks");
  expect(practice.saves("/SaveEdit")).toHaveLength(0);
  expect(onMade).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onMade).toHaveBeenCalledTimes(1));
  expect(practice.saves("/SaveEdit")[0]?.body).toMatchObject({
    ...{ IsNew: true, Appointment: { PatNum, AptStatus: "Planned", Note: note.value, ProvNum: 2 } },
  });
  await settle();
});

test("closed without Save nobody hears that it was made", async () => {
  await open();
  fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "Appointment note" })).toBeNull());
  expect(onMade).not.toHaveBeenCalled();
  expect(practice.saves("/SaveEdit")).toHaveLength(0);
  await settle();
});
