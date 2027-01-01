// SPDX-License-Identifier: AGPL-3.0-or-later
// Messaging Setup and Messaging Buttons: which button is where, and what is saved.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { movesOf, numberIn, placesOf, type SigButton } from "./manage/buttons";
import { bytesOf, isWav, wavOf } from "./manage/sounds";
import { openAt } from "./testing";

const button = (SigButDefNum: number, ButtonIndex: number, ComputerName = "") =>
  ({ SigButDefNum, ButtonIndex, ComputerName }) as SigButton;

test("a computer's own button covers that of all, and only its own move there", () => {
  const all = [button(1, 0), button(2, 2), button(3, 0, "OP-1"), button(4, 1, "OP-2")];
  const places = placesOf(all, "op-1");
  expect(places).toHaveLength(40);
  expect(places.slice(0, 3).map((one) => [one.button?.SigButDefNum, one.isOfAll])).toEqual([
    [3, false],
    [undefined, false],
    [2, true],
  ]);
  expect(
    placesOf(all, "")
      .map(({ button: one }) => one?.SigButDefNum)
      .slice(0, 3),
  ).toEqual([1, undefined, 2]);
  // That of place 1 goes to place 2; what is of all computers stays.
  expect(movesOf(places, [1, 0, 2, ...places.slice(3).map(({ at }) => at)])).toEqual([
    { SigButDefNum: 3, ButtonIndex: 1 },
  ]);
  expect([numberIn("9", 9), numberIn("10", 9), numberIn("x", 9)]).toEqual([9, null, null]);
});

test("a recording is a WAV file", () => {
  const wav = wavOf(new Float32Array([0, 1, -2]), 16_000);
  expect(isWav(wav)).toBe(true);
  expect(wav).toHaveLength(50);
  expect(new DataView(wav.buffer).getInt16(46, true)).toBe(0x7fff);
  expect(new DataView(wav.buffer).getInt16(48, true)).toBe(-0x7fff);
  expect(isWav(new Uint8Array(60))).toBe(false);
  expect(bytesOf("no base64!")).toBeNull();
});

test("an element is added to its own list", async () => {
  const { last } = openAt("/setup/manage/messaging", { has: ["Setup"] });
  const messages = await screen.findByRole("table", { name: "Messages" });
  expect(within(messages).getAllByRole("button", { name: /please|now/ }).length).toBeGreaterThan(1);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Add Extra" }));
  const panel = within(await screen.findByRole("complementary", { name: "Add Message Element" }));
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  expect(await panel.findByText("Please enter a text description first.")).toBeTruthy();
  fireEvent.change(panel.getByLabelText(/^Text/), { target: { value: "When free" } });
  // Here is no microphone.
  fireEvent.click(panel.getByRole("button", { name: "Record New" }));
  expect(await panel.findByText(/no microphone/)).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/sigelementdefs")?.body).toEqual({
      SigElementType: "Extra",
      SigText: "When free",
      LightRow: 0,
      LightColor: -1,
      Sound: "",
    }),
  );
});

test("a button of all computers becomes an own one of a computer", async () => {
  const { last } = openAt("/setup/manage/messaging-buttons", { has: ["Setup"] });
  await screen.findByRole("table", { name: "Buttons" });
  await expectNoAxeFaults();
  const computers = screen.getByLabelText<HTMLSelectElement>("Computer");
  const own = [...computers.options].find(({ text }) => text === "OP-1")?.value;
  fireEvent.change(computers, { target: { value: own } });
  expect(await screen.findByText("Exam here")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const panel = within(await screen.findByRole("complementary", { name: "Add Message Button" }));
  expect(panel.getByText("Place 3, only for OP-1")).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/sigbutdefs")?.body).toMatchObject({
      ButtonText: "Help",
      ButtonIndex: 2,
      ComputerName: "OP-1",
      SigElementDefNumMsg: 9504,
    }),
  );
});
