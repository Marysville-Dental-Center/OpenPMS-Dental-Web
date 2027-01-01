// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Frame } from "./Frame";

test("says its name and that there is nothing yet", () => {
  render(<Frame />);
  expect(screen.getByRole("heading").textContent).toBe("Open PMS - Dental");
  expect(screen.getByText("Nothing here yet.")).toBeTruthy();
});
