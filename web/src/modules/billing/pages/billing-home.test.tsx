// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { placeOf } from "../../../app/places";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { groups } from "../home";
import { open } from "../testing";

giveSizes();

test("each work is one click away, and the statements that wait are counted", async () => {
  const { of } = open("/billing", { has: ["Billing", "ClaimSend", "InsPayCreate", "DepositSlips"] });
  const entry = await screen.findByRole("link", { name: /^Statements/ });
  await within(entry).findByText(/^\d+$/);
  const [asked] = of("GET /statements/BillingList");
  expect(asked?.query.get("Limit")).toBe("0");
  await expectNoAxeFaults();
  fireEvent.click(entry);
  await waitFor(() => expect(location.pathname).toBe("/billing/statements"));
});

test("a missing permission is named, and nothing is asked for it", async () => {
  const { of } = open("/billing", { has: ["ClaimSend"] });
  const entry = await screen.findByRole("link", { name: /^Statements/ });
  await within(entry).findByText('You need the permission "Billing".');
  expect(of("GET /statements/BillingList")).toHaveLength(0);
});

test("every line has its place", () => {
  for (const { place } of groups.flatMap(({ lines }) => lines)) expect(placeOf(place)?.address).toMatch(/^\//);
});
