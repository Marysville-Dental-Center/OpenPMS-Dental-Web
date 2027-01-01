// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["ClaimView", "ClaimSend", "AccountModule"];
const claims = "POST /claims/FromProcedures";
const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const answer = async (title: RegExp, button: string) => {
  const heading = await screen.findByRole("heading", { name: title });
  press(button, await screen.findByRole("dialog"));
  await waitFor(() => expect(heading.isConnected).toBe(false));
};
const list = () => screen.findByRole("grid", { name: "Claims to be created" });

test("all are marked, and after a question each gets its procedure and its claim", async () => {
  const { of } = open("/insurance/ortho-claims", { has });
  await list();
  await expectNoAxeFaults();
  press("Generate 6 claims");
  expect(of(claims)).toHaveLength(0);
  await answer(/^Generate 6 claims, \$900.00 billed/, "Generate Claims");
  const told = await screen.findByText(/4 claims generated, 2 not\./);
  expect(told.textContent).toContain("Omega, Tim: ");
  expect(told.textContent).toContain("because of deleted ortho procedures: Sketch, Rita.");
  // Ben's procedure was left by an earlier try: no second one is made.
  expect(of("POST /procedurelogs/Batch").map(({ body }) => body.PatNum)).toEqual([913, 666, 668, 1202]);
  // The one that was refused is taken back.
  expect(of("POST /procedurelogs/7668/CancelNew")).toHaveLength(1);
  // Those without a claim stay marked.
  await screen.findByRole("button", { name: "Generate 2 claims" });
});

test.each([
  ["POST /procedurelogs/Batch", /^No answer came, so the procedure of a row may be saved already/],
  [claims, /^No answer came, so the claim of a row may be saved already/],
])("%s without an answer goes again as the very same, and nothing is made twice", async (name, words) => {
  let isLost = true;
  const { of } = open("/insurance/ortho-claims", {
    has,
    instead: (one) => {
      if (one.name !== name || !isLost) return undefined;
      isLost = false;
      throw new TypeError("Failed to fetch");
    },
  });
  await list();
  press("Generate 6 claims");
  await answer(/^Generate 6 claims/, "Generate Claims");
  await screen.findByText(words);
  press("Save again");
  await screen.findByText(/4 claims generated, 2 not\./);
  const keys = of(name).map(({ headers }) => headers.get("Idempotency-Key"));
  expect(keys[1]).toBe(keys[0]);
  expect(new Set(keys).size).toBe(keys.length - 1);
});

test("when nobody knows whether the claim was made, its procedure stays", async () => {
  const { asked } = open("/insurance/ortho-claims", {
    has,
    instead: ({ name }) => {
      if (name !== claims) return undefined;
      throw new Refusal(503, "unavailable", "Not available");
    },
  });
  await list();
  press("Generate 6 claims");
  await answer(/^Generate 6 claims/, "Generate Claims");
  await screen.findByText(/nothing is made twice/);
  expect(asked.filter(({ name }) => name.endsWith("/CancelNew"))).toHaveLength(0);
});

test("canceled: nothing is made", async () => {
  const { of } = open("/insurance/ortho-claims", { has });
  await list();
  press("Generate 6 claims");
  await answer(/^Generate 6 claims/, "Cancel");
  expect(of("POST /procedurelogs/Batch")).toHaveLength(0);
});
