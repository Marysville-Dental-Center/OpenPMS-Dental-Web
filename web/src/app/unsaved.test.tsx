// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useLayoutEffect, useState } from "react";
import { afterEach, expect, test } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { SidePanelProvider, useSidePanel, useUnsaved } from "./panel";
import { bottomOfTitle } from "./useBelowTitle";

afterEach(cleanup);

let mayLeave: (to?: string) => Promise<boolean> = () => Promise.resolve(true);
function Form() {
  useUnsaved(true, { within: "/setup/preferences" });
  ({ mayLeave } = useSidePanel());
  return <h1>Preferences</h1>;
}

test("one form on several pages: nobody is asked between them, and everybody who leaves it", async () => {
  const routeTree = createRootRoute({
    component: () => (
      <SidePanelProvider>
        <Form />
      </SidePanelProvider>
    ),
  });
  const router = createRouter({ routeTree, history: createMemoryHistory() });
  render(
    <AskProvider>
      <RouterProvider router={router as never} />
    </AskProvider>,
  );
  await screen.findByRole("heading", { name: "Preferences" });
  expect(await mayLeave("/setup/preferences/family")).toBe(true);
  expect(await mayLeave("/setup/preferences")).toBe(true);
  for (const to of ["/setup/preferences-other", undefined]) {
    const asked = mayLeave(to);
    fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
    expect(await asked).toBe(false);
  }
});

let open: ReturnType<typeof useSidePanel>["open"] = () => Promise.resolve(false);
function Split() {
  useUnsaved(true);
  return <p>Split</p>;
}
function Payment() {
  useUnsaved(true);
  const side = useSidePanel();
  ({ open } = side);
  return <h1>Payment{side.panel}</h1>;
}

test("a panel that belongs to the page's form opens without a question, until something in a panel isn't saved", async () => {
  const routeTree = createRootRoute({
    component: () => (
      <SidePanelProvider>
        <Payment />
      </SidePanelProvider>
    ),
  });
  render(
    <AskProvider>
      <RouterProvider router={createRouter({ routeTree, history: createMemoryHistory() }) as never} />
    </AskProvider>,
  );
  await screen.findByRole("heading", { name: "Payment" });
  const asked = open(<p>Commlog</p>);
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  expect(await asked).toBe(false);
  await act(async () => expect(await open(<Split />, { keepsPage: true })).toBe(true));
  await screen.findByText("Split");
  const again = open(<p>Another split</p>, { keepsPage: true });
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  expect(await again).toBe(false);
});

test("what comes over a page begins below its title and the buttons beside it", () => {
  const page = document.createElement("main");
  page.innerHTML = "<h1>Chart</h1><h1 class='only-read'>Read</h1><button>Save</button><button>Below</button>";
  const at = (top: number, bottom: number) => ({ top, bottom, height: bottom - top }) as DOMRect;
  const places = [at(112, 130), at(500, 900), at(108, 144), at(300, 340)];
  page.getBoundingClientRect = () => at(100, 900);
  [...page.children].forEach((one, index) => {
    one.getBoundingClientRect = () => places[index] ?? at(0, 0);
  });
  expect(bottomOfTitle(page)).toBe(44);
  page.replaceChildren();
  expect(bottomOfTitle(page)).toBe(0);
});

let asSaved: Promise<boolean> | null = null;
function Settings() {
  const [isUnsaved, setUnsaved] = useState(true);
  useUnsaved(isUnsaved);
  const side = useSidePanel();
  // As somebody who presses in the very moment in which the page shows the words.
  useLayoutEffect(() => {
    if (!isUnsaved) asSaved = side.mayLeave();
  }, [isUnsaved, side]);
  return (
    <button type="button" onClick={() => setUnsaved(false)}>
      {isUnsaved ? "Save" : "Saved"}
    </button>
  );
}

test("as soon as the page says that it is saved, nobody is asked any more", async () => {
  const routeTree = createRootRoute({
    component: () => (
      <SidePanelProvider>
        <Settings />
      </SidePanelProvider>
    ),
  });
  render(
    <AskProvider>
      <RouterProvider router={createRouter({ routeTree, history: createMemoryHistory() }) as never} />
    </AskProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await screen.findByRole("button", { name: "Saved" });
  expect(screen.queryByRole("button", { name: "Stay" })).toBeNull();
  expect(await asSaved).toBe(true);
});
