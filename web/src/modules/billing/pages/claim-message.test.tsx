// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { newer, savesMeanwhile } from "../../../app/colleague";
import { expectNoAxeFaults } from "../../../ui/testing";
import { open } from "../testing";

const address = "/insurance/messages/8010";

test("what the payer answered stands first, and each note is saved by itself when it was changed", async () => {
  const { of } = open(address, { has: ["ClaimSend", "ClaimView"] });
  await screen.findByRole("heading", { name: "Transmission, Example Dental" });
  expect(screen.getAllByText("Rejected")[0]).toBeTruthy();
  expect(screen.getByLabelText("Note of the answer")).toHaveProperty("value", "SubscriberID not found");
  await expectNoAxeFaults();
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
  save();
  expect(of("POST /etranss/8010/Note")).toHaveLength(0);
  fireEvent.change(screen.getByLabelText("Note of the message"), { target: { value: "Called the patient." } });
  save();
  await screen.findByText("Saved.");
  const [saved] = of("POST /etranss/8010/Note");
  expect(saved?.body).toEqual({ Note: "Called the patient." });
  expect(saved?.headers.get("If-Match")).toBeTruthy();
  expect(of("POST /etranss/28010/Note")).toHaveLength(0);
});

test("a note that a colleague writes meanwhile isn't written over unseen", async () => {
  open(address, { has: ["ClaimSend", "ClaimView"] });
  const note = await screen.findByLabelText("Note of the message");
  fireEvent.change(note, { target: { value: "Mine" } });
  await savesMeanwhile({
    read: /^GET \/etranss\/8010\/Edit$/,
    write: /^POST \/etranss\/8010\/Note$/,
    change: (one) => ({ ...one, Etrans: { ...one.Etrans, Note: "Theirs", ETag: newer } }),
    seen: () => screen.getByText(/Stored now: Theirs/),
    save: () => {
      expect(note).toHaveProperty("value", "Mine");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    },
  });
});

test("Print reads the message for the print, and its note begins with Printed when it came out", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  const { asked, of } = open(address, { has: ["ClaimSend", "ClaimView"] });
  const note = await screen.findByLabelText("Note of the message");
  fireEvent.change(note, { target: { value: "Called." } });
  const reads = () =>
    asked.filter(({ name, query }) => name === "GET /etranss/8010/Edit" && query.get("ForPrint") === "true");
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  // Once it is known that its patient may be opened.
  await screen.findByRole("button", { name: "Print" });
  press("Print");
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(reads()).toHaveLength(1);
  expect(document.querySelector("body > [data-paper] pre")?.textContent).toMatch(/^ISA/);
  window.dispatchEvent(new Event("afterprint"));
  await screen.findByText("Did the message print?");
  expect(document.querySelector("[data-paper]")).toBeNull();
  press("No");
  expect(of("POST /etranss/8010/Note")).toHaveLength(0);

  await waitFor(() => expect(screen.queryByText("Did the message print?")).toBeNull());
  press("Print");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(2));
  window.dispatchEvent(new Event("afterprint"));
  await screen.findByText("Did the message print?");
  press("Yes");
  await screen.findByText("Saved.");
  const [saved] = of("POST /etranss/8010/Note");
  expect(saved?.body).toEqual({ Note: "PrintedCalled." });
  expect(saved?.headers.get("If-Match")).toBeTruthy();
});
