// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentType, lazy, useEffect, useState } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type Session, setSession } from "../api/client";
import { asking, backWithStaff, noteInHand, take } from "./hand";
import { OverPart } from "./OverPart";

const session = { SessionId: "s", User: { UserNum: 1, UserName: "Fran Dummy" } } as Session;
/** What the part does beside what it shows: reads, events, sounds. */
let going: string[] = [];
function Messages() {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    going.push("begins");
    return () => void going.push("stops");
  }, []);
  return <input aria-label="A message of the staff" value={typed} onChange={(event) => setTyped(event.target.value)} />;
}
const field = () => screen.queryByRole<HTMLInputElement>("textbox", { name: "A message of the staff" });
const late = () => {
  let come: (code: { default: ComponentType }) => void = () => {};
  const Part = lazy(() => new Promise<{ default: ComponentType }>((done) => (come = done)));
  return { Part, arrives: () => act(async () => come({ default: Messages })) };
};
beforeEach(() => {
  going = [];
  setSession(session);
});
afterEach(() => {
  cleanup();
  backWithStaff();
  setSession(null);
});

const ways: [string, () => void, () => void][] = [
  ["the session has ended", () => setSession(null), () => setSession(session)],
  ["a patient has the page", () => void take(), backWithStaff],
  ["a patient has the page in another window", noteInHand, backWithStaff],
  [
    "the web server says that a patient has it",
    () => setSession({ ...session, InHand: true }),
    () => setSession(session),
  ],
];

test.each(ways)("a part whose code comes when %s begins nothing before the staff is back", async (_, goes, comes) => {
  const { Part, arrives } = late();
  render(<OverPart part={Part} />);
  act(goes);
  await arrives();
  expect(field()).toBeNull();
  expect(going).toEqual([]);
  await act(async () => comes());
  await screen.findByRole("textbox", { name: "A message of the staff" });
  expect(going).toEqual(["begins"]);
});

test.each(ways)("one that is going stops when %s, and is as it was with the staff", async (_, goes, comes) => {
  const { Part, arrives } = late();
  render(<OverPart part={Part} />);
  await arrives();
  fireEvent.change(field() as HTMLInputElement, { target: { value: "Half a sentence" } });
  act(goes);
  expect(field()).toBeNull();
  expect(going).toEqual(["begins", "stops"]);
  await act(async () => comes());
  expect(field()?.value).toBe("Half a sentence");
  expect(going).toEqual(["begins", "stops", "begins"]);
});

test("it stops already while the page is being handed over, and goes on when that is refused", async () => {
  const { Part, arrives } = late();
  render(<OverPart part={Part} />);
  await arrives();
  let refused = () => {};
  act(() => {
    refused = asking();
  });
  expect(field()).toBeNull();
  act(() => refused());
  expect(field()).not.toBeNull();
});
