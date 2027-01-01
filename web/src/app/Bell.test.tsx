// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../ui/testing";
import { Bell } from "./Bell";
import { useCount } from "./counts";

vi.mock("./Inside", () => ({
  Inside: ({ id, onLeave }: { id: string; onLeave?: () => void }) => (
    <button type="button" onClick={onLeave}>
      {`inside ${id}`}
    </button>
  ),
}));
beforeEach(cleanup);

let counts = { alerts: 0, messages: 0 };
function Said() {
  useCount("alerts", counts.alerts);
  useCount("messages", counts.messages);
  return <Bell />;
}
const start = async (alerts: number, messages: number) => {
  counts = { alerts, messages };
  const router = createRouter({
    routeTree: createRootRoute({ component: Said, notFoundComponent: () => null }),
    history: createMemoryHistory({ initialEntries: ["/one"] }),
  });
  render(<RouterProvider router={router as never} />);
  const bell = await screen.findByRole("button", { name: /^Alerts and messaging/ });
  return { bell, router };
};
const box = () => screen.queryByRole("dialog", { hidden: true });

test("it says how many are new and whether a light is on, and shows both lists without leaving the page", async () => {
  const { bell } = await start(4, 2);
  await waitFor(() => expect(bell.getAttribute("aria-label")).toBe("Alerts and messaging, 4 new, 2 lights are on"));
  expect(bell.textContent).toBe("4");
  fireEvent.click(bell);
  expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Alerts 4", hidden: true }));
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Messaging 2", hidden: true }));
  expect(screen.getByText("inside office-messaging")).toBeTruthy();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  expect(box()).toBeNull();
  expect(document.activeElement).toBe(bell);
});

test("with only a light on it begins with the messages; what leads away closes it", async () => {
  const { bell, router } = await start(0, 1);
  await waitFor(() => expect(bell.getAttribute("aria-label")).toBe("Alerts and messaging, 1 light is on"));
  fireEvent.click(bell);
  expect(screen.getByText("inside office-messaging")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Alerts", hidden: true }));
  fireEvent.click(screen.getByText("inside alert-list"));
  expect(box()).toBeNull();
  fireEvent.click(bell);
  expect(box()).toBeTruthy();
  await act(() => router.navigate({ to: "/two" as never }));
  await waitFor(() => expect(box()).toBeNull());
});
