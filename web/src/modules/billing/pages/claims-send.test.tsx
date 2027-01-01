// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["ClaimSend", "ClaimView", "AccountModule"];
const address = "/insurance/claims";

const list = (name = "Claims waiting to be sent") => screen.findByRole("grid", { name });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const mark = (patient: string) =>
  fireEvent.click(row(patient).querySelector("[data-check]") as HTMLElement, { detail: 1 });

test("each claim says what it lacks, and the button how many go", async () => {
  const { of } = open(address, { has });
  const grid = await list();
  await waitFor(() => expect(of("POST /claims/Validate")).toHaveLength(1));
  await within(grid).findByText("Missing: SubscriberID");
  expect(within(row("Specimen, Finn")).getByText(/^Warning: /)).toBeTruthy();
  expect(within(row("Blank, Otto")).getByText("Ready, on paper")).toBeTruthy();
  // Fourteen, without two that miss something and one on paper.
  expect(screen.getByRole("button", { name: "Send 11 E-Claims" })).toBeTruthy();
  await screen.findByText(/^58 accepted$|^\d+ accepted$/);
  await expectNoAxeFaults();
});

test("without the permission there is nothing but the reason", async () => {
  open(address, { has: [] });
  await screen.findByText(/You need the permission/);
});

test("what is good goes at once; what lacks something stays, and the panel says why", async () => {
  const { of } = open(address, { has });
  await list();
  await screen.findByText("Missing: SubscriberID");
  press("Send 11 E-Claims");
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/^Demo, Ines/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
  // One has only a warning: it is asked about.
  await screen.findByRole("heading", { name: "Problems found before sending" });
  await screen.findByText("The payer usually asks for an X-ray with EX002.");
  await expectNoAxeFaults();
  press("Send only the 10");
  await screen.findByText(/^10 claims sent\. 3 stay in the list\./);
  const [sent] = of("POST /claims/Send");
  expect(sent?.body).toMatchObject({ Context: "SendClaims" });
  expect(sent?.body.ClaimNums).not.toContain(48906);
  expect(sent?.headers.get("Idempotency-Key")).toBeTruthy();
});

test("marked claims go alone, and a claim that somebody else sent meanwhile is said", async () => {
  const { of } = open(address, {
    has,
    instead: ({ name, body }) => {
      if (name !== "POST /claims/Send" || body.ClaimNums.length === 1) return undefined;
      const references = [{ kind: "Claim", num: 48902, text: "claim 48902", name: "the claim of Leo Demo" }];
      throw new Refusal(409, "already_sent", "Already sent", { detail: "claim 48902 was sent already.", references });
    },
  });
  await list();
  await screen.findByText("Missing: SubscriberID");
  mark("Demo, Ines");
  mark("Demo, Leo");
  press("Send 2 E-Claims");
  await screen.findByText(
    /the claim of Leo Demo was sent already\. Nothing was sent\. The other claims are still marked\./,
  );
  press("Send 1 E-Claim");
  await screen.findByText(/^1 claim sent\./);
  expect(of("POST /claims/Send").map(({ body }) => body.ClaimNums)).toEqual([[48901, 48902], [48901]]);
  await waitFor(() => expect(screen.queryByText("Demo, Ines")).toBeNull());
});

test("where the Windows app sends the claims, the button says so", async () => {
  open(address, {
    has,
    instead: ({ name }) => (name === "GET /claims/Owner" ? { LegacyProgram: true, PreferenceExists: true } : undefined),
  });
  await list();
  await screen.findByText(/^The claims are sent in the Windows app/);
});

test("the history shows what came back, and a claim goes back to waiting", async () => {
  const { of } = open(`${address}?view=history`, { has });
  await list("Sent claims and answers");
  const [first] = of("GET /claims/History");
  expect(first?.query.get("DateFrom")).toBe("2026-12-24");
  expect(within(row("Sketch, Rita")).getByText("Rejected")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.contextMenu(screen.getByText("Sketch, Rita"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Undo/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Undo" }));
  await screen.findByText("1 claim waits to be sent again.");
  expect(of("POST /etranss/UndoClaimSend")[0]?.body).toEqual({ EtransNums: [8010] });
});
