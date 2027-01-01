// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
