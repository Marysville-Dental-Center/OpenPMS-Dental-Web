// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ApiError } from "../api/client";
import { NotRead } from "./NotRead";

const show = (status: number, code: string, more = {}) =>
  render(<NotRead error={new ApiError({ type: "", title: "No", status, code, ...more }, "7")} onRetry={() => {}} />);

test("a missing permission is named, and nobody is offered to try again", () => {
  show(403, "permission_denied", { Permissions: ["AppointmentsModule"] });
  expect(document.body.textContent).toMatch(/Not shown to you\. You need the permission "Appointments?/);
  expect(screen.queryByRole("button")).toBeNull();
});

test("what is gone stays gone, and a server that is away can be asked again", () => {
  show(404, "not_found");
  expect(screen.queryByRole("button")).toBeNull();
  show(503, "api_unreachable");
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});
