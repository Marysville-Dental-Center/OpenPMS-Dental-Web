// SPDX-License-Identifier: AGPL-3.0-or-later
// The list for the bell, as the header shows it.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Suspense } from "react";
import { createPortal } from "react-dom";
import { expect, test, vi } from "vitest";
import { useCounts } from "../../../app/counts";
import { Inside } from "../../../app/Inside";
import { expectNoAxeFaults } from "../../../ui/testing";
import { openAt } from "../testing";

const onLeave = vi.fn();
// In the place of the page, which has the session and the router around it.
vi.mock("../ManagePage", () => ({
  ManagePage: () => (
    <Suspense>
      <p>{`New: ${useCounts().get("alerts") ?? 0}`}</p>
      {createPortal(<Inside id="alert-list" onLeave={onLeave} />, document.body)}
    </Suspense>
  ),
}));
const list = async () => within(await screen.findByRole("list", { name: "The newest alerts" }));

test("the newest alerts, the new ones first, and their number for the bell", async () => {
  openAt("/manage");
  const shown = await list();
  await screen.findByText("New: 5");
  const first = shown.getAllByRole("button")[0];
  expect(first?.textContent).toContain("Claims were rejected, new");
  await expectNoAxeFaults(document.body);
});

test("one leads to what it speaks of, and one that leads nowhere to its details", async () => {
  openAt("/manage");
  fireEvent.click((await list()).getByRole("button", { name: /^Claims were rejected/ }));
  expect(onLeave).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(window.location.pathname).toBe("/claims/4471"));

  const { of } = openAt("/manage");
  fireEvent.click((await list()).getByRole("button", { name: /^A certificate ends/ }));
  await waitFor(() => expect(window.location.search).toBe("?alert=2186"));
  await waitFor(() => expect(of("POST /alertitems/MarkRead")[0]?.body).toEqual({ AlertItemNums: [2186, 2187] }));
});
