// SPDX-License-Identifier: AGPL-3.0-or-later
// This computer: how close things stand is kept in the browser, and nothing is sent.
import { fireEvent, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { openAt } from "./testing";

test("the density is this browser's", async () => {
  const { asked } = openAt("/setup/this-computer", { has: [] });
  await screen.findByRole("heading", { name: "This computer" });
  expect(screen.getByText("FRONT-1")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
  expect(document.documentElement.dataset.density).toBe("compact");
  expect(localStorage.getItem("openpms-density")).toBe("compact");
  expect(asked.some(({ name }) => !name.startsWith("GET"))).toBe(false);
  fireEvent.click(screen.getByRole("radio", { name: "Comfortable" }));
});
