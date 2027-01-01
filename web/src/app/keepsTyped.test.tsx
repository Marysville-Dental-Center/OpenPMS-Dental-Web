// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel that says that it isn't saved is asked about by every way that leaves it, also when no form in it has told the frame by itself.
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { Panel } from "../ui/Panel";
import { SidePanelProvider, useSidePanel, useUnsaved } from "./panel";

afterEach(cleanup);

let side: ReturnType<typeof useSidePanel>;
function Page() {
  side = useSidePanel();
  return (
    <>
      <h1>Chart</h1>
      {side.panel}
    </>
  );
}
beforeEach(async () => {
  const component = () => (
    <SidePanelProvider>
      <Page />
    </SidePanelProvider>
  );
  const router = createRouter({ routeTree: createRootRoute({ component }), history: createMemoryHistory() });
  render(
    <AskProvider>
      <RouterProvider router={router as never} />
    </AskProvider>,
  );
  await screen.findByRole("heading", { name: "Chart" });
});
const open = (...of: Parameters<typeof side.open>) => act(async () => expect(await side.open(...of)).toBe(true));

/** Only its `isUnsaved` says it. */
const Note = ({ isUnsaved }: { isUnsaved: boolean }) => (
  <Panel title="Group Note" onClose={side.close} isUnsaved={isUnsaved}>
    <p>Half a note</p>
  </Panel>
);
/** Its form says it too, and knows more: the addresses that it stays on, and what is lost. */
function Photos() {
  useUnsaved(true, { within: "/images", text: "3 photos aren't in the chart yet." });
  return (
    <Panel title="Photos" onClose={side.close} isUnsaved>
      <p>Photos</p>
    </Panel>
  );
}
/** Answers with "Stay", and there is no second question behind it. */
async function asks(leave: () => Promise<boolean>, text = "What you changed isn't saved yet.") {
  const left = leave();
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain(text);
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Stay" }));
  expect(await left).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
}

test("another page, another panel in its place, and logging off ask, and what was typed stays", async () => {
  await open(<Note isUnsaved />);
  expect(side.isUnsaved()).toBe(true);
  await asks(() => side.mayLeave("/patients/912/images"));
  await asks(() => side.mayLeave());
  await asks(() => side.open(<p>New Rx</p>));
  expect(screen.getByText("Half a note")).toBeTruthy();
});

test("who wants to leave all the same is asked once, and the next panel is free", async () => {
  await open(<Note isUnsaved />);
  const left = side.open(<Note isUnsaved={false} />);
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await act(async () => expect(await left).toBe(true));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(side.isUnsaved()).toBe(false);
});

test("one that opens over it leaves it as it is, so nobody is asked", async () => {
  await open(<Note isUnsaved />);
  await open(<Note isUnsaved={false} />, { comesBack: true });
  expect(screen.queryByRole("dialog")).toBeNull();
  // It lies below, and is lost with the page as before.
  await asks(() => side.mayLeave("/patients/912/images"));
});

test("with nothing typed, saved, or closed, nobody is ever asked", async () => {
  await open(<Note isUnsaved={false} />);
  expect(side.isUnsaved()).toBe(false);
  expect(await side.mayLeave("/patients/912/images")).toBe(true);
  expect(await side.mayLeave()).toBe(true);
  await open(<Note isUnsaved />);
  act(() => side.close());
  expect(side.isUnsaved()).toBe(false);
  expect(await side.mayLeave()).toBe(true);
});

test("a form that says it by itself is asked about once, in its own words, and not where it stays", async () => {
  await open(<Photos />);
  await asks(() => side.mayLeave("/patients/912/chart"), "3 photos aren't in the chart yet.");
  await asks(() => side.open(<p>New Rx</p>), "3 photos aren't in the chart yet.");
  expect(await side.mayLeave("/images/7")).toBe(true);
});
